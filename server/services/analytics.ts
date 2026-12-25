import type { IsoDate, Metrics, Ratio } from '../../shared/types.ts';
import { many, one, type Db } from '../db.ts';

type Counts<T> = Omit<T, 'attendance' | 'response' | 'engaged' | 'outcomes'>;
type Operations = Metrics['operations'];

export const ratio = (num: number, den: number, definition: string): Ratio => ({ num, den, rate: den === 0 ? null : num / den, definition });

/**
 * Sums across the clinic. Nothing in the result identifies a patient.
 *
 * Both dates are included, and a day runs from midnight to midnight in India.
 * Outcomes are counted as they stand now, not as they stood on the last day.
 */
export async function operationalMetrics(db: Db, clinicId: string, from: IsoDate, to: IsoDate, today: IsoDate, now: Date): Promise<Operations> {
  const range = [clinicId, from, to];
  const [completion, appointments, reminders, engagement] = await Promise.all([
    many<Operations['completion'][number]>(db, `
      select due_on::text as date, count(*)::int as due,
             count(*) filter (where state = 'confirmed')::int as confirmed
      from tasks
      where clinic_id = $1 and due_on between $2::date and $3::date and due_on < $4::date
        and approved_at is not null and state <> 'cancelled'
      group by due_on order by due_on`, [...range, today]),
    one<Counts<Operations['appointments']>>(db, `
      select count(*) filter (where status = 'booked')::int as booked,
             count(*) filter (where status = 'completed')::int as completed,
             count(*) filter (where status = 'cancelled')::int as cancelled,
             count(*) filter (where status = 'no_show')::int as "noShow",
             count(*) filter (where status = 'booked' and day + slot <= ($4::timestamptz at time zone 'Asia/Kolkata'))::int as unrecorded
      from appointments where clinic_id = $1 and day between $2::date and $3::date`, [...range, now]),
    one<Counts<Operations['reminders']> & Operations['reminders']['outcomes']>(db, `
      select count(*)::int as attempts,
             count(*) filter (where a.outcome in ('understood', 'needs_help', 'stop'))::int as responses,
             count(*) filter (where a.status = 'handoff')::int as escalated,
             count(*) filter (where a.outcome = 'understood')::int as understood,
             count(*) filter (where a.outcome = 'needs_help')::int as "needsHelp",
             count(*) filter (where a.outcome = 'stop')::int as stop,
             count(*) filter (where a.outcome = 'no_answer')::int as "noAnswer",
             count(*) filter (where a.outcome = 'wrong_number')::int as "wrongNumber"
      from reminder_attempts a join reminder_jobs j on j.id = a.job_id
      where j.clinic_id = $1 and a.at >= ($2::date::timestamp at time zone 'Asia/Kolkata')
        and a.at < (($3::date + 1)::timestamp at time zone 'Asia/Kolkata')`, range),
    one<Counts<Operations['engagement']> & { onList: number }>(db, `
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
      select count(distinct e.patient_id)::int as patients, count(*)::int as actions,
             count(*) filter (where e.actor_role = 'caregiver')::int as "caregiverActions",
             (select count(*)::int from patients where clinic_id = $1 and not archived) as "onList"
      from engagement e join patients p on p.id = e.patient_id and p.clinic_id = $1 and not p.archived`, range),
  ]);
  const { understood, needsHelp, stop, noAnswer, wrongNumber, ...calls } = reminders!;
  const { onList, ...active } = engagement!;
  const { completed, noShow } = appointments!;
  return {
    completion,
    completionDefinition: 'Approved tasks by the day they were due, and how many of them the clinic has confirmed since. A task counts from the day after its due date. Cancelled tasks are left out.',
    appointments: {
      ...appointments!,
      attendance: ratio(completed, completed + noShow,
        'Visits marked completed, out of visits marked completed or missed, by the day of the visit. Cancelled visits, and visits nobody has marked yet, are left out.'),
    },
    reminders: {
      ...calls,
      outcomes: { understood, needsHelp, stop, noAnswer, wrongNumber },
      response: ratio(calls.responses, calls.attempts,
        'Reminder attempts the patient answered (understood, asked for help, or asked to stop), out of all attempts made in the period. No answer and wrong number are not responses. Attempts are simulated: no real call or message is sent.'),
    },
    engagement: {
      ...active,
      engaged: ratio(active.patients, onList,
        'Patients who, themselves or through family, updated a task or asked a question in the period. Out of all patients on the clinic’s list today. Opening a page is not counted.'),
    },
  };
}
