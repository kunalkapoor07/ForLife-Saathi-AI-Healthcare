import type { CallbackReason } from '../../shared/types.ts';
import { audit } from '../audit.ts';
import type { StaffSession } from '../context.ts';
import { one, type Db } from '../db.ts';

/**
 * Each patient has at most one open callback. A request for help replaces the
 * reason of one that was only opened because a reminder was not answered.
 */
export async function openCallback(db: Db, clinicId: string, patientId: string, reason: CallbackReason, now: Date): Promise<void> {
  await db.query(
    `insert into callback_requests (clinic_id, patient_id, reason, created_at) values ($1, $2, $3, $4)
     on conflict (patient_id) where resolved_at is null do update set reason = excluded.reason
       where callback_requests.reason in ('no_answer', 'wrong_number') and excluded.reason in ('requested', 'change_visit', 'needs_help')`,
    [clinicId, patientId, reason, now],
  );
}

/** Speaking to the patient answers their open callback, wherever staff recorded it. */
export async function closeCallback(
  tx: Db, session: StaffSession, target: { patientId: string } | { callbackId: string }, via: 'contact' | 'message' | 'worklist',
): Promise<boolean> {
  const [column, id] = 'patientId' in target ? ['patient_id', target.patientId] : ['id', target.callbackId];
  const row = await one<{ patient_id: string }>(
    tx,
    `update callback_requests set resolved_at = $3 where ${column} = $1 and clinic_id = $2 and resolved_at is null returning patient_id`,
    [id, session.clinicId, session.now],
  );
  if (row) await audit(tx, session, 'callback.resolved', { patientId: row.patient_id }, { via });
  return Boolean(row);
}
