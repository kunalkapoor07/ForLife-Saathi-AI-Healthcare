import type pg from 'pg';
import type {
  ApproveResult, DraftResult, DraftWarning, IsoDate, ManualTaskInput, PlanEngine, Suggestion, SuggestionFlag, TaskKind,
  TemplateKey, Unmatched,
} from '../../shared/types.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import type { ExtractedTask } from '../ai/extract.ts';
import { audit } from '../audit.ts';
import { renewPatientLink } from '../auth.ts';
import type { StaffSession } from '../context.ts';
import { many, one, type Db } from '../db.ts';
import { daysBetween } from '../domain/dates.ts';
import { AppError, notFound } from '../errors.ts';
import { assertRoom } from '../rateLimit.ts';
import { staffTitle, type TaskRow } from './tasks.ts';

interface NewTask {
  templateKey: TemplateKey;
  kind: TaskKind;
  customTitle: string | null;
  dueOn: IsoDate | null;
  dueInDays: number | null;
  doctorNote: string | null;
  quote: string | null;
  start: number | null;
  end: number | null;
  confidence: number | null;
  flags: SuggestionFlag[];
}

export async function assertPatient(db: Db, session: StaffSession, patientId: string): Promise<void> {
  if (!(await one(db, 'select 1 from patients where id = $1 and clinic_id = $2 and not archived', [patientId, session.clinicId]))) {
    throw notFound('This patient');
  }
}

/** Saves a draft plan. Nothing here is visible to the patient. */
export async function saveDraft(
  tx: pg.PoolClient,
  session: StaffSession,
  patientId: string,
  input: { noteText: string; engine: PlanEngine; tasks: ExtractedTask[]; unmatched: Unmatched[]; warnings: DraftWarning[] },
): Promise<DraftResult> {
  await assertPatient(tx, session, patientId);
  await assertRoom(tx, 'plans', session, patientId);
  const plan = await one<{ id: string }>(
    tx,
    `insert into plans (clinic_id, patient_id, engine, note_text, created_by, created_at) values ($1, $2, $3, $4, $5, $6) returning id`,
    [session.clinicId, patientId, input.engine, input.noteText, session.staffId, session.now],
  );
  const open = await many<{ template_key: string }>(
    tx,
    `select distinct template_key from tasks
     where patient_id = $1 and clinic_id = $2 and template_key <> 'custom'
       and state not in ('suggested', 'confirmed', 'cancelled', 'declined')`,
    [patientId, session.clinicId],
  );
  const warnings = [...input.warnings];
  if (input.tasks.some((t) => open.some((o) => o.template_key === t.templateKey))) warnings.push('duplicate_of_open_task');

  const suggestions: Suggestion[] = [];
  for (const task of input.tasks) {
    suggestions.push(
      await insertTask(tx, session, plan!.id, patientId, {
        templateKey: task.templateKey, kind: task.kind, customTitle: task.customTitle ?? null,
        dueOn: task.dueOn, dueInDays: task.dueInDays, doctorNote: null,
        quote: task.quote, start: task.start, end: task.end, confidence: task.confidence, flags: task.flags,
      }),
    );
  }
  await audit(tx, session, 'plan.draft', { patientId }, { engine: input.engine, suggested: suggestions.length, unmatched: input.unmatched.length });
  return { planId: plan!.id, engine: input.engine, noteText: input.noteText, suggestions, unmatched: input.unmatched, warnings };
}

async function insertTask(tx: Db, session: StaffSession, planId: string, patientId: string, task: NewTask): Promise<Suggestion> {
  const row = await one<TaskRow>(
    tx,
    `insert into tasks (clinic_id, patient_id, plan_id, template_key, kind, custom_title, due_on, doctor_note,
                        source_quote, source_start, source_end, confidence, flags, created_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14) returning *`,
    [
      session.clinicId, patientId, planId, task.templateKey, task.kind, task.customTitle, task.dueOn, task.doctorNote,
      task.quote, task.start, task.end, task.confidence, JSON.stringify(task.flags), session.now,
    ],
  );
  return {
    taskId: row!.id,
    templateKey: task.templateKey,
    kind: task.kind,
    title: staffTitle(row!),
    dueInDays: task.dueInDays,
    dueOn: task.dueOn,
    sourceQuote: task.quote ?? '',
    sourceStart: task.start ?? 0,
    sourceEnd: task.end ?? 0,
    confidence: task.confidence ?? 1,
    flags: task.flags,
  };
}

async function lockDraft(tx: Db, session: StaffSession, planId: string): Promise<{ patient_id: string }> {
  const plan = await one<{ patient_id: string; status: string }>(
    tx, 'select patient_id, status from plans where id = $1 and clinic_id = $2 for update', [planId, session.clinicId],
  );
  if (!plan) throw notFound('This plan');
  if (plan.status !== 'draft') throw new AppError('conflict', `This plan is already ${plan.status}.`);
  return plan;
}

/** Adds one task by hand. Works with the drafter switched off. */
export async function addManualTask(tx: pg.PoolClient, session: StaffSession, planId: string, input: ManualTaskInput): Promise<Suggestion> {
  const plan = await lockDraft(tx, session, planId);
  if (input.templateKey === 'custom' && !input.title) throw new AppError('bad_request', 'title: a custom task needs a title.');
  const suggestion = await insertTask(tx, session, planId, plan.patient_id, {
    templateKey: input.templateKey,
    kind: TEMPLATES[input.templateKey].kind,
    customTitle: input.title || null,
    dueOn: input.dueOn ?? null,
    dueInDays: input.dueOn ? daysBetween(session.today, input.dueOn) : null,
    doctorNote: input.doctorNote || null,
    quote: null, start: null, end: null, confidence: null, flags: [],
  });
  await audit(tx, session, 'plan.add_task', { patientId: plan.patient_id, taskId: suggestion.taskId }, { template: input.templateKey });
  return suggestion;
}

export async function discardDraft(tx: pg.PoolClient, session: StaffSession, planId: string): Promise<void> {
  const plan = await lockDraft(tx, session, planId);
  await one(tx, `update plans set status = 'discarded' where id = $1`, [planId]);
  await one(tx, `update tasks set state = 'cancelled', removed_at = $2, updated_at = $2 where plan_id = $1 and state = 'suggested'`, [planId, session.now]);
  await audit(tx, session, 'plan.discard', { patientId: plan.patient_id });
}

/**
 * The doctor's approval. Every suggestion needs a yes or a no, so nothing
 * reaches the patient, or gets lost, by accident.
 */
export async function approvePlan(
  tx: pg.PoolClient, session: StaffSession, planId: string, input: { taskIds: string[]; removedTaskIds: string[] },
): Promise<ApproveResult> {
  const plan = await lockDraft(tx, session, planId);
  const suggested = await many<{ id: string }>(tx, `select id from tasks where plan_id = $1 and clinic_id = $2 and state = 'suggested' for update`, [planId, session.clinicId]);
  const keep = new Set(input.taskIds);
  const remove = new Set(input.removedTaskIds);
  const ids = new Set(suggested.map((t) => t.id));

  if ([...keep, ...remove].some((id) => !ids.has(id))) throw new AppError('bad_request', 'Some tasks are not part of this draft.');
  if ([...keep].some((id) => remove.has(id))) throw new AppError('bad_request', 'A task cannot be both approved and removed.');
  if (suggested.some((t) => !keep.has(t.id) && !remove.has(t.id))) {
    throw new AppError('bad_request', 'Please approve or remove every suggested task.');
  }
  if (keep.size === 0) throw new AppError('bad_request', 'Approve at least one task, or discard the draft.');

  await one(tx, `update tasks set state = 'approved', approved_at = $2, updated_at = $2 where id = any($1)`, [[...keep], session.now]);
  await one(tx, `update tasks set state = 'cancelled', removed_at = $2, updated_at = $2 where id = any($1)`, [[...remove], session.now]);
  await one(
    tx,
    `insert into task_events (clinic_id, task_id, from_state, to_state, actor_role, actor_id, at)
     select $1, id, 'suggested', state, 'doctor', $2, $3 from tasks where id = any($4)`,
    [session.clinicId, session.staffId, session.now, [...ids]],
  );
  await one(tx, `update plans set status = 'approved', approved_by = $2, approved_at = $3 where id = $1`, [planId, session.staffId, session.now]);
  await audit(tx, session, 'plan.approve', { patientId: plan.patient_id }, { approved: keep.size, removed: remove.size });
  const links = await renewPatientLink(tx, session.clinicId, plan.patient_id);
  return { planId, approved: keep.size, removed: remove.size, ...links };
}
