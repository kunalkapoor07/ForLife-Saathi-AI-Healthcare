import type { Contact, IsoDate, Lang, Metrics, Ratio, TaskState } from '../../shared/types.ts';
import type { StaffSession } from '../context.ts';
import { many, one, type Db } from '../db.ts';
import { addDays, daysBetween, toIsoDate } from '../domain/dates.ts';
import { isUnreachable } from '../domain/worklist.ts';
import { CONTACTS_SQL } from './tasks.ts';
import { operationalMetrics } from './analytics.ts';

/**
 * Clinic metrics. Definitions follow docs/pilot_and_metrics.md and travel with
 * the numbers, so a screen can never show a rate without saying what it is.
 *
 * Window: the last 28 days on the demo clock. A task belongs to the window in
 * which its due date falls. A due date has "passed" the day after it.
 */
export const WINDOW_DAYS = 28;
const DAY_MS = 86_400_000;

interface TaskFact {
  id: string;
  language: Lang;
  state: TaskState;
  due_on: IsoDate | null;
  approved_at: Date;
  done_elsewhere: boolean;
  contacts: Contact[];
  events: Array<{ from: TaskState; to: TaskState; at: string; via: string; role: string }>;
}

const ratio = (num: number, den: number, definition: string): Ratio => ({ num, den, rate: den === 0 ? null : num / den, definition });

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const m = sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  return Math.round(m * 10) / 10;
}

export async function buildMetrics(db: Db, session: StaffSession, window = { from: addDays(session.today, -WINDOW_DAYS), to: session.today }): Promise<Metrics> {
  const { clinicId, today } = session;
  const { from, to } = window;
  const since = new Date(`${from}T00:00:00+05:30`);
  const until = new Date(`${addDays(to, 1)}T00:00:00+05:30`);
  const activeLength = Math.min(14, daysBetween(from, to) + 1);
  const activeFrom = addDays(to, 1 - activeLength);

  const [tasks, drafts, questions, active, operations] = await Promise.all([
    many<TaskFact>(
      db,
      `select t.id, p.language, t.state, t.due_on, t.approved_at, t.done_elsewhere, ${CONTACTS_SQL} as contacts,
              coalesce((select jsonb_agg(jsonb_build_object('from', e.from_state, 'to', e.to_state, 'at', e.at, 'via', e.via, 'role', e.actor_role) order by e.id)
                        from task_events e where e.task_id = t.id), '[]') as events
       from tasks t join patients p on p.id = t.patient_id
       where t.clinic_id = $1 and t.approved_at is not null and t.state <> 'cancelled'
         and (t.due_on between $2::date and $3::date or t.approved_at >= $4 and t.approved_at < $5
           or exists (select 1 from task_events e where e.task_id = t.id and e.to_state = 'needs_help' and e.at >= $4 and e.at < $5))`,
      [clinicId, from, to, since, until],
    ),
    one<{ suggested: number; unchanged: number; edited: number; removed: number; pending: number }>(
      db,
      `select count(*)::int as suggested,
              count(*) filter (where t.approved_at is not null and not t.edited)::int as unchanged,
              count(*) filter (where t.approved_at is not null and t.edited)::int as edited,
              count(*) filter (where t.removed_at is not null)::int as removed,
              count(*) filter (where t.state = 'suggested')::int as pending
       from tasks t join plans pl on pl.id = t.plan_id
       where t.clinic_id = $1 and t.source_quote is not null and pl.status <> 'discarded' and pl.created_at >= $2 and pl.created_at < $3`,
      [clinicId, since, until],
    ),
    one<{ total: number; handed: number; urgent: number }>(
      db,
      `select count(*)::int as total, count(*) filter (where handoff)::int as handed, count(*) filter (where urgent)::int as urgent
       from messages where clinic_id = $1 and at >= $2 and at < $3`,
      [clinicId, since, until],
    ),
    many<{ day: IsoDate; actions: number }>(
      db,
      `select ((at at time zone 'Asia/Kolkata')::date)::text as day, count(*)::int as actions
       from audit_log
       where clinic_id = $1 and actor_role in ('doctor', 'coordinator') and action not like 'demo.%' and at >= $2 and at < $3
       group by 1`,
      [clinicId, new Date(`${activeFrom}T00:00:00+05:30`), until],
    ),
    operationalMetrics(db, clinicId, from, to, today),
  ]);

  // North star and leading metric: same denominator -------------------------
  const due = tasks.filter((t) => t.due_on !== null && t.due_on >= from && t.due_on <= to && t.due_on < today);
  const confirmed = due.filter((t) => t.state === 'confirmed');
  const elsewhere = confirmed.filter((t) => t.done_elsewhere).length;
  const doneOn = (t: TaskFact): IsoDate | null => {
    // The day the care was reported done; staff may confirm later.
    const event = t.events.findLast((e) => ['done_reported', 'done_elsewhere', 'report_received'].includes(e.to)) ?? t.events.at(-1);
    return event ? toIsoDate(new Date(event.at)) : null;
  };
  const open = due.filter((t) => t.state !== 'confirmed');
  const helpAsked = open.filter((t) => t.state === 'needs_help').length;
  const declined = open.filter((t) => t.state === 'declined').length;
  const unreachable = open.filter((t) => !['needs_help', 'declined'].includes(t.state) && isUnreachable(t.contacts)).length;

  // Understanding ------------------------------------------------------------
  const sent = tasks.filter((t) => t.approved_at >= since && t.approved_at < until);
  const clear = sent.filter((t) =>
    t.events.some((e) => e.to === 'understood' && Date.parse(e.at) - t.approved_at.getTime() <= 7 * DAY_MS));
  const byPhone = clear.filter((t) => t.events.find((e) => e.to === 'understood')?.via !== 'self').length;

  // Help requests: from the ask to the step that settled it --------------------
  let asked = 0;
  const hours: number[] = [];
  for (const task of tasks) {
    task.events.forEach((event, i) => {
      if (event.to !== 'needs_help' || Date.parse(event.at) < since.getTime() || Date.parse(event.at) >= until.getTime()) return;
      const next = task.events[i + 1];
      if (next?.from === 'needs_help' && next.to === event.from && next.role === event.role && next.via === 'self' && ['patient', 'caregiver'].includes(next.role)) {
        return; // taken back by the person who asked
      }
      asked++;
      if (next) hours.push((Date.parse(next.at) - Date.parse(event.at)) / 3_600_000);
    });
  }

  const reached = (state: TaskState) => sent.filter((t) => t.events.some((e) => e.to === state)).length;
  const languages: Lang[] = ['en', 'hi', 'kn'];
  const d = drafts!;

  return {
    window,
    operations,
    northStar: {
      ...ratio(confirmed.length, due.length,
        'Care finished and confirmed by the clinic, here or elsewhere. Out of approved tasks whose due date passed in the selected period. Cancelled tasks are left out; declined and unreachable ones stay in. A patient saying "done" does not count until the clinic confirms.'),
      confirmedHere: confirmed.length - elsewhere,
      confirmedElsewhere: elsewhere,
    },
    knownOutcome: {
      ...ratio(confirmed.length + helpAsked + declined + unreachable, due.length,
        'The clinic knows what happened: confirmed, or a reason is recorded (help asked, declined, unreachable). Same tasks as Confirmed. This can rise without more care being done, so read the two together.'),
      helpAsked, declined, unreachable,
    },
    onTime: ratio(confirmed.filter((t) => { const done = doneOn(t); return done !== null && done <= t.due_on!; }).length, due.length,
      'Tasks reported done on or before the due date and later confirmed. Same tasks as Confirmed.'),
    understood: {
      ...ratio(clear.length, sent.length,
        'Tasks marked "clear" within 7 days of approval, out of tasks approved in the selected period. This is a tap or an answer on the phone. It is not proof of understanding.'),
      byPhone,
    },
    helpResolved: {
      ...ratio(hours.length, asked,
        'Help requests that were settled: arranged, done, a clear no, or closed by staff after speaking to the patient. Out of requests in the selected period, without those the person took back.'),
      medianHours: median(hours),
    },
    draft: {
      suggested: d.suggested, approvedUnchanged: d.unchanged, edited: d.edited, removed: d.removed, pending: d.pending,
      definition: 'What the doctor did with tasks drafted from notes in the selected period. Tasks added by hand and discarded drafts are left out.',
    },
    byLanguage: languages.map((language) => {
      const own = due.filter((t) => t.language === language);
      const { num, den, rate } = ratio(own.filter((t) => t.state === 'confirmed').length, own.length, '');
      return { language, num, den, rate };
    }),
    funnel: [
      { stage: 'approved', count: sent.length },
      { stage: 'understood', count: sent.filter((t) => t.events.some((e) => e.to === 'understood')).length },
      { stage: 'done_reported', count: sent.filter((t) => t.events.some((e) => ['done_reported', 'done_elsewhere', 'report_received'].includes(e.to))).length },
      { stage: 'confirmed', count: reached('confirmed') },
    ],
    funnelDefinition: 'Tasks approved in the selected period that reached each step at least once. "Done" includes done elsewhere and reports received. People may skip "clear".',
    activeDays: Array.from({ length: activeLength }, (_, i) => addDays(activeFrom, i)).map((date) => ({
      date, actions: active.find((a) => a.day === date)?.actions ?? 0,
    })),
    activeDaysDefinition: 'Changes made by clinic staff each day. Opening a page is not counted.',
    questions: {
      total: questions!.total, handedOff: questions!.handed, urgent: questions!.urgent,
      definition: 'Questions patients and family asked in the selected period, how many went to a person, and how many had an emergency sign.',
    },
    staffMinutes: {
      measured: false,
      definition: 'Not measured. The app cannot see how long staff spend. A pilot has to time it with a stopwatch.',
    },
  };
}
