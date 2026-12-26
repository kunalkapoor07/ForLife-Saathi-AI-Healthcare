import type { ClinicFollowUp, ClinicReview, Contact, IsoDate, ReviewItem, TaskState, WorklistItem } from '../../shared/types.ts';
import type { StaffSession } from '../context.ts';
import { many, one, type Db } from '../db.ts';
import { toIsoDate } from '../domain/dates.ts';
import {
  isDrifting, isStuck, reviewWeeks, taskExceptions, USUAL_DAYS, type Calendar, type Exception, type Step, type TaskHistory, type WeekFacts,
} from '../domain/review.ts';
import { isUnreachable } from '../domain/worklist.ts';
import { CONTACTS_SQL } from './tasks.ts';
import { buildWorklist } from './worklist.ts';

const WEEKS = 8;

/** The day the calls first showed that nobody can be reached, if the latest calls still say so. */
function unreachableOn(newestFirst: Contact[]): IsoDate | null {
  if (!isUnreachable(newestFirst)) return null;
  let i = 0;
  while (i + 1 < newestFirst.length && isUnreachable(newestFirst.slice(i + 1))) i++;
  return toIsoDate(new Date(newestFirst[i]!.at));
}

async function reviewFacts(db: Db, clinicId: string, today: IsoDate): Promise<{ facts: WeekFacts; calendar: Calendar }> {
  const day = (column: string) => `((${column}) at time zone 'Asia/Kolkata')::date`;
  const [tasks, single, steps, recommended, clinic] = await Promise.all([
    many<{ id: string; patient_id: string; due_on: IsoDate | null; contacts: Contact[]; events: Array<{ to: TaskState; at: string }> }>(
      db,
      `select t.id, t.patient_id, t.due_on, ${CONTACTS_SQL} as contacts,
              coalesce((select jsonb_agg(jsonb_build_object('to', e.to_state, 'at', e.at) order by e.id) from task_events e where e.task_id = t.id), '[]') as events
       from tasks t join patients p on p.id = t.patient_id
       where t.clinic_id = $1 and t.approved_at is not null and not p.archived`,
      [clinicId],
    ),
    many<{ key: string; patientId: string; openedOn: IsoDate; settledOn: IsoDate | null }>(
      db,
      `select x.key, x.patient_id as "patientId", x.opened as "openedOn", x.settled as "settledOn" from (
         select 'message:' || id as key, clinic_id, patient_id, ${day('at')} as opened, ${day('resolved_at')} as settled from messages where handoff
         union all
         select 'callback:' || id, clinic_id, patient_id, ${day('created_at')}, ${day('resolved_at')} from callback_requests
         union all
         select 'visit:' || id, clinic_id, patient_id, ${day('missed_at')}, ${day('missed_closed_at')} from appointments where status = 'no_show' and missed_at is not null
       ) x join patients p on p.id = x.patient_id where x.clinic_id = $1 and not p.archived`,
      [clinicId],
    ),
    many<Step>(db, `select item_key as key, patient_id as "patientId", ${day('at')} as on, next_on as "nextOn" from work_steps where clinic_id = $1 order by id`, [clinicId]),
    many<{ patientId: string; on: IsoDate }>(
      db, `select distinct patient_id as "patientId", ${day('approved_at')} as on from plans where clinic_id = $1 and status = 'approved'`, [clinicId],
    ),
    one<{ open_days: number[] | null; closed: IsoDate[]; started: IsoDate | null }>(
      db,
      `select open_days, coalesce((select jsonb_agg(day::text) from clinic_closed_days where clinic_id = $1), '[]') as closed,
              ${day(`least(created_at, (select min(approved_at) from plans where clinic_id = $1), (select min(at) from audit_log where clinic_id = $1))`)} as started
       from clinics where id = $1`,
      [clinicId],
    ),
  ]);
  const items: Exception[] = [
    ...tasks.flatMap((t) => taskExceptions({
      id: t.id, patientId: t.patient_id, dueOn: t.due_on, unreachableOn: unreachableOn(t.contacts),
      events: t.events.map((e) => ({ to: e.to, on: toIsoDate(new Date(e.at)) })),
    } satisfies TaskHistory, today)),
    ...single.map((s) => ({ ...s, open: s.settledOn === null })),
  ];
  return {
    facts: { items, steps, recommended, startedOn: clinic!.started ?? today },
    calendar: { openDays: clinic!.open_days ?? USUAL_DAYS, closedDays: new Set(clinic!.closed) },
  };
}

/** The latest plan for each open item. */
const nextOnOf = (item: Exception, steps: Step[]): IsoDate | null => {
  const own = steps.filter((s) => s.key === item.key || (item.key.startsWith('callback:') && s.patientId === item.patientId && s.nextOn >= item.openedOn));
  return own.at(-1)?.nextOn ?? null;
};

export async function clinicReview(db: Db, session: StaffSession): Promise<ClinicReview> {
  const { clinicId, today } = session;
  const [{ facts, calendar }, worklist] = await Promise.all([reviewFacts(db, clinicId, today), buildWorklist(db, session)]);
  const weeks = reviewWeeks(facts, calendar, today, WEEKS);

  // The words come from the worklist, so both screens say the same about an item.
  const find = (key: string): WorklistItem | undefined =>
    worklist.items.find((i) => i.key === key) ?? worklist.items.find((i) => i.callback && `callback:${i.callback.id}` === key);
  const openedOn = new Map<string, IsoDate>();
  for (const item of facts.items) {
    const shown = item.open ? find(item.key) : undefined;
    if (shown && item.openedOn < (openedOn.get(shown.key) ?? '9999')) openedOn.set(shown.key, item.openedOn);
  }
  const rows = worklist.items.filter((i) => openedOn.has(i.key)).map((i): ReviewItem => ({
    key: i.key, patientId: i.patientId, patientName: i.patientName, title: i.title, reasonText: i.reasonText,
    openedOn: openedOn.get(i.key)!, ...(i.owner ? { owner: i.owner } : {}),
  })).sort((a, b) => a.openedOn.localeCompare(b.openedOn));
  const stuck = rows.filter((r) => isStuck(r.openedOn, r.owner?.nextOn ?? null, calendar, today));

  const owners = new Map<string, { name: string; items: number }>();
  for (const { owner } of worklist.items) {
    if (owner) owners.set(owner.id, { name: owner.name, items: (owners.get(owner.id)?.items ?? 0) + 1 });
  }
  return {
    today, weeks, drifting: isDrifting(weeks), stuck,
    unowned: rows.filter((r) => !r.owner && !stuck.includes(r)),
    owners: [...owners.values()].sort((a, b) => b.items - a.items),
  };
}

export async function workspaceReview(db: Db, sandboxId: string): Promise<ClinicFollowUp[]> {
  const clinics = await many<{ id: string; name: string; today: IsoDate }>(
    db,
    `select cl.id, cl.name, ((now() + make_interval(days => b.clock_offset_days)) at time zone 'Asia/Kolkata')::date as today
     from clinics cl join sandboxes b on b.id = cl.sandbox_id where cl.sandbox_id = $1 order by cl.name, cl.id`,
    [sandboxId],
  );
  const result: ClinicFollowUp[] = [];
  for (const { id, name, today } of clinics) {
    const { facts, calendar } = await reviewFacts(db, id, today);
    const weeks = reviewWeeks(facts, calendar, today, WEEKS);
    const open = facts.items.filter((i) => i.open);
    const stuck = open.filter((i) => isStuck(i.openedOn, nextOnOf(i, facts.steps), calendar, today));
    result.push({ id, name, weeks, drifting: isDrifting(weeks), open: new Set(open.map((i) => i.key)).size, stuck: new Set(stuck.map((i) => i.key)).size });
  }
  return result;
}
