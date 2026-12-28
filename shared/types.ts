/**
 * Types shared by the API and the web app.
 *
 * Everything that crosses the network is described here, so a change in the
 * API breaks the web build instead of breaking a patient's screen.
 */

// ---------------------------------------------------------------------------
// Basic vocabularies
// ---------------------------------------------------------------------------

/** Languages the patient can read. */
export type Lang = 'en' | 'hi' | 'kn';
export const LANGS: readonly Lang[] = ['en', 'hi', 'kn'];

/** Languages a patient can type or speak. Hinglish is Hindi in Latin script. */
export type InputLang = Lang | 'hinglish';

/** One text in every language we support. */
export type Localized = Record<Lang, string>;

export type TextSize = 'normal' | 'large' | 'xlarge';
export type Role = 'doctor' | 'coordinator' | 'patient' | 'caregiver';
export type StaffRole = Extract<Role, 'doctor' | 'coordinator'>;
export type LivesWith = 'alone' | 'spouse' | 'family';

export type TaskKind = 'vaccine' | 'test' | 'visit';

export type TaskState =
  | 'suggested' // drafted, only the clinic can see it
  | 'approved' // the doctor approved it, the patient can see it
  | 'understood' // the patient said the instruction is clear
  | 'arranged' // someone has booked or organised it
  | 'needs_help' // the patient or caregiver asked for help
  | 'done_reported' // the patient says it is done; NOT counted as complete
  | 'done_elsewhere' // done at another clinic or lab; the clinic still has to confirm it
  | 'report_received' // tests only: the clinic has the report
  | 'reviewed' // tests only: the doctor has read the report
  | 'confirmed' // the clinic confirmed it; the only state that counts
  | 'declined' // the patient said no
  | 'cancelled'; // the clinic withdrew it

/** 'feel_fine' = "I feel fine, do I still need it?". The clinic answers that, never the software. */
export type HelpReason =
  | 'feel_fine' | 'transport' | 'cost' | 'fear' | 'not_clear' | 'alone' | 'other';
export const HELP_REASONS: readonly HelpReason[] = [
  'feel_fine', 'transport', 'cost', 'fear', 'not_clear', 'alone', 'other',
];

export type TemplateKey =
  | 'flu_vaccine' | 'pneumococcal_vaccine' | 'shingles_vaccine'
  | 'hba1c_test' | 'fasting_sugar_test' | 'lipid_test' | 'kidney_test'
  | 'cbc_test' | 'thyroid_test' | 'urine_acr_test'
  | 'eye_check' | 'foot_check' | 'bp_check' | 'ecg_test' | 'bone_density_test'
  | 'dietician_visit' | 'physio_visit' | 'follow_up_visit' | 'home_sample'
  | 'custom';

export type FeatureKey = 'plan_drafter' | 'report_explainer' | 'patient_qa';
export type Features = Record<FeatureKey, boolean>;

/** Dates are 'YYYY-MM-DD' (India time). Timestamps are ISO 8601 strings. */
export type IsoDate = string;
export type IsoTime = string;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export type ErrorCode =
  | 'bad_request' | 'unauthorized' | 'forbidden' | 'feature_off'
  | 'consent_required' | 'not_found' | 'invalid_transition' | 'conflict'
  | 'too_large' | 'rate_limited' | 'internal';

export interface ApiError {
  error: { code: ErrorCode; message: string };
}

// ---------------------------------------------------------------------------
// Demo and session
// ---------------------------------------------------------------------------

export interface DemoStart {
  sandboxId: string;
  expiresAt: IsoTime;
  sessions: { doctor: string; coordinator: string };
  demoPatients: Array<{ id: string; name: string; language: Lang; patientToken: string }>;
}

export interface Me {
  role: Role;
  clinic: { id: string; name: string; phone: string; features: Features };
  /** Set for doctor and coordinator sessions. */
  user?: { id: string; name: string };
  /** Set for patient and caregiver sessions. */
  patient?: { id: string; name: string; language: Lang; textSize: TextSize };
  /**
   * Set while patient questions are switched on: the feature is a trial and
   * should stay off in a pilot until a clinician has tested it.
   */
  patientQaTrial?: true;
  /** freeText: demos may send typed questions and notes to the provider. generalAnswers: only general questions that name no person. */
  mode: { llm: boolean; freeText: boolean; generalAnswers?: boolean; provider?: string; engine: string };
  /** Today's date on the demo clock. */
  today: IsoDate;
  expiresAt: IsoTime;
}

// ---------------------------------------------------------------------------
// Clinic side
// ---------------------------------------------------------------------------

export type WorklistReason =
  | 'red_flag_message' // P1 patient described an emergency sign
  | 'help_requested' // P2 patient asked for help with a task
  | 'question_for_clinic' // P2 or P3 a question only the clinic may answer
  | 'report_to_review' // P2 doctor must read a report
  | 'overdue_long' // P2 more than 7 days late (or any delay if living alone)
  | 'overdue' // P3 1 to 7 days late
  | 'unreachable' // P3 two calls without an answer, or marked unreachable
  | 'declined' // P3 patient said no; talk to them
  | 'confirm_done' // P3 patient says done (here or elsewhere); clinic must confirm
  | 'plan_to_approve' // P3 draft plan is waiting for the doctor
  | 'close_after_review' // P4 report reviewed; tell the patient and close
  | 'due_soon' // P4 due within 3 days and not arranged
  | 'not_opened' // P4 approved 2+ days ago, patient has not said it is clear
  | 'callback_requested' // P2 patient asked the clinic to call
  | 'reminder_unanswered' // P3 reminder tries ended without reaching them
  | 'visit_missed' // P3 a booked visit was missed; ask why and book again
  | 'recently_contacted' // P5 late or due soon, but someone reached them today
  | 'no_date'; // P5 approved without a due date

export type WorklistType = 'task' | 'message' | 'plan' | 'callback' | 'visit';
export const MISSED_REASONS = ['forgot', 'transport', 'unwell', 'cost', 'not_wanted', 'not_reached', 'other'] as const;
export type MissedReason = (typeof MISSED_REASONS)[number];
/** The named person who takes the next step on a work item, and the day it is planned for. */
export interface WorkOwner { id: string; name: string; role: StaffRole; nextOn: IsoDate }
export interface StaffName { id: string; name: string; role: StaffRole }
/** Why a callback is open. The last three come from a simulated reminder call. */
export type CallbackReason = 'requested' | 'change_visit' | 'needs_help' | 'no_answer' | 'wrong_number';
export interface OpenCallback { id: string; reason: CallbackReason; reasonText: string; at: IsoTime }
export type Priority = 1 | 2 | 3 | 4 | 5;

/** The one thing that moves a worklist item forward. */
export type NextAction =
  | 'call_now' // urgent message
  | 'call' // speak to the patient
  | 'return_call' // answer a callback, then mark it handled
  | 'try_other_time' // no answer so far: another time of day, or the family contact
  | 'arrange' // organise transport, a slot or a home visit
  | 'answer' // reply to a question, then close it
  | 'confirm' // check that it was really done
  | 'mark_received' // a test is reported done; get the report
  | 'review' // doctor reads the report
  | 'close' // confirm after the review
  | 'approve_plan'
  | 'rebook' // ask why the visit was missed, then book again
  | 'set_date';

/** Someone the patient shares with. The phone is there only if the patient agreed that the clinic may call it. */
export interface FamilyContact {
  name: string;
  relation: string;
  phone?: string;
}

export const TRAVEL_HOW = ['family', 'clinic', 'taxi', 'home_visit', 'other'] as const;
export type TravelHow = (typeof TRAVEL_HOW)[number];
export interface TravelHelp {
  status: 'arranging' | 'arranged';
  how: TravelHow | null;
  on: IsoDate | null;
}

/** An approved task that a coordinator cancelled and the doctor has not seen yet. */
export interface CancelledTask {
  id: string;
  taskId: string;
  patientId: string;
  patientName: string;
  title: string;
  by: string;
  note: string | null;
  at: IsoTime;
}

export type TeachBack = 'clear' | 'not_clear';

export interface WorklistItem {
  /** Stable key for lists: "task:<id>", "message:<id>", "plan:<id>", "callback:<id>" or "visit:<id>". */
  key: string;
  type: WorklistType;
  /** Set for type 'task', and for messages that are about one task. */
  taskId: string | null;
  messageId?: string;
  planId?: string;
  /** The patient's open callback. It sits on the call staff already have to make, or is an item of its own. */
  callback?: OpenCallback;
  patientId: string;
  patientName: string;
  /** Synthetic number that can never be dialled. */
  phone: string;
  age: number;
  language: Lang;
  livesWith: LivesWith;
  title: string;
  kind: TaskKind | null;
  state: TaskState | null;
  dueOn: IsoDate | null;
  daysOverdue: number;
  priority: Priority;
  reason: WorklistReason;
  /** One plain English sentence that says why this is on the list. */
  reasonText: string;
  nextAction: NextAction;
  helpReason?: HelpReason;
  helpNote?: string;
  /** Active caregiver the patient agreed to share with, if any. */
  familyContact?: FamilyContact;
  /** Set once staff took up the patient's need for travel. */
  travel?: TravelHelp;
  assignee: StaffRole;
  /** Missing while nobody is named. */
  owner?: WorkOwner;
  /** Only for urgent messages. Missing while nobody has accepted it, also when an owner is named. */
  accepted?: Acceptance;
  /** For type 'visit'. */
  missedVisit?: { id: string; reason: MissedReason | null };
  lastContactAt: IsoTime | null;
  lastContactOutcome: ContactOutcome | null;
}

export interface Worklist {
  today: IsoDate;
  items: WorklistItem[];
  counts: { urgent: number; help: number; overdue: number; review: number; dueSoon: number; callbacks: number };
  /** Only for the doctor. */
  cancelled: CancelledTask[];
}

export interface PatientSummary {
  id: string;
  name: string;
  phone: string;
  phoneVerified?: boolean;
  birthDate?: string|null;
  gender?: ''|'female'|'male'|'other'|'prefer_not_to_say';
  address?: string;
  emergencyName?: string;
  emergencyPhone?: string;
  assignedDoctorId?: string|null;
  age: number;
  language: Lang;
  textSize: TextSize;
  livesWith: LivesWith;
  /** Short non-clinical context, for example "Son lives in Pune". */
  about: string;
  synthetic: true;
  openTasks: number;
  confirmedTasks: number;
  overdueTasks: number;
  nextDueOn: IsoDate | null;
  portalStatus: 'connected' | 'approval_pending' | 'invite_ready' | 'record_only';
}

export interface TransitionOption {
  to: TaskState;
  /** True when a note is expected with this change (UI should ask for one). */
  noteExpected: boolean;
}

export interface ClinicTask {
  id: string;
  planId: string;
  patientId: string;
  templateKey: TemplateKey;
  kind: TaskKind;
  title: string;
  state: TaskState;
  dueOn: IsoDate | null;
  assignee: StaffRole;
  /** Set when the whole patient is loaded and someone is named. */
  owner?: WorkOwner;
  doctorNote: string | null;
  sourceQuote: string | null;
  sourceStart: number | null;
  sourceEnd: number | null;
  confidence: number | null;
  flags: SuggestionFlag[];
  edited: boolean;
  helpReason: HelpReason | null;
  helpNote: string | null;
  helpSince: IsoTime | null;
  approvedAt: IsoTime | null;
  understoodAt: IsoTime | null;
  confirmedAt: IsoTime | null;
  /** True when it was done at another clinic or lab. */
  doneElsewhere: boolean;
  updatedAt: IsoTime;
  /** Changes the signed-in user may make now. Draw buttons from this list. */
  allowed: TransitionOption[];
  /** Answers staff may record for the patient now (POST .../phone-answer). */
  phoneAnswers: PhoneAnswer[];
  /** Whether the patient could say the task back in their own words. Null when nobody asked. */
  teachBack: { result: TeachBack; at: IsoTime } | null;
  travel: TravelHelp | null;
  contacts: Contact[];
}

export type ContactChannel = 'call' | 'whatsapp' | 'visit';
export type ContactOutcome = 'reached' | 'no_answer' | 'unreachable' | 'arranged' | 'done';

export interface Contact {
  id: string;
  channel: ContactChannel;
  outcome: ContactOutcome;
  note: string | null;
  by: string;
  at: IsoTime;
}

/**
 * What the patient said on a phone call, recorded by staff. For people without
 * a smartphone. The history always shows that staff recorded it by phone.
 */
export type PhoneAnswer =
  | 'understood' | 'done_here' | 'done_elsewhere' | 'needs_help' | 'feel_fine' | 'declined' | 'no_answer';
export const PHONE_ANSWERS: readonly PhoneAnswer[] = [
  'understood', 'done_here', 'done_elsewhere', 'needs_help', 'feel_fine', 'declined', 'no_answer',
];

export type PlanEngine = 'rules' | 'manual' | `llm:${string}`;

export interface Plan {
  id: string;
  status: 'draft' | 'approved' | 'discarded';
  engine: PlanEngine;
  noteText: string;
  createdAt: IsoTime;
  createdBy: string;
  approvedAt: IsoTime | null;
  approvedBy: string | null;
}

export type SuggestionFlag =
  | 'due_not_stated' // the note gives no date; the doctor should set one
  | 'due_from_followup' // tied to the review visit ("review with reports")
  | 'due_unclear' // words like "after Diwali" that we do not turn into a date
  | 'due_in_past' // the written date is before today
  | 'conditional' // "if", "SOS", "consider"
  | 'maybe_negated' // wording is close to a "no"; please check
  | 'low_confidence'
  | 'repeats'; // the note asks for this at an interval; only the next one is drafted

export interface Suggestion {
  taskId: string;
  templateKey: TemplateKey;
  kind: TaskKind;
  title: string;
  dueInDays: number | null;
  dueOn: IsoDate | null;
  /** Exact characters noteText.slice(sourceStart, sourceEnd). Empty for manual tasks. */
  sourceQuote: string;
  sourceStart: number;
  sourceEnd: number;
  confidence: number;
  flags: SuggestionFlag[];
}

export type UnmatchedWhy =
  | 'medicine_left_to_prescription'
  | 'diagnosis_or_finding'
  | 'already_done'
  | 'negated'
  | 'conditional'
  | 'advice_not_tracked'
  | 'not_recognised';

export interface Unmatched {
  text: string;
  start: number;
  end: number;
  why: UnmatchedWhy;
}

export type DraftWarning =
  | 'no_tasks_found'
  | 'llm_unavailable_used_rules'
  | 'llm_output_partly_rejected'
  | 'instruction_like_text_ignored'
  | 'duplicate_of_open_task';

export interface DraftResult {
  planId: string;
  engine: PlanEngine;
  noteText: string;
  suggestions: Suggestion[];
  unmatched: Unmatched[];
  warnings: DraftWarning[];
}

/** Body for a plan or task written by hand (works with plan_drafter off). */
export interface ManualTaskInput {
  templateKey: TemplateKey;
  /** Required when templateKey is 'custom'. */
  title?: string;
  dueOn?: IsoDate | null;
  doctorNote?: string;
}

export interface PatientLinks {
  /** Path with the token in the fragment, for example "/p#t=...". Shown once. */
  patientLink: string;
  /** Path of the print page, "/p/print#t=...". */
  printLink: string;
}

export interface ApproveResult extends PatientLinks {
  planId: string;
  approved: number;
  removed: number;
}

export type ReportKind =
  | 'hba1c' | 'sugar' | 'lipid' | 'kidney' | 'cbc' | 'thyroid' | 'urine_acr' | 'other';
export const REPORT_KINDS: readonly ReportKind[] = [
  'hba1c', 'sugar', 'lipid', 'kidney', 'cbc', 'thyroid', 'urine_acr', 'other',
];

export interface ReportValue {
  key: string;
  name: string;
  value: number;
  /** Set when the lab printed "<20" or ">150" instead of an exact number. */
  comparator?: '<' | '>';
  unit: string | null;
  refLow: number | null;
  refHigh: number | null;
  /** Compared only with the range printed on the report. No range: 'unknown'. */
  flag: 'below' | 'within' | 'above' | 'unknown';
  sourceQuote: string;
  confidence: number;
}

/** How the text got here, as told by the browser that read the file. */
export const IMPORT_WARNINGS = ['read_from_scan', 'scan_unclear', 'text_cut_off'] as const;
export type ImportWarning = (typeof IMPORT_WARNINGS)[number];

export type ReportWarning =
  | ImportWarning
  | 'no_values_found'
  | 'range_missing'
  | 'unit_missing'
  | 'value_looks_wrong'
  | 'lab_flag_disagrees'
  | 'duplicate_value'
  | 'instruction_like_text_ignored';

export interface ReportDraft {
  reportId: string;
  values: ReportValue[];
  draftExplanation: Localized;
  warnings: ReportWarning[];
}

export interface ClinicReport {
  id: string;
  taskId: string | null;
  kind: ReportKind;
  text: string;
  values: ReportValue[];
  warnings: ReportWarning[];
  draftExplanation: Localized;
  status: 'draft' | 'released';
  explanation: Localized | null;
  note: string | null;
  createdAt: IsoTime;
  releasedAt: IsoTime | null;
}

export interface ClinicMessage {
  id: string;
  /** Null when the question was answered from the plan: we keep only the intent. */
  text: string | null;
  lang: Lang;
  via: 'voice' | 'text';
  from: 'patient' | 'caregiver';
  intent: Intent;
  handoff: boolean;
  urgent: boolean;
  taskId: string | null;
  at: IsoTime;
  resolvedAt: IsoTime | null;
}

/** How long a family link works. The patient chooses, and can stop it sooner. */
export const LINK_DAYS = [7, 30] as const;
export type LinkDays = (typeof LINK_DAYS)[number];
export type ConsentPurpose = 'caregiver_share' | 'voice';

export interface ConsentRecord {
  id: string;
  purpose: ConsentPurpose;
  granted: boolean;
  caregiverId: string | null;
  at: IsoTime;
  revokedAt: IsoTime | null;
}

export interface Caregiver {
  id: string;
  name: string;
  relation: string;
  canAct: boolean;
  scheduleAccess: boolean;
  /** Given by the patient, who agreed that the clinic may call it. */
  phone: string | null;
  since: IsoTime;
  /** When their newest link stops working. Null when no link works now. */
  linkExpiresAt: IsoTime | null;
  /** Null while access is active. */
  revokedAt: IsoTime | null;
}

export interface AuditEntry {
  id: string;
  at: IsoTime;
  actorRole: Role | 'system';
  actorName: string;
  /** For example "task.transition", "plan.approve", "consent.revoke". */
  action: string;
  taskId: string | null;
  /** Codes only (states, reasons, counts). Never free text. */
  detail: Record<string, string | number | boolean | null>;
}

export interface PatientDetail {
  today: IsoDate;
  patient: PatientSummary;
  plans: Plan[];
  tasks: ClinicTask[];
  reports: ClinicReport[];
  messages: ClinicMessage[];
  consents: ConsentRecord[];
  caregivers: Caregiver[];
  audit: AuditEntry[];
}

export interface ClinicWeek {
  /** Monday and Sunday. */
  from: IsoDate;
  to: IsoDate;
  /** Patients whose plan the doctor approved. */
  recommended: number;
  opened: number;
  cleared: number;
  /** Items whose two working days ended this week, and how many of them were cleared in time. */
  due: number;
  onTime: number;
  /** 'closed': the clinic had no working day that week. */
  result: 'running' | 'kept' | 'missed' | 'closed';
}

export interface ReviewItem { key: string; patientId: string; patientName: string; title: string; reasonText: string; openedOn: IsoDate; owner?: WorkOwner }

export interface ClinicReview {
  today: IsoDate;
  /** Newest first. */
  weeks: ClinicWeek[];
  drifting: boolean;
  /** Not acted on within two working days, or the planned date has passed. Longest wait first. */
  stuck: ReviewItem[];
  /** Newer items that nobody is named for yet. */
  unowned: ReviewItem[];
  owners: Array<{ name: string; items: number }>;
}

/** What a workspace admin sees: counts only, no patients. */
export interface ClinicFollowUp { id: string; name: string; weeks: ClinicWeek[]; drifting: boolean; open: number; stuck: number }

export type VaccineKey = Extract<TemplateKey, 'flu_vaccine' | 'pneumococcal_vaccine' | 'shingles_vaccine'>;

/** One dose this clinic knows about. */
export interface VaccineDose {
  on: IsoDate;
  /** 'task': confirmed on the patient's plan. 'recorded': the doctor wrote down an earlier dose. */
  from: 'task' | 'recorded';
}

/** A vaccine the doctor may want to discuss. The patient never sees this. */
export interface VaccineItem {
  vaccine: VaccineKey;
  title: string;
  dose: number;
  status: 'due' | 'coming_up';
  /** Null when no earlier dose is recorded, so there is no date to count from. */
  dueOn: IsoDate | null;
  reason: string;
  last: VaccineDose | null;
  source: { name: string; url: string };
}

export const VACCINE_REASONS = ['already_given', 'complete', 'not_suitable', 'patient_declined', 'later'] as const;
/** Why the doctor took a vaccine off the list. 'already_given' records a dose with its date. */
export type VaccineReason = (typeof VACCINE_REASONS)[number];

export interface VaccineDecision {
  id: string;
  vaccine: VaccineKey;
  title: string;
  reason: VaccineReason;
  /** The dose date, for 'already_given'. */
  givenOn: IsoDate | null;
  /** The vaccine comes back on the list on this day. Null: not until the doctor puts it back. */
  until: IsoDate | null;
  note: string | null;
  by: string;
  at: IsoTime;
}

export interface PatientVaccines {
  items: VaccineItem[];
  /** Already on a draft or an open plan, so not on the list. */
  onPlan: Array<{ vaccine: VaccineKey; title: string; planId: string; draft: boolean }>;
  decisions: VaccineDecision[];
}

export interface VaccineListRow {
  patientId: string;
  patientName: string;
  age: number;
  /** The next booked visit, today or later. */
  nextVisitOn: IsoDate | null;
  items: VaccineItem[];
}

export interface Ratio {
  num: number;
  den: number;
  /** num / den, or null when den is 0. */
  rate: number | null;
  definition: string;
}

export interface Metrics {
  window: { from: IsoDate; to: IsoDate };
  operations: {
    completion: Array<{ date: IsoDate; due: number; confirmed: number }>;
    completionDefinition: string;
    /** `unrecorded`: the visit time has passed and staff have not said what happened. */
    appointments: { booked: number; completed: number; cancelled: number; noShow: number; unrecorded: number; attendance: Ratio };
    reminders: {
      attempts: number; responses: number; escalated: number; response: Ratio;
      outcomes: { understood: number; needsHelp: number; stop: number; noAnswer: number; wrongNumber: number };
    };
    engagement: { patients: number; actions: number; caregiverActions: number; engaged: Ratio };
  };
  /** Confirmed (here or elsewhere), out of approved tasks whose due date has passed. */
  northStar: Ratio & { confirmedHere: number; confirmedElsewhere: number };
  /**
   * Leading metric: the clinic knows what happened. Confirmed, or a reason is
   * recorded (help asked, declined, unreachable). Same denominator.
   */
  knownOutcome: Ratio & { helpAsked: number; declined: number; unreachable: number };
  onTime: Ratio;
  /** byPhone: of `num`, how many staff recorded on a call for the patient. */
  understood: Ratio & { byPhone: number };
  helpResolved: Ratio & { medianHours: number | null };
  draft: {
    suggested: number;
    approvedUnchanged: number;
    edited: number;
    removed: number;
    pending: number;
    definition: string;
  };
  byLanguage: Array<{ language: Lang; num: number; den: number; rate: number | null }>;
  funnel: Array<{ stage: 'approved' | 'understood' | 'done_reported' | 'confirmed'; count: number }>;
  funnelDefinition: string;
  /** One row per day in the last 14 days, oldest first. */
  activeDays: Array<{ date: IsoDate; actions: number }>;
  activeDaysDefinition: string;
  questions: { total: number; handedOff: number; urgent: number; definition: string };
  staffMinutes: { measured: false; definition: string };
}

// ---------------------------------------------------------------------------
// Patient and caregiver side
// ---------------------------------------------------------------------------

/** Where a task stands, in the few words the patient sees. */
export type PatientStep =
  | 'to_do' | 'arranged' | 'help_coming' | 'waiting_for_clinic' | 'done' | 'declined';

/**
 * What a patient or caregiver can send. 'undo' takes back their own help
 * request or "done", as long as the clinic has not acted on it.
 */
export type PatientMove = TaskState | 'undo';

export interface PatientTask {
  id: string;
  templateKey: TemplateKey;
  kind: TaskKind;
  /** Approved template title in the requested language, or the doctor's own words. */
  title: string;
  /** Set when the doctor changed the title; shown as "Your doctor wrote: ...". */
  doctorTitle?: string;
  what: string;
  why: string;
  prepare: string[];
  dueOn: IsoDate | null;
  /** Ready to show and to read aloud, for example "By Tuesday, 5 January". */
  dueText: string;
  overdue: boolean;
  state: TaskState;
  step: PatientStep;
  /** Progress line, already in the requested language. */
  steps: Array<{ key: string; label: string; done: boolean }>;
  /** The doctor's own words, shown as written and not translated. */
  doctorNote?: string;
  helpReason?: HelpReason;
  /** Travel the clinic is arranging or has arranged. */
  travel?: TravelHelp;
  /** Changes this person may make now. Draw buttons from this list. */
  allowed: PatientMove[];
}

export interface PatientReport {
  id: string;
  kind: ReportKind;
  /** Released by the doctor, in the requested language. */
  explanation: string;
  note?: string;
  releasedAt: IsoTime;
}

/** Weekly opening hours. Days run from 0 (Sunday) to 6. */
export interface ClinicOpenHours {
  days: number[];
  opens: string;
  closes: string;
}

export interface PatientHome {
  role: 'patient' | 'caregiver';
  lang: Lang;
  today: IsoDate;
  patient: { name: string; language: Lang; textSize: TextSize };
  /** Set for caregiver sessions: who is looking. `patient.name` shared the plan. */
  viewer?: { name: string; relation: string; scheduleAccess: boolean };
  clinic: { name: string; phone: string; doctorName: string; hours: ClinicOpenHours | null; hoursText: string };
  tasks: PatientTask[];
  reports: PatientReport[];
  /** Consent to share is for the whole plan, not per task. Empty for caregivers. */
  caregivers: Caregiver[];
  /** Voice consent of the person who is looking. */
  consents: { voice: boolean };
  /** False only for a caregiver with view-only access. */
  canAct: boolean;
  qaEnabled: boolean;
}

export type Intent =
  | 'task_list' | 'task_detail' | 'when_due' | 'how_prepare' | 'mark_done'
  | 'done_elsewhere' | 'feel_fine_question'
  | 'need_help_transport' | 'need_help_cost' | 'need_help_general'
  | 'book_or_change' | 'report_status' | 'repeat_or_louder' | 'call_clinic'
  | 'medicine_question' | 'symptom_or_diagnosis' | 'red_flag'
  | 'self_harm' // urgent, with its own answer (14416 and 112)
  | 'greeting_thanks' | 'out_of_scope';

export const INTENTS: readonly Intent[] = [
  'task_list', 'task_detail', 'when_due', 'how_prepare', 'mark_done',
  'done_elsewhere', 'feel_fine_question',
  'need_help_transport', 'need_help_cost', 'need_help_general',
  'book_or_change', 'report_status', 'repeat_or_louder', 'call_clinic',
  'medicine_question', 'symptom_or_diagnosis', 'red_flag', 'self_harm',
  'greeting_thanks', 'out_of_scope',
];

/**
 * A button the UI may offer after an answer. Free text never changes a task by
 * itself: the person has to press the button.
 */
export type SuggestedAction =
  | { type: 'transition'; taskId: string; to: TaskState; helpReason?: HelpReason }
  | { type: 'call_clinic' }
  | { type: 'call_emergency'; number: '112' | '14416' }
  | { type: 'repeat_louder' };

export const ASK_KNOWLEDGE_TOPICS = [
  'fever', 'cold_cough', 'cough', 'dehydration', 'blood_pressure', 'diabetes', 'hba1c', 'blood_test', 'vaccination', 'headache', 'diarrhea',
  'cholesterol', 'kidney_test', 'cbc', 'thyroid_test', 'urine_acr', 'ecg', 'bone_density', 'blood_sugar', 'eye_check', 'foot_check',
] as const;
export type AskKnowledgeTopic = typeof ASK_KNOWLEDGE_TOPICS[number];

/** The emergency signs a patient can tap when Saathi was not sure what a message meant. */
export const SAFETY_SIGNS = ['chest_pain', 'breathing', 'stroke', 'bleeding', 'fainted', 'wrong_dose', 'reading', 'self_harm'] as const;
export type SafetySign = (typeof SAFETY_SIGNS)[number];
export type SafetyAnswer = SafetySign | 'none';

export interface AskResult {
  messageId: string;
  intent: Intent;
  confidence: number;
  answer: string;
  answerLang: Lang;
  /** ai_general: written by a language model, for a general question only. */
  answerSource: { type: 'approved_plan' | 'fixed_template' | 'ai_general' | 'none'; taskId?: string };
  handoff: boolean;
  urgent: boolean;
  engine: string;
  knowledge?: { topic: AskKnowledgeTopic; name: string; url: string; detail: boolean };
  evidence?: AskEvidence[];
  suggestedAction?: SuggestedAction;
  /** The rules may have missed an emergency here: ask with buttons before anything else. */
  safetyCheck?: true;
  /** The clinic has this message, but it is closed right now. */
  clinicClosed?: true;
}

/** An urgent message nobody at the clinic has accepted. */
export interface OpenAlert {
  messageId: string;
  at: IsoTime;
  /** It has waited longer than the clinic allows. */
  late: boolean;
  /** Who looked at it first. Looking is not accepting. */
  openedBy?: string;
}
export interface OpenAlerts {
  alerts: OpenAlert[];
  /** Urgent messages a colleague asks the signed-in person to take over. */
  offers: { messageId: string; from: string }[];
  /** How many browsers of this clinic can be rung. With 0, urgent messages are only on the screen. */
  receivers: number;
}
/** The staff member who said "I'll handle this" to an urgent message. */
export interface Acceptance {
  by: StaffName;
  at: IsoTime;
  /** Asked to take over. Until they accept, `by` stays responsible. */
  offeredTo?: StaffName;
}

export interface AlertSettings {
  /** The site's public key, which the browser needs to accept alerts. */
  publicKey: string;
  afterHoursId: string | null;
  secondId: string | null;
  waitMinutes: number;
  /** `ready` means this person turned alerts on in at least one browser. */
  staff: (StaffName & { ready: boolean })[];
  hoursSet: boolean;
}

/** A cited passage or authenticated record viewed through the patient portal. */
export type AskEvidence =
  | { kind: 'health_reference'; name: string; url: string }
  | { kind: 'care' | 'reports' | 'appointments'; recordId?: string; label?: string; date?: IsoTime | IsoDate };

export interface ConsentResult {
  consentId: string;
  purpose: ConsentPurpose;
  granted: boolean;
  /** Only when a caregiver was just added. The link is shown once. */
  caregiver?: { id: string; token: string; link: string; expiresAt: IsoTime };
}

export interface Health {
  ok: boolean;
  db: boolean;
  version: string;
  llm: boolean;
}

export type AppointmentPurpose = 'follow_up' | 'consultation' | 'report_review' | 'other';
export type AppointmentStatus = 'booked' | 'completed' | 'cancelled' | 'no_show';
export type VisitReply = 'coming' | 'change';
export interface AppointmentBlock { id: string; day: IsoDate; slot: string }
export interface Appointment {
  id: string;
  patientId: string;
  patientName?: string;
  day: IsoDate;
  slot: string;
  minutes: number;
  purpose: AppointmentPurpose;
  status: AppointmentStatus;
  /** What the patient or a helper said about this booking. Moving the visit clears it. */
  patientReply: VisitReply | null;
  doctorId?: string | null;
  doctorName?: string | null;
  /** Staff only. Goes up when the visit moves. Send it back with a change so a stale screen cannot overwrite a newer one. */
  revision?: number;
}
