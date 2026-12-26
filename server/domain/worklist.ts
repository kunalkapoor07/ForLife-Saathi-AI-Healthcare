import type {
  CallbackReason, Contact, HelpReason, IsoDate, IsoTime, LivesWith, MissedReason, NextAction, Priority, SafetyAnswer, SafetySign, TaskKind, TaskState, WorklistReason,
} from '../../shared/types.ts';
import { daysBetween, spokenDate, toIsoDate } from './dates.ts';

/**
 * Worklist rules. Fixed and readable on purpose: a coordinator must be able to
 * see why an item is on top, and the same data must always give the same order.
 * No model takes part in this.
 *
 *   P1  an emergency sign in a message
 *   P2  help or a call back asked; medicine or symptom question; report to review;
 *       more than 7 days late, or late at all when the person lives alone
 *   P3  1 to 7 days late; cannot be reached; declined; done but not confirmed;
 *       missed visit to book again; other question; draft plan to approve; reminder tries ended
 *   P4  due within 3 days and not arranged; reviewed but not closed;
 *       sent 2 or more days ago, not marked clear and nobody has spoken to them
 *   P5  late or due soon but someone spoke to them today; no due date
 *
 * The first rule that matches wins. Ties: earlier due date, then older person.
 */
export interface Judgement {
  priority: Priority;
  reason: WorklistReason;
  reasonText: string;
  nextAction: NextAction;
}

export interface TaskFacts {
  kind: TaskKind;
  state: TaskState;
  dueOn: IsoDate | null;
  approvedAt: IsoTime | null;
  helpReason: HelpReason | null;
  livesWith: LivesWith;
  /** Newest first. */
  contacts: Array<Pick<Contact, 'outcome' | 'at'>>;
  /** A caregiver the patient agreed to share with, if any. */
  familyContact: { name: string; relation: string } | null;
}

export const DUE_SOON_DAYS = 3;
export const LONG_OVERDUE_DAYS = 7;
export const NOT_OPENED_DAYS = 2;

const HELP_TEXT: Record<HelpReason, string> = {
  feel_fine: 'Feels fine and asks if this is still needed. Call back; the doctor decides.',
  transport: 'Needs help to travel.',
  cost: 'Is worried about the cost.',
  fear: 'Is afraid of it.',
  not_clear: 'Did not understand the instruction.',
  alone: 'Has nobody to go with.',
  other: 'Asked for help.',
};

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** Two missed calls in a row, or someone marked the person unreachable. */
export function isUnreachable(contacts: TaskFacts['contacts']): boolean {
  if (contacts[0]?.outcome === 'unreachable') return true;
  return contacts[0]?.outcome === 'no_answer' && contacts[1]?.outcome === 'no_answer';
}

export function judgeTask(task: TaskFacts, today: IsoDate): Judgement | null {
  const make = (priority: Priority, reason: WorklistReason, nextAction: NextAction, reasonText: string): Judgement =>
    ({ priority, reason, nextAction, reasonText });

  switch (task.state) {
    case 'needs_help': {
      const reason = task.helpReason ?? 'other';
      const next: NextAction = reason === 'transport' || reason === 'alone' ? 'arrange' : 'call';
      return make(2, 'help_requested', next, HELP_TEXT[reason]);
    }
    case 'report_received':
      return make(2, 'report_to_review', 'review', 'The report is here. The doctor has not read it yet.');
    case 'reviewed':
      return make(4, 'close_after_review', 'close', 'The doctor has read the report. Tell the patient and close this.');
    case 'declined':
      return make(3, 'declined', 'call', 'The patient said no. Ask why, and tell the doctor.');
    case 'done_reported':
      return task.kind === 'test'
        ? make(3, 'confirm_done', 'mark_received', 'The patient says the test is done. Get the report.')
        : make(3, 'confirm_done', 'confirm', 'The patient says this is done. Check and confirm.');
    case 'done_elsewhere':
      return task.kind === 'test'
        ? make(3, 'confirm_done', 'mark_received', 'Test done at another place. Ask for the report, so the doctor can review it.')
        : make(3, 'confirm_done', 'confirm', 'Done at another place. Ask where and when, then confirm.');
    case 'approved':
    case 'understood':
    case 'arranged':
      return judgeOpenTask(task, today, make);
    case 'suggested': // shown as one item per draft plan
    case 'confirmed':
    case 'cancelled':
      return null;
  }
}

function judgeOpenTask(
  task: TaskFacts,
  today: IsoDate,
  make: (p: Priority, r: WorklistReason, n: NextAction, text: string) => Judgement,
): Judgement | null {
  const untilDue = task.dueOn ? daysBetween(today, task.dueOn) : null;
  const late = untilDue !== null && untilDue < 0 ? -untilDue : 0;
  const dueSoon = untilDue !== null && untilDue >= 0 && untilDue <= DUE_SOON_DAYS && task.state !== 'arranged';

  if (late || dueSoon) {
    if (isUnreachable(task.contacts)) {
      const family = task.familyContact
        ? ` The patient shares this plan with ${task.familyContact.name} (${task.familyContact.relation}).`
        : '';
      return make(3, 'unreachable', 'try_other_time', `No answer so far. Try at another time of day.${family}`);
    }
    const last = task.contacts[0];
    if (last?.outcome === 'reached' && toIsoDate(new Date(last.at)) === today) {
      return make(5, 'recently_contacted', 'call', 'Someone spoke to them today. Check again tomorrow.');
    }
  }
  if (late > LONG_OVERDUE_DAYS) return make(2, 'overdue_long', 'call', `${days(late)} late.`);
  if (late && task.livesWith === 'alone') return make(2, 'overdue_long', 'call', `${days(late)} late, and lives alone.`);
  if (late) return make(3, 'overdue', 'call', `${days(late)} late.`);
  if (dueSoon) {
    const when = untilDue === 0 ? 'today' : untilDue === 1 ? 'tomorrow' : `on ${spokenDate(task.dueOn!, 'en')}`;
    return make(4, 'due_soon', 'arrange', `Due ${when} and nothing is arranged.`);
  }
  const age = task.approvedAt ? daysBetween(toIsoDate(new Date(task.approvedAt)), today) : 0;
  const spoken = task.contacts.some((c) => c.outcome === 'reached');
  if (task.state === 'approved' && age >= NOT_OPENED_DAYS && !spoken) {
    return make(4, 'not_opened', 'call', `Sent ${days(age)} ago. The patient has not said it is clear.`);
  }
  if (!task.dueOn) return make(5, 'no_date', 'set_date', 'No due date is set, so nobody will notice if it is missed.');
  return null;
}

const SIGN_TEXT: Record<SafetySign, string> = {
  chest_pain: 'chest pain or pressure',
  breathing: 'trouble breathing or swelling',
  stroke: 'signs of a stroke',
  bleeding: 'heavy bleeding or a head injury',
  fainted: 'fainting',
  wrong_dose: 'too much or the wrong medicine',
  reading: 'a dangerous sugar, blood pressure or oxygen reading',
  self_harm: 'thoughts of self-harm',
};

export function judgeMessage(message: { urgent: boolean; intent: string; safetySign?: SafetyAnswer | null }): Judgement {
  const sign = message.safetySign;
  if (message.intent === 'self_harm') {
    return {
      priority: 1, reason: 'red_flag_message', nextAction: 'call_now',
      reasonText: 'The message speaks of self-harm. They were given 14416 and 112. Call back now and do not leave them alone on the line.',
    };
  }
  // Only a very high blood pressure is urgent under this intent: every other alarm is a red flag.
  if (message.urgent && message.intent === 'symptom_or_diagnosis') {
    return {
      priority: 1, reason: 'red_flag_message', nextAction: 'call_now',
      reasonText: `The message has a very high blood pressure reading. They were told to rest and measure again, and to call 112 if unwell. ${sign === 'none' ? 'They said none of the emergency signs apply. ' : ''}Call them now.`,
    };
  }
  if (message.urgent) {
    return {
      priority: 1, reason: 'red_flag_message', nextAction: 'call_now',
      reasonText: `${sign && sign !== 'none' ? `They tapped "${SIGN_TEXT[sign]}" when asked what is happening now.` : 'The message has an emergency sign.'} They were told to call 112 or 108. Call them now.`,
    };
  }
  const clinical = ['medicine_question', 'symptom_or_diagnosis', 'feel_fine_question'].includes(message.intent);
  return {
    priority: clinical ? 2 : 3, reason: 'question_for_clinic', nextAction: 'answer',
    reasonText: ({
      medicine_question: 'Asked about a medicine. Saathi did not answer.',
      symptom_or_diagnosis: 'Asked about a symptom or a result. Saathi did not answer.',
      feel_fine_question: 'Feels fine and asks if it is still needed. Saathi did not answer.',
    }[message.intent] ?? 'Asked something the approved plan does not answer.')
      + (sign === 'none' ? ' They said none of the emergency signs apply.' : ''),
  };
}

/** Reminder calls are simulated, so the text must not read as if a real call was placed. */
export function judgeCallback(reason: CallbackReason): Judgement {
  switch (reason) {
    case 'needs_help':
      return { priority: 2, reason: 'callback_requested', nextAction: 'return_call', reasonText: 'Asked for help in a simulated reminder call.' };
    case 'no_answer':
      return { priority: 3, reason: 'reminder_unanswered', nextAction: 'return_call', reasonText: 'Simulated reminder calls ended without an answer.' };
    case 'wrong_number':
      return { priority: 3, reason: 'reminder_unanswered', nextAction: 'return_call', reasonText: 'A simulated reminder call reached a wrong number. Check the phone number.' };
    case 'change_visit':
      return { priority: 3, reason: 'callback_requested', nextAction: 'return_call', reasonText: 'Asked to change a booked visit. Call to agree a new time.' };
    case 'requested':
      return { priority: 2, reason: 'callback_requested', nextAction: 'return_call', reasonText: 'The patient or their caregiver asked the clinic to call.' };
  }
}

const MISSED_TEXT: Record<MissedReason, string> = {
  forgot: 'They forgot.', transport: 'They could not travel.', unwell: 'They were unwell.', cost: 'They worry about the cost.',
  not_wanted: 'They did not want the visit.', not_reached: 'Not reached yet.', other: 'They had another reason.',
};

export function judgeMissedVisit(day: IsoDate, reason: MissedReason | null): Judgement {
  return {
    priority: 3, reason: 'visit_missed', nextAction: 'rebook',
    reasonText: `Did not come on ${spokenDate(day, 'en')}. ${reason === null ? 'Ask why' : `${MISSED_TEXT[reason]} Call`}, and book again.`,
  };
}

export function judgePlan(tasks: number, ageDays: number): Judgement {
  const age = ageDays > 0 ? `, ${days(ageDays)} old` : '';
  return {
    priority: 3, reason: 'plan_to_approve', nextAction: 'approve_plan',
    reasonText: `Draft plan with ${tasks} task${tasks === 1 ? '' : 's'}${age}. The patient sees nothing until the doctor approves it.`,
  };
}

export function compareItems(
  a: { priority: number; dueOn: IsoDate | null; age: number; key: string },
  b: { priority: number; dueOn: IsoDate | null; age: number; key: string },
): number {
  return (
    a.priority - b.priority ||
    (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999') ||
    b.age - a.age ||
    a.key.localeCompare(b.key)
  );
}
