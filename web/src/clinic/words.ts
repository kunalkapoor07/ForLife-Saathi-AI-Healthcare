import type {
  AuditEntry, ContactOutcome, DraftWarning, HelpReason, Lang, LivesWith, MissedReason, ReportValue, ReportWarning, SuggestionFlag, TaskKind, TaskState, TravelHelp, TravelHow, UnmatchedWhy, VaccineReason, WorklistItem,
} from '../../../shared/types.ts';
import { longDate } from '../lib/dates.ts';

export const LANG_EN: Record<Lang, string> = { en: 'English', hi: 'Hindi', kn: 'Kannada' };
export const LIVES: Record<LivesWith, string> = { alone: 'Lives alone', spouse: 'Lives with spouse', family: 'Lives with family' };
export const KIND: Record<TaskKind, string> = { vaccine: 'Vaccine', test: 'Test', visit: 'Visit' };

export const STATE: Record<TaskState, { text: string; tone: 'plain' | 'late' | 'done' | 'quiet' }> = {
  suggested: { text: 'Draft, not approved', tone: 'quiet' },
  approved: { text: 'Sent, not yet understood', tone: 'plain' },
  understood: { text: 'Patient understood', tone: 'plain' },
  arranged: { text: 'Arranged', tone: 'plain' },
  needs_help: { text: 'Needs help', tone: 'late' },
  done_reported: { text: 'Patient says done, not confirmed', tone: 'late' },
  done_elsewhere: { text: 'Done elsewhere, not confirmed', tone: 'late' },
  report_received: { text: 'Report here, doctor to read', tone: 'late' },
  reviewed: { text: 'Doctor has read the report', tone: 'plain' },
  confirmed: { text: 'Confirmed', tone: 'done' },
  declined: { text: 'Patient said no', tone: 'late' },
  cancelled: { text: 'Stopped by clinic', tone: 'quiet' },
};

/** Words on the button that moves a task to this state. */
export const MOVE: Record<TaskState, string> = {
  suggested: 'Back to draft',
  approved: 'Reopen',
  understood: 'Put back to understood',
  arranged: 'Mark arranged',
  needs_help: 'Mark needs help',
  done_reported: 'Patient says done',
  done_elsewhere: 'Done elsewhere',
  report_received: 'Report received',
  reviewed: 'Mark reviewed',
  confirmed: 'Confirm done',
  declined: 'Patient said no',
  cancelled: 'Stop this task',
};

export const HELP: Record<HelpReason, string> = {
  feel_fine: 'Feels fine, asks if it is still needed',
  transport: 'Cannot travel',
  cost: 'Worried about cost',
  fear: 'Afraid or unsure',
  not_clear: 'Did not understand',
  alone: 'Needs someone to come along',
  other: 'Something else',
};

export const OUTCOME: Record<ContactOutcome, string> = {
  reached: 'Spoke to them',
  no_answer: 'No answer',
  unreachable: 'Cannot be reached',
  arranged: 'Spoke, and it is arranged',
  done: 'They say it is done',
};

export const FLAG: Record<SuggestionFlag, string> = {
  due_not_stated: 'The note gives no date. Set one.',
  due_from_followup: 'Date taken from the review visit.',
  due_unclear: 'The date in the note is not clear. Set one.',
  due_in_past: 'The date in the note is in the past.',
  conditional: 'The note says "if" or "consider". Is this a definite task?',
  maybe_negated: 'The note may be saying not to do this. Please check.',
  low_confidence: 'Not sure this is right. Please check.',
  repeats: 'The note asks for this at an interval. Only the next one is here.',
};
/** With any of these, the doctor has to say yes or no. It is not included by default. */
export const MUST_DECIDE: SuggestionFlag[] = ['conditional', 'maybe_negated', 'low_confidence', 'due_in_past'];

export const MISSED: Record<MissedReason, string> = {
  forgot: 'Forgot',
  transport: 'Could not travel',
  unwell: 'Was unwell',
  cost: 'Worried about the cost',
  not_wanted: 'Does not want the visit',
  not_reached: 'Could not reach them',
  other: 'Another reason',
};

export const TRAVEL: Record<TravelHow, string> = {
  family: 'A family member takes them',
  clinic: 'The clinic arranges a vehicle',
  taxi: 'They take an auto or taxi',
  home_visit: 'Someone visits them at home',
  other: 'Another way',
};
/** One line on where travel help stands. */
export const travelText = (t: TravelHelp): string =>
  t.status === 'arranged' && t.how && t.on ? `Travel arranged for ${longDate(t.on)}: ${TRAVEL[t.how].replace(/^./, (c) => c.toLowerCase())}.` : 'Travel is being arranged.';

export const VACCINE_REASON: Record<VaccineReason, string> = {
  already_given: 'Already had it',
  complete: 'Course is complete',
  not_suitable: 'Not suitable for this patient',
  patient_declined: 'Patient does not want it',
  later: 'Discuss another time',
};

export const WHY_LEFT: Record<UnmatchedWhy, string> = {
  medicine_left_to_prescription: 'Medicine or dose. Stays on your prescription only.',
  diagnosis_or_finding: 'Diagnosis or finding. Not sent to the patient.',
  already_done: 'Already done.',
  negated: 'The note says not needed.',
  conditional: 'Only if something happens. Add it yourself if you want it tracked.',
  advice_not_tracked: 'General advice. There is nothing to confirm.',
  not_recognised: 'Not recognised. Add it yourself if it is a task.',
};

export const DRAFT_WARNING: Record<DraftWarning, string> = {
  no_tasks_found: 'No tasks were found in this note. You can add them by hand.',
  llm_unavailable_used_rules: 'The AI model did not answer, so fixed rules were used instead.',
  llm_output_partly_rejected: 'Part of the model’s answer did not match the note and was thrown away.',
  instruction_like_text_ignored: 'The note contains text that reads like an instruction to software. It was ignored.',
  duplicate_of_open_task: 'One or more of these is already open for this patient.',
};
export const REPORT_WARNING: Record<ReportWarning, string> = {
  read_from_scan: 'This text was read from a scan or photo. Compare it with the original report.',
  scan_unclear: 'The scan was hard to read. Compare every word, value and unit with the original report.',
  text_cut_off: 'The file was too long, so the end is missing here. Compare it with the original report.',
  no_values_found: 'No values could be read. Write the explanation by hand.',
  range_missing: 'At least one value has no range printed on the report, so it is not marked high or low.',
  unit_missing: 'At least one value has no unit.',
  value_looks_wrong: 'At least one value looks unusual. Check it against the paper report.',
  lab_flag_disagrees: 'The lab’s own high or low mark does not match the printed range.',
  duplicate_value: 'The same test appears twice.',
  instruction_like_text_ignored: 'The report contains text that reads like an instruction to software. It was ignored.',
};
export const RANGE: Record<ReportValue['flag'], string> = { below: 'Below range', within: 'Within range', above: 'Above range', unknown: 'No range printed' };

export type Group = 'urgent' | 'help' | 'doctor' | 'late' | 'confirm' | 'unreachable' | 'declined' | 'soon' | 'wait';
export const GROUPS: Array<{ id: Group; title: string; hint: string }> = [
  { id: 'urgent', title: 'Urgent', hint: 'Someone described an emergency sign. Call first.' },
  { id: 'help', title: 'Asked for help', hint: 'They asked a question, need help, or want a call back.' },
  { id: 'doctor', title: 'Waiting for the doctor', hint: 'Plans to approve and reports to read.' },
  { id: 'late', title: 'Late', hint: 'The date has passed. Find out what happened.' },
  { id: 'confirm', title: 'Said done, not confirmed', hint: 'Check with the patient or the record, then close.' },
  { id: 'unreachable', title: 'Cannot be reached', hint: 'Try another time of day, or the family contact if the patient shared one.' },
  { id: 'declined', title: 'Said no', hint: 'Talk once. It is their choice.' },
  { id: 'soon', title: 'Coming up', hint: 'Due in the next few days, or not opened yet.' },
  { id: 'wait', title: 'Can wait', hint: 'Someone spoke to them today, or no date is set.' },
];
export function groupOf(item: WorklistItem): Group {
  // Asking for a call is asking for help, whatever else is on the item.
  if (item.callback && item.reason !== 'red_flag_message' && ['requested', 'change_visit', 'needs_help'].includes(item.callback.reason)) return 'help';
  switch (item.reason) {
    case 'red_flag_message': return 'urgent';
    case 'help_requested': case 'question_for_clinic': case 'callback_requested': return 'help';
    case 'report_to_review': case 'plan_to_approve': return 'doctor';
    case 'overdue': case 'overdue_long': case 'visit_missed': return 'late';
    case 'unreachable': case 'reminder_unanswered': return 'unreachable';
    case 'declined': return 'declined';
    case 'confirm_done': case 'close_after_review': return 'confirm';
    case 'recently_contacted': case 'no_date': return 'wait';
    default: return 'soon';
  }
}

const ACTION: Record<string, string> = {
  'appointment.booked': 'Appointment booked', 'appointment.rescheduled': 'Appointment moved', 'appointment.completed': 'Visit completed', 'appointment.cancelled': 'Appointment cancelled', 'appointment.no_show': 'No-show recorded',
  'callback.resolved': 'Callback handled', 'reminder.simulated': 'Reminder call simulated',
  'consent.grant': 'Permission given', 'consent.revoke': 'Permission withdrawn', 'consent.change': 'Permission changed', 'consent.new_link': 'New family link made', 'demo.advance': 'Demo clock moved', 'features.change': 'AI switch changed',
  'plan.add_task': 'Task added by hand', 'plan.approve': 'Plan approved', 'plan.discard': 'Draft dropped', 'plan.draft': 'Plan drafted', 'report.add': 'Report added', 'report.release': 'Report released',
  'work.step': 'Next step given to a person', 'alert.opened': 'Urgent message looked at', 'alert.accepted': 'Urgent message accepted', 'alert.offered': 'Colleague asked to take over an urgent message', 'appointment.missed_reason': 'Reason for a missed visit recorded',
  'vaccine.decide': 'Vaccine decision recorded', 'vaccine.undo': 'Vaccine decision undone',
  'task.contact': 'Contact logged', 'task.edit': 'Task changed', 'task.phone_answer': 'Patient’s answer recorded by staff', 'task.transition': 'Task moved', 'task.travel': 'Travel help updated', 'task.teach_back': 'Patient said the task back', 'task.cancel_seen': 'Doctor saw a cancelled task',
};
const plain = (s: unknown) => String(s ?? '').replaceAll('_', ' ');
export function auditText(a: AuditEntry): string {
  const d = a.detail;
  const state = (s: unknown) => STATE[s as TaskState]?.text.toLowerCase() ?? plain(s);
  if (d['from'] && d['to']) return `from “${state(d['from'])}” to “${state(d['to'])}”`;
  const rest = Object.entries(d).filter(([, v]) => v !== null && v !== '').map(([k, v]) => `${plain(k.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase())}: ${v === true ? 'yes' : v === false ? 'no' : plain(v)}`).join(', ');
  return rest;
}
export const auditAction = (a: AuditEntry) => ACTION[a.action] ?? plain(a.action.replace('.', ' ')).replace(/^./, (c) => c.toUpperCase());
/** What the Notifications page lists, and what the number on its button counts. */
export const needsAttention = (items: WorklistItem[]) =>
  items.filter((item) => groupOf(item) === 'urgent' || item.daysOverdue > 0 || item.state === 'needs_help' || item.type === 'message' || !!item.callback);
