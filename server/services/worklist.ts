import type { AppointmentPurpose, CallbackReason, Contact, FamilyContact, HelpReason, Intent, IsoDate, Lang, LivesWith, MissedReason, NextAction, SafetyAnswer, TaskState, TravelHelp, Worklist, WorklistItem } from '../../shared/types.ts';
import type { StaffSession } from '../context.ts';
import { many, type Db } from '../db.ts';
import { daysBetween, toIsoDate } from '../domain/dates.ts';
import { OPEN_STATES } from '../domain/stateMachine.ts';
import { compareItems, judgeCallback, judgeMessage, judgeMissedVisit, judgePlan, judgeTask } from '../domain/worklist.ts';
import { acceptances } from './alerts.ts';
import { currentSteps } from './workSteps.ts';
import { CONTACTS_SQL, staffTitle, TRAVEL_SQL, unseenCancellations, type TaskRow } from './tasks.ts';

interface PatientColumns {
  patient_id: string;
  patient_name: string;
  phone: string;
  age: number;
  language: Lang;
  lives_with: LivesWith;
  family: FamilyContact | null;
}

/** The newest caregiver whose access is still on. */
const FAMILY_SQL = `(select jsonb_strip_nulls(jsonb_build_object('name', g.name, 'relation', g.relation, 'phone', g.phone)) from caregivers g
  where g.patient_id = p.id and g.revoked_at is null order by g.created_at desc limit 1)`;
const PATIENT_SQL = `p.id as patient_id, p.name as patient_name, p.phone, p.age, p.language, p.lives_with, ${FAMILY_SQL} as family`;

const VISIT: Record<AppointmentPurpose, string> = { follow_up: 'follow-up visit', consultation: 'consultation', report_review: 'report review', other: 'visit' };

/** These end with staff speaking to the patient, which also answers an open callback. */
const CALLS: NextAction[] = ['call_now', 'call', 'try_other_time', 'arrange', 'answer'];

const person = (r: PatientColumns) => ({
  patientId: r.patient_id,
  patientName: r.patient_name,
  phone: r.phone,
  age: r.age,
  language: r.language,
  livesWith: r.lives_with,
  ...(r.family ? { familyContact: r.family } : {}),
});

export async function buildWorklist(db: Db, session: StaffSession): Promise<Worklist> {
  const { clinicId, today } = session;
  const [tasks, messages, plans, callbacks, visits, steps, accepted, cancelled] = await Promise.all([
    many<TaskRow & PatientColumns & { contacts: Contact[]; travel: TravelHelp | null }>(
      db,
      `select t.*, ${PATIENT_SQL}, ${CONTACTS_SQL} as contacts, ${TRAVEL_SQL} as travel
       from tasks t join patients p on p.id = t.patient_id
       where t.clinic_id = $1 and not p.archived and t.state not in ('suggested', 'confirmed', 'cancelled')`,
      [clinicId],
    ),
    many<PatientColumns & { id: string; body: string | null; intent: Intent; urgent: boolean; at: Date; task_id: string | null; safety_sign: SafetyAnswer | null }>(
      db,
      `select m.id, m.body, m.intent, m.urgent, m.at, m.task_id, m.safety_sign, ${PATIENT_SQL}
       from messages m join patients p on p.id = m.patient_id
       where m.clinic_id = $1 and not p.archived and m.handoff and m.resolved_at is null`,
      [clinicId],
    ),
    many<PatientColumns & { id: string; created_at: Date; tasks: number }>(
      db,
      `select pl.id, pl.created_at, ${PATIENT_SQL},
              (select count(*)::int from tasks t where t.plan_id = pl.id and t.state = 'suggested') as tasks
       from plans pl join patients p on p.id = pl.patient_id
       where pl.clinic_id = $1 and not p.archived and pl.status = 'draft'`,
      [clinicId],
    ),
    many<PatientColumns & { id: string; reason: CallbackReason; created_at: Date }>(
      db,
      `select r.id, r.reason, r.created_at, ${PATIENT_SQL}
       from callback_requests r join patients p on p.id = r.patient_id and p.clinic_id = r.clinic_id
       where r.clinic_id = $1 and not p.archived and r.resolved_at is null`,
      [clinicId],
    ),
    many<PatientColumns & { id: string; day: IsoDate; purpose: AppointmentPurpose; missed_reason: MissedReason | null }>(
      db,
      `select a.id, a.day, a.purpose, a.missed_reason, ${PATIENT_SQL}
       from appointments a join patients p on p.id = a.patient_id and p.clinic_id = a.clinic_id
       where a.clinic_id = $1 and not p.archived and a.status = 'no_show' and a.missed_at is not null and a.missed_closed_at is null`,
      [clinicId],
    ),
    currentSteps(db, clinicId),
    acceptances(db, clinicId),
    unseenCancellations(db, session),
  ]);

  const items: WorklistItem[] = [];

  for (const task of tasks) {
    const judged = judgeTask(
      {
        kind: task.kind, state: task.state, dueOn: task.due_on, approvedAt: task.approved_at?.toISOString() ?? null,
        helpReason: task.help_reason, livesWith: task.lives_with, contacts: task.contacts, familyContact: task.family,
      },
      today,
    );
    if (!judged) continue;
    const last = task.contacts[0];
    items.push({
      key: `task:${task.id}`, type: 'task', taskId: task.id, ...person(task),
      title: staffTitle(task), kind: task.kind, state: task.state, dueOn: task.due_on,
      daysOverdue: task.due_on ? Math.max(0, daysBetween(task.due_on, today)) : 0,
      ...judged,
      ...(task.help_reason ? { helpReason: task.help_reason as HelpReason } : {}),
      ...(task.help_note ? { helpNote: task.help_note } : {}),
      ...(task.travel ? { travel: task.travel } : {}),
      // The doctor reads reports and talks to those who said no.
      assignee: ['report_to_review', 'declined'].includes(judged.reason) ? 'doctor' : task.assignee,
      lastContactAt: last ? new Date(last.at).toISOString() : null,
      lastContactOutcome: last?.outcome ?? null,
    });
  }

  for (const message of messages) {
    const judged = judgeMessage({ ...message, safetySign: message.safety_sign });
    items.push({
      key: `message:${message.id}`, type: 'message', messageId: message.id, taskId: message.task_id, ...person(message),
      // The patient's own words, so staff know what to call about.
      title: message.body ?? 'Question from the patient', kind: null, state: null,
      dueOn: toIsoDate(message.at), daysOverdue: 0, ...judged,
      assignee: judged.priority <= 2 ? 'doctor' : 'coordinator', lastContactAt: null, lastContactOutcome: null,
    });
  }

  for (const plan of plans) {
    items.push({
      key: `plan:${plan.id}`, type: 'plan', planId: plan.id, taskId: null, ...person(plan),
      title: 'Draft care plan', kind: null, state: null, dueOn: toIsoDate(plan.created_at), daysOverdue: 0,
      ...judgePlan(plan.tasks, daysBetween(toIsoDate(plan.created_at), today)),
      assignee: 'doctor', lastContactAt: null, lastContactOutcome: null,
    });
  }

  for (const visit of visits) {
    items.push({
      key: `visit:${visit.id}`, type: 'visit', taskId: null, missedVisit: { id: visit.id, reason: visit.missed_reason }, ...person(visit),
      title: `Missed ${VISIT[visit.purpose]}`, kind: null, state: null, dueOn: visit.day, daysOverdue: 0,
      ...judgeMissedVisit(visit.day, visit.missed_reason),
      assignee: 'coordinator', lastContactAt: null, lastContactOutcome: null,
    });
  }

  // One call can settle both, so a callback joins the call already on the list. Only without one is it an item of its own.
  items.sort(compareItems);
  for (const row of callbacks) {
    const judged = judgeCallback(row.reason);
    const callback = { id: row.id, reason: row.reason, reasonText: judged.reasonText, at: row.created_at.toISOString() };
    const call = items.find((i) => i.patientId === row.patient_id && CALLS.includes(i.nextAction));
    if (call) {
      call.callback = callback;
      if (judged.priority < call.priority) call.priority = judged.priority;
      continue;
    }
    items.push({
      key: `callback:${row.id}`, type: 'callback', callback, taskId: null, ...person(row),
      title: 'Call back', kind: null, state: null, dueOn: toIsoDate(row.created_at), daysOverdue: 0, ...judged,
      assignee: 'coordinator', lastContactAt: null, lastContactOutcome: null,
    });
  }

  for (const item of items) {
    const owner = steps.get(item.key);
    if (owner) Object.assign(item, { owner, assignee: owner.role });
    const acceptance = item.messageId && accepted.get(item.messageId);
    if (acceptance) item.accepted = acceptance;
  }

  items.sort(compareItems);
  const count = (test: (i: WorklistItem) => boolean) => items.filter(test).length;
  return {
    today,
    // For messages, plans, callbacks and visits the date was only used for sorting: they are not "due".
    items: items.map((i) => (i.type === 'task' ? i : { ...i, dueOn: null })),
    counts: {
      urgent: count((i) => i.priority === 1),
      help: count((i) => i.reason === 'help_requested'),
      overdue: count((i) => i.daysOverdue > 0 && (OPEN_STATES as readonly (TaskState | null)[]).includes(i.state)),
      review: count((i) => i.reason === 'report_to_review'),
      dueSoon: count((i) => i.reason === 'due_soon'),
      callbacks: callbacks.length,
    },
    cancelled,
  };
}
