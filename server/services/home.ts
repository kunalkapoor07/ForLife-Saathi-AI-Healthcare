import type pg from 'pg';
import type {
  Caregiver, ClinicOpenHours, ConsentResult, HelpReason, IsoDate, Lang, Localized, PatientHome, PatientReport, PatientStep, PatientTask,
  ReportKind, TaskKind, TaskState, TravelHelp, LinkDays,
} from '../../shared/types.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import { audit } from '../audit.ts';
import { createSession, hashToken } from '../auth.ts';
import type { HomeSession, StaffSession } from '../context.ts';
import { many, one, type Db } from '../db.ts';
import { dueText } from '../domain/dates.ts';
import { homeOptions } from '../domain/stateMachine.ts';
import { AppError, notFound } from '../errors.ts';
import { position, TRAVEL_SQL, undoable, type TaskRow } from './tasks.ts';

const STEP: Record<Exclude<TaskState, 'suggested' | 'cancelled'>, PatientStep> = {
  approved: 'to_do', understood: 'to_do', arranged: 'arranged', needs_help: 'help_coming',
  done_reported: 'waiting_for_clinic', done_elsewhere: 'waiting_for_clinic', report_received: 'waiting_for_clinic',
  reviewed: 'waiting_for_clinic', confirmed: 'done', declined: 'declined',
};

const STEP_LABEL: Record<string, Localized> = {
  approved: { en: 'Doctor asked', hi: 'डॉक्टर ने कहा', kn: 'ಡಾಕ್ಟರ್ ಹೇಳಿದರು' },
  understood: { en: 'You understood', hi: 'आप समझ गए', kn: 'ನಿಮಗೆ ಅರ್ಥವಾಯಿತು' },
  arranged: { en: 'Arranged', hi: 'इंतज़ाम हुआ', kn: 'ವ್ಯವಸ್ಥೆ ಆಯಿತು' },
  done_reported: { en: 'You said it is done', hi: 'आपने कहा, हो गया', kn: 'ಆಯಿತು ಎಂದು ಹೇಳಿದಿರಿ' },
  reviewed: { en: 'Doctor saw the report', hi: 'डॉक्टर ने रिपोर्ट देखी', kn: 'ಡಾಕ್ಟರ್ ವರದಿ ನೋಡಿದರು' },
  confirmed: { en: 'Clinic confirmed', hi: 'क्लिनिक ने पक्का किया', kn: 'ಕ್ಲಿನಿಕ್ ಖಚಿತಪಡಿಸಿತು' },
};

/** Progress for one task. A step that was skipped is not shown as done. */
function progress(kind: TaskKind, state: TaskState, reached: Set<TaskState>, lang: Lang) {
  const done: Record<string, boolean> = {
    approved: true,
    understood: reached.has('understood'),
    arranged: reached.has('arranged'),
    done_reported: ['done_reported', 'done_elsewhere', 'report_received', 'reviewed', 'confirmed'].includes(state),
    // A test done elsewhere can be confirmed without a report, so "the doctor saw it" is only said when it happened.
    reviewed: state === 'reviewed' || (state === 'confirmed' && reached.has('reviewed')),
    confirmed: state === 'confirmed',
  };
  return Object.keys(done)
    .filter((key) => key !== 'reviewed' || kind === 'test')
    .map((key) => ({ key, label: STEP_LABEL[key]![lang], done: done[key]! }));
}

export function toPatientTask(
  task: TaskRow, lang: Lang, today: IsoDate, reached: Set<TaskState>, who: { role: 'patient' | 'caregiver'; canAct: boolean; canUndo: boolean }, travel: TravelHelp | null = null,
): PatientTask {
  const template = TEMPLATES[task.template_key];
  const custom = task.template_key === 'custom';
  const open = ['approved', 'understood', 'arranged', 'needs_help'].includes(task.state);
  return {
    id: task.id,
    templateKey: task.template_key,
    kind: task.kind,
    title: custom ? task.custom_title! : template.title[lang],
    ...(!custom && task.custom_title ? { doctorTitle: task.custom_title } : {}),
    what: template.what[lang],
    why: template.why[lang],
    prepare: template.prepare.map((line) => line[lang]),
    dueOn: task.due_on,
    dueText: dueText(task.due_on, today, lang),
    overdue: open && task.due_on !== null && task.due_on < today,
    state: task.state,
    step: STEP[task.state as keyof typeof STEP],
    steps: progress(task.kind, task.state, reached, lang),
    ...(task.doctor_note ? { doctorNote: task.doctor_note } : {}),
    ...(task.help_reason ? { helpReason: task.help_reason as HelpReason } : {}),
    ...(open && travel ? { travel } : {}),
    allowed: homeOptions(position(task), who),
  };
}

const canAct = (s: HomeSession): boolean => s.caregiver?.canAct ?? true;

/** The approved tasks of one patient, soonest first, finished ones last. */
export async function homeTasks(db: Db, session: HomeSession, lang: Lang, taskId?: string): Promise<PatientTask[]> {
  const rows = await many<TaskRow & { reached: TaskState[]; travel: TravelHelp | null }>(
    db,
    `select t.*, array(select distinct e.to_state from task_events e where e.task_id = t.id) as reached, ${TRAVEL_SQL} as travel
     from tasks t
     where t.patient_id = $1 and t.clinic_id = $2 and t.approved_at is not null and t.state not in ('suggested', 'cancelled')
       and ($3::uuid is null or t.id = $3)
     order by (t.state in ('confirmed', 'declined')), (t.state in ('done_reported', 'done_elsewhere', 'report_received', 'reviewed')),
              t.due_on nulls last, t.created_at, t.id`,
    [session.patientId, session.clinicId, taskId ?? null],
  );
  const undo = await undoable(db, session, rows.map((r) => r.id));
  return rows.map((row) =>
    toPatientTask(row, lang, session.today, new Set(row.reached), { role: session.role, canAct: canAct(session), canUndo: undo.has(row.id) }, row.travel));
}

export async function releasedReports(db: Db, session: HomeSession, lang: Lang): Promise<PatientReport[]> {
  if (session.caregiver) return [];
  const rows = await many<{ id: string; kind: ReportKind; explanation: Localized; note: string | null; released_at: Date }>(
    db,
    `select id, kind, explanation, note, released_at from reports
     where patient_id = $1 and clinic_id = $2 and status = 'released' order by released_at desc, id`,
    [session.patientId, session.clinicId],
  );
  return rows.map((r) => ({
    id: r.id, kind: r.kind, explanation: r.explanation[lang], ...(r.note ? { note: r.note } : {}), releasedAt: r.released_at.toISOString(),
  }));
}

export async function patientCaregivers(db: Db, clinicId: string, patientId: string): Promise<Caregiver[]> {
  const rows = await many<{ id: string; name: string; relation: string; can_act: boolean; schedule_access: boolean; phone: string | null; created_at: Date; revoked_at: Date | null; link_expires_at: Date | null }>(
    db,
    `select g.id, g.name, g.relation, g.can_act, g.schedule_access, g.phone, g.created_at, g.revoked_at,
            (select max(least(b.expires_at, coalesce(s.expires_at, b.expires_at)))
             from sessions s join clinics c on c.id = s.clinic_id join sandboxes b on b.id = c.sandbox_id
             where s.caregiver_id = g.id and s.clinic_id = g.clinic_id and s.revoked_at is null
               and least(b.expires_at, coalesce(s.expires_at, b.expires_at)) > now()) as link_expires_at
     from caregivers g where g.patient_id = $1 and g.clinic_id = $2 order by g.created_at desc, g.id`,
    [patientId, clinicId],
  );
  return rows.map((r) => ({
    id: r.id, name: r.name, relation: r.relation, canAct: r.can_act, scheduleAccess: r.schedule_access, phone: r.phone, since: r.created_at.toISOString(),
    linkExpiresAt: r.link_expires_at?.toISOString() ?? null, revokedAt: r.revoked_at?.toISOString() ?? null,
  }));
}

/** Voice consent of the person holding the phone: patient and caregiver each give their own. */
export async function hasVoiceConsent(db: Db, session: HomeSession): Promise<boolean> {
  const row = await one(
    db,
    `select 1 from consents where patient_id = $1 and clinic_id = $2 and purpose = 'voice'
       and caregiver_id is not distinct from $3 and revoked_at is null limit 1`,
    [session.patientId, session.clinicId, session.caregiver?.id ?? null],
  );
  return row !== null;
}

export async function buildHome(db: Db, session: HomeSession, lang: Lang): Promise<PatientHome> {
  const patient = await one<{ name: string; doctor: string; hours_text: string; hours: ClinicOpenHours | null }>(
    db,
    `select p.name, (select s.name from staff s where s.clinic_id = p.clinic_id and s.role = 'doctor' order by s.id limit 1) as doctor, c.hours as hours_text,
            case when c.open_days is null then null else jsonb_build_object('days', c.open_days, 'opens', to_char(c.opens_at, 'HH24:MI'), 'closes', to_char(c.closes_at, 'HH24:MI')) end as hours
     from patients p join clinics c on c.id = p.clinic_id where p.id = $1 and p.clinic_id = $2`,
    [session.patientId, session.clinicId],
  );
  const [tasks, reports, caregivers, voice] = await Promise.all([
    homeTasks(db, session, lang),
    releasedReports(db, session, lang),
    session.caregiver ? [] : patientCaregivers(db, session.clinicId, session.patientId),
    hasVoiceConsent(db, session),
  ]);
  return {
    role: session.role,
    lang,
    today: session.today,
    // Language and size of the person holding the phone.
    patient: { name: patient!.name, language: session.language, textSize: session.textSize },
    ...(session.caregiver ? { viewer: { name: session.name, relation: session.caregiver.relation, scheduleAccess: session.caregiver.scheduleAccess } } : {}),
    clinic: { name: session.clinicName, phone: session.clinicPhone, doctorName: patient!.doctor, hours: patient!.hours, hoursText: patient!.hours_text },
    tasks,
    reports,
    caregivers,
    consents: { voice },
    canAct: canAct(session),
    qaEnabled: session.features.patient_qa,
  };
}

// Consent --------------------------------------------------------------------

export async function setVoiceConsent(tx: pg.PoolClient, session: HomeSession, granted: boolean): Promise<ConsentResult> {
  const caregiverId = session.caregiver?.id ?? null;
  // Serialize consent writes for this patient, even when the viewer's first
  // consent row does not exist yet. Concurrent grants must not leave duplicate
  // active permission rows, and a revocation must observe earlier grants.
  await tx.query('select id from patients where clinic_id = $1 and id = $2 for update', [session.clinicId, session.patientId]);
  await one(
    tx,
    `update consents set revoked_at = $4 where patient_id = $1 and clinic_id = $2 and purpose = 'voice'
       and caregiver_id is not distinct from $3 and revoked_at is null`,
    [session.patientId, session.clinicId, caregiverId, session.now],
  );
  const row = await one<{ id: string }>(
    tx,
    `insert into consents (clinic_id, patient_id, purpose, caregiver_id, granted_at, revoked_at) values ($1, $2, 'voice', $3, $4, $5) returning id`,
    [session.clinicId, session.patientId, caregiverId, session.now, granted ? null : session.now],
  );
  await audit(tx, session, granted ? 'consent.grant' : 'consent.revoke', { patientId: session.patientId }, { purpose: 'voice' });
  return { consentId: row!.id, purpose: 'voice', granted };
}

const MAX_CAREGIVERS = 5;

export async function addCaregiver(
  tx: pg.PoolClient, session: HomeSession, input: { name: string; relation: string; canAct: boolean; scheduleAccess: boolean; phone?: string | undefined; linkDays?: LinkDays | undefined },
): Promise<ConsentResult> {
  await tx.query('select id from patients where clinic_id = $1 and id = $2 for update', [session.clinicId, session.patientId]);
  const active = await one<{ n: number }>(
    tx, 'select count(*)::int as n from caregivers where patient_id = $1 and clinic_id = $2 and revoked_at is null', [session.patientId, session.clinicId],
  );
  if (active!.n >= MAX_CAREGIVERS) throw new AppError('conflict', 'You already share with five people. Remove one first.');
  const caregiver = await one<{ id: string }>(
    tx,
    `insert into caregivers (clinic_id, patient_id, name, relation, can_act, language, created_at, schedule_access, phone, phone_agreed_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
    [session.clinicId, session.patientId, input.name, input.relation, input.canAct, session.language, session.now, input.scheduleAccess, input.phone ?? null, input.phone ? session.now : null],
  );
  const consent = await one<{ id: string }>(
    tx,
    `insert into consents (clinic_id, patient_id, purpose, caregiver_id, granted_at) values ($1, $2, 'caregiver_share', $3, $4) returning id`,
    [session.clinicId, session.patientId, caregiver!.id, session.now],
  );
  const link = await caregiverLink(tx, session, caregiver!.id, input.linkDays);
  await audit(tx, session, 'consent.grant', { patientId: session.patientId }, { purpose: 'caregiver_share', canAct: input.canAct, scheduleAccess: input.scheduleAccess, ...(input.phone ? { phone: true } : {}), ...(input.linkDays ? { linkDays: input.linkDays } : {}) });
  return { consentId: consent!.id, purpose: 'caregiver_share', granted: true, caregiver: link };
}

async function caregiverLink(tx: pg.PoolClient, session: HomeSession, id: string, linkDays?: LinkDays): Promise<NonNullable<ConsentResult['caregiver']>> {
  const token = await createSession(tx, { clinicId: session.clinicId, role: 'caregiver', patientId: session.patientId, caregiverId: id, ...(linkDays ? { linkDays } : {}) });
  const row = await one<{ expires_at: Date }>(
    tx,
    `select least(b.expires_at, coalesce(s.expires_at, b.expires_at)) as expires_at
     from sessions s join clinics c on c.id = s.clinic_id join sandboxes b on b.id = c.sandbox_id where s.token_hash = $1`,
    [hashToken(token)],
  );
  return { id, token, link: `/p#t=${token}`, expiresAt: row!.expires_at.toISOString() };
}

/** Locks one caregiver this patient still shares with. */
async function lockCaregiver(tx: pg.PoolClient, session: HomeSession, id: string) {
  const row = await one<{ id: string }>(
    tx, 'select id from caregivers where id = $1 and patient_id = $2 and clinic_id = $3 and revoked_at is null for update',
    [id, session.patientId, session.clinicId],
  );
  if (!row) throw notFound('This person');
}

/** Rights are read again on every request, so a change here applies to a link that is already open. */
export async function changeCaregiver(
  tx: pg.PoolClient, session: HomeSession, id: string, rights: { canAct?: boolean | undefined; scheduleAccess?: boolean | undefined; phone?: string | null | undefined },
): Promise<Caregiver> {
  await lockCaregiver(tx, session, id);
  await one(
    tx,
    `update caregivers set can_act = coalesce($2, can_act), schedule_access = coalesce($3, schedule_access),
            phone = case when $4 then $5 else phone end, phone_agreed_at = case when $4 then $6::timestamptz else phone_agreed_at end
     where id = $1`,
    [id, rights.canAct ?? null, rights.scheduleAccess ?? null, rights.phone !== undefined, rights.phone ?? null, rights.phone ? session.now : null],
  );
  const { phone, ...switches } = rights;
  await audit(tx, session, 'consent.change', { patientId: session.patientId }, { purpose: 'caregiver_share', ...switches, ...(phone !== undefined ? { phone: phone !== null } : {}) });
  return (await patientCaregivers(tx, session.clinicId, session.patientId)).find((c) => c.id === id)!;
}

/** A new link for the same person. Every earlier link of theirs stops at once. */
export async function renewCaregiverLink(tx: pg.PoolClient, session: HomeSession, id: string, linkDays?: LinkDays): Promise<NonNullable<ConsentResult['caregiver']>> {
  await lockCaregiver(tx, session, id);
  await one(tx, 'update sessions set revoked_at = now() where caregiver_id = $1 and clinic_id = $2 and revoked_at is null', [id, session.clinicId]);
  const link = await caregiverLink(tx, session, id, linkDays);
  await audit(tx, session, 'consent.new_link', { patientId: session.patientId }, { purpose: 'caregiver_share', ...(linkDays ? { linkDays } : {}) });
  return link;
}

/** Ends access at once: consent, caregiver and every session, in one transaction. */
export async function revokeCaregivers(tx: pg.PoolClient, session: HomeSession, caregiverId: string | undefined): Promise<ConsentResult> {
  const revoked = await many<{ id: string }>(
    tx,
    `update caregivers set revoked_at = $4, phone = null, phone_agreed_at = null
     where patient_id = $1 and clinic_id = $2 and revoked_at is null and ($3::uuid is null or id = $3) returning id`,
    [session.patientId, session.clinicId, caregiverId ?? null, session.now],
  );
  if (revoked.length === 0) throw notFound('This person');
  const ids = revoked.map((r) => r.id);
  await one(tx, 'update sessions set revoked_at = now() where caregiver_id = any($1) and revoked_at is null', [ids]);
  const consent = await one<{ id: string }>(
    tx, 'update consents set revoked_at = $2 where caregiver_id = any($1) and revoked_at is null returning id', [ids, session.now],
  );
  await audit(tx, session, 'consent.revoke', { patientId: session.patientId }, { purpose: 'caregiver_share', people: ids.length });
  return { consentId: consent!.id, purpose: 'caregiver_share', granted: false };
}

/** What staff copy into WhatsApp or read out. Built from templates only. */
export async function messageDraft(db: Db, session: StaffSession, taskId: string, lang: Lang | undefined): Promise<string> {
  const task = await one<TaskRow & { name: string; language: Lang }>(
    db,
    `select t.*, p.name, p.language from tasks t join patients p on p.id = t.patient_id
     where t.id = $1 and t.clinic_id = $2 and t.approved_at is not null`,
    [taskId, session.clinicId],
  );
  if (!task) throw notFound('This task');
  const l = lang ?? task.language;
  const template = TEMPLATES[task.template_key];
  const title = task.template_key === 'custom' ? task.custom_title! : template.title[l];
  const due = dueText(task.due_on, session.today, l);
  const prepare = template.prepare[0]?.[l] ?? '';
  const lines: Localized = {
    en: `Namaste ${task.name}. This is ${session.clinicName}.\nYour doctor asked for: ${title}.\n${due}${/[.]$/.test(due) ? '' : '.'}\n${prepare}\nDo you need any help with this? Reply here or call ${session.clinicPhone}.`,
    hi: `नमस्ते ${task.name} जी। ${session.clinicName} से।\nडॉक्टर ने आपके लिए कहा है: ${title}।\n${due}${/[।]$/.test(due) ? '' : '।'}\n${prepare}\nक्या इसमें कोई मदद चाहिए? यहीं जवाब दें या ${session.clinicPhone} पर फ़ोन करें।`,
    kn: `ನಮಸ್ಕಾರ ${task.name} ಅವರೇ. ${session.clinicName} ನಿಂದ.\nಡಾಕ್ಟರ್ ನಿಮಗೆ ಹೇಳಿರುವುದು: ${title}.\n${due}${/[.]$/.test(due) ? '' : '.'}\n${prepare}\nಇದಕ್ಕೆ ಸಹಾಯ ಬೇಕೇ? ಇಲ್ಲಿಯೇ ಉತ್ತರಿಸಿ ಅಥವಾ ${session.clinicPhone} ಗೆ ಫೋನ್ ಮಾಡಿ.`,
  };
  return lines[l].replace(/\n\n+/g, '\n');
}
