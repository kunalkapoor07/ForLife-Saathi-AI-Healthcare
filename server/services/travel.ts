import type pg from 'pg';
import type { IsoDate, TravelHelp, TravelHow } from '../../shared/types.ts';
import { audit } from '../audit.ts';
import type { StaffSession } from '../context.ts';
import { one } from '../db.ts';
import { canMove } from '../domain/stateMachine.ts';
import { AppError } from '../errors.ts';
import { lockTask, moveTask, position } from './tasks.ts';
import { setStep } from './workSteps.ts';

export type TravelInput = { ownerId: string; nextOn: IsoDate } & (
  | { status: 'arranging' }
  | { status: 'arranged'; how: TravelHow; on: IsoDate }
);

/** Someone takes on the travel, or says how the patient will get there. */
export async function saveTravel(tx: pg.PoolClient, session: StaffSession, taskId: string, input: TravelInput): Promise<TravelHelp> {
  const task = await lockTask(tx, session, taskId);
  if (!['approved', 'understood', 'arranged', 'needs_help'].includes(task.state)) {
    throw new AppError('conflict', 'This task is not open, so there is no travel to arrange.');
  }
  const arranged = input.status === 'arranged' ? input : null;
  if (arranged && arranged.on < session.today) throw new AppError('bad_request', 'on: choose today or a later date.');
  await setStep(tx, session, { key: `task:${taskId}`, ownerId: input.ownerId, nextOn: arranged?.on ?? input.nextOn });
  // "Arranged" answers the patient's request, so the task moves with it.
  if (arranged && canMove(position(task), 'arranged', session.role)) await moveTask(tx, session, task, 'arranged');
  await one(
    tx,
    `insert into travel_help (task_id, clinic_id, patient_id, status, how, travel_on, updated_at) values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (task_id) do update set status = excluded.status, how = excluded.how, travel_on = excluded.travel_on, updated_at = excluded.updated_at`,
    [taskId, session.clinicId, task.patient_id, input.status, arranged?.how ?? null, arranged?.on ?? null, session.now],
  );
  await audit(tx, session, 'task.travel', { patientId: task.patient_id, taskId }, { status: input.status, ...(arranged ? { how: arranged.how, on: arranged.on } : {}) });
  return { status: input.status, how: arranged?.how ?? null, on: arranged?.on ?? null };
}
