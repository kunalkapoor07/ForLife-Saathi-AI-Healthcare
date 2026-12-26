import type { ClinicWeek, IsoDate, TaskState } from '../../shared/types.ts';
import { addDays, daysBetween } from './dates.ts';

/**
 * The weekly review. It follows "Clinic retention" in docs/pilot_and_metrics.md: a clinic keeps
 * a week when it recommended care to at least one patient and cleared at least 80% of the items
 * due for action within two working days. Logins do not count.
 *
 * "Cleared" means a known outcome, or a next step with a name and a date.
 */
export const WORKING_DAYS = 2;
export const KEPT_SHARE = 0.8;
/** This many missed weeks in a row, and someone should visit the clinic. */
export const DRIFT_WEEKS = 3;

export interface Calendar {
  /** 0 is Sunday. */
  openDays: number[];
  closedDays: ReadonlySet<IsoDate>;
}
/** Used when a clinic has not entered its hours: Monday to Saturday. */
export const USUAL_DAYS = [1, 2, 3, 4, 5, 6];

const weekdayOf = (day: IsoDate) => new Date(`${day}T00:00:00Z`).getUTCDay();
export const isWorkingDay = (day: IsoDate, calendar: Calendar) => calendar.openDays.includes(weekdayOf(day)) && !calendar.closedDays.has(day);
export const mondayOf = (day: IsoDate) => addDays(day, -((weekdayOf(day) + 6) % 7));

/** The last day to act on something that opened on `day`. The day it opened does not count. */
export function actBy(day: IsoDate, calendar: Calendar): IsoDate {
  let left = WORKING_DAYS;
  let at = day;
  // A clinic marked closed for months still gets an answer.
  for (let guard = 0; left > 0 && guard < 120; guard++) {
    at = addDays(at, 1);
    if (isWorkingDay(at, calendar)) left--;
  }
  return at;
}

/** One thing that needed staff. */
export interface Exception {
  key: string;
  patientId: string;
  openedOn: IsoDate;
  /** The day the outcome was known. */
  settledOn: IsoDate | null;
  /** Still on the worklist. A patient who cannot be reached is a known outcome, and still needs a next step. */
  open: boolean;
}

export interface TaskHistory {
  id: string;
  patientId: string;
  dueOn: IsoDate | null;
  /** Oldest first, starting with the approval. */
  events: Array<{ to: TaskState; on: IsoDate }>;
  /** The first day two calls in a row had no answer, or someone marked them unreachable. */
  unreachableOn: IsoDate | null;
}

const WAITING: TaskState[] = ['approved', 'understood', 'arranged'];
/** States that ask staff to act, whatever the date. "Declined" is an outcome in itself. */
const ASKS: TaskState[] = ['needs_help', 'done_reported', 'done_elsewhere', 'report_received'];

/** Every time this task needed staff: help asked, "done" to confirm, a report to read, or the date passed. */
export function taskExceptions(task: TaskHistory, today: IsoDate): Exception[] {
  const found: Exception[] = [];
  const base = { key: `task:${task.id}`, patientId: task.patientId };
  task.events.forEach((event, i) => {
    const next = task.events[i + 1];
    if (ASKS.includes(event.to)) found.push({ ...base, openedOn: event.on, settledOn: next?.on ?? null, open: !next });
    // One late spell runs over every waiting state in a row, so tapping "clear" does not settle it.
    const before = task.events[i - 1];
    if (!WAITING.includes(event.to) || (before && WAITING.includes(before.to)) || !task.dueOn) return;
    const left = task.events.slice(i + 1).find((e) => !WAITING.includes(e.to));
    const lateFrom = addDays(task.dueOn, 1);
    const openedOn = event.on > lateFrom ? event.on : lateFrom;
    if (openedOn > today || (left && left.on < openedOn)) return;
    const unreachable = task.unreachableOn !== null && (!left || task.unreachableOn < left.on)
      ? (task.unreachableOn > openedOn ? task.unreachableOn : openedOn) : null;
    found.push({ ...base, openedOn, settledOn: unreachable ?? left?.on ?? null, open: !left });
  });
  return found;
}

export interface Step { key: string; patientId: string; on: IsoDate; nextOn: IsoDate }

/** The day an item was cleared. A step only counts while its date is not before the day the item opened. */
export function clearedOn(item: Exception, steps: Step[]): IsoDate | null {
  // Staff see a callback on the call they already have to make, so a step for that call covers it.
  const covers = (s: Step) => s.nextOn >= item.openedOn && (s.key === item.key || (item.key.startsWith('callback:') && s.patientId === item.patientId));
  const days = steps.filter(covers).map((s) => (s.on > item.openedOn ? s.on : item.openedOn));
  if (item.settledOn) days.push(item.settledOn);
  return days.sort()[0] ?? null;
}

export interface WeekFacts {
  items: Exception[];
  steps: Step[];
  /** Days on which a plan was approved, with the patient. */
  recommended: Array<{ patientId: string; on: IsoDate }>;
  startedOn: IsoDate;
}

/** Newest first. The first row is the week still running, which gets no verdict. */
export function reviewWeeks(facts: WeekFacts, calendar: Calendar, today: IsoDate, count: number): ClinicWeek[] {
  const items = facts.items.map((item) => ({ openedOn: item.openedOn, by: actBy(item.openedOn, calendar), cleared: clearedOn(item, facts.steps) }));
  const thisWeek = mondayOf(today);
  const weeks: ClinicWeek[] = [];
  for (let i = 0; i < count; i++) {
    const from = addDays(thisWeek, -7 * i);
    const to = addDays(from, 6);
    // Part of a week is not a fair week to judge.
    if (i > 0 && from < facts.startedOn) break;
    const inWeek = (day: IsoDate | null) => day !== null && day >= from && day <= to;
    const due = items.filter((item) => inWeek(item.by) && (item.by < today || item.cleared !== null));
    const onTime = due.filter((item) => item.cleared !== null && item.cleared <= item.by).length;
    const recommended = new Set(facts.recommended.filter((r) => inWeek(r.on)).map((r) => r.patientId)).size;
    const worked = Array.from({ length: 7 }, (_, d) => addDays(from, d)).some((day) => isWorkingDay(day, calendar));
    weeks.push({
      from, to, recommended, due: due.length, onTime,
      opened: items.filter((item) => inWeek(item.openedOn)).length,
      cleared: items.filter((item) => inWeek(item.cleared)).length,
      result: i === 0 ? 'running' : !worked ? 'closed' : recommended > 0 && onTime >= due.length * KEPT_SHARE ? 'kept' : 'missed',
    });
  }
  return weeks;
}

/** Missed weeks in a row up to now. Weeks the clinic was closed neither count nor break the run. */
export function isDrifting(weeks: ClinicWeek[]): boolean {
  const judged = weeks.filter((w) => w.result === 'kept' || w.result === 'missed').slice(0, DRIFT_WEEKS);
  return judged.length === DRIFT_WEEKS && judged.every((w) => w.result === 'missed');
}

/** Late to act on: no next step, or its date has passed too. */
export const isStuck = (openedOn: IsoDate, nextOn: IsoDate | null, calendar: Calendar, today: IsoDate) =>
  (nextOn === null ? actBy(openedOn, calendar) < today : daysBetween(nextOn, today) > 0);
