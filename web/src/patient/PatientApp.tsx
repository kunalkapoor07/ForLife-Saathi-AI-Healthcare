import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAction, useLoad } from '../lib/useLoad.ts';
import type { PatientReport, VisitReply } from '../../../shared/types.ts';
import { LANG_NAME } from '../../../shared/i18n.ts';
import { visitOver } from '../../../shared/appointments.ts';
import { timeNow } from '../lib/dates.ts';
import { useView } from '../lib/router.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { AccountProfile } from '../clinic/AccountProfile.tsx';
import { PatientReminders } from './PatientReminders.tsx';
import { PhoneVerification } from '../clinic/PhoneVerification.tsx';
import { PATIENT_KEY, patientLoginToken } from '../lib/account.ts';
import { PatientAccount, rememberAccountLang, signOutPatient, type AccountLang } from './PatientAccount.tsx';
import { ownerWords } from './ownerWords.ts';
import { CallbackButton, ContactPreferences } from './ContactPreferences.tsx';
import { Ask, clearChat } from './Ask.tsx';
import { CareTimeline, PortalGuide } from './CareTimeline.tsx';
import { Family } from './Family.tsx';
import { Home, openTasks, PatientTools, speakable, TravelLine, waitingTasks } from './Home.tsx';
import { LanguageFirst, ListenButton, PatientError, PatientTop, SizeControl } from './parts.tsx';
import { TaskFlow, type Flow, type Notice } from './TaskActions.tsx';
import { isDeadLink, usePatient, useToken, type PatientCtx } from './usePatient.ts';
import './patient-portal.css';

type View = 'home' | 'ask' | 'family' | 'reports' | 'care' | 'appointments' | 'settings' | 'reminders' | 'timeline';

export function PatientApp() {
  const token = useToken();
  const login = patientLoginToken();
  // A plan link opens the plan it names, even while someone is signed in on this phone.
  if (login && !new URLSearchParams(location.hash.slice(1)).has('t')) {
    return <PatientAccount key={login} login={login} renderClinic={(scope, selector, refresh) =>
      <PatientInner key={scope} token={scope} login={login} clinicSelector={selector} refreshClinic={refresh} />} />;
  }
  return <PatientInner key={token} token={token} />;
}

/** With `login`, the token is one clinic's scope. The key above gives every clinic its own fresh state. */
function PatientInner({ token, login, clinicSelector, refreshClinic }: {
  token: string; login?: string; clinicSelector?: (lang: AccountLang) => ReactNode; refreshClinic?: () => Promise<void>;
}) {
  const p = usePatient(token, !!login);
  const { load, t, lang } = p;
  const [wanted, setView] = useView<View>('home');
  // The patient can take a family member's rights back while a page is open. That page then gives way to the plan.
  const viewer = load.data;
  const patientOnly = wanted === 'family' || wanted === 'reports';
  const schedule = wanted === 'appointments' || wanted === 'reminders';
  const view: View = viewer?.role === 'caregiver' && (patientOnly || (schedule && viewer.viewer?.scheduleAccess !== true)) ? 'home' : wanted;
  const [pickLang, setPickLang] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [record, setRecord] = useState<string>();
  const main = useRef<HTMLElement>(null);
  const needsFocus = useRef(false);
  /** With a record, the page opens on that task, visit or report. */
  const open = (nextView: View, recordId?: string) => {
    needsFocus.current = nextView !== view;
    setRecord(recordId);
    setView(nextView);
  };
  useEffect(() => {
    if (!needsFocus.current || !main.current) return;
    const target = record ? document.getElementById(`patient-record-${record}`) : null;
    needsFocus.current = false;
    (target ?? main.current).focus();
  }, [view, pickLang, p.chosen, load.data, record]);
  useEffect(() => {
    const w = patientWords(lang), own = load.data && ownerWords(load.data, lang);
    const titles: Record<View, string> = { home: '', ask: t('askSaathi'), family: t('familyTitle'), reports: t('reports'), care: w.care, appointments: own?.appointments ?? '', settings: w.settings, reminders: own?.reminders ?? '', timeline: own?.timeline ?? '' };
    document.title = [titles[view], 'ForLife Saathi'].filter(Boolean).join(' | ');
  }, [lang, t, view, load.data]);

  // The clinic may have changed something while the phone was in a pocket.
  const { reload } = load;
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible') void reload(); };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [reload]);

  const dead = isDeadLink(load.error);
  const [reopening, setReopening] = useState(!!login);
  useEffect(() => {
    if (!dead || !refreshClinic) return;
    let active = true;
    setReopening(true);
    void refreshClinic().finally(() => { if (active) setReopening(false); });
    return () => { active = false; };
  }, [dead, refreshClinic]);
  // A caregiver's rights can change or end while the page is open, so ask again on every page and every half minute.
  const watching = load.data?.role === 'caregiver' && !dead;
  useEffect(() => {
    if (!watching) return;
    void reload();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void reload(); }, 30_000);
    return () => clearInterval(timer);
  }, [watching, view, reload]);
  useEffect(() => { if (dead) clearChat(); }, [dead]);
  // Leaving a clinic ends its conversation at once, even if Ask Saathi is never opened in the next one.
  useEffect(() => login ? clearChat : undefined, [login]);
  useEffect(() => { if (login && load.data) rememberAccountLang(lang); }, [login, load.data, lang]);

  if (!token || dead) {
    if (login && reopening) return <><PatientTop lang={lang} /><main className="mx-auto max-w-[560px] px-4 py-10"><p role="status" className="text-[1.2rem] font-semibold">{t('loading')}…</p></main></>;
    return (
      <>
        <PatientTop lang={lang} />
        <main className="mx-auto max-w-[560px] px-4 py-10">
          <h1 className="text-[1.6rem]">{t('linkBadTitle')}</h1>
          <p>{t('linkBadSub')}</p>
          <a className="btn btn-xl" href="/login">Sign in / साइन इन / ಸೈನ್ ಇನ್</a>
        </main>
      </>
    );
  }
  if (!p.chosen || pickLang) {
    return <LanguageFirst current={lang} onPick={(l) => { needsFocus.current = true; p.setLang(l); setPickLang(false); window.scrollTo(0, 0); }} />;
  }
  if (!load.data) {
    return (
      <>
        <PatientTop lang={lang} />
        <main className="mx-auto max-w-[560px] px-4 py-10" aria-busy={load.loading}>
          <h1 className="sr-only">ForLife Saathi</h1>
          {load.error ? <PatientError error={load.error} t={t} onRetry={() => void reload()} /> : <p role="status" className="text-[1.2rem] font-semibold">{t('loading')}…</p>}
        </main>
      </>
    );
  }

  const home = load.data;
  const account=!!login||sessionStorage.getItem(PATIENT_KEY)===token;
  const showcase=new URLSearchParams(location.search).get('showcase')==='1';
  const dashboard=(account||showcase)&&home.role==='patient';
  const canSeeSchedule = home.role === 'patient' || home.viewer?.scheduleAccess === true;
  const ctx: PatientCtx = { api: p.api, token, account, home, lang, size: p.size, t, reload, setLang: p.setLang, setSize: p.setSize };
  const own = ownerWords(home, lang);
  const toHome = (n?: Notice) => { open(n&&dashboard?'care':'home'); void reload().then(() => setNotice(n ?? null)); };
  const next = openTasks(home.tasks)[0];

  return (
    <div className="patient-portal flex min-h-dvh flex-col">
      <a className="patient-skip" href="#patient-main" onClick={(event) => { event.preventDefault(); main.current?.focus(); }}>{patientWords(lang).skip}</a>
      <PatientTop lang={lang} />
      <main id="patient-main" ref={main} tabIndex={-1} className={`patient-main mx-auto w-full flex-1 px-4 pt-4 pb-10 ${dashboard && view === 'home' ? 'patient-dashboard' : ''}`}>
        {clinicSelector?.(lang)}
        <div className="patient-access-controls flex flex-wrap items-stretch justify-between gap-2">
          <button className="btn btn-xl flex-1 rounded-xl border-2 border-pen px-4 font-bold text-pen focus:outline-none focus:ring-2 focus:ring-black focus:ring-offset-2" onClick={() => setPickLang(true)}>
            <Icon name="globe" size={24} /><span className="sr-only">{t('changeLanguage')}: </span>{LANG_NAME[lang]}
          </button>
          <SizeControl size={p.size} onChange={p.setSize} t={t} />
        </div>
        {load.error && <div className="mt-4"><PatientError error={load.error} t={t} onRetry={() => void reload()} /></div>}
        {(view !== 'home' || (showcase && !dashboard)) && <div className="mt-4 flex flex-wrap items-center gap-3">
          {view !== 'home' && <button className="btn btn-xl px-4" onClick={() => toHome()}><Icon name="back" />{t('back')}</button>}
          {showcase && <DemoMenu lang={lang} />}
        </div>}
        {view === 'home' && <>
          {dashboard ? <PatientOverview ctx={ctx} open={open} onSent={toHome} menu={showcase && <DemoMenu lang={lang} />} /> : <>
            <Home ctx={ctx} notice={notice} setNotice={setNotice} open={open} />
            {home.role === 'patient' && <ContactPreferences ctx={ctx} />}
            {home.role === 'caregiver' && canSeeSchedule && <div className="my-4 grid grid-cols-2 gap-3">
              <button className="patient-action" onClick={() => open('appointments')}><Icon name="calendar" />{own.appointments}</button>
              <button className="patient-action" onClick={() => open('reminders')}><Icon name="bell" />{own.reminders}</button>
            </div>}
          </>}
          {dashboard ? <PortalGuide ctx={ctx} /> :
            <button className="btn btn-xl mt-3 w-full justify-start" onClick={() => open('timeline')}><Icon name="calendar" />{own.timeline}</button>}
        </>}
        {home.viewer && view !== 'home' && view !== 'care' && <p className="mt-4 mb-0 rounded-xl border-2 border-pen bg-wash p-3">{t('careBanner', { name: home.patient.name })} <strong>{home.canAct ? t('careCanAct') : t('careViewOnly', { name: home.patient.name })}</strong></p>}
        {view === 'care' && <Home key={record ?? 'care'} initialTaskId={record} ctx={ctx} compact={dashboard} notice={notice} setNotice={setNotice} open={open}/>}
        {view === 'appointments' && canSeeSchedule && <PatientAppointments ctx={ctx} recordId={record}/>}
        {view === 'reminders' && canSeeSchedule && <PatientReminders ctx={ctx}/>}
        {view === 'timeline' && <CareTimeline ctx={ctx} open={open} canSeeSchedule={canSeeSchedule}/>}
        {view === 'settings' && <><h1 className="mt-5 mb-3 text-[1.5rem]">{patientWords(lang).settings}</h1><div className="grid gap-3"><a className="btn btn-xl justify-start" href={account?"/p/print":`/p/print#t=${token}`}><Icon name="print"/>{t('print')}</a></div><ContactPreferences ctx={ctx}/><details className="my-4 rounded-xl border border-line p-4"><summary>{patientWords(lang).more}</summary><PatientTools ctx={ctx}/>{account&&<><AccountProfile token={login??token} lang={lang} clinicToken={token}/><PhoneVerification token={login??token}/></>}</details>{account&&<button className="btn btn-xl w-full mt-3" onClick={()=>void signOutPatient(login??token)}>{patientWords(lang).signout}</button>}</>}
        {view === 'ask' && (home.qaEnabled?<Ask ctx={ctx} {...(next ? { focusTask: next } : {})} onSent={(n) => toHome(n)} onOpenRecord={open} />:<AskOff ctx={ctx} />)}
        {view === 'family' && home.role === 'patient' && <Family ctx={ctx} />}
        {view === 'reports' && home.role === 'patient' && <Reports reports={home.reports} ctx={ctx} />}
      </main>
      {!(dashboard && view==='home') && <footer className={`border-t-2 border-pen bg-white px-3 py-2 ${view === 'ask' ? '' : 'sticky bottom-0'}`}>
        <div className={`mx-auto grid max-w-[576px] gap-2 ${view === 'ask' || !home.qaEnabled ? '' : 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'}`}>
          {view !== 'ask' && home.qaEnabled && (
            <button className="btn btn-xl btn-pen min-w-0 flex-col gap-1 px-1 py-1.5 text-[0.95rem] focus:outline-none focus:ring-2 focus:ring-black focus:ring-offset-2" onClick={() => { setNotice(null); open('ask'); }}><span className="flex items-center gap-2"><Icon name="mic" /><span className="rounded bg-marigold px-1.5 text-[0.8rem] text-ink">{t('trial')}</span></span>{t('askSaathi')}</button>
          )}
          <ClinicContact ctx={ctx} className="btn btn-xl min-w-0 flex-col gap-1 px-1 py-1.5 text-[0.95rem]" />
        </div>
      </footer>}
      {/* Bottom navigation removed - all items integrated into main view */}
    </div>
  );
}

const DOCTOR_NOTE_SOURCE = { en: 'Source: doctor’s note', hi: 'स्रोत: डॉक्टर का नोट', kn: 'ಮೂಲ: ವೈದ್ಯರ ಟಿಪ್ಪಣಿ' };

function Reports({ reports, ctx }: { reports: PatientReport[]; ctx: PatientCtx }) {
  const { t, lang } = ctx;
  return (
    <>
      <h1 className="mt-5 mb-3 text-[1.5rem]">{t('reports')}</h1>
      {reports.length === 0 && <p className="sheet p-4">{t('reportNone')}</p>}
      {reports.map((r) => (
        <article key={r.id} id={`patient-record-${r.id}`} tabIndex={-1} className="patient-appointment mb-5 rounded-2xl border-2 border-line bg-white p-4">
          <p className="mt-0 flex items-start gap-2 text-leaf"><Icon name="check" size="1.4em" />{t('reportFromDoctor')}</p>
          <h2 className="mt-1 text-[1.1rem]"><time dateTime={r.releasedAt}>{new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'Asia/Kolkata' }).format(new Date(r.releasedAt))}</time></h2>
          <p className="text-[1.15rem] whitespace-pre-line">{r.explanation}</p>
          {r.note && <>
            <h2 className="mb-0 text-[1rem] text-pen">{t('doctorSays')}</h2>
            <p className="mt-0">{r.note}</p>
            <p className="mt-2 text-soft small">{DOCTOR_NOTE_SOURCE[lang]}</p>
          </>}
          <ListenButton key={r.id + lang} text={`${r.explanation} ${r.note ?? ''}`} lang={lang} t={t} localOnly />
        </article>
      ))}
    </>
  );
}


const WORDS = {
 en:{hello:'Hello',care:'My care plan',settings:'Settings',next:'Next appointment',none:'No upcoming appointments',pending:'Care tasks to do',more:'More tools and phone verification',signout:'Sign out',askDisabled:'Saathi is not enabled by your clinic yet.',help:'For changes, call your clinic.',loading:'Loading appointments…',purposes:{consultation:'Consultation',follow_up:'Follow-up',report_review:'Report review',other:'Clinic visit'},statuses:{booked:'Booked',completed:'Completed',cancelled:'Cancelled'}},
 hi:{hello:'नमस्ते',care:'मेरी देखभाल योजना',settings:'सेटिंग्स',next:'अगली अपॉइंटमेंट',none:'कोई आगामी अपॉइंटमेंट नहीं है',pending:'देखभाल के बाकी काम',more:'अन्य सुविधाएँ और फ़ोन सत्यापन',signout:'साइन आउट',askDisabled:'आपके क्लिनिक में साथी अभी उपलब्ध नहीं है।',help:'बदलाव के लिए क्लिनिक को फ़ोन करें।',loading:'अपॉइंटमेंट लोड हो रही हैं…',purposes:{consultation:'परामर्श',follow_up:'फॉलो-अप',report_review:'रिपोर्ट की समीक्षा',other:'क्लिनिक में मुलाकात'},statuses:{booked:'बुक की गई',completed:'पूरी हुई',cancelled:'रद्द हुई'}},
 kn:{hello:'ನಮಸ್ಕಾರ',care:'ನನ್ನ ಆರೈಕೆ ಯೋಜನೆ',settings:'ಸೆಟ್ಟಿಂಗ್‌ಗಳು',next:'ಮುಂದಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್',none:'ಮುಂದಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಇಲ್ಲ',pending:'ಬಾಕಿ ಆರೈಕೆ ಕೆಲಸಗಳು',more:'ಇತರ ಸಾಧನಗಳು ಮತ್ತು ಫೋನ್ ಪರಿಶೀಲನೆ',signout:'ಸೈನ್ ಔಟ್',askDisabled:'ನಿಮ್ಮ ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಸಾಥಿ ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ.',help:'ಬದಲಾವಣೆಗಾಗಿ ಕ್ಲಿನಿಕ್‌ಗೆ ಕರೆ ಮಾಡಿ.',loading:'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ…',purposes:{consultation:'ಸಮಾಲೋಚನೆ',follow_up:'ಮುಂದಿನ ಭೇಟಿ',report_review:'ವರದಿ ಪರಿಶೀಲನೆ',other:'ಕ್ಲಿನಿಕ್ ಭೇಟಿ'},statuses:{booked:'ಕಾಯ್ದಿರಿಸಲಾಗಿದೆ',completed:'ಪೂರ್ಣಗೊಂಡಿದೆ',cancelled:'ರದ್ದಾಗಿದೆ'}}
};
const DETAILS = {
  en: { skip: 'Skip to main content', upcoming: 'Upcoming', history: 'Past and cancelled appointments', noContact: 'Clinic phone number unavailable', demo: 'Clinic demo', noShow: 'Missed', details: 'See details', also: 'Also here', demoMenu: 'Demo' },
  hi: { skip: 'मुख्य सामग्री पर जाएँ', upcoming: 'आगामी', history: 'पिछली और रद्द अपॉइंटमेंट', noContact: 'क्लिनिक का फ़ोन नंबर उपलब्ध नहीं है', demo: 'क्लिनिक डेमो', noShow: 'छूट गई', details: 'पूरी जानकारी', also: 'यहाँ और भी', demoMenu: 'डेमो' },
  kn: { skip: 'ಮುಖ್ಯ ವಿಷಯಕ್ಕೆ ಹೋಗಿ', upcoming: 'ಮುಂಬರುವ ಭೇಟಿಗಳು', history: 'ಹಿಂದಿನ ಮತ್ತು ರದ್ದಾದ ಭೇಟಿಗಳು', noContact: 'ಕ್ಲಿನಿಕ್‌ನ ಫೋನ್ ಸಂಖ್ಯೆ ಲಭ್ಯವಿಲ್ಲ', demo: 'ಕ್ಲಿನಿಕ್ ಡೆಮೊ', noShow: 'ತಪ್ಪಿದ ಭೇಟಿ', details: 'ವಿವರ ನೋಡಿ', also: 'ಇಲ್ಲಿ ಇನ್ನೂ ಇದೆ', demoMenu: 'ಡೆಮೊ' },
};
const patientWords=(lang:PatientCtx['lang'])=>({...WORDS[lang], ...DETAILS[lang], statuses: {...WORDS[lang].statuses, no_show: DETAILS[lang].noShow}});

function ClinicContact({ ctx, className, size }: { ctx: PatientCtx; className: string; size?: number }) {
  const { home, lang, t } = ctx;
  const phone = home.clinic.phone.trim();
  const icon = <Icon name="phone" {...(size ? {size} : {})} />;
  return phone ? <a className={className} href={`tel:${phone}`}>{icon}{t('callClinic')}</a> :
    <span className={`${className} patient-contact-unavailable`}>{icon}{patientWords(lang).noContact}</span>;
}
/** An old link or an open tab can still lead here after the clinic turned questions off. "Call clinic" is in the bar below. */
function AskOff({ ctx }: { ctx: PatientCtx }) {
  const { home, lang, t } = ctx;
  const canRequest = home.role === 'patient' || home.canAct;
  return <>
    <h1 className="mt-5 mb-3 text-[1.5rem]">{t('askTitle')}</h1>
    <div className="sheet grid gap-3 p-4">
      <p role="status" className="m-0 text-[1.15rem]">{patientWords(lang).askDisabled}</p>
      {canRequest && <CallbackButton ctx={ctx} className="btn btn-xl btn-pen w-full" />}
    </div>
  </>;
}
/** The Kannada word for appointments is wider than a small phone. A zero-width non-joiner marks where it may break between syllables. */
const breakable = (text: string) => text.split(/(?<=\u200c)/u).map((piece, i) => <Fragment key={i}>{i > 0 && <wbr />}{piece}</Fragment>);
/** `short` leaves out the year, for the one-line reminder of the coming visit. */
function patientDate(day: string, slot: string, lang: PatientCtx['lang'], short = false) {
  const locale = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' }[lang];
  const format: Intl.DateTimeFormatOptions = short ? { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' } : { dateStyle: 'long', timeStyle: 'short' };
  return new Intl.DateTimeFormat(locale, { ...format, timeZone: 'Asia/Kolkata' }).format(new Date(day + 'T' + slot + ':00+05:30'));
}
/** The way back to the clinic side of the demo, out of the patient's way. */
function DemoMenu({ lang }: { lang: PatientCtx['lang'] }) {
  return (
    <details className="patient-demo-menu">
      <summary className="btn">{patientWords(lang).demoMenu}</summary>
      <a className="btn" href="/clinic"><Icon name="clinic" />{patientWords(lang).demo}</a>
    </details>
  );
}

function PatientOverview({ ctx, open, onSent, menu }: { ctx: PatientCtx; open: (v: View, recordId?: string) => void; onSent: (n: Notice) => void; menu: ReactNode }) {
  const { home, lang, t } = ctx, w = patientWords(lang), own = ownerWords(home, lang);
  const load = useLoad(() => ctx.api.appointments(), [ctx.api]);
  const next = load.data?.appointments.filter((a) => a.status === 'booked' && !visitOver(a, home.today, timeNow())).sort((a, b) => (a.day + a.slot).localeCompare(b.day + b.slot))[0];
  const todo = openTasks(home.tasks);
  const waiting = waitingTasks(home.tasks);
  const task = todo[0];
  // A visit on or before the task's day goes above it. So does any visit when the task has no date.
  const visitFirst = !!next && !!task && next.day <= (task.dueOn ?? '9999');
  const [flow, setFlow] = useState<Flow | null>(null);
  const link = (view: View, icon: IconName, label: string) => <button className="patient-link" onClick={() => open(view)}><Icon name={icon} size={24} />{label}</button>;
  const action = (view: View, icon: IconName, label: string, primary = false) => <button className={`patient-action ${primary ? 'primary' : ''}`} onClick={() => open(view)}><Icon name={icon} size={30} />{label}</button>;
  const visit = load.error ? <PatientError error={load.error} t={t} onRetry={() => void load.reload()} />
    : !load.data ? <p role="status" className="m-0">{w.loading}</p>
    : next ? <><p className="m-0 font-bold">{patientDate(next.day, next.slot, lang)}</p><p className="m-0 text-soft">{w.purposes[next.purpose]}</p></>
    : <p className="m-0">{w.none}</p>;
  return <>
    <div className="patient-identity">
      <div className="patient-identity-names">
        <h1 className="m-0 text-[1.15rem]">{w.hello}, {home.patient.name}</h1>
        <p className="m-0 text-[0.9rem] text-soft">{home.clinic.name}</p>
      </div>
      {menu}
    </div>
    {visitFirst && next && <button className="patient-next patient-visit-first" onClick={() => open('appointments', next.id)}>
      <Icon name="calendar" size={22} />
      <span><span className="block text-[0.8rem] text-soft">{w.next} · {w.purposes[next.purpose]}</span><strong className="block">{patientDate(next.day, next.slot, lang, true)}</strong></span>
    </button>}
    {task ? <section className="patient-next-card" aria-labelledby="next-task" data-late={task.overdue || undefined}>
      <p className="m-0 text-[0.9rem] font-semibold text-soft">{t(task.overdue ? 'nextLate' : 'next')}</p>
      <h2 id="next-task" className="patient-next-title">{task.doctorTitle || task.title}</h2>
      {task.dueText && <p className="m-0 font-semibold">{task.dueText}</p>}
      {task.state === 'arranged' && <p className="mt-2 mb-0"><span className="tag text-[1rem]" data-tone="done">{t('state_arranged')}</span></p>}
      <TravelLine task={task} ctx={ctx} />
      <div className="patient-next-answers">
        {task.allowed.includes('done_reported') && <button className="btn btn-xl btn-done" onClick={() => setFlow('done')}><Icon name="check" />{t('iHaveDone')}</button>}
        {task.allowed.includes('needs_help') && <button className="btn btn-xl btn-help" onClick={() => setFlow('help')}><Icon name="help" />{t('iNeedHelp')}</button>}
      </div>
      <p>{task.what}</p>
      <ListenButton key={task.id + lang} text={speakable(task, t('prepare'))} lang={lang} t={t} localOnly quiet />
      <button className="patient-next-more" onClick={() => open('care', task.id)}>{w.details}<Icon name="next" size={20} /></button>
    </section> : <section className="patient-next-card" aria-labelledby="next-task">
      <h2 id="next-task" className="patient-next-title">{t('nothingNow')}</h2>
      {waiting.length === 0 ? <p className="mb-0">{t('nothingNowSub')}</p> : <>
        <h3 className="mt-3 mb-2 text-[1rem]">{t('waitingTasks')}</h3>
        <ul className="m-0 grid list-none gap-3 p-0">
          {waiting.map((x) => <li key={x.id}><button className="patient-waiting" onClick={() => open('care', x.id)}><strong>{x.doctorTitle || x.title}</strong><span>{t(`state_${x.state}`)}</span></button></li>)}
        </ul>
      </>}
    </section>}
    {!visitFirst && <section className="patient-next mt-3 rounded-2xl border-2 border-line bg-white p-4"><h2 className="mt-0 mb-1 flex items-center gap-2 text-[1.1rem]"><Icon name="calendar" size={22} />{w.next}</h2>{visit}</section>}
    {flow && task && <TaskFlow flow={flow} task={task} ctx={ctx} onClose={() => setFlow(null)} onSent={onSent} />}
    <div className="patient-tiles mt-3">{action('care', 'list', w.care, true)}{action('appointments', 'calendar', own.appointments)}{home.qaEnabled ? action('ask', 'mic', t('askSaathi')) : <CallbackButton ctx={ctx} className="patient-action" size={30} />}<ClinicContact ctx={ctx} className="patient-action" size={30} /></div>
    <h2 className="mt-6 mb-2 text-[1.1rem]">{w.also}</h2>
    <div className="patient-links">{link('reminders', 'bell', own.reminders)}{link('timeline', 'later', own.timeline)}{link('reports', 'file', t('reports'))}{link('family', 'people', t('familyTitle'))}{link('settings', 'settings', w.settings)}</div>
    {todo.length > 0 && <p className="text-soft mt-2">{w.pending}: <strong>{todo.length}</strong></p>}
  </>;
}
function PatientAppointments({ctx,recordId}:{ctx:PatientCtx;recordId:string|undefined}){
 const {lang,t,home}=ctx,w=patientWords(lang),own=ownerWords(home,lang),load=useLoad(()=>ctx.api.appointments(),[ctx.api]);
 const act = useAction();
 const answer = (id: string, reply: VisitReply) => void act.run(async () => { await ctx.api.replyToVisit(id, reply); await load.reload(); });
 const started = (a: { day: string; slot: string }) => a.day === home.today && a.slot <= timeNow();
 const isUpcoming = (appointment: NonNullable<typeof load.data>['appointments'][number]) => appointment.status === 'booked' && !visitOver(appointment, home.today, timeNow());
 const loaded = load.data !== null;
 useEffect(() => { if (loaded && recordId) document.getElementById(`patient-record-${recordId}`)?.focus(); }, [loaded, recordId]);
 const upcoming = load.data?.appointments.filter(isUpcoming) ?? [];
 const past = load.data?.appointments.filter(a => !isUpcoming(a)).reverse() ?? [];
 const list = (appointments: typeof upcoming) => <ul className="list-none p-0 grid gap-3">{appointments.map(a=><li className="patient-appointment rounded-xl border-2 border-line bg-white p-4" key={a.id} id={`patient-record-${a.id}`} tabIndex={-1}><p className="m-0 font-bold">{patientDate(a.day,a.slot,lang)}</p><p className="m-0">{w.purposes[a.purpose]} · {w.statuses[a.status]}</p>{isUpcoming(a) && !started(a) && <>
  {a.patientReply && <p role="status" className="mt-2 mb-0 rounded-lg bg-wash p-2 font-semibold">{a.patientReply === 'coming' ? own.saidComing : own.saidChange}</p>}
  {home.canAct && <div className="mt-3 grid gap-3">{a.patientReply !== 'coming' && <button className="btn btn-xl btn-pen w-full" disabled={act.busy} aria-label={`${own.coming}: ${patientDate(a.day, a.slot, lang)}`} onClick={() => answer(a.id, 'coming')}>{own.coming}</button>}{a.patientReply !== 'change' && <button className="btn btn-xl w-full" disabled={act.busy} aria-label={`${own.change}: ${patientDate(a.day, a.slot, lang)}`} onClick={() => answer(a.id, 'change')}>{own.change}</button>}</div>}
 </>}</li>)}</ul>;
 return <><h1 className="mt-5 mb-3 text-[1.5rem]">{breakable(own.appointments)}</h1>{load.error&&<PatientError error={load.error} t={t} onRetry={()=>void load.reload()}/>}
 {!load.data&&!load.error&&<p role="status">{w.loading}</p>}
 {act.error&&<PatientError error={act.error} t={t}/>}
 {load.data&&<section><h2>{w.upcoming}</h2>{upcoming.length > 0 ? list(upcoming) : <p>{w.none}</p>}</section>}
 {past.length > 0 && <section><h2>{w.history}</h2>{list(past)}</section>}
 {home.clinic.phone.trim()&&<p>{w.help}</p>}</>;
}
