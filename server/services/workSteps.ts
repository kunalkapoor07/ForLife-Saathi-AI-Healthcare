import type { IsoDate, StaffName, StaffRole, WorkOwner } from '../../shared/types.ts';
import { audit } from '../audit.ts';
import type { StaffSession } from '../context.ts';
import { many, one, type Db } from '../db.ts';
import { AppError, notFound } from '../errors.ts';

export const WORKING_STAFF = `not exists (select 1 from accounts a where a.staff_id = s.id and a.disabled_at is not null)`;

/** Who can be named as an owner: staff of this clinic whose account still works. */
export const staffNames = (db: Db, clinicId: string): Promise<StaffName[]> =>
  many<StaffName>(db, `select s.id, s.name, s.role from staff s where s.clinic_id = $1 and ${WORKING_STAFF} order by s.name, s.id`, [clinicId]);

/** The latest owner and date of every item. Someone who left the clinic no longer owns anything. */
export async function currentSteps(db: Db, clinicId: string): Promise<Map<string, WorkOwner>> {
  const rows = await many<{ item_key: string; id: string; name: string; role: StaffRole; next_on: IsoDate; working: boolean }>(
    db,
    `select distinct on (w.item_key) w.item_key, s.id, s.name, s.role, w.next_on, ${WORKING_STAFF} as working
     from work_steps w join staff s on s.id = w.owner_id where w.clinic_id = $1 order by w.item_key, w.id desc`,
    [clinicId],
  );
  return new Map(rows.filter((r) => r.working).map((r) => [r.item_key, { id: r.id, name: r.name, role: r.role, nextOn: r.next_on }]));
}

/** Only open work can be given to someone. */
const OPEN_ITEM: Record<string, string> = {
  task: `select patient_id from tasks where id = $1 and clinic_id = $2 and state not in ('suggested', 'confirmed', 'cancelled') for update`,
  message: `select patient_id from messages where id = $1 and clinic_id = $2 and handoff and resolved_at is null`,
  plan: `select patient_id from plans where id = $1 and clinic_id = $2 and status = 'draft'`,
  callback: `select patient_id from callback_requests where id = $1 and clinic_id = $2 and resolved_at is null`,
  visit: `select patient_id from appointments where id = $1 and clinic_id = $2 and status = 'no_show' and missed_at is not null and missed_closed_at is null`,
};

export async function setStep(tx: Db, session: StaffSession, input: { key: string; ownerId: string; nextOn: IsoDate }): Promise<void> {
  const [type, id] = input.key.split(':') as [string, string];
  const item = await one<{ patient_id: string }>(tx, OPEN_ITEM[type]!, [id, session.clinicId]);
  if (!item) throw notFound('This work item');
  if (input.nextOn < session.today) throw new AppError('bad_request', 'nextOn: choose today or a later date.');
  const owner = (await staffNames(tx, session.clinicId)).find((s) => s.id === input.ownerId);
  if (!owner) throw notFound('This person');
  await one(
    tx,
    'insert into work_steps (clinic_id, patient_id, item_key, owner_id, next_on, set_by, at) values ($1, $2, $3, $4, $5, $6, $7)',
    [session.clinicId, item.patient_id, input.key, owner.id, input.nextOn, session.staffId, session.now],
  );
  if (type === 'task') await one(tx, 'update tasks set assignee = $3 where id = $1 and clinic_id = $2', [id, session.clinicId, owner.role]);
  await audit(tx, session, 'work.step', { patientId: item.patient_id, taskId: type === 'task' ? id : null }, { owner: owner.name, nextOn: input.nextOn });
}
