import type { Metrics } from './types.ts';

/** A day with fewer due tasks than this could point at one person, so those days are added together. */
export const SMALL_DAY = 5;

type Row = [metric: string, value: string | number, outOf?: number | string, definition?: string];

/** The clinic's totals for one period. Counts and definitions only: no names, ids, notes or questions. */
export function metricsCsv(m: Metrics): string {
  const { appointments, reminders, engagement, completion, completionDefinition } = m.operations;
  const small = completion.filter((day) => day.due < SMALL_DAY);
  const total = (key: 'due' | 'confirmed') => small.reduce((sum, day) => sum + day[key], 0);
  const rows: Row[] = [
    ['metric', 'value', 'out_of', 'definition'],
    ['window_from', m.window.from, '', 'First day counted, from midnight India time'],
    ['window_to', m.window.to, '', 'Last day counted, to midnight India time. Tasks due today are not counted yet'],
    ['confirmed_tasks', m.northStar.num, m.northStar.den, m.northStar.definition],
    ['known_outcomes', m.knownOutcome.num, m.knownOutcome.den, m.knownOutcome.definition],
    ['confirmed_on_time', m.onTime.num, m.onTime.den, m.onTime.definition],
    ['appointments_completed', appointments.attendance.num, appointments.attendance.den, appointments.attendance.definition],
    ['appointments_no_show', appointments.noShow, appointments.attendance.den, 'Visits marked missed, out of visits marked completed or missed'],
    ['appointments_cancelled', appointments.cancelled, '', 'Visits cancelled, by the day they were booked for'],
    ['appointments_not_marked', appointments.unrecorded, '', 'Visits whose time has passed with no result marked'],
    ['reminder_responses', reminders.response.num, reminders.response.den, reminders.response.definition],
    ['reminder_understood', reminders.outcomes.understood, reminders.attempts],
    ['reminder_needs_help', reminders.outcomes.needsHelp, reminders.attempts],
    ['reminder_stop', reminders.outcomes.stop, reminders.attempts],
    ['reminder_no_answer', reminders.outcomes.noAnswer, reminders.attempts],
    ['reminder_wrong_number', reminders.outcomes.wrongNumber, reminders.attempts],
    ['reminder_escalations', reminders.escalated, reminders.attempts, 'Attempts passed to clinic staff'],
    ['engaged_patients', engagement.engaged.num, engagement.engaged.den, engagement.engaged.definition],
    ['engagement_actions', engagement.actions, '', 'Task updates and questions from those patients and their family'],
    ['caregiver_actions', engagement.caregiverActions, engagement.actions, 'Of those actions, how many family members made'],
    ['questions', m.questions.total, '', m.questions.definition],
    ['no_handoff', Math.max(0, m.questions.total - m.questions.handedOff), m.questions.total],
    ['clinic_follow_up', m.questions.handedOff, m.questions.total],
    ['urgent_flags', m.questions.urgent, m.questions.total],
    ...completion.filter((day) => day.due >= SMALL_DAY).map((day): Row => [`confirmed_due_${day.date}`, day.confirmed, day.due, completionDefinition]),
    ...(small.length ? [['confirmed_due_other_days', total('confirmed'), total('due'),
      `Days with fewer than ${SMALL_DAY} tasks due, added together so no single day points at one patient`] satisfies Row] : []),
  ];
  const cell = (value: string | number) => typeof value === 'number' || !/[",\n]/.test(value) ? String(value) : `"${value.replaceAll('"', '""')}"`;
  return rows.map(([metric, value, outOf = '', definition = '']) => [metric, value, outOf, definition].map(cell).join(',')).join('\n') + '\n';
}
