import { PHONE_ANSWERS } from '../../shared/types.ts';
import type { PatientMove, PhoneAnswer, Role, StaffRole, TaskKind, TaskState, TransitionOption } from '../../shared/types.ts';

/**
 * The care task state machine: one table, no exceptions elsewhere.
 *
 *   suggested -> approved -> understood -> arranged -> done_reported -> confirmed
 *   tests:       done_reported -> report_received -> reviewed -> confirmed
 *   side paths:  needs_help, done_elsewhere, declined, cancelled
 *
 * A patient's "done" is a report, not a completion. Only `confirmed` counts,
 * and only clinic staff can set it.
 */
interface Rule {
  from: readonly TaskState[];
  to: TaskState;
  by: readonly Role[];
  /** Limit to one kind of task. */
  kind?: 'test' | 'not_test';
  /** Staff should say why. The UI asks for a note; the server insists on 'required'. */
  note?: true | 'required';
}

/** States in which the patient still has something to do. */
export const OPEN_STATES = ['approved', 'understood', 'arranged', 'needs_help'] as const satisfies readonly TaskState[];

const STAFF: readonly StaffRole[] = ['doctor', 'coordinator'];

const RULES: readonly Rule[] = [
  // Doctor only
  { from: ['suggested'], to: 'approved', by: ['doctor'] },
  { from: ['declined'], to: 'approved', by: ['doctor'], note: true },
  { from: ['report_received'], to: 'reviewed', by: ['doctor'], kind: 'test' },

  // Patient
  { from: ['approved'], to: 'understood', by: ['patient'] },
  { from: OPEN_STATES, to: 'done_reported', by: ['patient'] },
  { from: OPEN_STATES, to: 'declined', by: ['patient'] },

  // Patient, caregiver and staff
  { from: OPEN_STATES, to: 'done_elsewhere', by: ['patient', 'caregiver', ...STAFF] },
  { from: ['approved', 'understood', 'arranged'], to: 'needs_help', by: ['patient', 'caregiver'] },
  { from: ['approved', 'understood', 'needs_help'], to: 'arranged', by: ['caregiver', ...STAFF] },

  // Clinic staff
  { from: ['done_reported'], to: 'arranged', by: STAFF, note: true }, // it had not really happened
  { from: ['done_elsewhere'], to: 'approved', by: STAFF, note: true },
  // A test done elsewhere still needs the doctor's eyes: either the report comes
  // in (report_received -> reviewed), or the doctor confirms it with a note.
  { from: ['done_elsewhere'], to: 'confirmed', by: STAFF, kind: 'not_test', note: true },
  { from: ['done_elsewhere'], to: 'confirmed', by: ['doctor'], kind: 'test', note: 'required' },
  { from: ['done_reported'], to: 'confirmed', by: STAFF, kind: 'not_test' },
  { from: ['reviewed'], to: 'confirmed', by: STAFF, kind: 'test' },
  { from: [...OPEN_STATES, 'done_reported', 'done_elsewhere'], to: 'report_received', by: STAFF, kind: 'test' },
  { from: [...OPEN_STATES, 'done_reported', 'done_elsewhere', 'declined'], to: 'cancelled', by: STAFF, note: true },
];

export interface TaskPosition {
  state: TaskState;
  kind: TaskKind;
  /** Where the task was before needs_help. */
  previousState: TaskState | null;
}

function ruleFor(task: TaskPosition, to: TaskState, role: Role): Rule | undefined {
  return RULES.find(
    (rule) =>
      rule.to === to &&
      rule.from.includes(task.state) &&
      rule.by.includes(role) &&
      (!rule.kind || (rule.kind === 'test') === (task.kind === 'test')),
  );
}

/** Staff close a help request by sending the task back to where it was. */
const isHelpReturn = (task: TaskPosition, to: TaskState, role: Role) =>
  task.state === 'needs_help' && to === task.previousState && (role === 'doctor' || role === 'coordinator');

export function canMove(task: TaskPosition, to: TaskState, role: Role): boolean {
  return task.state !== to && (isHelpReturn(task, to, role) || ruleFor(task, to, role) !== undefined);
}

export const noteRequired = (task: TaskPosition, to: TaskState, role: Role): boolean =>
  ruleFor(task, to, role)?.note === 'required';

const ORDER: readonly TaskState[] = [
  'approved', 'understood', 'arranged', 'done_reported', 'done_elsewhere', 'report_received',
  'reviewed', 'confirmed', 'needs_help', 'declined', 'cancelled',
];

/** Buttons for a clinic user. Approving a draft happens on the plan, so it is left out here. */
export function staffOptions(task: TaskPosition, role: StaffRole): TransitionOption[] {
  if (task.state === 'suggested') return [];
  return ORDER.filter((to) => canMove(task, to, role)).map((to) => ({
    to,
    noteExpected: ruleFor(task, to, role)?.note !== undefined,
  }));
}

/**
 * Many older patients have no smartphone, so staff record what the patient
 * said on a call or in person. The patient's own rules apply.
 */
export const ANSWER_STATE: Record<Exclude<PhoneAnswer, 'no_answer'>, TaskState> = {
  understood: 'understood',
  done_here: 'done_reported',
  done_elsewhere: 'done_elsewhere',
  needs_help: 'needs_help',
  feel_fine: 'needs_help',
  declined: 'declined',
};

export function phoneOptions(task: TaskPosition): PhoneAnswer[] {
  if (!(OPEN_STATES as readonly TaskState[]).includes(task.state)) return [];
  return PHONE_ANSWERS.filter((a) => a === 'no_answer' || canMove(task, ANSWER_STATE[a], 'patient'));
}

/** States a person at home can set, and may take back. */
export const UNDOABLE: readonly TaskState[] = ['needs_help', 'done_reported', 'done_elsewhere', 'declined'];

/** Buttons for a patient or caregiver. */
export function homeOptions(
  task: TaskPosition,
  who: { role: 'patient' | 'caregiver'; canAct: boolean; canUndo: boolean },
): PatientMove[] {
  if (!who.canAct) return [];
  const moves: PatientMove[] = ORDER.filter((to) => canMove(task, to, who.role));
  if (who.canUndo && UNDOABLE.includes(task.state)) moves.push('undo');
  return moves;
}
