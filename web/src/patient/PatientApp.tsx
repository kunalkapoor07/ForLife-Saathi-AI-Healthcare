import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useAction, useLoad } from '../lib/useLoad.ts';
import type { PatientReport, VisitReply } from '../../../shared/types.ts';
import { visitOver } from '../../../shared/appointments.ts';
import { timeNow } from '../lib/dates.ts';
import { useView } from '../lib/router.tsx';
import { Empty } from '../ui/common.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { AccountProfile } from '../clinic/AccountProfile.tsx';
import { PatientReminders } from './PatientReminders.tsx';
import { PhoneVerification } from '../clinic/PhoneVerification.tsx';
import { PATIENT_KEY, patientLoginToken } from '../lib/account.ts';
import { PatientAccount, rememberAccountLang, signOutPatient, type AccountLang } from './PatientAccount.tsx';
import { demoWords, honest } from './demoWords.ts';
import { ownerWords } from './ownerWords.ts';
import { CallbackButton, ContactPreferences } from './ContactPreferences.tsx';
import { Ask, clearChat } from './Ask.tsx';
import { CareTimeline, PortalGuide } from './CareTimeline.tsx';
import { Family } from './Family.tsx';
import { FamilyRights, Home, openTasks, PatientTools, speakable, TravelLine, waitingTasks } from './Home.tsx';
import { ColumnsSkeleton, DayLeaf, LanguageBack, LanguageFirst, ListenButton, PageControls, PageSkeleton, PatientError, PatientTop, TaskCard, useCramped, useTwoColumns, visitDate, VisitTime } from './parts.tsx';
import { TaskFlow, type Flow, type Notice } from './TaskActions.tsx';
import { isDeadLink, usePatient, useToken, type PatientCtx } from './usePatient.ts';
import './patient-portal.css';
import { saveToCalendar } from './saveToCalendar.ts';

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
  const wide = useTwoColumns();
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

  // The clinic may have changed something while the phone was in a pocket or had no internet.
  const { reload } = load;
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible') void reload(); };
    document.addEventListener('visibilitychange', on);
    window.addEventListener('online', on);
    return () => { document.removeEventListener('visibilitychange', on); window.removeEventListener('online', on); };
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
    if (login && reopening) return <><PatientTop lang={lang} /><PageSkeleton label={`${t('loading')}…`} /></>;
    return (
      <>
        <PatientTop lang={lang} />
        <main className="patient-plain-page mx-auto w-full max-w-[560px] px-4 py-6">
          <div className="patient-card">
            <Icon name="alert" size="1.8em" />
            <h1 className="mt-2 mb-2 text-[1.5rem]">{t('linkBadTitle')}</h1>
            <p className="mt-0 mb-5">{t('linkBadSub')}</p>
            <a className="btn btn-xl w-full" href="/login">Sign in / साइन इन / ಸೈನ್ ಇನ್</a>
          </div>
        </main>
      </>
    );
  }
  if (!p.chosen || pickLang) {
    return <LanguageFirst current={lang} onPick={(l) => { needsFocus.current = true; setNotice(null); p.setLang(l); setPickLang(false); window.scrollTo(0, 0); }} />;
  }
  if (!load.data && !load.error) return <><PatientTop lang={lang} /><PageSkeleton label={`${t('loading')}…`} /></>;
  if (!load.data) {
    return (
      <>
        <PatientTop lang={lang} />
        <main className="patient-plain-page mx-auto w-full max-w-[560px] px-4 py-6">
          <h1 className="sr-only">ForLife Saathi</h1>
          {load.error && <PatientError error={load.error} t={t} onRetry={() => void reload()} />}
          {p.previousLang && <LanguageBack lang={p.previousLang} label={t('changeLanguage')} onPick={p.setLang} />}
        </main>
      </>
    );
  }

  const home = load.data;
  const account=!!login||sessionStorage.getItem(PATIENT_KEY)===token;
  const showcase=new URLSearchParams(location.search).get('showcase')==='1';
  const dashboard=(account||showcase)&&home.role==='patient';
  const canSeeSchedule = home.role === 'patient' || home.viewer?.scheduleAccess === true;
  const ctx: PatientCtx = { api: p.api, token, account, home, lang, size: p.size, t: honest(t, home, lang), reload, setLang: p.setLang, setSize: p.setSize };
  const own = ownerWords(home, lang);
  const toHome = (n?: Notice) => { open(n&&dashboard?'care':'home'); void reload().then(() => setNotice(n ?? null)); };
  const next = openTasks(home.tasks)[0];
  const demoMenu = showcase && <DemoMenu lang={lang} />;
  const page = view === 'home' ? (dashboard ? 'dashboard' : 'home') : view;
  const lists = home.role === 'patient' ? <ContactPreferences ctx={ctx} /> : null;

  return (
    <div className="patient-portal flex min-h-window flex-col">
      <a className="patient-skip" href="#patient-main" onClick={(event) => { event.preventDefault(); main.current?.focus(); }}>{patientWords(lang).skip}</a>
      <PatientTop lang={lang} />
      <main id="patient-main" ref={main} tabIndex={-1} data-page={page} className={`patient-main mx-auto w-full flex-1 px-4 pt-3 pb-10 ${page === 'dashboard' ? 'patient-dashboard' : ''}`}>
        {clinicSelector?.(lang)}
        <div className="patient-head">
          <PageControls key={`controls-${view}`} lang={lang} size={p.size} onSize={p.setSize} onLanguage={() => setPickLang(true)} onBack={view === 'home' ? undefined : () => toHome()} t={t} />
          {view === 'home' && <div className="patient-identity">
            <h1>{t('hello', { name: home.viewer?.name ?? home.patient.name })}</h1>
            <p>{dashboard ? home.clinic.name : home.viewer ? t('careBanner', { name: home.patient.name }) : t('from', { clinic: home.clinic.name })}</p>
          </div>}
          {view === 'home' && wide && demoMenu}
        </div>
        {load.error && <div className="mb-4"><PatientError error={load.error} t={t} onRetry={() => void reload()} /></div>}
        {view === 'home' && <>
          {dashboard ? <PatientOverview ctx={ctx} open={open} onSent={toHome} /> :
            <Home ctx={ctx} notice={notice} setNotice={setNotice} open={open} side={<>
              {lists}
              <div className="patient-list mt-4">
                {home.role === 'caregiver' && canSeeSchedule && <PageRow icon="calendar" onClick={() => open('appointments')}>{own.appointments}</PageRow>}
                {home.role === 'caregiver' && canSeeSchedule && <PageRow icon="bell" onClick={() => open('reminders')}>{own.reminders}</PageRow>}
                <PageRow icon="later" onClick={() => open('timeline')}>{own.timeline}</PageRow>
              </div>
            </>} />}
          {!wide && demoMenu && <div className="patient-demo-end">{demoMenu}</div>}
        </>}
        {home.viewer && view !== 'home' && view !== 'care' && <div className="mt-3"><FamilyRights ctx={ctx} short /></div>}
        {view === 'care' && <Home key={record ?? 'care'} initialTaskId={record} ctx={ctx} compact={dashboard} title={patientWords(lang).care} notice={notice} setNotice={setNotice} open={open}/>}
        {view === 'appointments' && canSeeSchedule && <PatientAppointments ctx={ctx} recordId={record}/>}
        {view === 'reminders' && canSeeSchedule && <PatientReminders ctx={ctx}/>}
        {view === 'timeline' && <CareTimeline ctx={ctx} open={open} canSeeSchedule={canSeeSchedule}/>}
        {view === 'settings' && <>
          <h1 className="patient-title">{patientWords(lang).settings}</h1>
          <div className="patient-cols"><ContactPreferences ctx={ctx} /><div>
          <div className="patient-list">
            <a className="patient-row" href={account ? '/p/print' : `/p/print#t=${token}`}><Icon name="print" size="1.3em" /><span>{t('print')}</span><Icon name="next" /></a>
          </div>
          <details className="patient-fold mt-4">
            <summary>{patientWords(lang).more}</summary>
            <div className="patient-fold-body">
              <PatientTools ctx={ctx} />
              {account && <><AccountProfile token={login ?? token} lang={lang} clinicToken={token} /><PhoneVerification token={login ?? token} /></>}
            </div>
          </details>
          {account && <button className="btn btn-xl mt-4 w-full" onClick={() => void signOutPatient(login ?? token)}>{patientWords(lang).signout}</button>}
          </div></div>
        </>}
        {view === 'ask' && (home.qaEnabled?<Ask ctx={ctx} {...(next ? { focusTask: next } : {})} onSent={(n) => toHome(n)} onOpenRecord={open} />:<AskOff ctx={ctx} />)}
        {view === 'family' && home.role === 'patient' && <Family ctx={ctx} />}
        {view === 'reports' && home.role === 'patient' && <Reports reports={home.reports} ctx={ctx} />}
        {showcase && view !== 'home' && <div className="mt-8"><DemoMenu lang={lang} /></div>}
      </main>
      {/* Pages where people fill something in need the room, so there the bar waits at the end. */}
      {!(dashboard && view === 'home') && <footer className={`patient-bar ${['ask', 'family', 'settings', 'reminders'].includes(view) ? '' : 'sticky bottom-0'}`}>
        <div>
          {view !== 'ask' && home.qaEnabled && (
            <button className="patient-bar-item" onClick={() => { setNotice(null); open('ask'); }}><span className="flex items-center gap-2"><Icon name="mic" size="1.4em" /><span className="patient-trial">{t('trial')}</span></span>{t('askSaathi')}</button>
          )}
          <ClinicContact ctx={ctx} className="patient-bar-item" size="1.4em" />
        </div>
      </footer>}
    </div>
  );
}

const DOCTOR_NOTE_SOURCE = { en: 'Source: doctor’s note', hi: 'स्रोत: डॉक्टर का नोट', kn: 'ಮೂಲ: ವೈದ್ಯರ ಟಿಪ್ಪಣಿ' };

function Reports({ reports, ctx }: { reports: PatientReport[]; ctx: PatientCtx }) {
  const { t, lang } = ctx;
  return (
    <>
      <h1 className="patient-title">{t('reports')}</h1>
      {reports.length === 0 && <Empty icon="file" title={t('reportNone')}>{t('nothingNowSub')}</Empty>}
      {reports.map((r) => (
        <article key={r.id} id={`patient-record-${r.id}`} tabIndex={-1} className="patient-card patient-appointment mb-4">
          <h2 className="mt-0 mb-1 text-[1.15rem]"><time dateTime={r.releasedAt}>{new Intl.DateTimeFormat(`${lang}-IN`, { dateStyle: 'long', timeZone: 'Asia/Kolkata' }).format(new Date(r.releasedAt))}</time></h2>
          <p className="mt-0 flex items-start gap-2 font-semibold text-leaf"><Icon name="check" size="1.4em" />{t('reportFromDoctor')}</p>
          <p className="text-[1.15rem] whitespace-pre-line">{r.explanation}</p>
          {r.note && <>
            <h3 className="mb-0 text-[1rem] text-pen">{t('doctorSays')}</h3>
            <p className="mt-0">{r.note}</p>
            <p className="mt-2 text-soft text-[0.9rem]">{DOCTOR_NOTE_SOURCE[lang]}</p>
          </>}
          <ListenButton key={r.id + lang} text={`${r.explanation} ${r.note ?? ''}`} lang={lang} t={t} localOnly />
        </article>
      ))}
    </>
  );
}


const WORDS = {
 en:{hello:'Hello',care:'My care plan',settings:'Settings',next:'Next appointment',none:'No upcoming appointments',pending:'Care tasks to do',more:'More tools',signout:'Sign out',askDisabled:'Saathi is not enabled by your clinic yet.',help:'For changes, call your clinic.',loading:'Loading appointments…',purposes:{consultation:'Consultation',follow_up:'Follow-up',report_review:'Report review',other:'Clinic visit'},statuses:{booked:'Booked',completed:'Completed',cancelled:'Cancelled'}},
 hi:{hello:'नमस्ते',care:'मेरी देखभाल योजना',settings:'सेटिंग्स',next:'अगली अपॉइंटमेंट',none:'कोई आगामी अपॉइंटमेंट नहीं है',pending:'देखभाल के बाकी काम',more:'और सुविधाएँ',signout:'साइन आउट',askDisabled:'आपके क्लिनिक में साथी अभी उपलब्ध नहीं है।',help:'बदलाव के लिए क्लिनिक को फ़ोन करें।',loading:'अपॉइंटमेंट लोड हो रही हैं…',purposes:{consultation:'परामर्श',follow_up:'फॉलो-अप',report_review:'रिपोर्ट की समीक्षा',other:'क्लिनिक में मुलाकात'},statuses:{booked:'बुक की गई',completed:'पूरी हुई',cancelled:'रद्द हुई'}},
 kn:{hello:'ನಮಸ್ಕಾರ',care:'ನನ್ನ ಆರೈಕೆ ಯೋಜನೆ',settings:'ಸೆಟ್ಟಿಂಗ್‌ಗಳು',next:'ಮುಂದಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್',none:'ಮುಂದಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಇಲ್ಲ',pending:'ಬಾಕಿ ಆರೈಕೆ ಕೆಲಸಗಳು',more:'ಇನ್ನಷ್ಟು ಸಾಧನಗಳು',signout:'ಸೈನ್ ಔಟ್',askDisabled:'ನಿಮ್ಮ ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಸಾಥಿ ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ.',help:'ಬದಲಾವಣೆಗಾಗಿ ಕ್ಲಿನಿಕ್‌ಗೆ ಕರೆ ಮಾಡಿ.',loading:'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ…',purposes:{consultation:'ಸಮಾಲೋಚನೆ',follow_up:'ಮುಂದಿನ ಭೇಟಿ',report_review:'ವರದಿ ಪರಿಶೀಲನೆ',other:'ಕ್ಲಿನಿಕ್ ಭೇಟಿ'},statuses:{booked:'ಕಾಯ್ದಿರಿಸಲಾಗಿದೆ',completed:'ಪೂರ್ಣಗೊಂಡಿದೆ',cancelled:'ರದ್ದಾಗಿದೆ'}}
};
const DETAILS = {
  en: { skip: 'Skip to main content', progress: 'Care progress', upcoming: 'Upcoming', history: 'Past and cancelled appointments', noContact: 'Clinic phone number unavailable', demo: 'Clinic demo', noShow: 'Missed', details: 'See details', also: 'Also here', demoMenu: 'Demo', toCalendar: 'Add to my calendar', calendarNote: 'Open the downloaded file to save the visit. If the clinic changes the time, add it again.', calendarText: 'Saved from Saathi. To change the visit, call your clinic.' },
  hi: { skip: 'मुख्य सामग्री पर जाएँ', progress: 'देखभाल की प्रगति', upcoming: 'आगामी', history: 'पिछली और रद्द अपॉइंटमेंट', noContact: 'क्लिनिक का फ़ोन नंबर उपलब्ध नहीं है', demo: 'क्लिनिक डेमो', noShow: 'छूट गई', details: 'पूरी जानकारी', also: 'यहाँ और भी', demoMenu: 'डेमो', toCalendar: 'मेरे कैलेंडर में जोड़ें', calendarNote: 'सेव करने के लिए डाउनलोड हुई फ़ाइल खोलें। क्लिनिक समय बदले तो इसे फिर से जोड़ें।', calendarText: 'साथी से सेव किया गया। बदलाव के लिए अपने क्लिनिक को फ़ोन करें।' },
  kn: { skip: 'ಮುಖ್ಯ ವಿಷಯಕ್ಕೆ ಹೋಗಿ', progress: 'ಆರೈಕೆಯ ಪ್ರಗತಿ', upcoming: 'ಮುಂಬರುವ ಭೇಟಿಗಳು', history: 'ಹಿಂದಿನ ಮತ್ತು ರದ್ದಾದ ಭೇಟಿಗಳು', noContact: 'ಕ್ಲಿನಿಕ್‌ನ ಫೋನ್ ಸಂಖ್ಯೆ ಲಭ್ಯವಿಲ್ಲ', demo: 'ಕ್ಲಿನಿಕ್ ಡೆಮೊ', noShow: 'ತಪ್ಪಿದ ಭೇಟಿ', details: 'ವಿವರ ನೋಡಿ', also: 'ಇಲ್ಲಿ ಇನ್ನೂ ಇದೆ', demoMenu: 'ಡೆಮೊ', toCalendar: 'ನನ್ನ ಕ್ಯಾಲೆಂಡರ್‌ಗೆ ಸೇರಿಸಿ', calendarNote: 'ಉಳಿಸಲು ಡೌನ್‌ಲೋಡ್ ಆದ ಫೈಲ್ ತೆರೆಯಿರಿ. ಕ್ಲಿನಿಕ್ ಸಮಯ ಬದಲಿಸಿದರೆ ಮತ್ತೆ ಸೇರಿಸಿ.', calendarText: 'ಸಾಥಿಯಿಂದ ಉಳಿಸಲಾಗಿದೆ. ಬದಲಾವಣೆಗೆ ನಿಮ್ಮ ಕ್ಲಿನಿಕ್‌ಗೆ ಕರೆ ಮಾಡಿ.' },
};
const patientWords=(lang:PatientCtx['lang'])=>({...WORDS[lang], ...DETAILS[lang], statuses: {...WORDS[lang].statuses, no_show: DETAILS[lang].noShow}});

function ClinicContact({ ctx, className, size }: { ctx: PatientCtx; className: string; size?: number | string }) {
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
    <h1 className="patient-title">{t('askTitle')}</h1>
    <div className="patient-card grid gap-3">
      <p role="status" className="m-0 text-[1.15rem]">{patientWords(lang).askDisabled}</p>
      {canRequest && <CallbackButton ctx={ctx} className="btn btn-xl btn-pen w-full" />}
    </div>
  </>;
}
/** The Kannada word for appointments is wider than a small phone. A zero-width non-joiner marks where it may break between syllables. */
const breakable = (text: string) => text.split(/(?<=\u200c)/u).map((piece, i) => <Fragment key={i}>{i > 0 && <wbr />}{piece}</Fragment>);
/** The way back to the clinic side of the demo, out of the patient's way. */
function DemoMenu({ lang }: { lang: PatientCtx['lang'] }) {
  return (
    <details className="patient-demo-menu">
      <summary className="btn">{patientWords(lang).demoMenu}</summary>
      <a className="btn" href="/clinic"><Icon name="clinic" />{patientWords(lang).demo}</a>
    </details>
  );
}

/** One quiet line in a list of places to go. */
function PageRow({ icon, onClick, children }: { icon: IconName; onClick: () => void; children: string }) {
  return <button className="patient-row" onClick={onClick}><Icon name={icon} size="1.3em" /><span>{children}</span><Icon name="next" /></button>;
}

function PatientOverview({ ctx, open, onSent }: { ctx: PatientCtx; open: (v: View, recordId?: string) => void; onSent: (n: Notice) => void }) {
  const { home, lang, t } = ctx, w = patientWords(lang), own = ownerWords(home, lang);
  const wide = useTwoColumns();
  const tight = useCramped();
  const load = useLoad(() => ctx.api.appointments(), [ctx.api], [ctx.api, 'appointments']);
  const next = load.data?.appointments.filter((a) => a.status === 'booked' && !visitOver(a, home.today, timeNow())).sort((a, b) => (a.day + a.slot).localeCompare(b.day + b.slot))[0];
  const todo = openTasks(home.tasks);
  const waiting = waitingTasks(home.tasks);
  const finished = home.tasks.filter((x) => x.step === 'done').length;
  const task = todo[0];
  const [flow, setFlow] = useState<Flow | null>(null);
  // On a phone a visit can go above the task, so wait for it for a moment. When it takes longer it goes below, and the task does not move.
  const asked = !!load.data || !!load.error;
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (asked) return;
    const timer = setTimeout(() => setWaited(true), 800);
    return () => clearTimeout(timer);
  }, [asked]);
  // Where that would push the answers off the first screen, it follows the card.
  // A visit on or before the task's day goes above it. So does any visit when the task has no date.
  const visitFirst = !wide && !tight && !waited && !!next && !!task && next.day <= (task.dueOn ?? '9999');
  if (!wide && !asked && !waited) return <ColumnsSkeleton label={w.loading} />;

  const link = (view: View, icon: IconName, label: string) => <button className="patient-row patient-link" onClick={() => open(view)}><Icon name={icon} size="1.3em" /><span>{label}</span><Icon name="next" /></button>;
  const action = (view: View, icon: IconName, label: ReactNode) => <button className="patient-action" onClick={() => open(view)}><Icon name={icon} size={30} />{label}</button>;
  const visit = load.error ? <PatientError error={load.error} t={t} onRetry={() => void load.reload()} />
    : !load.data ? <p role="status" className="m-0">{w.loading}</p>
    : next ? <><div className="patient-visit"><DayLeaf day={next.day} lang={lang} /><div><VisitTime day={next.day} slot={next.slot} lang={lang} /><p className="m-0 text-soft">{w.purposes[next.purpose]}</p></div></div>
      {wide && <button className="btn btn-xl btn-plain patient-visit-open" aria-label={`${w.details}: ${w.next}`} onClick={() => open('appointments', next.id)}>{w.details}</button>}</>
    : <p className="m-0">{w.none}</p>;
  const mayDecline = !!task && (task.allowed.includes('needs_help') || task.allowed.includes('declined'));
  const progress = [[w.pending, todo.length], [t('waitingTasks'), waiting.length], [t('finishedTasks'), finished]] as const;
  const demo = demoWords(home, lang);

  const card = task ? <TaskCard id="next-task" label={t(task.overdue ? 'nextLate' : 'next')} title={task.doctorTitle || task.title} late={task.overdue} dueOn={task.dueOn} lang={lang} dueText={task.dueText}>
      {task.state === 'arranged' && <p className="mt-2 mb-0"><span className="tag text-[1rem]" data-tone="done">{t('state_arranged')}</span></p>}
      <TravelLine task={task} ctx={ctx} />
      <p className="patient-next-what">{task.what}</p>
      <div className="patient-next-answers">
        {task.allowed.includes('done_reported') && <button className="btn btn-xl btn-done" onClick={() => setFlow('done')}><Icon name="check" />{t('iHaveDone')}</button>}
        {task.allowed.includes('needs_help') && <button className="btn btn-xl btn-help" onClick={() => setFlow('help')}><Icon name="help" />{t('iNeedHelp')}</button>}
      </div>
      {mayDecline && <button className="btn btn-xl patient-not-now" onClick={() => setFlow('notnow')}><Icon name="later" />{t('notNow')}</button>}
      <div className="patient-next-foot">
        <ListenButton key={task.id + lang} text={speakable(task, t('prepare'))} lang={lang} t={t} localOnly quiet />
        <button className="btn btn-xl btn-plain" onClick={() => open('care', task.id)}>{w.details}</button>
      </div>
    </TaskCard> : <section className="patient-next-card" aria-labelledby="next-task">
      <h2 id="next-task" className="patient-next-title">{t('nothingNow')}</h2>
      {waiting.length === 0 ? <p className="mb-0">{t('nothingNowSub')}</p> : <>
        <h3 className="mt-3 mb-0 text-[1rem] text-soft">{t('waitingTasks')}</h3>
        <ul className="patient-waiting-list">
          {waiting.map((x) => <li key={x.id}><button className="patient-waiting" onClick={() => open('care', x.id)}><span><strong className="block">{x.doctorTitle || x.title}</strong>{t(`state_${x.state}`)}</span><Icon name="next" /></button></li>)}
        </ul>
      </>}
    </section>;
  const progressCard = <section className="patient-card" aria-labelledby="care-progress">
        <h2 id="care-progress" className="mt-0 mb-2 text-[1.05rem]">{w.progress}</h2>
        <dl className="patient-progress">{progress.map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl>
      </section>;
  const guide = <PortalGuide ctx={ctx} />;
  return <div className="patient-cols">
    <div>
      {visitFirst && <button className="patient-next patient-visit-first" onClick={() => open('appointments', next.id)}>
        <Icon name="calendar" size="1.3em" />
        <span><span className="block text-[0.8rem] text-soft">{w.next}<span className="patient-visit-purpose"> · {w.purposes[next.purpose]}</span></span><strong className="block">{visitDate(next.day, next.slot, lang)}</strong></span>
      </button>}
      {card}
      {/* On a computer these stand under the task, so that both columns are about as long. */}
      {wide && <div className="patient-under">{progressCard}<div className="patient-list">{guide}</div></div>}
      {flow && task && <TaskFlow flow={flow} task={task} ctx={ctx} onClose={() => setFlow(null)} onSent={onSent} />}
    </div>
    <div className="patient-side">
      {!visitFirst && <section className="patient-next patient-card patient-visit-card"><h2 className="mt-0 mb-2 text-[1.05rem]">{w.next}</h2>{visit}</section>}
      <div className="patient-tiles">{action('care', 'list', w.care)}{action('appointments', 'calendar', <span>{breakable(own.appointments)}</span>)}{home.qaEnabled ? action('ask', 'mic', t('askSaathi')) : <CallbackButton ctx={ctx} className="patient-action" size={30} />}<ClinicContact ctx={ctx} className="patient-action" size={30} /></div>
      {demo && home.clinic.phone.trim() && <p className="patient-demo-note">{demo.phone}</p>}
      {!wide && progressCard}
      <div>
        <h2 className="mt-2 mb-2 text-[1.05rem]">{w.also}</h2>
        <div className="patient-list">{link('reminders', 'bell', own.reminders)}{link('timeline', 'later', own.timeline)}{link('reports', 'file', t('reports'))}{link('family', 'people', t('familyTitle'))}{link('settings', 'settings', w.settings)}{!wide && guide}</div>
      </div>
    </div>
  </div>;
}
function PatientAppointments({ ctx, recordId }: { ctx: PatientCtx; recordId: string | undefined }) {
  const { lang, t, home } = ctx, w = patientWords(lang), own = ownerWords(home, lang), load = useLoad(() => ctx.api.appointments(), [ctx.api]);
  const act = useAction();
  const [added, setAdded] = useState<string | null>(null);
  const answer = (id: string, reply: VisitReply) => void act.run(async () => { await ctx.api.replyToVisit(id, reply); await load.reload(); });
  const started = (a: { day: string; slot: string }) => a.day === home.today && a.slot <= timeNow();
  type Visit = NonNullable<typeof load.data>['appointments'][number];
  const isUpcoming = (visit: Visit) => visit.status === 'booked' && !visitOver(visit, home.today, timeNow());
  const loaded = load.data !== null;
  useEffect(() => { if (loaded && recordId) document.getElementById(`patient-record-${recordId}`)?.focus(); }, [loaded, recordId]);
  const upcoming = load.data?.appointments.filter(isUpcoming) ?? [];
  const past = load.data?.appointments.filter((a) => !isUpcoming(a)).reverse() ?? [];
  const list = (visits: Visit[], over = false) => <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-3 p-0">{visits.map((a) => (
    <li className="patient-card patient-appointment" key={a.id} id={`patient-record-${a.id}`} tabIndex={-1}>
      <div className="patient-visit">
        <DayLeaf day={a.day} lang={lang} tone={over ? 'past' : 'plain'} />
        <div><VisitTime day={a.day} slot={a.slot} lang={lang} /><p className="m-0">{w.purposes[a.purpose]} · {w.statuses[a.status]}</p></div>
      </div>
      {isUpcoming(a) && !started(a) && <>
        {a.patientReply && <p role="status" className="mt-3 mb-0 rounded-lg bg-wash p-3 font-semibold">{a.patientReply === 'coming' ? own.saidComing : demoWords(home, lang)?.saidChange ?? own.saidChange}</p>}
        {home.canAct && <div className="mt-4 grid gap-3">
          {a.patientReply !== 'coming' && <button className="btn btn-xl btn-pen w-full" disabled={act.busy} aria-label={`${own.coming}: ${visitDate(a.day, a.slot, lang)}`} onClick={() => answer(a.id, 'coming')}>{own.coming}</button>}
          {a.patientReply !== 'change' && <button className="btn btn-xl w-full" disabled={act.busy} aria-label={`${own.change}: ${visitDate(a.day, a.slot, lang)}`} onClick={() => answer(a.id, 'change')}>{own.change}</button>}
        </div>}
        <button className="btn btn-xl btn-plain mt-3 w-full" aria-label={`${w.toCalendar}: ${visitDate(a.day, a.slot, lang)}`} onClick={() => {
          // Clinic times are Indian times, wherever the phone is. The entry never says what the visit is for.
          saveToCalendar({ id: `visit-${a.id}`, title: w.purposes.other, description: w.calendarText, start: new Date(`${a.day}T${a.slot}:00+05:30`), minutes: a.minutes, alarms: ['-P1D', '-PT2H'], file: 'saathi-visit.ics' });
          setAdded(a.id);
        }}><Icon name="calendar" />{w.toCalendar}</button>
        {added === a.id && <p role="status" className="mt-1 mb-0 text-soft">{w.calendarNote}</p>}
      </>}
    </li>))}</ul>;
  const canRequest = home.role === 'patient' || home.canAct;
  return <>
    <h1 className="patient-title">{breakable(own.appointments)}</h1>
    {load.error && <PatientError error={load.error} t={t} onRetry={() => void load.reload()} />}
    {!load.data && !load.error && <Loading label={w.loading} rows={2} />}
    {act.error && <PatientError error={act.error} t={t} />}
    <div className="patient-cols" data-single={past.length === 0 || undefined}>
    {load.data && <section>
      <h2 className="patient-section">{w.upcoming}</h2>
      {upcoming.length > 0 ? list(upcoming) : <Empty icon="calendar" level={3} title={w.none} {...(canRequest ? { action: <CallbackButton ctx={ctx} className="btn btn-xl w-full" /> } : {})} />}
      {upcoming.length > 0 && home.clinic.phone.trim() && <p className="text-soft">{w.help}</p>}
    </section>}
    {past.length > 0 && <section><h2 className="patient-section">{w.history}</h2>{list(past, true)}</section>}
    </div>
  </>;
}
