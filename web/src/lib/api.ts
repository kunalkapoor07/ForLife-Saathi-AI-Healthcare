import type { ClinicSchedule } from '../../../shared/appointments.ts';
import type { Appointment, AppointmentBlock, AppointmentPurpose, AppointmentStatus, LinkDays, VisitReply } from '../../../shared/types.ts';
import type {
  Acceptance,
  AlertSettings, ApproveResult, AskKnowledgeTopic, AskResult, Caregiver, ClinicReport, ClinicReview, ClinicTask, ConsentResult, ContactChannel, ContactOutcome, DemoStart, DraftResult, Features,
  HelpReason, Lang, Localized, ManualTaskInput, Me, Metrics, MissedReason, OpenAlerts, PatientDetail, PatientHome, PatientLinks, PatientMove, PatientSummary, PatientTask, PhoneAnswer,
  ReportDraft, ImportWarning, PatientVaccines, ReportKind, SafetyAnswer, StaffName, StaffRole, Suggestion, TaskState, TeachBack, TemplateKey, TextSize, TravelHow, VaccineKey, VaccineListRow, VaccineReason, Worklist,
} from '../../../shared/types.ts';
import { ApiFailure, call } from './http.ts';

const enc = encodeURIComponent;

export interface PhoneAnswerBody {
  answer: PhoneAnswer;
  helpReason?: HelpReason;
  note?: string;
  via?: 'phone' | 'in_person';
}

export const startDemo = (showcase=false) => call<DemoStart>('POST', '/api/demo/start', undefined, {showcase});

export function clinicApi(token: string) {
  const c = <T,>(method: string, path: string, body?: unknown) => call<T>(method, `/api${path}`, token, body);
  return {
    me: () => c<Me>('GET', '/me'),
    worklist: () => c<Worklist>('GET', '/clinic/worklist'),
    review: () => c<ClinicReview>('GET', '/clinic/review'),
    staff: () => c<{ staff: StaffName[] }>('GET', '/clinic/staff'),
    setStep: (key: string, ownerId: string, nextOn: string) => c<{ ok: true; offered?: true }>('POST', '/clinic/work/step', { key, ownerId, nextOn }),
    missedVisit: (id: string, reason: MissedReason, close: boolean) => c<{ ok: true }>('POST', `/clinic/operations/appointments/${enc(id)}/missed`, { reason, ...(close ? { close } : {}) }),
    appointments: () => c<{appointments:Appointment[]}>('GET','/clinic/operations/appointments'),
    doctors: () => c<{doctors:{id:string;name:string}[]}>('GET','/clinic/operations/doctors'),
    resolveCallback: (id:string) => c<{ok:true}>('POST','/clinic/operations/callbacks/'+enc(id)+'/resolve',{}),
    alerts: () => c<OpenAlerts>('GET', '/clinic/alerts'),
    acceptAlert: (messageId: string) => c<{ accepted: Acceptance }>('POST', `/clinic/alerts/${enc(messageId)}/accept`, {}),
    openAlert: (messageId: string) => c<{ ok: true }>('POST', `/clinic/alerts/${enc(messageId)}/open`, {}),
    alertSettings: () => c<AlertSettings>('GET', '/clinic/alert-settings'),
    saveAlertSettings: (body: Pick<AlertSettings, 'afterHoursId' | 'secondId' | 'waitMinutes'>) => c<AlertSettings>('PUT', '/clinic/alert-settings', body),
    addAlertDevice: (endpoint: string) => c<{ ok: true }>('POST', '/clinic/alert-devices', { endpoint }),
    removeAlertDevice: (endpoint: string) => c<{ ok: true }>('POST', '/clinic/alert-devices/remove', { endpoint }),
    checkAlertDevice: (endpoint: string) => c<{ on: boolean }>('POST', '/clinic/alert-devices/check', { endpoint }),
    testAlertDevice: (endpoint: string) => c<{ sent: boolean }>('POST', '/clinic/alert-devices/test', { endpoint }),
    schedule: () => c<ClinicSchedule>('GET','/clinic/operations/schedule'),
    saveSchedule: (schedule:ClinicSchedule) => c<{ok:true}>('PUT','/clinic/operations/schedule',schedule),
    appointmentBlocks: () => c<{blocks:AppointmentBlock[]}>('GET','/clinic/operations/appointment-blocks'),
    blockAppointmentSlot: (day:string,slot:string) => c<{id:string}>('POST','/clinic/operations/appointment-blocks',{day,slot}),
    unblockAppointmentSlot: (id:string) => c<{ok:true}>('DELETE','/clinic/operations/appointment-blocks/'+enc(id)),
    bookAppointment:(body:{patientId:string;day:string;slot:string;purpose:AppointmentPurpose;doctorId?:string|null;minutes?:number})=>c<{id:string}>('POST','/clinic/operations/appointments',body),
    updateAppointment:(id:string,body:{day:string;slot:string;purpose:AppointmentPurpose;doctorId?:string|null;minutes?:number;revision?:number}|{status:Exclude<AppointmentStatus,'booked'>;revision?:number})=>c<{ok:true}>('PATCH','/clinic/operations/appointments/'+enc(id),body),
    patients: async () => {
      const r = await c<PatientSummary[] | { patients: PatientSummary[] }>('GET', '/clinic/patients');
      return Array.isArray(r) ? r : r.patients;
    },
    patient: (id: string) => c<PatientDetail>('GET', `/clinic/patients/${enc(id)}`),
    vaccines: () => c<{ patients: VaccineListRow[] }>('GET', '/clinic/vaccines'),
    patientVaccines: (id: string) => c<PatientVaccines>('GET', `/clinic/patients/${enc(id)}/vaccines`),
    planVaccine: (id: string, vaccine: VaccineKey) => c<{ planId: string }>('POST', `/clinic/patients/${enc(id)}/vaccines/plan`, { vaccine }),
    decideVaccine: (id: string, body: { vaccine: VaccineKey; reason: VaccineReason; givenOn?: string; note?: string }) =>
      c<{ ok: true }>('POST', `/clinic/patients/${enc(id)}/vaccines/decide`, body),
    undoVaccine: (decisionId: string) => c<{ ok: true }>('POST', `/clinic/vaccine-decisions/${enc(decisionId)}/undo`, {}),
    draft: (id: string, noteText: string) => c<DraftResult>('POST', `/clinic/patients/${enc(id)}/plan/draft`, { noteText }),
    manualPlan: (id: string, noteText: string) => c<DraftResult>('POST', `/clinic/patients/${enc(id)}/plans`, noteText ? { noteText } : {}),
    addTask: (planId: string, input: ManualTaskInput) => c<Suggestion>('POST', `/clinic/plans/${enc(planId)}/tasks`, input),
    discard: (planId: string) => c<{ ok: true }>('POST', `/clinic/plans/${enc(planId)}/discard`, {}),
    approve: (planId: string, taskIds: string[], removedTaskIds: string[]) => c<ApproveResult>('POST', `/clinic/plans/${enc(planId)}/approve`, { taskIds, removedTaskIds }),
    link: (id: string) => c<PatientLinks>('POST', `/clinic/patients/${enc(id)}/link`, {}),
    patchTask: (id: string, patch: { title?: string; dueOn?: string | null; templateKey?: TemplateKey; doctorNote?: string; assignee?: StaffRole }) => c<ClinicTask>('PATCH', `/clinic/tasks/${enc(id)}`, patch),
    move: (id: string, to: TaskState, note?: string) => c<ClinicTask>('POST', `/clinic/tasks/${enc(id)}/transition`, { to, ...(note ? { note } : {}) }),
    contact: (id: string, channel: ContactChannel, outcome: ContactOutcome, note?: string) => c<ClinicTask>('POST', `/clinic/tasks/${enc(id)}/contact`, { channel, outcome, ...(note ? { note } : {}) }),
    phoneAnswer: (id: string, body: PhoneAnswerBody) => c<ClinicTask>('POST', `/clinic/tasks/${enc(id)}/phone-answer`, body),
    travel: (id: string, body: { status: 'arranging'; ownerId: string; nextOn: string } | { status: 'arranged'; ownerId: string; how: TravelHow; on: string }) =>
      c<ClinicTask>('POST', `/clinic/tasks/${enc(id)}/travel`, body),
    teachBack: (id: string, result: TeachBack) => c<ClinicTask>('POST', `/clinic/tasks/${enc(id)}/teach-back`, { result }),
    cancellationSeen: (id: string) => c<{ ok: true }>('POST', `/clinic/cancellations/${enc(id)}/seen`, {}),
    messageDraft: (id: string, lang: Lang) => c<{ text: string }>('GET', `/clinic/tasks/${enc(id)}/message-draft?lang=${lang}`),
    resolveMessage: (id: string, note?: string) => c<{ ok: true }>('POST', `/clinic/messages/${enc(id)}/resolve`, note ? { note } : {}),
    report: (id: string, body: { kind: ReportKind; text: string; taskId?: string; manual?: boolean; importWarnings?: ImportWarning[] }) => c<ReportDraft>('POST', `/clinic/patients/${enc(id)}/reports`, body),
    correctReport: (id: string, body: { kind: ReportKind; text: string; manual?: boolean; importWarnings?: ImportWarning[] }) => c<ReportDraft>('PUT', `/clinic/reports/${enc(id)}`, body),
    discardReport: (id: string) => c<{ ok: true }>('DELETE', `/clinic/reports/${enc(id)}`),
    release: (id: string, explanation: Localized, reviewedText: string, note?: string) => c<ClinicReport>('POST', `/clinic/reports/${enc(id)}/release`, { explanation, checked: true, reviewedText, ...(note ? { note } : {}) }),
    features: (patch: Partial<Features>) => c<Features>('PATCH', '/clinic/features', patch),
    metrics: (range?: Metrics['window']) => c<Metrics>('GET', range ? `/clinic/metrics?${new URLSearchParams(range)}` : '/clinic/metrics'),
    advance: (days: number) => c<{ today: string; offsetDays: number }>('POST', '/clinic/demo/advance', { days }),
  };
}
export type ClinicApi = ReturnType<typeof clinicApi>;

/** `onEnded` runs when the server says this link or session no longer works. */
export function patientApi(token: string, onEnded?: () => void) {
  const c = <T,>(method: string, path: string, body?: unknown) => call<T>(method, `/api/p${path}`, token, body).catch((error: unknown) => {
    if (error instanceof ApiFailure && error.status === 401 && !path.startsWith('/home')) onEnded?.();
    throw error;
  });
  return {
    appointments: () => c<{appointments:Appointment[]}>('GET','/operations/appointments'),
    replyToVisit: (id: string, reply: VisitReply) => c<{ ok: true }>('POST', `/operations/appointments/${enc(id)}/reply`, { reply }),
    home: (lang?: Lang) => c<PatientHome>('GET', `/home${lang ? `?lang=${lang}` : ''}`),
    prefs: (p: { language?: Lang; textSize?: TextSize }) => c<{ language: Lang; textSize: TextSize }>('PATCH', '/prefs', p),
    move: (taskId: string, to: PatientMove, helpReason?: HelpReason, note?: string) =>
      c<PatientTask>('POST', `/tasks/${enc(taskId)}/transition`, { to, ...(helpReason ? { helpReason } : {}), ...(note ? { note } : {}) }),
    ask: (text: string, lang: Lang, via: 'voice' | 'text', context?: { taskId?: string; previousTopic?: AskKnowledgeTopic; previousMessageId?: string; previousQuestion?: string }) =>
      c<AskResult>('POST', '/ask', { text, lang, via, ...context }),
    safetyCheck: (messageId: string, sign: SafetyAnswer, lang: Lang) =>
      c<{ result: AskResult | null }>('POST', `/ask/${enc(messageId)}/check`, { sign, lang }),
    voiceConsent: (granted: boolean) => c<ConsentResult>('POST', '/consent', { purpose: 'voice', granted }),
    share: (caregiverName: string, relation: string, canAct: boolean, scheduleAccess: boolean, linkDays: LinkDays, phone?: string) => c<ConsentResult>('POST', '/consent', { purpose: 'caregiver_share', granted: true, caregiverName, relation, canAct, scheduleAccess, linkDays, ...(phone ? { phone } : {}) }),
    unshare: (caregiverId: string) => c<ConsentResult>('POST', '/consent', { purpose: 'caregiver_share', granted: false, caregiverId }),
    changeCaregiver: (caregiverId: string, rights: { canAct?: boolean; scheduleAccess?: boolean; phone?: string | null }) => c<Caregiver>('PATCH', `/caregivers/${enc(caregiverId)}`, rights),
    renewCaregiverLink: (caregiverId: string, linkDays: LinkDays) => c<NonNullable<ConsentResult['caregiver']>>('POST', `/caregivers/${enc(caregiverId)}/link`, { linkDays }),
  };
}
export type PatientApi = ReturnType<typeof patientApi>;
