import type { IsoDate, Metrics } from '../../shared/types.ts';
import { many, one, type Db } from '../db.ts';

/** Sums across the clinic. Nothing in the result identifies a patient. */
export async function operationalMetrics(db: Db, clinicId: string, from: IsoDate, to: IsoDate, today: IsoDate): Promise<Metrics['operations']> {
  const range = [clinicId, from, to];
  const [completion, appointments, reminders, engagement] = await Promise.all([
    many<Metrics['operations']['completion'][number]>(db, `
      select due_on::text as date, count(*)::int as due,
             count(*) filter (where state = 'confirmed')::int as confirmed
      from tasks
      where clinic_id = $1 and due_on between $2::date and $3::date and due_on < $4::date
        and approved_at is not null and state <> 'cancelled'
      group by due_on order by due_on`, [...range, today]),
    one<{ booked: number; completed: number; cancelled: number; noShow: number }>(db, `
      select count(*) filter (where status = 'booked')::int as booked,
             count(*) filter (where status = 'completed')::int as completed,
             count(*) filter (where status = 'cancelled')::int as cancelled,
             count(*) filter (where status = 'no_show')::int as "noShow"
      from appointments where clinic_id = $1 and day between $2::date and $3::date`, range),
    one<{ attempts: number; responses: number; escalated: number }>(db, `
      select count(*)::int as attempts,
             count(*) filter (where a.outcome in ('understood', 'needs_help', 'stop'))::int as responses,
             count(*) filter (where a.status = 'handoff')::int as escalated
      from reminder_attempts a join reminder_jobs j on j.id = a.job_id
      where j.clinic_id = $1 and a.at >= ($2::date::timestamp at time zone 'Asia/Kolkata')
        and a.at < (($3::date + 1)::timestamp at time zone 'Asia/Kolkata')`, range),
    one<{ patients: number; actions: number; caregiverActions: number }>(db, `
      with engagement as (
        select t.patient_id, e.actor_role
        from tasks t join task_events e on e.task_id = t.id
        where t.clinic_id = $1 and e.actor_role in ('patient', 'caregiver')
          and e.at >= ($2::date::timestamp at time zone 'Asia/Kolkata')
          and e.at < (($3::date + 1)::timestamp at time zone 'Asia/Kolkata')
        union all
        select patient_id, case when caregiver_id is null then 'patient' else 'caregiver' end
        from messages where clinic_id = $1 and at >= ($2::date::timestamp at time zone 'Asia/Kolkata')
          and at < (($3::date + 1)::timestamp at time zone 'Asia/Kolkata')
      )
      select count(distinct patient_id)::int as patients, count(*)::int as actions,
             count(*) filter (where actor_role = 'caregiver')::int as "caregiverActions"
      from engagement`, range),
  ]);
  return { completion, appointments: appointments!, reminders: reminders!, engagement: engagement! };
}
