import { Hono } from 'hono';
import * as z from 'zod';
import type { AuditEntry, ClinicMessage, ConsentRecord, Features, PatientDetail, PatientSummary, Plan } from '../../shared/types.ts';
import { IMPORT_WARNINGS, TRAVEL_HOW, VACCINE_REASONS } from '../../shared/types.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import { draftPlan } from '../ai/llm/tasks.ts';
import { audit } from '../audit.ts';
import { doctorOf, renewPatientLink, requireRole, staffOf } from '../auth.ts';
import type { AppEnv, Services, StaffSession } from '../context.ts';
import { many, one, withTx, type Db } from '../db.ts';
import { VACCINES } from '../domain/vaccines.ts';
import { ANSWER_STATE } from '../domain/stateMachine.ts';
import { AppError, notFound } from '../errors.ts';
import { addDevice, hasDevice, markAccepted, markOpened, openAlerts, readAlertSettings, removeDevice, saveAlertSettings, testDevice } from '../services/alerts.ts';
import { closeCallback } from '../services/callbacks.ts';
import { messageDraft, patientCaregivers } from '../services/home.ts';
import { buildMetrics } from '../services/metrics.ts';
import { addDays, daysBetween } from '../domain/dates.ts';
import { schedule } from './operations.ts';
import { addManualTask, approvePlan, assertPatient, discardDraft, saveDraft } from '../services/plans.ts';
import { addReport, correctReport, discardReport, patientReports, releaseReport } from '../services/reports.ts';
import { addContact, clinicTask, clinicTasks, lockTask, markCancellationSeen, moveTask, saveTeachBack } from '../services/tasks.ts';
import { saveTravel } from '../services/travel.ts';
import { decideVaccine, patientVaccines, planVaccine, undoVaccineDecision, vaccineList } from '../services/vaccines.ts';
import { clinicReview } from '../services/review.ts';
import { staffNames } from '../services/staff.ts';
import { currentSteps, setStep } from '../services/workSteps.ts';
import { buildWorklist } from '../services/worklist.ts';
import { check, idParam, readBody, zDate, zHelpReason, zLang, zNote, zTemplateKey, zTitle, zUuid } from '../validate.ts';

const zNoteText = z.string().max(4000, 'can be at most 4,000 characters');
const zItemKey = z.string().regex(/^(task|message|plan|callback|visit):[0-9a-f-]{36}$/, 'is not a work item');
const zVaccine = z.enum(VACCINES);
const zExplanation = z.string().trim().min(1, 'cannot be empty').max(5000, 'can be at most 5,000 characters');

/** Everything clinic staff can do. Handlers check input and roles; services do the work. */
export function clinicRoutes(services: Services) {
  const { pool } = services;
  const app = new Hono<AppEnv>();
  app.use('*', requireRole('doctor', 'coordinator'));

  // Reading ------------------------------------------------------------------

  app.get('/worklist', async (c) => c.json(await buildWorklist(pool, staffOf(c.get('session')))));
  app.get('/review', async (c) => c.json(await clinicReview(pool, staffOf(c.get('session')))));
  app.get('/staff', async (c) => c.json({ staff: await staffNames(pool, staffOf(c.get('session')).clinicId) }));
  app.post('/work/step', async (c) => {
    const session = staffOf(c.get('session'));
    const body = await readBody(c, z.strictObject({ key: zItemKey, ownerId: zUuid, nextOn: zDate }));
    const offered = await withTx(pool, (tx) => setStep(tx, session, body));
    return c.json({ ok: true, ...(offered ? { offered } : {}) }, 201);
  });
  // Alerts for urgent messages
  app.get('/alerts', async (c) => c.json(await openAlerts(services, staffOf(c.get('session')))));
  app.post('/alerts/:id/open', async (c) => {
    await markOpened(services, staffOf(c.get('session')), idParam(c));
    return c.json({ ok: true });
  });
  app.post('/alerts/:id/accept', async (c) => {
    await readBody(c, z.strictObject({}));
    return c.json({ accepted: await markAccepted(services, staffOf(c.get('session')), idParam(c)) });
  });
  app.get('/alert-settings', async (c) => c.json(await readAlertSettings(services, staffOf(c.get('session')))));
  app.put('/alert-settings', async (c) => {
    const session = staffOf(c.get('session'));
    const body = await readBody(c, z.strictObject({ afterHoursId: zUuid.nullable(), secondId: zUuid.nullable(), waitMinutes: z.number().int().min(5).max(60) }));
    await withTx(pool, (tx) => saveAlertSettings(tx, session, body));
    return c.json(await readAlertSettings(services, session));
  });
  const zDevice = z.strictObject({ endpoint: z.string().max(1000) });
  app.post('/alert-devices', async (c) => {
    const session = staffOf(c.get('session'));
    const { endpoint } = await readBody(c, zDevice);
    await withTx(pool, (tx) => addDevice(tx, session, endpoint));
    return c.json({ ok: true }, 201);
  });
  app.post('/alert-devices/remove', async (c) => {
    await removeDevice(pool, staffOf(c.get('session')), (await readBody(c, zDevice)).endpoint);
    return c.json({ ok: true });
  });
  app.post('/alert-devices/check', async (c) => c.json({ on: await hasDevice(pool, staffOf(c.get('session')), (await readBody(c, zDevice)).endpoint) }));
  app.post('/alert-devices/test', async (c) => c.json({ sent: await testDevice(services, staffOf(c.get('session')), (await readBody(c, zDevice)).endpoint) }));

  app.get('/metrics', async (c) => {
    const session = staffOf(c.get('session'));
    const start = c.req.query('from');
    const end = c.req.query('to');
    if (start === undefined && end === undefined) return c.json(await buildMetrics(pool, session));
    const to = check(zDate, end ?? session.today);
    const from = check(zDate, start ?? addDays(to, -28));
    const length = daysBetween(from, to);
    if (to > session.today || length < 0 || length > 89) throw new AppError('bad_request', 'Choose a date range of up to 90 days ending no later than today.');
    return c.json(await buildMetrics(pool, session, { from, to }));
  });
  app.get('/patients', async (c) => c.json({ patients: await patientList(pool, staffOf(c.get('session'))) }));
  app.get('/patients/:id', async (c) => c.json(await patientDetail(pool, staffOf(c.get('session')), idParam(c))));

  // Vaccines to discuss ------------------------------------------------------

  app.get('/vaccines', async (c) => c.json({ patients: await vaccineList(pool, staffOf(c.get('session'))) }));
  app.get('/patients/:id/vaccines', async (c) => c.json(await patientVaccines(pool, staffOf(c.get('session')), idParam(c))));

  app.post('/patients/:id/vaccines/plan', async (c) => {
    const session = doctorOf(c.get('session'));
    const { vaccine } = await readBody(c, z.strictObject({ vaccine: zVaccine }));
    return c.json(await withTx(pool, (tx) => planVaccine(tx, session, idParam(c), vaccine)), 201);
  });

  app.post('/patients/:id/vaccines/decide', async (c) => {
    const session = doctorOf(c.get('session'));
    const { vaccine, reason, givenOn, note } = await readBody(c, z.strictObject({
      vaccine: zVaccine, reason: z.enum(VACCINE_REASONS), givenOn: zDate.optional(), note: zNote.optional(),
    }));
    await withTx(pool, (tx) => decideVaccine(tx, session, idParam(c), vaccine, { reason, ...(givenOn ? { givenOn } : {}), ...(note ? { note } : {}) }));
    return c.json({ ok: true }, 201);
  });

  app.post('/vaccine-decisions/:id/undo', async (c) => {
    await withTx(pool, (tx) => undoVaccineDecision(tx, doctorOf(c.get('session')), idParam(c)));
    return c.json({ ok: true });
  });

  // Plans --------------------------------------------------------------------

  app.post('/patients/:id/plan/draft', async (c) => {
    const session = staffOf(c.get('session'));
    if (!session.features.plan_drafter) {
      throw new AppError('feature_off', 'Drafting from notes is switched off. You can write the plan by hand.');
    }
    const patientId = idParam(c);
    const { noteText } = await readBody(c, z.strictObject({ noteText: zNoteText.min(1, 'cannot be empty') }));
    const patient = await one<{ name: string }>(pool, 'select name from patients where id = $1 and clinic_id = $2 and not archived', [patientId, session.clinicId]);
    if (!patient) throw notFound('This patient');
    const draft = await draftPlan(services, noteText, session.today, patient.name, session.clinicId);
    return c.json(await withTx(pool, (tx) => saveDraft(tx, session, patientId, { noteText, ...draft })), 201);
  });

  /** The path without AI: an empty draft that staff fill by hand. */
  app.post('/patients/:id/plans', async (c) => {
    const session = staffOf(c.get('session'));
    const patientId = idParam(c);
    const { noteText = '' } = await readBody(c, z.strictObject({ noteText: zNoteText.optional() }));
    return c.json(await withTx(pool, (tx) =>
      saveDraft(tx, session, patientId, { noteText, engine: 'manual', tasks: [], unmatched: [], warnings: [] })), 201);
  });

  app.post('/plans/:id/tasks', async (c) => {
    const body = await readBody(c, z.strictObject({
      templateKey: zTemplateKey, title: zTitle.optional(), dueOn: zDate.nullish(), doctorNote: zNote.optional(),
    }));
    const session = staffOf(c.get('session'));
    const input = {
      templateKey: body.templateKey, dueOn: body.dueOn ?? null,
      ...(body.title ? { title: body.title } : {}), ...(body.doctorNote ? { doctorNote: body.doctorNote } : {}),
    };
    return c.json(await withTx(pool, (tx) => addManualTask(tx, session, idParam(c), input)), 201);
  });

  app.post('/plans/:id/approve', async (c) => {
    const session = doctorOf(c.get('session'));
    const ids = z.array(zUuid).max(50);
    const body = await readBody(c, z.strictObject({ taskIds: ids, removedTaskIds: ids.default([]) }));
    return c.json(await withTx(pool, async tx => {
      await tx.query('select id from clinics where id=$1 for update',[session.clinicId]);
      const result=await approvePlan(tx,session,idParam(c),body);
      await schedule(tx,session.clinicId,session.today,session.now);
      return result;
    }));
  });

  app.post('/plans/:id/discard', async (c) => {
    await withTx(pool, (tx) => discardDraft(tx, staffOf(c.get('session')), idParam(c)));
    return c.json({ ok: true });
  });

  app.post('/patients/:id/link', async (c) => {
    const session = staffOf(c.get('session'));
    const patientId = idParam(c);
    return c.json(await withTx(pool, async (tx) => {
      await assertPatient(tx, session, patientId);
      await audit(tx, session, 'patient.new_link', { patientId });
      return renewPatientLink(tx, session.clinicId, patientId);
    }));
  });

  // Tasks --------------------------------------------------------------------

  app.patch('/tasks/:id', async (c) => {
    const session = staffOf(c.get('session'));
    const id = idParam(c);
    const body = await readBody(c, z.strictObject({
      title: zTitle.optional(), dueOn: zDate.nullable().optional(), templateKey: zTemplateKey.optional(),
      doctorNote: zNote.nullable().optional(), assignee: z.enum(['doctor', 'coordinator']).optional(),
    }));
    // What the patient reads is the doctor's to change. Who follows up is not.
    const changesPlan = ['title', 'dueOn', 'templateKey', 'doctorNote'].some((k) => k in body);
    if (changesPlan) doctorOf(session);
    return c.json(await withTx(pool, async (tx) => {
      const task = await lockTask(tx, session, id);
      if (changesPlan && ['confirmed', 'cancelled'].includes(task.state)) throw new AppError('conflict', 'This task is closed and cannot be edited.');
      const templateKey = body.templateKey ?? task.template_key;
      const kindChanged = body.templateKey !== undefined && body.templateKey !== task.template_key;
      if (kindChanged && task.state !== 'suggested') throw new AppError('conflict', 'The task type can only be changed before approval.');
      const title = body.title ?? (kindChanged && templateKey !== 'custom' ? null : task.custom_title);
      if (templateKey === 'custom' && !title) throw new AppError('bad_request', 'title: a custom task needs a title.');
      await one(
        tx,
        `update tasks set custom_title = $3, due_on = $4, template_key = $5, kind = $6, doctor_note = $7, assignee = $8,
                edited = edited or ($9 and state = 'suggested'), updated_at = $10
         where id = $1 and clinic_id = $2`,
        [
          id, session.clinicId, title, body.dueOn === undefined ? task.due_on : body.dueOn, templateKey,
          kindChanged ? TEMPLATES[templateKey].kind : task.kind,
          body.doctorNote === undefined ? task.doctor_note : body.doctorNote || null,
          body.assignee ?? task.assignee, changesPlan, session.now,
        ],
      );
      await audit(tx, session, 'task.edit', { patientId: task.patient_id, taskId: id }, { fields: Object.keys(body).join(',') });
      return clinicTask(tx, session, id);
    }));
  });

  const zState = z.enum(['approved', 'understood', 'arranged', 'needs_help', 'done_reported', 'done_elsewhere', 'report_received', 'reviewed', 'confirmed', 'declined', 'cancelled']);

  app.post('/tasks/:id/transition', async (c) => {
    const session = staffOf(c.get('session'));
    const id = idParam(c);
    const { to, note } = await readBody(c, z.strictObject({ to: zState, note: zNote.optional() }));
    return c.json(await withTx(pool, async (tx) => {
      const task = await lockTask(tx, session, id);
      // A draft becomes a task only through the plan approval.
      if (task.state === 'suggested') throw new AppError('invalid_transition', 'Approve or remove this task on the draft plan.');
      await moveTask(tx, session, task, to, { note });
      return clinicTask(tx, session, id);
    }));
  });

  app.post('/tasks/:id/contact', async (c) => {
    const session = staffOf(c.get('session'));
    const id = idParam(c);
    const input = await readBody(c, z.strictObject({
      channel: z.enum(['call', 'whatsapp', 'visit']),
      outcome: z.enum(['reached', 'no_answer', 'unreachable', 'arranged', 'done']),
      note: zNote.optional(),
    }));
    return c.json(await withTx(pool, async (tx) => {
      const task = await lockTask(tx, session, id);
      if (task.state === 'suggested') throw new AppError('conflict', 'The patient has not received this task yet.');
      if (input.outcome === 'arranged') await moveTask(tx, session, task, 'arranged');
      if (input.outcome === 'done') {
        await moveTask(tx, session, task, 'done_reported', { forPatient: input.channel === 'visit' ? 'in_person' : 'phone', action: 'task.phone_answer' });
      }
      await addContact(tx, session, task, input);
      return clinicTask(tx, session, id);
    }));
  });

  /** For patients without a smartphone: staff record what the patient said. */
  app.post('/tasks/:id/phone-answer', async (c) => {
    const session = staffOf(c.get('session'));
    const id = idParam(c);
    const body = await readBody(c, z.strictObject({
      answer: z.enum(['understood', 'done_here', 'done_elsewhere', 'needs_help', 'feel_fine', 'declined', 'no_answer']),
      via: z.enum(['phone', 'in_person']).default('phone'),
      helpReason: zHelpReason.optional(),
      note: zNote.optional(),
    }));
    return c.json(await withTx(pool, async (tx) => {
      const task = await lockTask(tx, session, id);
      if (body.answer !== 'no_answer') {
        await moveTask(tx, session, task, ANSWER_STATE[body.answer], {
          forPatient: body.via, action: 'task.phone_answer', note: body.note,
          helpReason: body.answer === 'feel_fine' ? 'feel_fine' : body.helpReason,
        });
      } else if (task.state === 'suggested') {
        throw new AppError('conflict', 'The patient has not received this task yet.');
      }
      await addContact(tx, session, task, {
        channel: body.via === 'phone' ? 'call' : 'visit', outcome: body.answer === 'no_answer' ? 'no_answer' : 'reached', note: body.note,
      });
      return clinicTask(tx, session, id);
    }));
  });

  /** Who arranges the patient's travel and by when, then how they will get there. */
  app.post('/tasks/:id/travel', async (c) => {
    const session = staffOf(c.get('session'));
    const id = idParam(c);
    const body = await readBody(c, z.discriminatedUnion('status', [
      z.strictObject({ status: z.literal('arranging'), ownerId: zUuid, nextOn: zDate }),
      z.strictObject({ status: z.literal('arranged'), ownerId: zUuid, how: z.enum(TRAVEL_HOW), on: zDate }),
    ]));
    return c.json(await withTx(pool, async (tx) => {
      await saveTravel(tx, session, id, body.status === 'arranged' ? { ...body, nextOn: body.on } : body);
      return clinicTask(tx, session, id);
    }));
  });

  app.post('/tasks/:id/teach-back', async (c) => {
    const session = staffOf(c.get('session'));
    const id = idParam(c);
    const { result } = await readBody(c, z.strictObject({ result: z.enum(['clear', 'not_clear']) }));
    return c.json(await withTx(pool, async (tx) => {
      await saveTeachBack(tx, session, id, result);
      return clinicTask(tx, session, id);
    }));
  });

  /** The doctor saw that a coordinator cancelled an approved task. */
  app.post('/cancellations/:id/seen', async (c) => {
    const session = doctorOf(c.get('session'));
    const eventId = check(z.string().regex(/^\d{1,18}$/, 'is not valid'), c.req.param('id'));
    await withTx(pool, (tx) => markCancellationSeen(tx, session, eventId));
    return c.json({ ok: true });
  });

  app.get('/tasks/:id/message-draft', async (c) => {
    const lang = c.req.query('lang');
    const text = await messageDraft(pool, staffOf(c.get('session')), idParam(c), lang ? check(zLang, lang) : undefined);
    return c.json({ text });
  });

  // Reports ------------------------------------------------------------------

  const zReport = z.strictObject({
    kind: z.enum(['hba1c', 'sugar', 'lipid', 'kidney', 'cbc', 'thyroid', 'urine_acr', 'other']),
    text: z.string().trim().min(1, 'cannot be empty').max(10000, 'can be at most 10,000 characters'),
    manual: z.boolean().default(false),
    importWarnings: z.array(z.enum(IMPORT_WARNINGS)).max(IMPORT_WARNINGS.length).default([]),
  });
  const assertExplainer = (manual: boolean, on: boolean) => {
    if (!manual && !on) throw new AppError('feature_off', 'Report drafts are switched off. You can add the report and write the text by hand.');
  };

  app.post('/patients/:id/reports', async (c) => {
    const session = staffOf(c.get('session'));
    const patientId = idParam(c);
    const { manual, ...body } = await readBody(c, zReport.extend({ taskId: zUuid.optional() }));
    assertExplainer(manual, session.features.report_explainer);
    return c.json(await withTx(pool, (tx) => addReport(tx, session, patientId, { ...body, manual })), 201);
  });

  app.put('/reports/:id', async (c) => {
    const session = staffOf(c.get('session'));
    const id = idParam(c);
    const body = await readBody(c, zReport);
    assertExplainer(body.manual, session.features.report_explainer);
    return c.json(await withTx(pool, (tx) => correctReport(tx, session, id, body)));
  });

  app.delete('/reports/:id', async (c) => {
    const session = staffOf(c.get('session'));
    const id = idParam(c);
    await withTx(pool, (tx) => discardReport(tx, session, id));
    return c.json({ ok: true });
  });

  app.post('/reports/:id/release', async (c) => {
    const session = doctorOf(c.get('session'));
    const body = await readBody(c, z.strictObject({
      explanation: z.strictObject({ en: zExplanation, hi: zExplanation, kn: zExplanation }), note: zNote.optional(),
      // The doctor confirms the check, and names the text it was made against.
      checked: z.literal(true, 'must be true: check the values and the words against the report first'),
      reviewedText: z.string().max(20000),
    }));
    return c.json(await withTx(pool, (tx) => releaseReport(tx, session, idParam(c), body)));
  });

  // Questions, settings, demo clock --------------------------------------------

  app.post('/messages/:id/resolve', async (c) => {
    const session = staffOf(c.get('session'));
    const id = idParam(c);
    const { note } = await readBody(c, z.strictObject({ note: zNote.optional() }));
    await withTx(pool, async (tx) => {
      const row = await one<{ patient_id: string; task_id: string | null }>(
        tx,
        `update messages set resolved_at = $3, resolved_by = $4
         where id = $1 and clinic_id = $2 and handoff and resolved_at is null returning patient_id, task_id`,
        [id, session.clinicId, session.now, session.staffId],
      );
      if (!row) throw notFound('This open question');
      await closeCallback(tx, session, { patientId: row.patient_id }, 'message');
      await audit(tx, session, 'question.resolve', { patientId: row.patient_id, taskId: row.task_id }, { hasNote: Boolean(note) });
    });
    return c.json({ ok: true });
  });

  app.patch('/features', async (c) => {
    const session = doctorOf(c.get('session'));
    const flag = z.boolean().optional();
    const body = await readBody(c, z.strictObject({ plan_drafter: flag, report_explainer: flag, patient_qa: flag }));
    const features = await withTx(pool, async (tx) => {
      const row = await one<Features>(
        tx,
        `update clinics set feature_plan_drafter = coalesce($2, feature_plan_drafter),
                feature_report_explainer = coalesce($3, feature_report_explainer),
                feature_patient_qa = coalesce($4, feature_patient_qa)
         where id = $1
         returning feature_plan_drafter as plan_drafter, feature_report_explainer as report_explainer, feature_patient_qa as patient_qa`,
        [session.clinicId, body.plan_drafter ?? null, body.report_explainer ?? null, body.patient_qa ?? null],
      );
      await audit(tx, session, 'features.change', {}, { ...body });
      return row!;
    });
    return c.json(features);
  });

  app.post('/demo/advance', async (c) => {
    const session = staffOf(c.get('session'));
    const { days } = await readBody(c, z.strictObject({ days: z.number().int().min(1, 'must be at least 1').max(60, 'can be at most 60') }));
    const row = await one<{ clock_offset_days: number; today: string }>(
      pool,
      `update sandboxes set clock_offset_days = clock_offset_days + $2
       where id = (select sandbox_id from clinics where id = $1) and not persistent and clock_offset_days + $2 <= 365
       returning clock_offset_days, ((now() + make_interval(days => clock_offset_days)) at time zone 'Asia/Kolkata')::date as today`,
      [session.clinicId, days],
    );
    if (!row) throw new AppError('bad_request', 'days: the demo clock can move 365 days in total.');
    await audit(pool, session, 'demo.advance', {}, { days });
    return c.json({ today: row.today, offsetDays: row.clock_offset_days });
  });

  return app;
}

// Queries for the two patient screens ---------------------------------------------

async function patientList(db: Db, session: StaffSession, patientId?: string): Promise<PatientSummary[]> {
  const rows = await many<{
    id: string; name: string; phone: string; phone_verified_at: Date|null; birth_date:string|null; gender:PatientSummary['gender']; address:string; emergency_name:string; emergency_phone:string; assigned_doctor_id:string|null; age: number; language: PatientSummary['language']; text_size: PatientSummary['textSize'];
    lives_with: PatientSummary['livesWith']; about: string; open: number; confirmed: number; overdue: number; next_due: string | null;
    portal_status: NonNullable<PatientSummary['portalStatus']>;
  }>(
    db,
    `select p.*,
            case
              when exists(select 1 from patient_clinic_links l where l.patient_id=p.id and l.clinic_id=p.clinic_id and l.revoked_at is null) then 'connected'
              when exists(select 1 from patient_clinic_requests r where r.patient_id=p.id and r.clinic_id=p.clinic_id and r.status='pending') then 'approval_pending'
              when exists(select 1 from account_invites i where i.patient_id=p.id and i.clinic_id=p.clinic_id and i.used_at is null and i.expires_at>now()) then 'invite_ready'
              else 'record_only'
            end as portal_status,
            count(t.id) filter (where t.state not in ('suggested', 'confirmed', 'cancelled', 'declined'))::int as open,
            count(t.id) filter (where t.state = 'confirmed')::int as confirmed,
            count(t.id) filter (where t.state in ('approved', 'understood', 'arranged', 'needs_help') and t.due_on < $2)::int as overdue,
            min(t.due_on) filter (where t.state in ('approved', 'understood', 'arranged', 'needs_help')) as next_due
     from patients p left join tasks t on t.patient_id = p.id
     where p.clinic_id = $1 and not p.archived and ($3::uuid is null or p.id = $3)
     group by p.id order by p.name`,
    [session.clinicId, session.today, patientId ?? null],
  );
  return rows.map((r) => ({
    id: r.id, name: r.name, phone: r.phone, phoneVerified:!!r.phone_verified_at,birthDate:r.birth_date,gender:r.gender,address:r.address,emergencyName:r.emergency_name,emergencyPhone:r.emergency_phone,assignedDoctorId:r.assigned_doctor_id, age: r.age, language: r.language, textSize: r.text_size, livesWith: r.lives_with, about: r.about,
    synthetic: true, portalStatus:r.portal_status, openTasks: r.open, confirmedTasks: r.confirmed, overdueTasks: r.overdue, nextDueOn: r.next_due,
  }));
}

async function patientDetail(db: Db, session: StaffSession, patientId: string): Promise<PatientDetail> {
  const [patient] = await patientList(db, session, patientId);
  if (!patient) throw notFound('This patient');
  const scope = [patientId, session.clinicId];
  const iso = (d: Date | null) => d?.toISOString() ?? null;
  const [plans, tasks, reports, messages, consents, caregivers, history, steps] = await Promise.all([
    many<{ id: string; status: Plan['status']; engine: Plan['engine']; note_text: string; created_at: Date; creator: string; approved_at: Date | null; approver: string | null }>(
      db,
      `select pl.*, a.name as creator, b.name as approver from plans pl
       join staff a on a.id = pl.created_by left join staff b on b.id = pl.approved_by
       where pl.patient_id = $1 and pl.clinic_id = $2 and pl.status <> 'discarded' order by pl.created_at desc, pl.id`, scope,
    ),
    clinicTasks(db, session, { patientId }),
    patientReports(db, session, patientId),
    many<{ id: string; body: string | null; lang: ClinicMessage['lang']; via: ClinicMessage['via']; caregiver_id: string | null; intent: ClinicMessage['intent']; handoff: boolean; urgent: boolean; task_id: string | null; at: Date; resolved_at: Date | null }>(
      db, 'select * from messages where patient_id = $1 and clinic_id = $2 order by at desc, id limit 100', scope,
    ),
    many<{ id: string; purpose: ConsentRecord['purpose']; caregiver_id: string | null; granted_at: Date; revoked_at: Date | null }>(
      db, 'select * from consents where patient_id = $1 and clinic_id = $2 order by granted_at desc, id', scope,
    ),
    patientCaregivers(db, session.clinicId, patientId),
    many<{ id: string; at: Date; actor_role: AuditEntry['actorRole']; actor_name: string; action: string; task_id: string | null; detail: AuditEntry['detail'] }>(
      db, 'select * from audit_log where patient_id = $1 and clinic_id = $2 order by at desc, id desc limit 200', scope,
    ),
    currentSteps(db, session.clinicId),
  ]);
  return {
    today: session.today,
    patient,
    plans: plans.map((p) => ({
      id: p.id, status: p.status, engine: p.engine, noteText: p.note_text, createdAt: p.created_at.toISOString(), createdBy: p.creator,
      approvedAt: iso(p.approved_at), approvedBy: p.approver,
    })),
    tasks: tasks.map((t) => { const owner = steps.get(`task:${t.id}`); return owner ? { ...t, owner } : t; }),
    reports,
    messages: messages.map((m) => ({
      id: m.id, text: m.body, lang: m.lang, via: m.via, from: m.caregiver_id ? 'caregiver' : 'patient', intent: m.intent, handoff: m.handoff,
      urgent: m.urgent, taskId: m.task_id, at: m.at.toISOString(), resolvedAt: iso(m.resolved_at),
    })),
    consents: consents.map((k) => ({
      id: k.id, purpose: k.purpose, granted: k.revoked_at === null, caregiverId: k.caregiver_id, at: k.granted_at.toISOString(), revokedAt: iso(k.revoked_at),
    })),
    caregivers,
    audit: history.map((h) => ({
      id: h.id, at: h.at.toISOString(), actorRole: h.actor_role, actorName: h.actor_name, action: h.action, taskId: h.task_id, detail: h.detail,
    })),
  };
}
