import { ui } from '../../shared/i18n.ts';
import type { AskResult, Intent, Lang, PatientReport } from '../../shared/types.ts';
import type { HomeSession } from '../context.ts';
import { one, type Db } from '../db.ts';

type RecordRequest = 'appointment' | 'report';
type RecordAnswer = Pick<AskResult, 'answer' | 'answerSource' | 'handoff' | 'urgent' | 'evidence'>;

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
  return question.normalize('NFKC').toLowerCase().trim().replace(/[?.!।]+$/u, '').replace(/\s+/gu, ' ');
}

export function recordRequest(question: string): RecordRequest | null {
  const q = normalized(question);
  if (/^(?:(?:when is|what time is|show me) my (?:next )?appointment|next appointment|मेरी अगली अपॉइंटमेंट कब है|meri agli appointment kab hai|ನನ್ನ ಮುಂದಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಯಾವಾಗ|ನನ್ನ ಮುಂದಿನ ಭೇಟಿ ಯಾವಾಗ)$/u.test(q)) return 'appointment';
  if (/^(?:(?:read|show) (?:me )?my (?:latest |last )?report|what does my (?:latest |last )?report say|मेरी (?:नवीनतम |पिछली )?रिपोर्ट (?:पढ़िए|पढ़ें|दिखाइए)|meri report padho|ನನ್ನ (?:ಇತ್ತೀಚಿನ )?ವರದಿಯನ್ನು ಓದಿ)$/u.test(q)) return 'report';
  return null;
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

export async function upcomingAppointment(db: Db, session: HomeSession, lang: Lang): Promise<RecordAnswer> {
  if (session.caregiver && !session.caregiver.scheduleAccess) return directAnswer(RECORDS[lang].unavailable);
  const visit = await one<{ id: string; day: string; slot: string }>(db, `
    select id, day::text, to_char(slot, 'HH24:MI') as slot from appointments
    where clinic_id = $1 and patient_id = $2 and status = 'booked' and day >= $3
      and (day > $3 or slot >= ($4::timestamptz at time zone 'Asia/Kolkata')::time)
    order by day, slot, id limit 1`, [session.clinicId, session.patientId, session.today, session.now]);
  if (!visit) return directAnswer(RECORDS[lang].noAppointment);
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
