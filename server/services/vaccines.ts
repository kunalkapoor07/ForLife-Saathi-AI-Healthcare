import type pg from 'pg';
import type {
  IsoDate, PatientVaccines, TaskState, VaccineDecision, VaccineDose, VaccineItem, VaccineKey, VaccineListRow, VaccineReason,
} from '../../shared/types.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import { audit } from '../audit.ts';
import type { StaffSession } from '../context.ts';
import { many, one, type Db } from '../db.ts';
import { addMonths, toIsoDate } from '../domain/dates.ts';
import { vaccineItem, VACCINES } from '../domain/vaccines.ts';
import { AppError, notFound } from '../errors.ts';
import { addManualTask, saveDraft } from './plans.ts';

/** How long a vaccine stays off the list. Months, or null for good. */
const AWAY_MONTHS: Record<Exclude<VaccineReason, 'already_given'>, number | null> = {
  complete: null, not_suitable: null, patient_declined: 12, later: 3,
};
/** Everything between draft and finished. A "no" from the patient is still being handled. */
const ON_PLAN = `state not in ('confirmed', 'cancelled')`;

const titleOf = (vaccine: VaccineKey) => TEMPLATES[vaccine].title.en;

interface TaskFact { patient_id: string; template_key: VaccineKey; state: TaskState; plan_id: string; confirmed_at: Date | null }
interface DecisionRow {
  id: string; patient_id: string; vaccine: VaccineKey; reason: VaccineReason; given_on: IsoDate | null; until_on: IsoDate | null;
  note: string | null; staff_name: string; created_at: Date;
}

async function facts(db: Db, session: StaffSession, patientId: string | null) {
  const scope = [session.clinicId, patientId];
  const [tasks, decisions] = await Promise.all([
    many<TaskFact>(
      db,
      `select patient_id, template_key, state, plan_id, confirmed_at from tasks
       where clinic_id = $1 and ($2::uuid is null or patient_id = $2) and template_key = any($3) and state <> 'cancelled'
       order by created_at desc, id`,
      [...scope, VACCINES],
    ),
    many<DecisionRow>(
      db,
      `select d.*, s.name as staff_name from vaccine_decisions d join staff s on s.id = d.staff_id
       where d.clinic_id = $1 and ($2::uuid is null or d.patient_id = $2) and d.undone_at is null
       order by d.created_at desc, d.id`,
      scope,
    ),
  ]);
  return { tasks, decisions };
}

function itemsFor(patient: { id: string; age: number }, today: IsoDate, all: Awaited<ReturnType<typeof facts>>): VaccineItem[] {
  return VACCINES.flatMap((vaccine) => {
    const tasks = all.tasks.filter((t) => t.patient_id === patient.id && t.template_key === vaccine);
    if (tasks.some((t) => t.state !== 'confirmed')) return [];
    const decisions = all.decisions.filter((d) => d.patient_id === patient.id && d.vaccine === vaccine);
    if (decisions.some((d) => d.reason !== 'already_given' && (d.until_on === null || d.until_on > today))) return [];
    const given: VaccineDose[] = [
      ...tasks.map((t): VaccineDose => ({ on: toIsoDate(t.confirmed_at!), from: 'task' })),
      ...decisions.filter((d) => d.given_on).map((d): VaccineDose => ({ on: d.given_on!, from: 'recorded' })),
    ];
    const item = vaccineItem(vaccine, patient.age, given, today);
    return item ? [{ ...item, title: titleOf(vaccine) }] : [];
  });
}

async function patientRow(db: Db, session: StaffSession, patientId: string, lock = false): Promise<{ id: string; age: number }> {
  const row = await one<{ id: string; age: number }>(
    db, `select id, age from patients where id = $1 and clinic_id = $2 and not archived${lock ? ' for update' : ''}`, [patientId, session.clinicId],
  );
  if (!row) throw notFound('This patient');
  return row;
}

export async function patientVaccines(db: Db, session: StaffSession, patientId: string): Promise<PatientVaccines> {
  const patient = await patientRow(db, session, patientId);
  const all = await facts(db, session, patientId);
  return {
    items: itemsFor(patient, session.today, all),
    onPlan: all.tasks.filter((t) => t.state !== 'confirmed').map((t) => ({
      vaccine: t.template_key, title: titleOf(t.template_key), planId: t.plan_id, draft: t.state === 'suggested',
    })),
    decisions: all.decisions
      .filter((d) => d.reason === 'already_given' || d.until_on === null || d.until_on > session.today)
      .map((d): VaccineDecision => ({
        id: d.id, vaccine: d.vaccine, title: titleOf(d.vaccine), reason: d.reason, givenOn: d.given_on, until: d.until_on,
        note: d.note, by: d.staff_name, at: d.created_at.toISOString(),
      })),
  };
}

/** Everyone with something to discuss. A started course and a visit coming up go first, since those are the ones that slip. */
export async function vaccineList(db: Db, session: StaffSession): Promise<VaccineListRow[]> {
  const [patients, all] = await Promise.all([
    many<{ id: string; name: string; age: number; next_visit: IsoDate | null }>(
      db,
      `select p.id, p.name, p.age,
              (select min(a.day) from appointments a where a.patient_id = p.id and a.clinic_id = p.clinic_id and a.status = 'booked' and a.day >= $2) as next_visit
       from patients p where p.clinic_id = $1 and not p.archived order by p.name, p.id`,
      [session.clinicId, session.today],
    ),
    facts(db, session, null),
  ]);
  const started = (row: VaccineListRow) => row.items.some((i) => i.last !== null);
  return patients
    .map((p): VaccineListRow => ({ patientId: p.id, patientName: p.name, age: p.age, nextVisitOn: p.next_visit, items: itemsFor(p, session.today, all) }))
    .filter((row) => row.items.length > 0)
    .sort((a, b) => Number(started(b)) - Number(started(a)) || (a.nextVisitOn ?? '9999').localeCompare(b.nextVisitOn ?? '9999'));
}

/** Puts the vaccine on the open draft, or on a new one. The patient sees it only after the plan is approved. */
export async function planVaccine(tx: pg.PoolClient, session: StaffSession, patientId: string, vaccine: VaccineKey): Promise<{ planId: string }> {
  const patient = await patientRow(tx, session, patientId, true);
  if (await one(tx, `select 1 from tasks where patient_id = $1 and clinic_id = $2 and template_key = $3 and ${ON_PLAN}`, [patientId, session.clinicId, vaccine])) {
    throw new AppError('conflict', 'This vaccine is already on a plan for this patient.');
  }
  const item = itemsFor(patient, session.today, await facts(tx, session, patientId)).find((i) => i.vaccine === vaccine);
  const draft = await one<{ id: string }>(
    tx, `select id from plans where patient_id = $1 and clinic_id = $2 and status = 'draft' order by created_at desc, id limit 1`, [patientId, session.clinicId],
  );
  const planId = draft?.id ?? (await saveDraft(tx, session, patientId, { noteText: '', engine: 'manual', tasks: [], unmatched: [], warnings: [] })).planId;
  // A later dose keeps its date. Anything already due gets its date from the doctor.
  await addManualTask(tx, session, planId, { templateKey: vaccine, dueOn: item?.status === 'coming_up' ? item.dueOn : null });
  return { planId };
}

export async function decideVaccine(
  tx: pg.PoolClient, session: StaffSession, patientId: string, vaccine: VaccineKey, input: { reason: VaccineReason; givenOn?: IsoDate; note?: string },
): Promise<void> {
  await patientRow(tx, session, patientId, true);
  const { reason, givenOn } = input;
  if (reason === 'already_given') {
    if (!givenOn) throw new AppError('bad_request', 'givenOn: add the date of the dose.');
    if (givenOn > session.today) throw new AppError('bad_request', 'givenOn: the date cannot be in the future.');
  } else if (givenOn) {
    throw new AppError('bad_request', 'givenOn: only a dose that was given has a date.');
  }
  if (reason === 'complete' && vaccine === 'flu_vaccine') {
    throw new AppError('bad_request', 'reason: the flu vaccine repeats every year, so it is never complete.');
  }
  const months = reason === 'already_given' ? null : AWAY_MONTHS[reason];
  await one(
    tx,
    `insert into vaccine_decisions (clinic_id, patient_id, vaccine, reason, given_on, until_on, note, staff_id, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      session.clinicId, patientId, vaccine, reason, givenOn ?? null, months === null ? null : addMonths(session.today, months),
      input.note || null, session.staffId, session.now,
    ],
  );
  await audit(tx, session, 'vaccine.decide', { patientId }, { vaccine, reason, ...(givenOn ? { givenOn } : {}) });
}

export async function undoVaccineDecision(tx: pg.PoolClient, session: StaffSession, decisionId: string): Promise<void> {
  const row = await one<{ patient_id: string; vaccine: string; reason: string }>(
    tx,
    `update vaccine_decisions set undone_at = $3 where id = $1 and clinic_id = $2 and undone_at is null returning patient_id, vaccine, reason`,
    [decisionId, session.clinicId, session.now],
  );
  if (!row) throw notFound('This decision');
  await audit(tx, session, 'vaccine.undo', { patientId: row.patient_id }, { vaccine: row.vaccine, reason: row.reason });
}
