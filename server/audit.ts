import type { Session } from './context.ts';
import { one, type Db } from './db.ts';

export type AuditDetail = Record<string, string | number | boolean | null>;

/** Writes one line of history. `detail` holds codes and counts, never free text. */
export async function audit(
  db: Db,
  who: Pick<Session, 'clinicId' | 'role' | 'name' | 'now'>,
  action: string,
  target: { patientId?: string | null; taskId?: string | null } = {},
  detail: AuditDetail = {},
): Promise<void> {
  await one(
    db,
    `insert into audit_log (clinic_id, patient_id, task_id, actor_role, actor_name, action, detail, at)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [who.clinicId, target.patientId ?? null, target.taskId ?? null, who.role, who.name, action, JSON.stringify(detail), who.now],
  );
}
