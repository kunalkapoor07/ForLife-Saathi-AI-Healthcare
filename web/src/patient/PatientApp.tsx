import { useEffect, useRef, useState } from 'react';
import { useLoad } from '../lib/useLoad.ts';
import type { PatientReport } from '../../../shared/types.ts';
import { LANG_NAME } from '../../../shared/i18n.ts';
import { useView } from '../lib/router.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { AccountProfile } from '../clinic/AccountProfile.tsx';
import { PatientReminders, RecordReminder, reminderTitle, useReminderSchedule } from './PatientReminders.tsx';
import { PhoneVerification } from '../clinic/PhoneVerification.tsx';
import { call } from '../lib/http.ts';
import { go } from '../lib/router.tsx';
import { PATIENT_KEY } from '../lib/account.ts';
import { ContactPreferences } from './ContactPreferences.tsx';
import { Ask } from './Ask.tsx';
import { CareTimeline, PortalGuide, timelineTitle } from './CareTimeline.tsx';
import { Family } from './Family.tsx';
import { Home, PatientTools } from './Home.tsx';
import { LanguageFirst, ListenButton, PatientError, PatientTop, SizeControl } from './parts.tsx';
import type { Notice } from './TaskActions.tsx';
import { isDeadLink, usePatient, useToken, type PatientCtx } from './usePatient.ts';
import './patient-portal.css';

type View = 'home' | 'ask' | 'family' | 'reports' | 'care' | 'appointments' | 'settings' | 'reminders' | 'timeline' | 'help';
const navigation = {
  en: { home: 'Home', care: 'My care', more: 'More', help: 'Clinic help', next: 'Next step', viewer: 'Helping', read: 'View only', act: 'Can help', settings: 'Settings' },
  hi: { home: 'होम', care: 'मेरी देखभाल', more: 'और', help: 'क्लिनिक से मदद', next: 'अगला काम', viewer: 'देखभाल में मदद', read: 'केवल देखें', act: 'मदद कर सकते हैं', settings: 'सेटिंग्स' },
  kn: { home: 'ಮುಖಪುಟ', care: 'ನನ್ನ ಆರೈಕೆ', more: 'ಇನ್ನಷ್ಟು', help: 'ಕ್ಲಿನಿಕ್ ಸಹಾಯ', next: 'ಮುಂದಿನ ಕೆಲಸ', viewer: 'ಆರೈಕೆಗೆ ಸಹಾಯ', read: 'ವೀಕ್ಷಣೆ ಮಾತ್ರ', act: 'ಸಹಾಯ ಮಾಡಬಹುದು', settings: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು' },
};

export function PatientApp() {
  const token = useToken();
  return <PatientInner key={token} token={token} />;
}

function PatientInner({ token }: { token: string }) {
  const p = usePatient(token);
  const { load, t, lang } = p;
  const [view, setView] = useView<View>('home');
  const [pickLang, setPickLang] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const main = useRef<HTMLElement>(null);
  const needsFocus = useRef(false);
  const open = (nextView: View, recordId?: string) => {
    if (nextView === view && !recordId) return;
    record.current = recordId;
    needsFocus.current = true;
    setView(nextView);
  };
  const record = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!needsFocus.current || !main.current) return;
    needsFocus.current = false;
    const target = record.current ? document.getElementById(`patient-record-${record.current}`) : null;
    (target ?? main.current).focus();
  }, [view, pickLang, p.chosen, load.data]);
  useEffect(() => {
    const w = patientWords(lang);
    const titles: Record<View, string> = { home: '', ask: t('askSaathi'), family: t('familyTitle'), reports: t('reports'), care: w.care, appointments: w.appointments, settings: navigation[lang].settings, reminders: reminderTitle(lang), timeline: timelineTitle(lang), help: navigation[lang].help };
    document.title = [titles[view], 'ForLife Saathi'].filter(Boolean).join(' | ');
  }, [lang, t, view]);

  // The clinic may have changed something while the phone was in a pocket.
  const { reload } = load;
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible') void reload(); };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [reload]);

  if (!token || isDeadLink(load.error)) {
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
  const account=sessionStorage.getItem(PATIENT_KEY)===token;
  const showcase=new URLSearchParams(location.search).get('showcase')==='1';
  const dashboard=account||showcase;
  const canSeeSchedule = home.role === 'patient' || home.viewer?.scheduleAccess === true;
  const nav = navigation[lang];
  const ctx: PatientCtx = { api: p.api, token, home, lang, size: p.size, t, reload, setLang: p.setLang, setSize: p.setSize };
  const toHome = (n?: Notice) => { open(n&&dashboard?'care':'home'); void reload().then(() => setNotice(n ?? null)); };
  const next = home.tasks.filter((x) => x.step === 'to_do' || x.step === 'arranged').sort((a, b) => (a.dueOn ?? '9').localeCompare(b.dueOn ?? '9'))[0];

  return (
    <div className="patient-portal flex min-h-dvh flex-col">
      <a className="patient-skip" href="#patient-main" onClick={(event) => { event.preventDefault(); main.current?.focus(); }}>{patientWords(lang).skip}</a>
      <PatientTop lang={lang} />
      <main id="patient-main" ref={main} tabIndex={-1} className={`patient-main mx-auto w-full flex-1 px-4 pt-4 ${dashboard || home.viewer ? 'pb-28' : 'pb-10'} ${dashboard && view === 'home' ? 'patient-dashboard' : ''}`}>
        <div className="patient-access-controls flex items-stretch justify-between gap-2">
          <button className="btn min-h-14 min-w-0 flex-1 rounded-xl border-2 border-pen px-2 font-bold text-pen" style={{ fontSize: 18 }} onClick={() => setPickLang(true)}>
            <Icon name="globe" size={22} /><span className="sr-only">{t('changeLanguage')}: </span>{LANG_NAME[lang]}
          </button>
          <SizeControl size={p.size} onChange={p.setSize} t={t} />
        </div>
        {load.error && <div className="mt-4"><PatientError error={load.error} t={t} onRetry={() => void reload()} /></div>}
        {view !== 'home' && (
          <button className="btn btn-xl mt-4 px-4" onClick={() => toHome()}><Icon name="back" />{t('back')}</button>
        )}
        {home.viewer&&view!=='home'&&view!=='care'&&<p className="patient-viewer mt-3"><strong>{nav.viewer} {home.patient.name}</strong> · {home.canAct ? nav.act : nav.read}</p>}
        {view === 'home' && <>
          {dashboard && !home.viewer ? <PatientOverview ctx={ctx} open={open} /> : <>
            <Home ctx={ctx} notice={notice} setNotice={setNotice} open={open} />
            {home.role === 'caregiver' && canSeeSchedule && <div className="my-4 grid grid-cols-2 gap-3">
              <button className="patient-action" onClick={() => open('appointments')}><Icon name="calendar" />{patientWords(lang).appointments}</button>
              <button className="patient-action" onClick={() => open('reminders')}><Icon name="bell" />{reminderTitle(lang)}</button>
            </div>}
          </>}
        </>}
        {(['care', 'appointments', 'reports', 'timeline'].includes(view)) && <nav className="my-3 flex flex-wrap gap-2" aria-label={nav.care}>
          <button className="btn" aria-current={view==='care'?'page':undefined} onClick={()=>open('care')}>{patientWords(lang).care}</button>
          {canSeeSchedule&&<button className="btn" aria-current={view==='appointments'?'page':undefined} onClick={()=>open('appointments')}>{patientWords(lang).appointments}</button>}
          {home.role==='patient'&&<button className="btn" aria-current={view==='reports'?'page':undefined} onClick={()=>open('reports')}>{t('reports')}</button>}
          <button className="btn" aria-current={view==='timeline'?'page':undefined} onClick={()=>open('timeline')}>{timelineTitle(lang)}</button>
        </nav>}
        {view === 'care' && <Home key={record.current} ctx={ctx} compact={dashboard} notice={notice} setNotice={setNotice} open={open} initialTaskId={record.current}/>}
        {view === 'appointments' && canSeeSchedule && <PatientAppointments ctx={ctx} {...(record.current ? {recordId:record.current} : {})}/>}
        {view === 'reminders' && canSeeSchedule && <PatientReminders ctx={ctx}/>}
        {view === 'timeline' && <CareTimeline ctx={ctx} open={open} canSeeSchedule={canSeeSchedule}/>}
        {view === 'settings' && <><h1>{nav.settings}</h1><div className="grid gap-3"><button className="btn btn-xl justify-start" onClick={()=>open('help')}><Icon name="phone"/>{nav.help}</button>{home.role==='patient'&&<><button className="btn btn-xl justify-start" onClick={()=>open('family')}><Icon name="people"/>{t('familyTitle')}</button><a className="btn btn-xl justify-start" href={account?"/p/print":`/p/print#t=${token}`}><Icon name="print"/>{t('print')}</a></>}{showcase&&<a className="btn btn-xl" href="/clinic">{patientWords(lang).demo}</a>}</div><PortalGuide ctx={ctx}/><ContactPreferences ctx={ctx} section="preferences"/>{account&&<><details className="my-4 rounded-xl border border-line p-4"><summary>{patientWords(lang).more}</summary><AccountProfile token={token}/><PhoneVerification token={token}/></details><button className="btn btn-xl w-full mt-3" onClick={()=>{void call('POST','/api/accounts/logout',token,{}).catch(()=>{});sessionStorage.removeItem(PATIENT_KEY);go('/login');}}>{patientWords(lang).signout}</button></>}</>}
        {view === 'help' && <><h1>{nav.help}</h1><ClinicContact ctx={ctx} className="btn btn-xl w-full"/><ContactPreferences ctx={ctx} section="callback"/></>}
        {view === 'settings' && dashboard && home.role==='patient'&&<PatientTools ctx={ctx}/>}
        {view === 'settings' && canSeeSchedule&&<button className="btn btn-xl mt-3 w-full justify-start" onClick={()=>open('reminders')}><Icon name="bell"/>{reminderTitle(lang)}</button>}
        {view === 'ask' && (home.qaEnabled?<Ask ctx={ctx} {...(next ? { focusTask: next } : {})} onSent={(n) => toHome(n)} onOpenRecord={open} />:<div className="sheet mt-4 p-4"><p>{patientWords(lang).askDisabled}</p><ClinicContact ctx={ctx} className="btn btn-xl" /></div>)}
        {view === 'family' && home.role === 'patient' && <Family ctx={ctx} />}
        {view === 'reports' && home.role === 'patient' && <Reports reports={home.reports} ctx={ctx} />}
      </main>
      {(dashboard || home.viewer) && <nav className="patient-bottom-nav" aria-label={nav.care}>
        {([[ 'home','overview',nav.home ],[ 'care','list',nav.care ],[ 'ask','mic',t('askSaathi') ],[ 'settings','settings',nav.more ]] as const).filter(([target])=>target!=='ask'||home.qaEnabled).map(([target,icon,label]) => <button key={target} aria-current={target===view||target==='care'&&['appointments','reports','timeline','reminders'].includes(view)||target==='settings'&&['family','help'].includes(view)?'page':undefined} onClick={()=>open(target)}><Icon name={icon} size={20}/>{label}</button>)}
      </nav>}
      {!dashboard && !home.viewer && <footer className={`border-t-2 border-pen bg-white px-3 py-2 ${view === 'ask' ? '' : 'sticky bottom-0'}`}>
        <div className={`mx-auto grid max-w-[576px] gap-2 ${view === 'ask' || !home.qaEnabled ? '' : 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'}`}>
          {view !== 'ask' && home.qaEnabled && (
            <button className="btn btn-xl btn-pen min-w-0 flex-col gap-1 px-1 py-1.5 text-[0.95rem]" onClick={() => { setNotice(null); open('ask'); }}><span className="flex items-center gap-2"><Icon name="mic" /><span className="rounded bg-marigold px-1.5 text-[0.8rem] text-ink">{t('trial')}</span></span>{t('askSaathi')}</button>
          )}
          <button className="btn btn-xl min-w-0 flex-col gap-1" onClick={()=>open('help')}><Icon name="phone"/>{nav.help}</button>
        </div>
      </footer>}
    </div>
  );
}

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
          {r.note && <><h2 className="mb-0 text-[1rem] text-pen">{t('doctorSays')}</h2><p className="mt-0">{r.note}</p></>}
          <ListenButton key={r.id + lang} text={`${r.explanation} ${r.note ?? ''}`} lang={lang} t={t} localOnly />
        </article>
      ))}
    </>
  );
}


const WORDS = {
 en:{hello:'Hello',care:'My care plan',appointments:'My appointments',settings:'Settings and reports',next:'Next appointment',none:'No upcoming appointments',pending:'Care tasks to do',more:'More tools and phone verification',signout:'Sign out',askDisabled:'Saathi is not enabled by your clinic yet. Please call the clinic.',help:'For changes, call your clinic.',loading:'Loading appointments…',purposes:{consultation:'Consultation',follow_up:'Follow-up',report_review:'Report review',other:'Clinic visit'},statuses:{booked:'Booked',completed:'Completed',cancelled:'Cancelled'}},
 hi:{hello:'नमस्ते',care:'मेरी देखभाल योजना',appointments:'मेरी अपॉइंटमेंट',settings:'सेटिंग्स और रिपोर्ट',next:'अगली अपॉइंटमेंट',none:'कोई आगामी अपॉइंटमेंट नहीं है',pending:'देखभाल के बाकी काम',more:'अन्य सुविधाएँ और फ़ोन सत्यापन',signout:'साइन आउट',askDisabled:'आपके क्लिनिक में साथी अभी उपलब्ध नहीं है। कृपया क्लिनिक को फ़ोन करें।',help:'बदलाव के लिए क्लिनिक को फ़ोन करें।',loading:'अपॉइंटमेंट लोड हो रही हैं…',purposes:{consultation:'परामर्श',follow_up:'फॉलो-अप',report_review:'रिपोर्ट की समीक्षा',other:'क्लिनिक में मुलाकात'},statuses:{booked:'बुक की गई',completed:'पूरी हुई',cancelled:'रद्द हुई'}},
 kn:{hello:'ನಮಸ್ಕಾರ',care:'ನನ್ನ ಆರೈಕೆ ಯೋಜನೆ',appointments:'ನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳು',settings:'ಸೆಟ್ಟಿಂಗ್‌ಗಳು ಮತ್ತು ವರದಿಗಳು',next:'ಮುಂದಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್',none:'ಮುಂದಿನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಇಲ್ಲ',pending:'ಬಾಕಿ ಆರೈಕೆ ಕೆಲಸಗಳು',more:'ಇತರ ಸಾಧನಗಳು ಮತ್ತು ಫೋನ್ ಪರಿಶೀಲನೆ',signout:'ಸೈನ್ ಔಟ್',askDisabled:'ನಿಮ್ಮ ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ಸಾಥಿ ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಕ್ಲಿನಿಕ್‌ಗೆ ಕರೆ ಮಾಡಿ.',help:'ಬದಲಾವಣೆಗಾಗಿ ಕ್ಲಿನಿಕ್‌ಗೆ ಕರೆ ಮಾಡಿ.',loading:'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ…',purposes:{consultation:'ಸಮಾಲೋಚನೆ',follow_up:'ಮುಂದಿನ ಭೇಟಿ',report_review:'ವರದಿ ಪರಿಶೀಲನೆ',other:'ಕ್ಲಿನಿಕ್ ಭೇಟಿ'},statuses:{booked:'ಕಾಯ್ದಿರಿಸಲಾಗಿದೆ',completed:'ಪೂರ್ಣಗೊಂಡಿದೆ',cancelled:'ರದ್ದಾಗಿದೆ'}}
};
const DETAILS = {
  en: { skip: 'Skip to main content', upcoming: 'Upcoming', history: 'Past and cancelled appointments', noContact: 'Clinic phone number unavailable', demo: 'Clinic demo', noShow: 'Missed' },
  hi: { skip: 'मुख्य सामग्री पर जाएँ', upcoming: 'आगामी', history: 'पिछली और रद्द अपॉइंटमेंट', noContact: 'क्लिनिक का फ़ोन नंबर उपलब्ध नहीं है', demo: 'क्लिनिक डेमो', noShow: 'छूट गई' },
  kn: { skip: 'ಮುಖ್ಯ ವಿಷಯಕ್ಕೆ ಹೋಗಿ', upcoming: 'ಮುಂಬರುವ ಭೇಟಿಗಳು', history: 'ಹಿಂದಿನ ಮತ್ತು ರದ್ದಾದ ಭೇಟಿಗಳು', noContact: 'ಕ್ಲಿನಿಕ್‌ನ ಫೋನ್ ಸಂಖ್ಯೆ ಲಭ್ಯವಿಲ್ಲ', demo: 'ಕ್ಲಿನಿಕ್ ಡೆಮೊ', noShow: 'ತಪ್ಪಿದ ಭೇಟಿ' },
};
const patientWords=(lang:PatientCtx['lang'])=>({...WORDS[lang], ...DETAILS[lang], statuses: {...WORDS[lang].statuses, no_show: DETAILS[lang].noShow}});

function ClinicContact({ ctx, className, size }: { ctx: PatientCtx; className: string; size?: number }) {
  const { home, lang, t } = ctx;
  const phone = home.clinic.phone.trim();
  const icon = <Icon name="phone" {...(size ? {size} : {})} />;
  return phone ? <a className={className} href={`tel:${phone}`}>{icon}{t('callClinic')}</a> :
    <span className={`${className} patient-contact-unavailable`}>{icon}{patientWords(lang).noContact}</span>;
}
function patientDate(day:string,slot:string,lang:PatientCtx['lang']){
 const locale={en:'en-IN',hi:'hi-IN',kn:'kn-IN'}[lang];
 return new Intl.DateTimeFormat(locale,{dateStyle:'long',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(day+'T'+slot+':00+05:30'));
}
function PatientOverview({ctx,open}:{ctx:PatientCtx;open:(v:View)=>void}){
 const {home,lang,t}=ctx,w=patientWords(lang);
 const load=useLoad(()=>ctx.api.appointments(),[ctx.api]);
 const next=load.data?.appointments.find(a=>a.status==='booked'&&a.day>=home.today);
 const task=home.tasks.filter(a=>a.step==='to_do'||a.step==='arranged').sort((a,b)=>(a.dueOn ?? '9').localeCompare(b.dueOn ?? '9'))[0];
 const visitFirst=!!next && (!task || !task.dueOn || next.day < task.dueOn);
 const action=(view:View,icon:IconName,label:string,primary=false)=> <button className={`patient-action ${primary?'primary':''}`} onClick={()=>open(view)}><Icon name={icon} size={30}/>{label}</button>;
 return <><div className="patient-overview-header"><div className="patient-welcome"><h1 className="mt-0 mb-1 text-[1.5rem]">{w.hello}, {home.patient.name}</h1><p className="m-0">{home.clinic.name}</p></div>
 <section className="patient-next rounded-2xl border-2 border-line bg-white p-4"><h2 className="mt-0 mb-1 flex items-center gap-2 text-[1.1rem]"><Icon name={visitFirst?'calendar':'list'} size={22}/>{visitFirst?w.next:navigation[lang].next}</h2>{visitFirst&&next?<><p className="m-0 font-bold">{patientDate(next.day,next.slot,lang)}</p><p className="m-0 text-soft">{w.purposes[next.purpose]}</p></>:task?<><p className="m-0 font-bold">{task.doctorTitle || task.title}</p><p className="m-0 text-soft">{task.dueText}</p></>:load.error?<PatientError error={load.error} t={t} onRetry={()=>void load.reload()}/>:!load.data?<p role="status">{w.loading}</p>:<p className="m-0">{t('nothingNow')}</p>}</section></div>
 <div className="patient-shortcuts grid grid-cols-2 gap-3">{action('care','list',w.care,!visitFirst)}{action('appointments','calendar',w.appointments,visitFirst)}{action('reports','file',t('reports'))}{action('help','phone',navigation[lang].help)}</div></>;
}
function PatientAppointments({ctx,recordId}:{ctx:PatientCtx;recordId?:string}){
 const {lang,t,home}=ctx,w=patientWords(lang),load=useLoad(()=>ctx.api.appointments(),[ctx.api]);
 const reminderSchedule=useReminderSchedule(ctx);
 const isUpcoming = (appointment: NonNullable<typeof load.data>['appointments'][number]) => appointment.status === 'booked' && appointment.day >= home.today;
 const upcoming = load.data?.appointments.filter(isUpcoming) ?? [];
 const past = load.data?.appointments.filter(a => !isUpcoming(a)).reverse() ?? [];
 useEffect(() => { if (recordId && load.data) document.getElementById(`patient-record-${recordId}`)?.focus(); },[load.data,recordId]);
 const list = (appointments: typeof upcoming) => <ul className="list-none p-0 grid gap-3">{appointments.map(a=><li id={`patient-record-${a.id}`} tabIndex={-1} className="patient-appointment rounded-xl border-2 border-line bg-white p-4" key={a.id}><p className="m-0 font-bold">{patientDate(a.day,a.slot,lang)}</p><p className="m-0">{w.purposes[a.purpose]} · {w.statuses[a.status]}</p><RecordReminder ctx={ctx} id={a.id} jobs={reminderSchedule.data?.jobs??[]}/></li>)}</ul>;
 return <><h1 className="mt-5">{w.appointments}</h1>{load.error&&<PatientError error={load.error} t={t} onRetry={()=>void load.reload()}/>}
 {!load.data&&!load.error&&<p role="status">{w.loading}</p>}
 {load.data&&<section><h2>{w.upcoming}</h2>{upcoming.length > 0 ? list(upcoming) : <p>{w.none}</p>}</section>}
 {past.length > 0 && <section><h2>{w.history}</h2>{list(past)}</section>}
 </>;
}
