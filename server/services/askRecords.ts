import { ui } from '../../shared/i18n.ts';
import { BRING_SOMEONE } from '../../shared/templates.ts';
import type { AskResult, Intent, Lang, PatientReport, PatientTask } from '../../shared/types.ts';
import type { HomeSession } from '../context.ts';
import { one, type Db } from '../db.ts';

type RecordRequest = 'appointment' | 'report';
type RecordAnswer = Pick<AskResult, 'answer' | 'answerSource' | 'handoff' | 'urgent' | 'evidence' | 'suggestedAction'>;

const RECORDS = {
  en: {
    appointment: 'Your next booked appointment is', noAppointment: 'There is no upcoming booked appointment in your clinic record.',
    report: 'Here is the explanation your doctor shared:', noReport: 'Your doctor has not shared a report with you yet.',
    unavailable: 'You do not have permission to view this information.',
    callClinic: 'Contact the clinic directly if you need help with this question.',
  },
  hi: {
    appointment: 'आपकी अगली अपॉइंटमेंट का समय है', noAppointment: 'क्लिनिक के रिकॉर्ड में आपकी कोई आगामी अपॉइंटमेंट दर्ज नहीं है।',
    report: 'आपके डॉक्टर ने यह जानकारी साझा की है:', noReport: 'आपके डॉक्टर ने अभी तक कोई रिपोर्ट आपके साथ साझा नहीं की है।',
    unavailable: 'आपको यह जानकारी देखने की अनुमति नहीं है।',
    callClinic: 'इस सवाल पर मदद के लिए सीधे क्लिनिक से संपर्क करें।',
  },
  kn: {
    appointment: 'ನಿಮ್ಮ ಮುಂದಿನ ನಿಗದಿತ ಭೇಟಿಯ ಸಮಯ', noAppointment: 'ಕ್ಲಿನಿಕ್ ದಾಖಲೆಯಲ್ಲಿ ನಿಮ್ಮ ಮುಂದಿನ ಭೇಟಿ ನಿಗದಿಯಾಗಿಲ್ಲ.',
    report: 'ನಿಮ್ಮ ವೈದ್ಯರು ಹಂಚಿಕೊಂಡ ವಿವರಣೆ ಇಲ್ಲಿದೆ:', noReport: 'ನಿಮ್ಮ ವೈದ್ಯರು ಇನ್ನೂ ಯಾವುದೇ ವರದಿಯನ್ನು ನಿಮ್ಮೊಂದಿಗೆ ಹಂಚಿಕೊಂಡಿಲ್ಲ.',
    unavailable: 'ಈ ಮಾಹಿತಿಯನ್ನು ನೋಡಲು ನಿಮಗೆ ಅನುಮತಿ ಇಲ್ಲ.',
    callClinic: 'ಈ ಪ್ರಶ್ನೆಗೆ ಸಹಾಯ ಬೇಕಾದರೆ ನೇರವಾಗಿ ಕ್ಲಿನಿಕ್ ಅನ್ನು ಸಂಪರ್ಕಿಸಿ.',
  },
};

function normalized(question: string) {
  return question.normalize('NFKC').replace(/[\u200c\u200d]/gu, '').toLowerCase().trim().replace(/[?.!।]+$/u, '').replace(/\s+/gu, ' ').trim()
    .replace(/^(?:please|कृपया|ದಯವಿಟ್ಟು) /u, '').replace(/ please$/u, '');
}

// Whole questions only. A longer question may ask for more than the record says,
// such as what a result means, and that stays with the clinic.
const RECORD_PHRASES: Record<RecordRequest, readonly string[]> = {
  appointment: [
    'मेरी अगली अपॉइंटमेंट कब है', 'मेरी अपॉइंटमेंट कब है', 'अगली अपॉइंटमेंट कब है', 'मेरी अपॉइंटमेंट का समय क्या है',
    'डॉक्टर से कब मिलना है', 'मुझे डॉक्टर से कब मिलना है', 'डॉक्टर से अगली मुलाकात कब है', 'डॉक्टर से अगली मुलाक़ात कब है',
    'meri agli appointment kab hai', 'meri appointment kab hai', 'agli appointment kab hai', 'doctor se kab milna hai', 'mujhe doctor se kab milna hai',
    'nanna mundina appointment yavaga', 'nanna appointment yavaga', 'mundina appointment yavaga', 'nanna mundina bheti yavaga', 'doctor na yavaga nodabeku', 'doctor yavaga sigtare',
    'ನನ್ನ ಮುಂದಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಯಾವಾಗ', 'ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಯಾವಾಗ', 'ಮುಂದಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಯಾವಾಗ', 'ನನ್ನ ಮುಂದಿನ ಭೇಟಿ ಯಾವಾಗ', 'ಮುಂದಿನ ಭೇಟಿ ಯಾವಾಗ',
    'ವೈದ್ಯರನ್ನು ಯಾವಾಗ ಭೇಟಿ ಮಾಡಬೇಕು', 'ಡಾಕ್ಟರನ್ನು ಯಾವಾಗ ಭೇಟಿ ಮಾಡಬೇಕು',
  ],
  report: [
    ...['', 'नवीनतम ', 'पिछली '].flatMap((which) => ['पढ़िए', 'पढ़ें', 'पढ़ो', 'दिखाइए', 'दिखाओ', 'में क्या है', 'में क्या लिखा है'].map((end) => `मेरी ${which}रिपोर्ट ${end}`)),
    'nanna report odi', 'nanna report thorisi', 'nanna report torisi', 'nanna report alli enide', 'nanna report nalli enide',
    'meri report padho', 'meri report padhiye', 'meri report dikhao', 'meri report dikhaiye',
    ...['me', 'mein', 'main'].flatMap((word) => [`meri report ${word} kya hai`, `meri report ${word} kya likha hai`]),
    ...['', 'ಇತ್ತೀಚಿನ '].flatMap((which) => ['ವರದಿಯನ್ನು ಓದಿ', 'ವರದಿ ಓದಿ', 'ವರದಿಯನ್ನು ತೋರಿಸಿ', 'ವರದಿ ತೋರಿಸಿ', 'ವರದಿಯಲ್ಲಿ ಏನಿದೆ'].map((end) => `ನನ್ನ ${which}${end}`)),
  ],
};
const RECORD_INDEX = new Map((Object.keys(RECORD_PHRASES) as RecordRequest[]).flatMap((kind) =>
  RECORD_PHRASES[kind].map((phrase) => [normalized(phrase), kind] as const)));
const APPOINTMENT_EN = [
  /^(?:when is|what time is|show(?: me)?|tell me) my (?:next |upcoming )?(?:doctor(?:'s)? )?(?:appointment|visit)$/u,
  /^(?:what is |what's |tell me )?my (?:next |upcoming )?appointment (?:date|time|date and time)$/u,
  /^when (?:do i|will i|should i|am i) (?:next )?(?:see|seeing|meet|meeting|visit|visiting) (?:the|my) doctor(?: next| again)?$/u,
  /^(?:my )?next appointment$/u,
  /^do i have (?:an|any) (?:upcoming )?appointments?$/u,
];
const REPORT_EN = [
  /^(?:can you |could you )?(?:read|show|open)(?: me)? my (?:latest |last |new )?reports?$/u,
  /^what (?:does|did|do) my (?:latest |last |new )?reports? say$/u,
  /^what(?: is|'s) in my (?:latest |last |new )?report$/u,
];

export function recordRequest(question: string): RecordRequest | null {
  const q = normalized(question).replace(/’/gu, "'");
  if (APPOINTMENT_EN.some((pattern) => pattern.test(q))) return 'appointment';
  if (REPORT_EN.some((pattern) => pattern.test(q))) return 'report';
  return RECORD_INDEX.get(q) ?? null;
}

export function explicitTaskFollowup(question: string): 'when_due' | 'how_prepare' | 'task_detail' | null {
  const q = normalized(question);
  for (const lang of ['en', 'hi', 'kn'] as const) {
    if (q === normalized(ui(lang, 'q_when'))) return 'when_due';
    if (q === normalized(ui(lang, 'q_prepare'))) return 'how_prepare';
    if (q === normalized(ui(lang, 'q_why'))) return 'task_detail';
  }
  if (/^(?:when (?:is it due|should i do it)|यह कब करना है|ಇದನ್ನು ಯಾವಾಗ ಮಾಡಬೇಕು|ye kab karna hai)$/u.test(q)) return 'when_due';
  if (/^(?:how (?:do|should) i prepare(?: for it)?|इसकी तैयारी कैसे करूँ|ಇದಕ್ಕೆ ಹೇಗೆ ತಯಾರಾಗಬೇಕು)$/u.test(q)) return 'how_prepare';
  if (/^(?:why is (?:it|that) (?:needed|important)|यह क्यों ज़रूरी है|ಇದು ಏಕೆ ಬೇಕು)$/u.test(q)) return 'task_detail';
  return null;
}

export async function recentTask(db: Db, session: HomeSession, previousMessageId: string): Promise<string | undefined> {
  const match = await one<{ task_id: string }>(db, `select task_id from messages
    where id = $1 and patient_id = $2 and clinic_id = $3 and caregiver_id is not distinct from $4::uuid
      and task_id is not null and not urgent and not handoff
      and at between $5::timestamptz - interval '30 minutes' and $5::timestamptz`,
  [previousMessageId, session.patientId, session.clinicId, session.caregiver?.id ?? null, session.now]);
  return match?.task_id;
}

export function directAnswer(text: string): RecordAnswer {
  return { answer: text, answerSource: { type: 'fixed_template' }, handoff: false, urgent: false };
}

export function caregiverCallCopy(lang: Lang): string {
  return RECORDS[lang].callClinic;
}

export function explainReport(session: HomeSession, lang: Lang, reports: PatientReport[]): RecordAnswer {
  if (session.caregiver) return directAnswer(RECORDS[lang].unavailable);
  const report = reports[0];
  if (!report) return directAnswer(RECORDS[lang].noReport);
  return {
    ...directAnswer([RECORDS[lang].report, report.explanation, report.note].filter(Boolean).join('\n\n')),
    evidence: [{ kind: 'reports', recordId: report.id, date: report.releasedAt }],
  };
}

const LOCALES = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' };

export async function upcomingAppointment(db: Db, session: HomeSession, lang: Lang, tasks: PatientTask[]): Promise<RecordAnswer> {
  if (session.caregiver && !session.caregiver.scheduleAccess) return directAnswer(RECORDS[lang].unavailable);
  const visit = await one<{ id: string; day: string; slot: string }>(db, `
    select id, day::text, to_char(slot, 'HH24:MI') as slot from appointments
    where clinic_id = $1 and patient_id = $2 and status = 'booked' and day >= $3
      and (day > $3 or slot >= ($4::timestamptz at time zone 'Asia/Kolkata')::time)
    order by day, slot, id limit 1`, [session.clinicId, session.patientId, session.today, session.now]);
  if (!visit) {
    // Nothing is booked, but the doctor may have asked for a visit by some date.
    const planned = tasks.find((task) => task.templateKey === 'follow_up_visit' && (task.step === 'to_do' || task.step === 'arranged'));
    if (!planned) return directAnswer(RECORDS[lang].noAppointment);
    return {
      ...directAnswer(`${RECORDS[lang].noAppointment}\n\n${planned.title}: ${planned.dueText}`),
      evidence: [{ kind: 'care', recordId: planned.id, label: planned.title }],
    };
  }
  const display = new Intl.DateTimeFormat(LOCALES[lang], { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
    .format(new Date(`${visit.day}T${visit.slot}:00+05:30`));
  return {
    ...directAnswer(`${RECORDS[lang].appointment} ${display}.`),
    evidence: [{ kind: 'appointments', recordId: visit.id, date: visit.day }],
  };
}

export function recordIntent(request: RecordRequest): Intent {
  return request === 'report' ? 'report_status' : 'when_due';
}

/** Everyday questions about the clinic itself. The care plan and the health cards cannot answer these. */
type ClinicQuestion = 'hours' | 'address' | 'companion';

const CLINIC_PATTERNS: Array<[ClinicQuestion, RegExp]> = [
  ['hours', /^(?:what are (?:the|your) (?:clinic |clinic's |opening |working )?(?:opening )?(?:hours|timings?)|(?:clinic|opening) (?:hours|timings?)|(?:when|what time) (?:is|does|do) (?:the |your )?(?:clinic|you) (?:open|close)|when is the clinic open|is the clinic open(?: (?:now|today|tomorrow|on \w+))?|are you open(?: (?:now|today|tomorrow|on \w+))?)$/u],
  ['hours', /^(?:(?:क्लिनिक|दवाखाना) (?:कब|कितने बजे) (?:खुलता|बंद होता|खुला रहता) है|क्लिनिक का (?:समय|टाइम) क्या है|(?:क्या )?(?:आज |कल )?क्लिनिक खुला है|clinic (?:kab|kitne baje) (?:khulta|band hota|khula rehta) hai|clinic ka (?:time|timing|samay) kya hai|(?:kya )?(?:aaj |kal )?clinic khula hai)$/u],
  ['hours', /^(?:ಕ್ಲಿನಿಕ್ (?:ಯಾವಾಗ|ಎಷ್ಟು ಗಂಟೆಗೆ) (?:ತೆರೆಯುತ್ತದೆ|ತೆರೆದಿರುತ್ತದೆ|ಮುಚ್ಚುತ್ತದೆ)|ಕ್ಲಿನಿಕ್ (?:ಸಮಯ|ಟೈಮ್) (?:ಏನು|ಎಷ್ಟು)|clinic (?:yavaga|eshtu gantege) (?:open|terede|teriyutte|close)(?: (?:ide|irutte|agutte))?|clinic (?:time|timing) (?:enu|yenu|eshtu))$/u],
  ['address', /^(?:where is (?:the |my |your )?clinic|what is (?:the |your )?(?:clinic(?:'s)? )?address(?: of the clinic)?|clinic address|how do i (?:get to|reach|find) the clinic)$/u],
  ['address', /^(?:क्लिनिक (?:कहाँ|कहां) (?:है|पर है)|क्लिनिक का पता (?:क्या है|बताइए|बताओ)|clinic kaha+n? (?:hai|par hai)|clinic ka (?:pata|address) (?:kya hai|bataiye|batao))$/u],
  ['address', /^(?:ಕ್ಲಿನಿಕ್ ಎಲ್ಲಿದೆ|ಕ್ಲಿನಿಕ್ ಎಲ್ಲಿ ಇದೆ|ಕ್ಲಿನಿಕ್ ವಿಳಾಸ (?:ಏನು|ಹೇಳಿ)|clinic elli ?ide|clinic (?:vilasa|address) (?:enu|yenu|heli))$/u],
  ['companion', /^(?:can|could|may|should) i (?:bring|come with|take) (?:my |a |an |some)?(?:son|daughter|wife|husband|sister|brother|family|friend|grandson|granddaughter|relative|caregiver|one|someone|family member)(?: (?:with me|along|together))?(?: to (?:the |my )?(?:clinic|test|visit|appointment))?$/u],
  ['companion', /^(?:can|could|may) (?:my |a |some)?(?:son|daughter|wife|husband|sister|brother|family|friend|grandson|granddaughter|relative|caregiver|one|someone|family member) (?:come|go|be|sit|stay)(?: (?:with|along|together|there)(?: with)?(?: me)?)?(?: (?:to|in|at|for) (?:the |my )?(?:clinic|test|visit|appointment|room))?$/u],
  ['companion', /^(?:क्या )?(?:मेरा|मेरी|मेरे|मैं|कोई) ?(?:बेटा|बेटी|पति|पत्नी|भाई|बहन|परिवार|किसी को|अपने बेटे को|अपनी बेटी को)? ?(?:मेरे )?(?:साथ|साथ में) (?:आ सकता है|आ सकती है|आ सकते हैं|ला सकता हूँ|ला सकती हूँ|चल सकता है|चल सकती है)$/u],
  ['companion', /^(?:kya )?(?:mera|meri|mere|main|koi) ?(?:beta|beti|pati|patni|bhai|behen|parivar|kisi ko|apne bete ko|apni beti ko)? ?(?:mere )?(?:saa?th|saa?th me|saa?th mein) (?:aa? sakta hai|aa? sakti hai|aa? sakte hain|la sakta hu\w*|la sakti hu\w*|chal sakta hai|chal sakti hai)$/u],
  ['companion', /^(?:ನನ್ನ )?(?:ಮಗ|ಮಗಳು|ಗಂಡ|ಹೆಂಡತಿ|ಅಣ್ಣ|ತಮ್ಮ|ಅಕ್ಕ|ತಂಗಿ|ಯಾರಾದರೂ) (?:ನನ್ನ )?(?:ಜೊತೆ|ಜೊತೆಗೆ|ಜೊತೆಯಲ್ಲಿ) (?:ಬರಬಹುದೇ|ಬರಬಹುದಾ|ಬರಬಹುದು)$/u],
  ['companion', /^(?:nanna )?(?:maga|magalu|ganda|hendati|yaradaru) (?:nanna )?(?:jothe|jote|jothege|jotege) (?:barabahuda|barbahuda|barabahude)$/u],
].map(([kind, pattern]) => [kind as ClinicQuestion, new RegExp((pattern as RegExp).source.normalize('NFKC'), 'u')]);

/** Whole questions only, like the record questions above. */
export function clinicQuestion(question: string): ClinicQuestion | null {
  const q = normalized(question).replace(/’/gu, "'");
  return CLINIC_PATTERNS.find(([, pattern]) => pattern.test(q))?.[0] ?? null;
}

const CLINIC = {
  en: {
    hours: 'The clinic gave these opening hours:', address: 'The clinic is at:', phone: 'Phone:',
    unknown: 'The clinic has not written this here yet. Please call and ask:',
    companion: 'I have asked the clinic whether someone can come with you. You can also call',
  },
  hi: {
    hours: 'क्लिनिक ने खुलने का यह समय बताया है:', address: 'क्लिनिक का पता:', phone: 'फ़ोन:',
    unknown: 'क्लिनिक ने यह जानकारी अभी यहाँ नहीं लिखी है। कृपया फ़ोन करके पूछें:',
    companion: 'मैंने क्लिनिक से पूछा है कि क्या कोई आपके साथ आ सकता है। आप फ़ोन भी कर सकते हैं:',
  },
  kn: {
    hours: 'ಕ್ಲಿನಿಕ್ ತಿಳಿಸಿದ ತೆರೆದಿರುವ ಸಮಯ:', address: 'ಕ್ಲಿನಿಕ್ ವಿಳಾಸ:', phone: 'ಫೋನ್:',
    unknown: 'ಕ್ಲಿನಿಕ್ ಇದನ್ನು ಇನ್ನೂ ಇಲ್ಲಿ ಬರೆದಿಲ್ಲ. ದಯವಿಟ್ಟು ಫೋನ್ ಮಾಡಿ ಕೇಳಿ:',
    companion: 'ಯಾರಾದರೂ ನಿಮ್ಮ ಜೊತೆ ಬರಬಹುದೇ ಎಂದು ಕ್ಲಿನಿಕ್ ಅನ್ನು ಕೇಳಿದ್ದೇನೆ. ನೀವು ಫೋನ್ ಸಹ ಮಾಡಬಹುದು:',
  },
};

/** Reads out what the clinic saved about itself. It never works out whether the clinic is open right now. */
export async function clinicInfo(db: Db, session: HomeSession, lang: Lang, kind: 'hours' | 'address'): Promise<RecordAnswer & { intent: Intent }> {
  const clinic = await one<{ hours: string; address: string }>(db, 'select hours, address from clinics where id = $1', [session.clinicId]);
  const saved = clinic?.[kind].trim();
  const text = saved ? `${CLINIC[lang][kind]} ${saved}\n${CLINIC[lang].phone} ${session.clinicPhone}` : `${CLINIC[lang].unknown} ${session.clinicPhone}`;
  return { ...directAnswer(text), suggestedAction: { type: 'call_clinic' }, intent: 'call_clinic' };
}

/** The plan may already say to bring someone. If it does not, that is for the clinic to say. */
export function companionAnswer(lang: Lang, tasks: PatientTask[], phone: string): RecordAnswer & { intent: Intent } {
  const task = tasks.find((x) => (x.step === 'to_do' || x.step === 'arranged') && x.prepare.includes(BRING_SOMEONE[lang]));
  if (task) {
    return { ...directAnswer(`${task.title}: ${BRING_SOMEONE[lang]}`), answerSource: { type: 'approved_plan', taskId: task.id },
      evidence: [{ kind: 'care', recordId: task.id, label: task.title }], intent: 'how_prepare' };
  }
  return { ...directAnswer(`${CLINIC[lang].companion} ${phone}.`), handoff: true, suggestedAction: { type: 'call_clinic' }, intent: 'out_of_scope' };
}
