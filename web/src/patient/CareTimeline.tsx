import { visitOver } from '../../../shared/appointments.ts';
import { longDate, timeNow, weekday } from '../lib/dates.ts';
import { useLoad } from '../lib/useLoad.ts';
import type { AppointmentStatus } from '../../../shared/types.ts';
import { Empty } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { DayLeaf, ListenButton, PatientError, slotTime } from './parts.tsx';
import { ownerWords } from './ownerWords.ts';
import type { PatientCtx } from './usePatient.ts';

const WORDS = {
  en: {
    guide: 'Hear how this page works', empty: 'Dated care activities will appear here.', report: 'Report released', visit: 'Clinic appointment',
    upcoming: 'Now and coming up', past: 'Earlier', late: 'Late',
    noVisits: '{name} has not shared appointments with you, so visits are not shown here.',
    visits: { booked: 'Booked', completed: 'Completed', cancelled: 'Cancelled', no_show: 'Missed' },
    guideText: 'Open My care plan to see the tasks your clinic approved. Use My appointments for visit times and My reminders for scheduled reminders. Open My care timeline to see dated care activities together.',
  },
  hi: {
    guide: 'यह पेज कैसे काम करता है, सुनें', empty: 'तारीख वाले देखभाल के काम यहाँ दिखेंगे।', report: 'रिपोर्ट जारी हुई', visit: 'क्लिनिक अपॉइंटमेंट',
    upcoming: 'अभी और आगे', past: 'पहले', late: 'देरी हुई',
    noVisits: '{name} ने अपनी अपॉइंटमेंट आपसे साझा नहीं की हैं, इसलिए वे यहाँ नहीं दिखतीं।',
    visits: { booked: 'बुक की गई', completed: 'पूरी हुई', cancelled: 'रद्द हुई', no_show: 'छूट गई' },
    guideText: 'क्लिनिक से मंज़ूर काम देखने के लिए मेरी देखभाल योजना खोलें। मुलाक़ातों और रिमाइंडर के लिए मेरी अपॉइंटमेंट और मेरे रिमाइंडर खोलें। तारीख वाले सभी काम समयरेखा में देखें।',
  },
  kn: {
    guide: 'ಈ ಪುಟ ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ, ಕೇಳಿ', empty: 'ದಿನಾಂಕ ಇರುವ ಆರೈಕೆ ಚಟುವಟಿಕೆಗಳು ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತವೆ.', report: 'ವರದಿ ಬಿಡುಗಡೆ', visit: 'ಕ್ಲಿನಿಕ್ ಭೇಟಿ',
    upcoming: 'ಈಗ ಮತ್ತು ಮುಂದೆ', past: 'ಹಿಂದಿನದು', late: 'ತಡವಾಗಿದೆ',
    noVisits: '{name} ತಮ್ಮ ಭೇಟಿಗಳನ್ನು ನಿಮ್ಮೊಂದಿಗೆ ಹಂಚಿಕೊಂಡಿಲ್ಲ, ಆದ್ದರಿಂದ ಅವು ಇಲ್ಲಿ ಕಾಣಿಸುವುದಿಲ್ಲ.',
    visits: { booked: 'ಕಾಯ್ದಿರಿಸಲಾಗಿದೆ', completed: 'ಪೂರ್ಣಗೊಂಡಿದೆ', cancelled: 'ರದ್ದಾಗಿದೆ', no_show: 'ತಪ್ಪಿದ ಭೇಟಿ' },
    guideText: 'ಕ್ಲಿನಿಕ್ ಅನುಮೋದಿಸಿದ ಕೆಲಸಗಳನ್ನು ನೋಡಲು ನನ್ನ ಆರೈಕೆ ಯೋಜನೆಯನ್ನು ತೆರೆಯಿರಿ. ಭೇಟಿ ಮತ್ತು ಜ್ಞಾಪನೆಗಳಿಗೆ ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು ಮತ್ತು ನನ್ನ ಜ್ಞಾಪನೆಗಳನ್ನು ತೆರೆಯಿರಿ. ದಿನಾಂಕದ ಆರೈಕೆ ಚಟುವಟಿಕೆಗಳನ್ನು ಸಮಯರೇಖೆಯಲ್ಲಿ ಒಟ್ಟಿಗೆ ನೋಡಿ.',
  },
} satisfies Record<PatientCtx['lang'], { visits: Record<AppointmentStatus, string> } & Record<string, unknown>>;

type Destination = 'care' | 'reports' | 'appointments';
type Entry = { key: string; date: string; title: string; detail: string; destination: Destination; late?: boolean; over?: boolean };

export function PortalGuide({ ctx }: { ctx: PatientCtx }) {
  const words = WORDS[ctx.lang];
  return <details className="patient-guide"><summary className="patient-row"><Icon name="speaker" size="1.3em" /><span>{words.guide}</span><Icon name="next" /></summary>
    <div><p className="mt-0">{words.guideText}</p><ListenButton lang={ctx.lang} t={ctx.t} text={words.guideText} quiet /></div>
  </details>;
}

const indiaDay = (at: string) => new Date(Date.parse(at) + 330 * 60_000).toISOString().slice(0, 10);

export function CareTimeline({ ctx, open, canSeeSchedule }: { ctx: PatientCtx; open: (view: Destination, recordId?: string) => void; canSeeSchedule: boolean }) {
  const { home, lang, t } = ctx;
  const words = WORDS[lang];
  const appointments = useLoad(() => canSeeSchedule ? ctx.api.appointments() : Promise.resolve({ appointments: [] }), [ctx.api, canSeeSchedule]);
  const items: Entry[] = [
    ...home.tasks.flatMap((task): Entry[] => task.dueOn ? [{
      key: task.id, date: task.dueOn, title: task.doctorTitle || task.title, detail: t(`state_${task.state}`), destination: 'care', late: task.overdue,
    }] : []),
    ...home.reports.map((report): Entry => ({ key: report.id, date: indiaDay(report.releasedAt), title: words.report, detail: t('reportFromDoctor'), destination: 'reports' })),
    ...(appointments.data?.appointments ?? []).filter(item => item.status !== 'cancelled').map((item): Entry => ({
      key: item.id, date: item.day, title: words.visit, detail: `${slotTime(item.slot, lang)} · ${words.visits[item.status]}`, destination: 'appointments', over: visitOver(item, home.today, timeNow()),
    })),
  ];
  // A late task still has to be done, so it belongs with what is coming up, first.
  const isNext = (item: Entry) => item.late || (item.date >= home.today && !item.over);
  const upcoming = items.filter(isNext).sort((a, b) => a.date.localeCompare(b.date));
  const past = items.filter(item => !isNext(item)).sort((a, b) => b.date.localeCompare(a.date));
  const list = (title: string, entries: Entry[]) => entries.length > 0 && <section>
    <h2 className="patient-section">{title}</h2>
    <ol className="patient-list">{entries.map(item => <li key={`${item.destination}-${item.key}`}>
      <button className="patient-row" onClick={() => open(item.destination, item.key)}>
        <DayLeaf day={item.date} lang={lang} tone={item.late ? 'late' : isNext(item) ? 'plain' : 'past'} />
        <span>{item.title}<span className="block text-[0.95rem] font-normal text-soft">
          <time dateTime={item.date}>{weekday(item.date, lang)}<span className="sr-only">, {longDate(item.date, lang)}</span></time> · {item.late && <strong className="text-rust">{words.late} · </strong>}{item.detail}
        </span></span>
        <Icon name="next" />
      </button>
    </li>)}</ol>
  </section>;
  return <><h1 className="patient-title">{ownerWords(home, lang).timeline}</h1>
    {!canSeeSchedule && <p className="mt-0 text-soft">{words.noVisits.replace('{name}', home.patient.name)}</p>}
    {appointments.error && <PatientError error={appointments.error} t={t} onRetry={() => void appointments.reload()}/>}
    {appointments.loading && !appointments.data && <Loading label={`${t('loading')}…`} />}
    {items.length === 0 && appointments.data && <Empty icon="calendar" title={words.empty} />}
    <div className="patient-cols" data-single={!upcoming.length || !past.length || undefined}>{list(words.upcoming, upcoming)}{list(words.past, past)}</div>
  </>;
}
