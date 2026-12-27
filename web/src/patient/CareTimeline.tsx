import { visitOver } from '../../../shared/appointments.ts';
import { longDate, timeNow } from '../lib/dates.ts';
import { useLoad } from '../lib/useLoad.ts';
import type { AppointmentStatus } from '../../../shared/types.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { ListenButton, PatientError } from './parts.tsx';
import { ownerWords } from './ownerWords.ts';
import type { PatientCtx } from './usePatient.ts';

const WORDS = {
  en: {
    guide: 'Listen to the portal guide', empty: 'Dated care activities will appear here.', report: 'Report released', visit: 'Clinic appointment',
    upcoming: 'Now and coming up', past: 'Earlier', late: 'Late',
    noVisits: '{name} has not shared appointments with you, so visits are not shown here.',
    visits: { booked: 'Booked', completed: 'Completed', cancelled: 'Cancelled', no_show: 'Missed' },
    guideText: 'Open My care plan to see the tasks your clinic approved. Use My appointments for visit times and My reminders for scheduled reminders. Open My care timeline to see dated care activities together.',
  },
  hi: {
    guide: 'पोर्टल की जानकारी सुनें', empty: 'तारीख वाले देखभाल के काम यहाँ दिखेंगे।', report: 'रिपोर्ट जारी हुई', visit: 'क्लिनिक अपॉइंटमेंट',
    upcoming: 'अभी और आगे', past: 'पहले', late: 'देरी हुई',
    noVisits: '{name} ने अपनी अपॉइंटमेंट आपसे साझा नहीं की हैं, इसलिए वे यहाँ नहीं दिखतीं।',
    visits: { booked: 'बुक की गई', completed: 'पूरी हुई', cancelled: 'रद्द हुई', no_show: 'छूट गई' },
    guideText: 'क्लिनिक से मंज़ूर काम देखने के लिए मेरी देखभाल योजना खोलें। मुलाक़ातों और रिमाइंडर के लिए मेरी अपॉइंटमेंट और मेरे रिमाइंडर खोलें। तारीख वाले सभी काम समयरेखा में देखें।',
  },
  kn: {
    guide: 'ಪೋರ್ಟಲ್ ಮಾರ್ಗದರ್ಶಿ ಕೇಳಿ', empty: 'ದಿನಾಂಕ ಇರುವ ಆರೈಕೆ ಚಟುವಟಿಕೆಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.', report: 'ವರದಿ ಬಿಡುಗಡೆ', visit: 'ಕ್ಲಿನಿಕ್ ಭೇಟಿ',
    upcoming: 'ಈಗ ಮತ್ತು ಮುಂದೆ', past: 'ಹಿಂದಿನದು', late: 'ತಡವಾಗಿದೆ',
    noVisits: '{name} ತಮ್ಮ ಭೇಟಿಗಳನ್ನು ನಿಮ್ಮೊಂದಿಗೆ ಹಂಚಿಕೊಂಡಿಲ್ಲ, ಆದ್ದರಿಂದ ಅವು ಇಲ್ಲಿ ಕಾಣಿಸುವುದಿಲ್ಲ.',
    visits: { booked: 'ಕಾಯ್ದಿರಿಸಲಾಗಿದೆ', completed: 'ಪೂರ್ಣಗೊಂಡಿದೆ', cancelled: 'ರದ್ದಾಗಿದೆ', no_show: 'ತಪ್ಪಿದ ಭೇಟಿ' },
    guideText: 'ಕ್ಲಿನಿಕ್ ಅನುಮೋದಿಸಿದ ಕೆಲಸಗಳನ್ನು ನೋಡಲು ನನ್ನ ಆರೈಕೆ ಯೋಜನೆಯನ್ನು ತೆರೆಯಿರಿ. ಭೇಟಿ ಮತ್ತು ಜ್ಞಾಪನೆಗಳಿಗೆ ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು ಮತ್ತು ನನ್ನ ಜ್ಞಾಪನೆಗಳನ್ನು ತೆರೆಯಿರಿ. ದಿನಾಂಕದ ಆರೈಕೆ ಚಟುವಟಿಕೆಗಳನ್ನು ಸಮಯರೇಖೆಯಲ್ಲಿ ಒಟ್ಟಿಗೆ ನೋಡಿ.',
  },
} satisfies Record<PatientCtx['lang'], { visits: Record<AppointmentStatus, string> } & Record<string, unknown>>;

type Destination = 'care' | 'reports' | 'appointments';
type Entry = { key: string; date: string; title: string; detail: string; icon: IconName; destination: Destination; late?: boolean; over?: boolean };

export function PortalGuide({ ctx }: { ctx: PatientCtx }) {
  const words = WORDS[ctx.lang];
  return <details className="sheet my-4 p-3"><summary className="flex min-h-14 cursor-pointer items-center gap-2 font-bold"><Icon name="mic" />{words.guide}</summary>
    <p>{words.guideText}</p><ListenButton lang={ctx.lang} t={ctx.t} text={words.guideText}/>
  </details>;
}

const clock = (day: string, slot: string, lang: PatientCtx['lang']) =>
  new Intl.DateTimeFormat(lang, { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: 'numeric' }).format(new Date(`${day}T${slot}:00+05:30`));
const indiaDay = (at: string) => new Date(Date.parse(at) + 330 * 60_000).toISOString().slice(0, 10);

export function CareTimeline({ ctx, open, canSeeSchedule }: { ctx: PatientCtx; open: (view: Destination, recordId?: string) => void; canSeeSchedule: boolean }) {
  const { home, lang, t } = ctx;
  const words = WORDS[lang];
  const appointments = useLoad(() => canSeeSchedule ? ctx.api.appointments() : Promise.resolve({ appointments: [] }), [ctx.api, canSeeSchedule]);
  const items: Entry[] = [
    ...home.tasks.flatMap((task): Entry[] => task.dueOn ? [{
      key: task.id, date: task.dueOn, title: task.doctorTitle || task.title, detail: t(`state_${task.state}`), icon: 'list', destination: 'care', late: task.overdue,
    }] : []),
    ...home.reports.map((report): Entry => ({ key: report.id, date: indiaDay(report.releasedAt), title: words.report, detail: t('reportFromDoctor'), icon: 'file', destination: 'reports' })),
    ...(appointments.data?.appointments ?? []).filter(item => item.status !== 'cancelled').map((item): Entry => ({
      key: item.id, date: item.day, title: words.visit, detail: `${clock(item.day, item.slot, lang)} · ${words.visits[item.status]}`, icon: 'calendar', destination: 'appointments', over: visitOver(item, home.today, timeNow()),
    })),
  ];
  // A late task still has to be done, so it belongs with what is coming up, first.
  const isNext = (item: Entry) => item.late || (item.date >= home.today && !item.over);
  const upcoming = items.filter(isNext).sort((a, b) => a.date.localeCompare(b.date));
  const past = items.filter(item => !isNext(item)).sort((a, b) => b.date.localeCompare(a.date));
  const list = (title: string, entries: Entry[]) => entries.length > 0 && <section>
    <h2 className="mt-6 mb-3 text-[1.2rem]">{title}</h2>
    <ol className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-3 p-0">{entries.map(item => <li key={`${item.destination}-${item.key}`}>
      <button className="patient-action min-h-14 w-full" onClick={() => open(item.destination, item.key)}><Icon name={item.icon} /><span>{item.title}
        <small className="mt-1 block font-normal"><time dateTime={item.date}>{longDate(item.date, lang)}</time> · {item.late && <strong>{words.late} · </strong>}{item.detail}</small></span></button>
    </li>)}</ol>
  </section>;
  return <><h1 className="mt-5 mb-3 text-[1.5rem]">{ownerWords(home, lang).timeline}</h1>
    {!canSeeSchedule && <p className="sheet p-4">{words.noVisits.replace('{name}', home.patient.name)}</p>}
    {appointments.error && <PatientError error={appointments.error} t={t} onRetry={() => void appointments.reload()}/>}
    {appointments.loading && !appointments.data && <p role="status">{t('loading')}…</p>}
    {items.length === 0 && appointments.data && <p className="sheet p-4">{words.empty}</p>}
    {list(words.upcoming, upcoming)}
    {list(words.past, past)}
  </>;
}
