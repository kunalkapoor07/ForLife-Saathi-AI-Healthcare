import type { StaffName } from '../../shared/types.ts';
import { many, type Db } from '../db.ts';

/** For a query on `staff s`: their account still works. Demo staff have no account. */
export const WORKING_STAFF = `not exists (select 1 from accounts a where a.staff_id = s.id and a.disabled_at is not null)`;

/** Who can be named as an owner: staff of this clinic whose account still works. */
export const staffNames = (db: Db, clinicId: string): Promise<StaffName[]> =>
  many<StaffName>(db, `select s.id, s.name, s.role from staff s where s.clinic_id = $1 and ${WORKING_STAFF} order by s.name, s.id`, [clinicId]);
