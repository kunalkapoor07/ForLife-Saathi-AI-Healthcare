import { longDate } from '../lib/dates.ts';
import { useLoad } from '../lib/useLoad.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { ListenButton, PatientError } from './parts.tsx';
import type { PatientCtx } from './usePatient.ts';

const WORDS = {
  en: { title: 'My care timeline', guide: 'Listen to the portal guide', empty: 'Dated care activities will appear here.', report: 'Report released', visit: 'Clinic appointment', guideText: 'Open My care plan to see the tasks your clinic approved. Use My appointments for visit times and My reminders for scheduled reminders. Open My care timeline to see dated care activities together.' },
  hi: { title: 'मेरी देखभाल की समयरेखा', guide: 'पोर्टल की जानकारी सुनें', empty: 'तारीख वाले देखभाल के काम यहाँ दिखेंगे।', report: 'रिपोर्ट जारी हुई', visit: 'क्लिनिक अपॉइंटमेंट', guideText: 'क्लिनिक से मंज़ूर काम देखने के लिए मेरी देखभाल योजना खोलें। मुलाक़ातों और रिमाइंडर के लिए मेरी अपॉइंटमेंट और मेरे रिमाइंडर खोलें। तारीख वाले सभी काम समयरेखा में देखें।' },
  kn: { title: 'ನನ್ನ ಆರೈಕೆ ಸಮಯರೇಖೆ', guide: 'ಪೋರ್ಟಲ್ ಮಾರ್ಗದರ್ಶಿ ಕೇಳಿ', empty: 'ದಿನಾಂಕ ಇರುವ ಆರೈಕೆ ಚಟುವಟಿಕೆಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.', report: 'ವರದಿ ಬಿಡುಗಡೆ', visit: 'ಕ್ಲಿನಿಕ್ ಭೇಟಿ', guideText: 'ಕ್ಲಿನಿಕ್ ಅನುಮೋದಿಸಿದ ಕೆಲಸಗಳನ್ನು ನೋಡಲು ನನ್ನ ಆರೈಕೆ ಯೋಜನೆಯನ್ನು ತೆರೆಯಿರಿ. ಭೇಟಿ ಮತ್ತು ಜ್ಞಾಪನೆಗಳಿಗೆ ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು ಮತ್ತು ನನ್ನ ಜ್ಞಾಪನೆಗಳನ್ನು ತೆರೆಯಿರಿ. ದಿನಾಂಕದ ಆರೈಕೆ ಚಟುವಟಿಕೆಗಳನ್ನು ಸಮಯರೇಖೆಯಲ್ಲಿ ಒಟ್ಟಿಗೆ ನೋಡಿ.' },
};

export const timelineTitle = (lang: PatientCtx['lang']) => WORDS[lang].title;
type Destination = 'care' | 'reports' | 'appointments';
type Entry = { key: string; date: string; title: string; detail: string; icon: IconName; destination: Destination };

export function PortalGuide({ ctx }: { ctx: PatientCtx }) {
  const words = WORDS[ctx.lang];
  return <details className="sheet my-4 p-3"><summary className="flex min-h-14 cursor-pointer items-center gap-2 font-bold"><Icon name="mic" />{words.guide}</summary>
    <p>{words.guideText}</p><ListenButton lang={ctx.lang} t={ctx.t} text={words.guideText}/>
  </details>;
}

export function CareTimeline({ ctx, open, canSeeSchedule }: { ctx: PatientCtx; open: (view: Destination, recordId?: string) => void; canSeeSchedule: boolean }) {
  const { home, lang, t } = ctx;
  const words = WORDS[lang];
  const appointments = useLoad(() => canSeeSchedule ? ctx.api.appointments() : Promise.resolve({ appointments: [] }), [ctx.api, canSeeSchedule]);
  const items: Entry[] = [
    ...home.tasks.flatMap((task): Entry[] => task.dueOn ? [{ key: task.id, date: task.dueOn, title: task.doctorTitle || task.title, detail: task.dueText, icon: 'list', destination: 'care' }] : []),
    ...home.reports.map((report): Entry => ({ key: report.id, date: new Date(Date.parse(report.releasedAt) + 330 * 60_000).toISOString().slice(0, 10), title: words.report, detail: t('reportFromDoctor'), icon: 'file', destination: 'reports' })),
    ...(appointments.data?.appointments ?? []).filter(item => item.status !== 'cancelled').map((item): Entry => ({ key: item.id, date: item.day, title: words.visit, detail: new Intl.DateTimeFormat(lang, { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: 'numeric' }).format(new Date(`${item.day}T${item.slot}:00+05:30`)), icon: 'calendar', destination: 'appointments' })),
  ];
  const upcoming = items.filter(item => item.date >= home.today).sort((a, b) => a.date.localeCompare(b.date));
  const past = items.filter(item => item.date < home.today).sort((a, b) => b.date.localeCompare(a.date));
  return <><h1 className="mt-5">{words.title}</h1>
    {appointments.error && <PatientError error={appointments.error} t={t} onRetry={() => void appointments.reload()}/>}
    {appointments.loading && !appointments.data && <p role="status">{t('loading')}…</p>}
    {items.length === 0 && appointments.data && <p className="sheet p-4">{words.empty}</p>}
    <ol className="grid list-none gap-3 p-0">{[...upcoming, ...past].map(item => <li key={`${item.destination}-${item.key}`}>
      <button className="patient-action min-h-14 w-full" onClick={() => open(item.destination, item.key)}><Icon name={item.icon} /><span>{item.title}<small className="mt-1 block font-normal">{longDate(item.date, lang)} · {item.detail}</small></span></button>
    </li>)}</ol>
  </>;
}
