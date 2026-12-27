import type pg from 'pg';
import type {
  CancelledTask, ClinicTask, Contact, ContactChannel, ContactOutcome, HelpReason, IsoDate, PatientMove, StaffRole, SuggestionFlag,
  TaskKind, TaskState, TeachBack, TemplateKey, TravelHelp,
} from '../../shared/types.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import { audit } from '../audit.ts';
import type { HomeSession, Session, StaffSession } from '../context.ts';
import { many, one, type Db } from '../db.ts';
import { canMove, noteRequired, OPEN_STATES, phoneOptions, staffOptions, UNDOABLE } from '../domain/stateMachine.ts';
import { AppError, notFound } from '../errors.ts';
import { closeCallback } from './callbacks.ts';

export interface TaskRow {
  id: string;
  clinic_id: string;
  patient_id: string;
  plan_id: string;
  template_key: TemplateKey;
  kind: TaskKind;
  custom_title: string | null;
  state: TaskState;
  previous_state: TaskState | null;
  due_on: IsoDate | null;
  assignee: StaffRole;
  doctor_note: string | null;
  source_quote: string | null;
  source_start: number | null;
  source_end: number | null;
  confidence: number | null;
  flags: SuggestionFlag[];
  edited: boolean;
  help_reason: HelpReason | null;
  help_note: string | null;
  help_since: Date | null;
  approved_at: Date | null;
  understood_at: Date | null;
  confirmed_at: Date | null;
  done_elsewhere: boolean;
  teach_back: TeachBack | null;
  teach_back_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export const position = (t: Pick<TaskRow, 'state' | 'kind' | 'previous_state'>) =>
  ({ state: t.state, kind: t.kind, previousState: t.previous_state });

/** The title clinic staff see: the doctor's words if there are any, else the English template. */
export const staffTitle = (t: Pick<TaskRow, 'custom_title' | 'template_key'>): string =>
  t.custom_title ?? TEMPLATES[t.template_key].title.en;

/** Loads and locks one task of this clinic. A patient or caregiver can only reach their own. */
export async function lockTask(tx: Db, session: Session, taskId: string): Promise<TaskRow> {
  const own = 'patientId' in session ? session.patientId : null;
  const task = await one<TaskRow>(
    tx,
    `select * from tasks
     where id = $1 and clinic_id = $2 and ($3::uuid is null or (patient_id = $3 and state <> 'suggested' and approved_at is not null))
     for update`,
    [taskId, session.clinicId, own],
  );
  if (!task) throw notFound('This task');
  return task;
}

export interface MoveOptions {
  note?: string | undefined;
  helpReason?: HelpReason | undefined;
  /** Staff recorded what the patient said; the patient's own rules apply. */
  forPatient?: 'phone' | 'in_person';
  /** Defaults to "task.transition". */
  action?: string;
  /** Skip the rules: only for undo, which checks its own. */
  isUndo?: true;
}

const actorId = (s: Session): string => ('staffId' in s ? s.staffId : (s.caregiver?.id ?? s.patientId));

/**
 * The only place where a task changes state. Checks the rules, updates the
 * row, and writes the event (for metrics) and the audit line together.
 */
export async function moveTask(tx: pg.PoolClient, session: Session, task: TaskRow, to: TaskState, options: MoveOptions = {}): Promise<void> {
  const role = options.forPatient ? 'patient' : session.role;
  if (!options.isUndo) {
    if (!canMove(position(task), to, role)) {
      throw new AppError('invalid_transition', `This task is "${task.state}" now and cannot be changed to "${to}" by you.`);
    }
    if (noteRequired(position(task), to, role) && !options.note) {
      throw new AppError('bad_request', 'note: please write how you know this was done.');
    }
  }
  const help = to === 'needs_help';
  await one(
    tx,
    `update tasks set
       state = $3::text,
       previous_state = case when $4 then state end,
       help_reason = case when $4 then $5 end,
       help_note = case when $4 then $6 end,
       help_since = case when $4 then $7::timestamptz end,
       understood_at = case when $3 = 'understood' then coalesce(understood_at, $7) else understood_at end,
       confirmed_at = case when $3 = 'confirmed' then $7::timestamptz end,
       done_elsewhere = case when $3 = 'done_elsewhere' then true
                             when $3 in ('report_received', 'reviewed', 'confirmed') then done_elsewhere
                             else false end,
       updated_at = $7
     where id = $1 and clinic_id = $2`,
    [task.id, session.clinicId, to, help, help ? (options.helpReason ?? 'other') : null, help ? (options.note ?? null) : null, session.now],
  );
  await one(
    tx,
    `insert into task_events (clinic_id, task_id, from_state, to_state, actor_role, actor_id, via, reason, at, note)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      session.clinicId, task.id, task.state, to, session.role, actorId(session), options.forPatient ?? 'self',
      help ? (options.helpReason ?? 'other') : null, session.now, to === 'cancelled' ? (options.note ?? null) : null,
    ],
  );
  // A new request for travel starts afresh.
  if (help) await one(tx, 'delete from travel_help where task_id = $1 and clinic_id = $2', [task.id, session.clinicId]);
  await audit(tx, session, options.action ?? 'task.transition', { patientId: task.patient_id, taskId: task.id }, {
    from: task.state,
    to,
    ...(help ? { reason: options.helpReason ?? 'other' } : {}),
    ...(options.forPatient ? { via: options.forPatient === 'phone' ? 'reported_by_phone' : 'reported_in_person' } : {}),
    ...(options.isUndo ? { undo: true } : {}),
    ...(options.note ? { hasNote: true } : {}),
  });
}

interface LastStep {
  task_id: string;
  from_state: TaskState;
}

/**
 * Tasks whose latest change was made by this person and that the clinic has
 * not touched since. These are the ones they may undo.
 */
export async function undoable(db: Db, session: HomeSession, taskIds: string[]): Promise<Map<string, TaskState>> {
  const rows = await many<LastStep>(
    db,
    `select e.task_id, e.from_state
     from (select distinct on (task_id) * from task_events where task_id = any($1) and clinic_id = $2 order by task_id, id desc) e
     where e.actor_id = $3 and e.to_state = any($4)
       and not exists (select 1 from contacts c where c.task_id = e.task_id and c.at >= e.at)`,
    [taskIds, session.clinicId, actorId(session), UNDOABLE],
  );
  return new Map(rows.map((r) => [r.task_id, r.from_state]));
}

/** A change sent by a patient or caregiver. */
export async function moveFromHome(
  tx: pg.PoolClient, session: HomeSession, taskId: string, to: PatientMove, options: Pick<MoveOptions, 'note' | 'helpReason'>,
): Promise<void> {
  if (session.caregiver && !session.caregiver.canAct) {
    throw new AppError('forbidden', 'You can see this plan but not change it. The patient can allow this.');
  }
  const task = await lockTask(tx, session, taskId);
  if (to !== 'undo') return moveTask(tx, session, task, to, options);
  const back = (await undoable(tx, session, [task.id])).get(task.id);
  if (!back) throw new AppError('invalid_transition', 'The clinic has already seen this. Please call the clinic to change it.');
  await moveTask(tx, session, task, back, { isUndo: true });
}

export async function addContact(
  tx: Db, session: StaffSession, task: TaskRow, input: { channel: ContactChannel; outcome: ContactOutcome; note?: string | undefined },
): Promise<void> {
  await one(
    tx,
    `insert into contacts (clinic_id, task_id, staff_id, channel, outcome, note, at) values ($1, $2, $3, $4, $5, $6, $7)`,
    [session.clinicId, task.id, session.staffId, input.channel, input.outcome, input.note ?? null, session.now],
  );
  // A message is not the call they asked for. Speaking to them is.
  if (input.channel !== 'whatsapp' && ['reached', 'arranged', 'done'].includes(input.outcome)) {
    await closeCallback(tx, session, { patientId: task.patient_id }, 'contact');
  }
  await audit(tx, session, 'task.contact', { patientId: task.patient_id, taskId: task.id }, { channel: input.channel, outcome: input.outcome });
}

/** The patient said the task back in their own words. This says how clear it was; it does not change the task. */
export async function saveTeachBack(tx: Db, session: StaffSession, taskId: string, result: TeachBack): Promise<void> {
  const task = await lockTask(tx, session, taskId);
  if (!(OPEN_STATES as readonly TaskState[]).includes(task.state)) throw new AppError('conflict', 'This task is not open.');
  await one(
    tx, 'update tasks set teach_back = $3, teach_back_at = $4, teach_back_by = $5, updated_at = $4 where id = $1 and clinic_id = $2',
    [taskId, session.clinicId, result, session.now, session.staffId],
  );
  await audit(tx, session, 'task.teach_back', { patientId: task.patient_id, taskId }, { result });
}

const UNSEEN_DAYS = 30;

/** Approved tasks a coordinator cancelled, until the doctor says they saw it. */
export async function unseenCancellations(db: Db, session: StaffSession): Promise<CancelledTask[]> {
  if (session.role !== 'doctor') return [];
  const rows = await many<Pick<TaskRow, 'custom_title' | 'template_key'> & { event_id: string; task_id: string; patient_id: string; patient_name: string; staff_name: string | null; note: string | null; at: Date }>(
    db,
    `select e.id::text as event_id, e.task_id, t.patient_id, t.custom_title, t.template_key, p.name as patient_name, s.name as staff_name, e.note, e.at
     from task_events e join tasks t on t.id = e.task_id join patients p on p.id = t.patient_id left join staff s on s.id = e.actor_id
     where e.clinic_id = $1 and e.to_state = 'cancelled' and e.actor_role = 'coordinator' and e.seen_at is null
       and t.state = 'cancelled' and t.approved_at is not null and not p.archived and e.at > $2::timestamptz - make_interval(days => ${UNSEEN_DAYS})
     order by e.id desc limit 20`,
    [session.clinicId, session.now],
  );
  return rows.map((r) => ({
    id: r.event_id, taskId: r.task_id, patientId: r.patient_id, patientName: r.patient_name, title: staffTitle(r),
    by: r.staff_name ?? 'A coordinator', note: r.note, at: r.at.toISOString(),
  }));
}

export async function markCancellationSeen(tx: Db, session: StaffSession, eventId: string): Promise<void> {
  const row = await one<{ task_id: string; patient_id: string }>(
    tx,
    `update task_events e set seen_at = $3 from tasks t
     where t.id = e.task_id and e.id = $1::bigint and e.clinic_id = $2 and e.to_state = 'cancelled' and e.seen_at is null
     returning e.task_id, t.patient_id`,
    [eventId, session.clinicId, session.now],
  );
  if (row) await audit(tx, session, 'task.cancel_seen', { patientId: row.patient_id, taskId: row.task_id }, {});
}

interface ContactJson extends Omit<Contact, 'at'> {
  at: string;
}

/** Newest first. Also used by the worklist. */
export const CONTACTS_SQL = `coalesce((
  select jsonb_agg(jsonb_build_object(
    'id', c.id, 'channel', c.channel, 'outcome', c.outcome, 'note', c.note, 'by', s.name, 'at', c.at) order by c.at desc, c.id)
  from contacts c join staff s on s.id = c.staff_id where c.task_id = t.id), '[]')`;

/** One task's travel help as JSON, for a query where the task is "t". */
export const TRAVEL_SQL = `(select jsonb_build_object('status', h.status, 'how', h.how, 'on', h.travel_on)
  from travel_help h where h.task_id = t.id)`;

const iso = (d: Date | null) => d?.toISOString() ?? null;

export async function clinicTasks(db: Db, session: StaffSession, where: { patientId?: string; taskId?: string; planId?: string }): Promise<ClinicTask[]> {
  const rows = await many<TaskRow & { contacts: ContactJson[]; travel: TravelHelp | null }>(
    db,
    `select t.*, ${CONTACTS_SQL} as contacts, ${TRAVEL_SQL} as travel
     from tasks t
     where t.clinic_id = $1 and t.removed_at is null
       and ($2::uuid is null or t.patient_id = $2)
       and ($3::uuid is null or t.id = $3)
       and ($4::uuid is null or t.plan_id = $4)
     order by t.due_on nulls last, t.created_at, t.source_start, t.id`,
    [session.clinicId, where.patientId ?? null, where.taskId ?? null, where.planId ?? null],
  );
  return rows.map((t) => ({
    id: t.id,
    planId: t.plan_id,
    patientId: t.patient_id,
    templateKey: t.template_key,
    kind: t.kind,
    title: staffTitle(t),
    state: t.state,
    dueOn: t.due_on,
    assignee: t.assignee,
    doctorNote: t.doctor_note,
    sourceQuote: t.source_quote,
    sourceStart: t.source_start,
    sourceEnd: t.source_end,
    confidence: t.confidence,
    flags: t.flags,
    edited: t.edited,
    helpReason: t.help_reason,
    helpNote: t.help_note,
    helpSince: iso(t.help_since),
    approvedAt: iso(t.approved_at),
    understoodAt: iso(t.understood_at),
    confirmedAt: iso(t.confirmed_at),
    doneElsewhere: t.done_elsewhere,
    updatedAt: t.updated_at.toISOString(),
    allowed: staffOptions(position(t), session.role),
    phoneAnswers: phoneOptions(position(t)),
    teachBack: t.teach_back && t.teach_back_at ? { result: t.teach_back, at: t.teach_back_at.toISOString() } : null,
    travel: t.travel,
    contacts: t.contacts.map((c) => ({ ...c, at: new Date(c.at).toISOString() })),
  }));
}

export async function clinicTask(db: Db, session: StaffSession, taskId: string): Promise<ClinicTask> {
  const [task] = await clinicTasks(db, session, { taskId });
  if (!task) throw notFound('This task');
  return task;
}
