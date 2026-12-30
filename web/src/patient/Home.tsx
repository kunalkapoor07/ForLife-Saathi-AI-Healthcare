import { useEffect, useRef, useState } from 'react';
import type { PatientTask } from '../../../shared/types.ts';
import { longDate } from '../lib/dates.ts';
import { useAction } from '../lib/useLoad.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { DayLeaf, ListenButton, PageLeaf, PatientError, StepList } from './parts.tsx';
import { TaskFlow, type Flow, type Notice } from './TaskActions.tsx';
import type { PatientCtx } from './usePatient.ts';

const isOpen = (x: PatientTask) => x.step === 'to_do' || x.step === 'arranged';
const byDate = (a: PatientTask, b: PatientTask) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999');

/** The home panel, the care plan and Ask Saathi all talk about the same next task. */
export const openTasks = (tasks: PatientTask[]) => tasks.filter(isOpen).sort(byDate);
export const waitingTasks = (tasks: PatientTask[]) => tasks.filter((x) => x.step === 'help_coming' || x.step === 'waiting_for_clinic').sort(byDate);

export function speakable(task: PatientTask, prepareLabel: string) {
  const end = (s: string) => (/[.!?।]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);
  return [task.title, task.what, task.why, task.dueText, ...(task.prepare.length ? [prepareLabel, ...task.prepare] : [])].filter(Boolean).map(end).join(' ');
}

export function Home({ ctx, notice, setNotice, open, compact = false, title, initialTaskId }: { compact?: boolean; title?: string; initialTaskId?: string | undefined; ctx: PatientCtx; notice: Notice | null; setNotice: (n: Notice | null) => void; open: (v: 'reports' | 'family') => void }) {
  const { home, t, lang, api, reload } = ctx;
  const [picked, setPicked] = useState<string | null>(initialTaskId ?? null);
  const [flow, setFlow] = useState<Flow | null>(null);
  const [preset, setPreset] = useState<'not_clear' | null>(null);
  const act = useAction();
  const noticeRef = useRef<HTMLDivElement>(null);
  const caregiver = home.role === 'caregiver';

  const todo = openTasks(home.tasks);
  const waiting = waitingTasks(home.tasks);
  const finished = home.tasks.filter((x) => x.step === 'done' || x.step === 'declined');
  const task = todo.find((x) => x.id === picked) ?? todo[0];
  const rest = todo.filter((x) => x !== task);

  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);

  async function sent(n: Notice) {
    setFlow(null);
    setPreset(null);
    setPicked(null);
    await reload();
    setNotice(n);
    window.scrollTo(0, 0);
  }
  const undo = (id: string) => act.run(async () => { await api.move(id, 'undo'); await sent({ text: t('undone') }); });

  const can = (m: PatientTask['allowed'][number]) => !!task?.allowed.includes(m);

  return (
    <>
      <h1 className={`patient-title ${caregiver || compact ? '' : 'mb-0'}`}>{compact && title ? title : t('hello', { name: home.viewer?.name ?? home.patient.name })}</h1>
      {caregiver ? (
        <div className="mb-6"><FamilyRights ctx={ctx} /></div>
      ) : compact ? <div className="mb-5" /> : (
        <p className="mt-0 mb-5 text-soft">{t('from', { clinic: home.clinic.name })}</p>
      )}

      {notice && (
        <div ref={noticeRef} tabIndex={-1} role="status" className="mb-6 rounded-xl border border-leaf bg-leaf-wash p-4 outline-none">
          <p className="m-0 flex items-start gap-3 font-semibold"><Icon name="check" size="1.4em" />{notice.text}</p>
          {notice.detail && <p className="mt-2 mb-0">{notice.detail}</p>}
          <div className="mt-3 flex flex-wrap gap-3">
            {notice.undoTaskId && <button className="btn min-h-14 px-5" disabled={act.busy} onClick={() => void undo(notice.undoTaskId!)}>{t('undo')}</button>}
            <button className="btn min-h-14 px-5" onClick={() => setNotice(null)}>{t('close')}</button>
          </div>
        </div>
      )}
      {act.error && <div className="mb-5"><PatientError error={act.error} t={t} /></div>}

      {task ? (
        <>
          <PageLeaf strip={t(task.overdue ? 'nextLate' : 'next')} late={task.overdue} dueOn={task.dueOn} lang={lang} dueText={task.dueText} more={rest.length > 0}>
            <h2 id="leaf-title" className="mt-4 mb-2 text-[1.6rem]"><span id={`patient-record-${task.id}`} tabIndex={-1}>{task.title}</span></h2>
            {task.state === 'arranged' && <p className="mt-0 mb-2"><span className="tag text-[1rem]" data-tone="done">{t('state_arranged')}</span></p>}
            {task.doctorTitle && <p className="mt-0">{t('doctorWrote')}: {task.doctorTitle}</p>}
            <TravelLine task={task} ctx={ctx} />
            {/* The two main answers sit right under the title, so they are on the first screen of a phone. */}
            <div className="mt-3 grid gap-3">
              {can('done_reported') && <button className="btn btn-xl btn-done" onClick={() => setFlow('done')}><Icon name="check" />{t('iHaveDone')}</button>}
              {caregiver && can('arranged') && <button className="btn btn-xl btn-done" onClick={() => setFlow('arranged')}><Icon name="check" />{t('careArranged')}</button>}
              {can('needs_help') && <button className="btn btn-xl btn-help" onClick={() => setFlow('help')}><Icon name="help" />{t('iNeedHelp')}</button>}
            </div>
            <p className="mt-4 mb-4">{task.what}</p>
            <ListenButton key={task.id + lang} text={speakable(task, t('prepare'))} lang={lang} t={t} localOnly quiet />
            <Fact label={t('why')}>{task.why}</Fact>
            {task.prepare.length > 0 && (
              <Fact label={t('prepare')}>
                {task.prepare.length === 1 ? task.prepare[0] : <ul className="m-0 pl-6">{task.prepare.map((p) => <li key={p} className="list-disc">{p}</li>)}</ul>}
              </Fact>
            )}
            {task.doctorNote && <Fact label={t('doctorSays')}>{task.doctorNote}</Fact>}
            <Fact label={t('whereStands')}><StepList task={task} lang={lang} label={t('whereStands')} family={caregiver} /></Fact>
            {can('understood') && (
              <div className="mt-5 rounded-lg bg-wash p-4">
                <p className="mt-0 mb-3 text-[1.1rem] font-bold">{t('isItClear')}</p>
                <div className="grid gap-3">
                  <button
                    className="btn btn-xl"
                    disabled={act.busy}
                    onClick={() => void act.run(async () => { await api.move(task.id, 'understood'); await reload(); setNotice({ text: t('understoodThanks') }); setPicked(task.id); })}
                  >
                    <Icon name="check" />{t('yesClear')}
                  </button>
                  <button className="btn btn-xl" onClick={() => { setPreset('not_clear'); setFlow('help'); }}><Icon name="help" />{t('noClear')}</button>
                </div>
              </div>
            )}
          </PageLeaf>

          <div className={`grid gap-3 ${rest.length ? 'mt-10' : 'mt-6'}`}>
            {!caregiver && (can('needs_help') || can('declined')) && <button className="btn btn-xl" onClick={() => setFlow('notnow')}><Icon name="later" />{t('notNow')}</button>}
            {caregiver && can('done_elsewhere') && <button className="btn btn-xl" onClick={() => setFlow('elsewhere')}><Icon name="pin" />{t('careDoneElsewhere')}</button>}
          </div>
        </>
      ) : (
        <section className="page-leaf" data-tone="plain" data-more="false">
          <div className="page-leaf-strip text-[1.25rem] font-bold">{t('today')}</div>
          <div className="px-4 py-6">
            <h2 className="mt-0 mb-2 text-[1.5rem]">{t('nothingNow')}</h2>
            <p className="m-0">{t('nothingNowSub')}</p>
          </div>
        </section>
      )}

      {rest.length > 0 && (
        <List title={t('alsoToDo')} joined>
          {rest.map((x) => (
            <li key={x.id}>
              <button className="patient-row" onClick={() => { setPicked(x.id); setNotice(null); window.scrollTo(0, 0); }}>
                {x.dueOn && <DayLeaf day={x.dueOn} lang={lang} tone={x.overdue ? 'late' : 'plain'} />}
                <span>{x.title}<span className="block text-[0.95rem] font-normal text-soft">{x.dueText}</span></span>
                <Icon name="next" />
              </button>
            </li>
          ))}
        </List>
      )}
      {waiting.length > 0 && (
        <List title={t('waitingTasks')}>
          {waiting.map((x) => <StatusRow key={x.id} task={x} ctx={ctx} travel={<TravelLine task={x} ctx={ctx} />} busy={act.busy} onUndo={() => void undo(x.id)} />)}
        </List>
      )}
      {finished.length > 0 && (
        <List title={t('finishedTasks')}>
          {finished.map((x) => <StatusRow key={x.id} task={x} ctx={ctx} busy={act.busy} onUndo={() => void undo(x.id)} />)}
        </List>
      )}

      {!caregiver && !compact && <div className="patient-card mt-8"><PatientTools ctx={ctx} /></div>}
      {!caregiver && !compact && (
        <nav aria-label={t('allTasks')} className="patient-list mt-6">
          <Row icon="file" onClick={() => open('reports')} count={home.reports.length}>{t('reports')}</Row>
          <Row icon="people" onClick={() => open('family')}>{t('familyTitle')}</Row>
          <a className="patient-row" href={ctx.account ? '/p/print' : `/p/print#t=${ctx.token}`}><Icon name="print" size="1.3em" /><span>{t('print')}</span><Icon name="next" /></a>
        </nav>
      )}

      {flow && task && <TaskFlow flow={flow} task={task} ctx={ctx} {...(preset ? { preset } : {})} onClose={() => { setFlow(null); setPreset(null); }} onSent={(n) => void sent(n)} />}
    </>
  );
}

/** Whose tasks a family member is looking at, and what they may do about them. */
export function FamilyRights({ ctx: { home, t }, short = false }: { ctx: PatientCtx; short?: boolean }) {
  const name = home.patient.name;
  return (
    <div className="patient-rights">
      <p className="m-0 font-bold">{t('careBanner', { name })}</p>
      <ul>
        <li><Icon name={home.canAct ? 'check' : 'eye'} size="1.3em" />{home.canAct ? t('careCanAct') : t('careViewOnly', { name })}</li>
        {!short && <li><Icon name="eyeOff" size="1.3em" />{t('careOnlyShared')}</li>}
      </ul>
    </div>
  );
}

/** Where travel help stands, once the clinic has taken it up. */
export function TravelLine({ task, ctx: { t, lang } }: { task: PatientTask; ctx: PatientCtx }) {
  const travel = task.travel;
  if (!travel) return null;
  return (
    <p className="my-3 rounded-lg bg-wash p-3 font-semibold">
      {travel.status === 'arranged' && travel.on ? `${t('travelArranged', { date: longDate(travel.on, lang) })}${travel.how ? ` ${t(`travel_${travel.how}`)}` : ''}` : t('travelArranging')}
    </p>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <h3 className="m-0 text-[1rem] text-pen">{label}</h3>
      <div>{children}</div>
    </div>
  );
}
function List({ title, joined = false, children }: { title: string; joined?: boolean; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="patient-section">{title}</h2>
      <ul className={joined ? 'patient-list' : 'm-0 grid list-none grid-cols-[minmax(0,1fr)] gap-3 p-0'}>{children}</ul>
    </section>
  );
}
function Row({ icon, onClick, count, children }: { icon: IconName; onClick: () => void; count?: number; children: string }) {
  return (
    <button className="patient-row" onClick={onClick}>
      <Icon name={icon} size="1.3em" /><span>{children}{count ? ` (${count})` : ''}</span><Icon name="next" />
    </button>
  );
}
function StatusRow({ task, ctx: { t, lang }, busy, onUndo, travel }: { travel?: React.ReactNode; task: PatientTask; ctx: PatientCtx; busy: boolean; onUndo: () => void }) {
  const done = task.step === 'done';
  return (
    <li id={`patient-record-${task.id}`} tabIndex={-1} className="patient-card">
      <h3 className="m-0 text-[1.1rem]">{task.title}</h3>
      <p className={`mt-1 mb-0 flex items-start gap-2 ${done ? 'font-semibold text-leaf' : ''}`}>{done && <Icon name="check" size="1.4em" />}{t(`state_${task.state}`)}</p>
      {travel}
      {(done || task.step === 'waiting_for_clinic') && <StepList task={task} lang={lang} label={t('whereStands')} />}
      {task.allowed.includes('undo') && <button className="btn mt-4 min-h-14 px-5" disabled={busy} onClick={onUndo}>{t('undo')}</button>}
    </li>
  );
}

const COPY = {
  en: {
    title: 'My care tools', subtitle: 'Keep a short symptom diary and set your own calendar reminders.',
    noTasks: 'No scheduled care tasks.', date: 'Choose reminder date', time: 'Choose time',
    remind: 'Download calendar reminder', choose: 'Select care task', calendarNote: 'Import this generic reminder into your calendar and confirm the date and notification there. It contains no task or patient details. No message is sent.',
    journal: 'Symptom journal', symptom: 'What would you like to record?', severity: 'How do you feel?',
    options: ['Fever', 'Cough', 'Headache', 'Tiredness', 'Stomach upset', 'Other'],
    levels: ['Mild', 'Moderate', 'Severe'], save: 'Add entry', clear: 'Clear journal', remove: 'Remove',
    journalNote: 'Demo entries stay in this page only. They are not sent to the clinic and disappear when you leave. Do not enter real patient information.',
    urgent: 'If you think this may be an emergency, call 112 now. Do not wait to record a symptom.',
    entries: 'Your entries', task: 'Care reminder', description: 'Saathi demo reminder; confirm the care plan date with your clinic.'
  },
  hi: {
    title: 'मेरी देखभाल के साधन', subtitle: 'लक्षण दर्ज करें और अपनी याद दिलाने की तारीख चुनें।',
    noTasks: 'अभी कोई निर्धारित काम नहीं है।', date: 'याद दिलाने की तारीख', time: 'समय चुनें',
    remind: 'कैलेंडर रिमाइंडर डाउनलोड करें', choose: 'देखभाल का काम चुनें', calendarNote: 'सामान्य रिमाइंडर कैलेंडर में जोड़ें और तारीख व सूचना की पुष्टि करें। काम या रोगी की जानकारी शामिल नहीं है। कोई संदेश नहीं भेजा जाता।',
    journal: 'लक्षण डायरी', symptom: 'क्या दर्ज करना चाहते हैं?', severity: 'कैसा महसूस हो रहा है?',
    options: ['बुखार', 'खाँसी', 'सिरदर्द', 'थकान', 'पेट की तकलीफ़', 'अन्य'],
    levels: ['हल्का', 'मध्यम', 'गंभीर'], save: 'दर्ज करें', clear: 'डायरी साफ़ करें', remove: 'हटाएँ',
    journalNote: 'डेमो की डायरी केवल इस पेज पर रहती है। क्लिनिक को नहीं भेजी जाती और पेज छोड़ने पर मिट जाती है। असली रोगी की जानकारी न डालें।',
    urgent: 'अगर आपात स्थिति हो सकती है तो अभी 112 पर फ़ोन करें। लक्षण दर्ज करने का इंतज़ार न करें।',
    entries: 'आपकी प्रविष्टियाँ', task: 'देखभाल रिमाइंडर', description: 'साथी डेमो रिमाइंडर; तारीख की पुष्टि क्लिनिक से करें।'
  },
  kn: {
    title: 'ನನ್ನ ಆರೈಕೆ ಸಾಧನಗಳು', subtitle: 'ಲಕ್ಷಣಗಳನ್ನು ದಾಖಲಿಸಿ ಮತ್ತು ನಿಮ್ಮ ಕ್ಯಾಲೆಂಡರ್ ನೆನಪನ್ನು ಹೊಂದಿಸಿ.',
    noTasks: 'ಯಾವುದೇ ಆರೈಕೆ ಕೆಲಸ ನಿಗದಿಯಾಗಿಲ್ಲ.', date: 'ನೆನಪಿನ ದಿನಾಂಕ ಆಯ್ಕೆಮಾಡಿ', time: 'ಸಮಯ ಆಯ್ಕೆಮಾಡಿ',
    remind: 'ಕ್ಯಾಲೆಂಡರ್ ನೆನಪು ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ', choose: 'ಆರೈಕೆ ಕೆಲಸ ಆಯ್ಕೆ ಮಾಡಿ', calendarNote: 'ಸಾಮಾನ್ಯ ನೆನಪನ್ನು ಕ್ಯಾಲೆಂಡರ್‌ಗೆ ಸೇರಿಸಿ ದಿನಾಂಕ ಮತ್ತು ಅಧಿಸೂಚನೆ ಖಚಿತಪಡಿಸಿ. ಕೆಲಸ ಅಥವಾ ರೋಗಿಯ ವಿವರಗಳಿಲ್ಲ. ಸಂದೇಶ ಕಳುಹಿಸುವುದಿಲ್ಲ.',
    journal: 'ಲಕ್ಷಣಗಳ ದಿನಚರಿ', symptom: 'ಏನನ್ನು ದಾಖಲಿಸಬೇಕು?', severity: 'ಹೇಗೆ ಅನಿಸುತ್ತಿದೆ?',
    options: ['ಜ್ವರ', 'ಕೆಮ್ಮು', 'ತಲೆನೋವು', 'ಆಯಾಸ', 'ಹೊಟ್ಟೆ ತೊಂದರೆ', 'ಇತರೆ'],
    levels: ['ಸೌಮ್ಯ', 'ಮಧ್ಯಮ', 'ತೀವ್ರ'], save: 'ದಾಖಲಿಸಿ', clear: 'ದಿನಚರಿ ಅಳಿಸಿ', remove: 'ತೆಗೆದುಹಾಕಿ',
    journalNote: 'ಡೆಮೊ ದಿನಚರಿ ಈ ಪುಟದಲ್ಲಿ ಮಾತ್ರ ಇರುತ್ತದೆ. ಕ್ಲಿನಿಕ್‌ಗೆ ಕಳುಹಿಸುವುದಿಲ್ಲ; ಪುಟ ಬಿಟ್ಟಾಗ ಅಳಿಯುತ್ತದೆ. ನಿಜವಾದ ರೋಗಿಯ ಮಾಹಿತಿ ನಮೂದಿಸಬೇಡಿ.',
    urgent: 'ತುರ್ತು ಪರಿಸ್ಥಿತಿ ಇರಬಹುದು ಎಂದೆನಿಸಿದರೆ ಈಗಲೇ 112 ಗೆ ಕರೆ ಮಾಡಿ. ಲಕ್ಷಣ ದಾಖಲಿಸಲು ಕಾಯಬೇಡಿ.',
    entries: 'ನಿಮ್ಮ ದಾಖಲೆಗಳು', task: 'ಆರೈಕೆ ನೆನಪು', description: 'ಸಾಥಿ ಡೆಮೊ ನೆನಪು; ದಿನಾಂಕವನ್ನು ಕ್ಲಿನಿಕ್‌ನೊಂದಿಗೆ ಖಚಿತಪಡಿಸಿ.'
  }
} as const;
type JournalItem = { id: string; symptom: number; severity: number; date: string };

// Calendar uses the date and time entered by the user, not an inferred clinical recommendation.
function calendarReminder(title: string, description: string, day: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time)) return;
  const local = new Date(day + 'T' + time);
  if (!Number.isFinite(local.getTime())) return;
  const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d+/g, '');
  const alarm = ['BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', 'DESCRIPTION:' + escape(title), 'END:VALARM'];
  const fold = (line: string) => {
    const encoder = new TextEncoder();
    let output = '', bytes = 0;
    for (const ch of line) {
      const size = encoder.encode(ch).length;
      if (bytes + size > 75) { output += '\r\n '; bytes = 1; }
      output += ch; bytes += size;
    }
    return output;
  };
  const payload = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Saathi//Care Tools Demo//EN','BEGIN:VEVENT', 'UID:' + crypto.randomUUID() + '@saathi.demo', 'DTSTAMP:' + stamp(new Date()), 'DTSTART:' + stamp(local), 'DTEND:' + stamp(new Date(local.getTime() + 15 * 60000)), 'SUMMARY:' + escape(title), 'DESCRIPTION:' + escape(description), ...alarm, 'END:VEVENT','END:VCALENDAR',''].map(fold).join('\r\n');
  const url = URL.createObjectURL(new Blob([payload], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'saathi-reminder.ics'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PatientTools({ ctx }: { ctx: PatientCtx }) {
  const { lang, home } = ctx;
  const c = COPY[lang];
  const [symptom, setSymptom] = useState('0');
  const [severity, setSeverity] = useState('0');
  const [journal, setJournal] = useState<JournalItem[]>([]);
  const [taskId, setTaskId] = useState('');
  const [day, setDay] = useState('');
  const [time, setTime] = useState('09:00');
  const tasks = [...home.tasks].sort((a, b) => (a.dueOn || '9999').localeCompare(b.dueOn || '9999'));
  const task = tasks.find((x) => x.id === taskId);
  const locale = lang === 'hi' ? 'hi-IN' : lang === 'kn' ? 'kn-IN' : 'en-IN';
  return <section>
    <h2 className="mt-0 mb-1 text-[1.2rem]">{c.title}</h2>
    <p className="mt-0">{c.subtitle}</p>
    <details className="patient-fold mt-3">
      <summary>{c.remind}</summary><div className="patient-fold-body">
      {tasks.length === 0 && <p>{c.noTasks}</p>}
      {tasks.length > 0 && <form className="grid gap-3" onSubmit={(event) => {
        event.preventDefault();
        if (task) calendarReminder(c.task, c.description, day, time);
      }}>
        <label className="block font-semibold">{c.choose}
          <select className="field mt-2 w-full" required value={taskId} onChange={(event) => setTaskId(event.target.value)}>
            <option value="">{c.choose}</option>
            {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </label>
        <label className="block font-semibold">{c.date}
          <input className="field mt-2 w-full" type="date" required value={day} onChange={(event) => setDay(event.target.value)}/>
        </label>
        <label className="block font-semibold">{c.time}
          <input className="field mt-2 w-full" type="time" required value={time} onChange={(event) => setTime(event.target.value)}/>
        </label>
        <button className="btn btn-xl w-full" disabled={!task || !day || !time}>{c.remind}</button>
        <p className="text-soft">{c.calendarNote}</p>
      </form>}
    </div></details>
    <details className="patient-fold mt-3">
      <summary>{c.journal}</summary><div className="patient-fold-body">
      <p className="mt-0">{c.journalNote}</p>
      <p className="rounded-lg bg-marigold-wash p-2 text-marigold-ink">{c.urgent} <a href="tel:112">112</a></p>
      <form className="grid gap-3" onSubmit={(event) => {
        event.preventDefault();
        setJournal((items) => [{ id: crypto.randomUUID(), symptom: Number(symptom), severity: Number(severity), date: new Date().toISOString() }, ...items].slice(0, 20));
      }}>
        <label className="block font-semibold">{c.symptom}<select className="field mt-2 w-full" value={symptom} onChange={(event) => setSymptom(event.target.value)}>{c.options.map((item, index) => <option key={item} value={index}>{item}</option>)}</select></label>
        <label className="block font-semibold">{c.severity}<select className="field mt-2 w-full" value={severity} onChange={(event) => setSeverity(event.target.value)}>{c.levels.map((item, index) => <option key={item} value={index}>{item}</option>)}</select></label>
        <button className="btn btn-xl w-full">{c.save}</button>
      </form>
      {journal.length > 0 && <div aria-live="polite" className="mt-4">
        <h3>{c.entries}</h3>
        <ul className="space-y-3">
          {journal.map((entry) => <li key={entry.id} className="rounded-lg bg-paper p-3">
            <p><strong>{c.options[entry.symptom]}</strong> · {c.levels[entry.severity]}</p>
            <p className="text-soft">{new Date(entry.date).toLocaleString(locale)}</p>
            <button className="btn w-full" onClick={() => setJournal((items) => items.filter((item) => item.id !== entry.id))}>{c.remove}</button>
          </li>)}
        </ul>
        <button className="btn mt-3 w-full" onClick={() => setJournal([])}>{c.clear}</button>
      </div>}
    </div></details>
  </section>;
}
