import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { StaffRole, WorklistItem } from '../../../shared/types.ts';
import { call } from '../lib/http.ts';
import { clinicApi } from '../lib/api.ts';
import { longDate } from '../lib/dates.ts';
import { go, Link, usePath, useSearch } from '../lib/router.tsx';
import { endDemo, newDemo, setRole, useDemo } from '../lib/session.ts';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote, PrototypeLabel, Wordmark } from '../ui/common.tsx';
import { ADMIN_KEY, sessionEndedPath } from '../lib/account.ts';
import { AlertBar, AlertsCard } from './Alerts.tsx';
import { Appointments } from './Appointments.tsx';
import { Notifications } from './Notifications.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { ClinicProvider, type ClinicCtx } from './ctx.tsx';
import { NewPlan } from './NewPlan.tsx';
import { Numbers } from './Numbers.tsx';
import { PatientPage } from './PatientPage.tsx';
import { PhoneCall } from './PhoneCall.tsx';
import { Patients } from './Patients.tsx';
import { ReportPage } from './ReportPage.tsx';
import { Switches } from './Switches.tsx';
import { AccountProfile } from './AccountProfile.tsx';
import { PhoneVerification } from './PhoneVerification.tsx';
import { Review } from './Review.tsx';
import { Reminders } from './Reminders.tsx';
import { Today } from './Today.tsx';
import { VaccineList } from './Vaccines.tsx';
import { groupOf, needsAttention } from './words.ts';
import './clinic.css';

const NAV:{to:string;label:string;icon:IconName}[] = [
  { to: '/clinic', label: 'Overview', icon: 'overview' },
  { to: '/clinic/patients', label: 'Patients', icon: 'people' },
  { to: '/clinic/appointments', label: 'Appointments', icon: 'calendar' },
  { to: '/clinic/reminders', label: 'Reminders', icon: 'bell' },
  { to: '/clinic/review', label: 'Weekly review', icon: 'check' },
  { to: '/clinic/numbers', label: 'Analytics', icon: 'file' },
  { to: '/clinic/settings', label: 'Settings', icon: 'settings' },
];
/** Lists that change while staff watch them. Pages where people write are left alone. */
const LIVE_PAGES = ['/clinic', '/clinic/notifications', '/clinic/patients', '/clinic/appointments', '/clinic/reminders', '/clinic/patients/vaccines', '/clinic/review'];
const REFRESH_MS = 30_000;
/** These two pages load the follow-ups themselves. */
const LOADS_WORK = ['/clinic', '/clinic/notifications'];

/** The browser tab says which page this is. It never names a patient, because titles stay in the browser's history. */
function pageTitle(path: string) {
  const [first, second, third] = path.split('/').slice(2);
  if (first === 'patients' && second === 'vaccines') return 'Vaccines to discuss';
  if (first === 'patients' && second) return ({ call: 'Phone call', plan: 'New plan', report: 'Report' } as Record<string, string>)[third ?? ''] ?? 'Patient record';
  if (first === 'notifications') return 'Notifications';
  if (first === 'switches') return 'Settings';
  return NAV.find((item) => item.to === (first ? `/clinic/${first}` : '/clinic'))?.label ?? 'Clinic';
}

export function ClinicApp() {
  const demo = useDemo();
  const start = useAction();
  if (!demo) {
    return (
      <>
        <PrototypeLabel />
        <main className="mx-auto max-w-[640px] px-4 py-12">
          <Wordmark />
          <h1 className="mt-8 text-3xl">Open your clinic</h1><Link to="/login" className="btn btn-pen min-h-12 px-6">Sign in</Link><details className="mt-5"><summary>Try a fictional demo</summary>
          <p>You get your own copy with eight made-up patients. It is deleted after 24 hours. Do not enter real patient information.</p>
          {start.error && <ErrorNote error={start.error} title="The demo could not start" />}
          <button className="btn btn-pen min-h-12 px-6" disabled={start.busy} onClick={() => void start.run(async () => { await newDemo(); })}>{start.busy ? 'Starting…' : 'Open the clinic view'}</button></details>
        </main>
      </>
    );
  }
  return <Shell key={demo.sandboxId + demo.role} />;
}

function Shell() {
  const demo = useDemo()!;
  const role = demo.role;
  const api = useMemo(() => clinicApi(demo.sessions[role]), [demo, role]);
  const [tick, setTick] = useState(0);
  const [menu,setMenu]=useState(false);
  const [message, setMessage] = useState('');
  const me = useLoad(() => api.me(), [api, tick]);
  const alerts = useLoad(() => api.alerts(), [api, tick]);
  const clock = useAction();
  const path = usePath();
  const say = useCallback((m: string) => setMessage(m), []);

  useEffect(() => { document.title = `${pageTitle(path)} | ForLife Saathi (prototype)`; }, [path]);
  const main = useRef<HTMLElement>(null);
  const shown = useRef(path);
  // A new page starts at its heading, for keyboards and screen readers. A page that puts the focus somewhere itself keeps it there.
  useEffect(() => {
    const box = main.current;
    if (!box || shown.current === path) return;
    shown.current = path;
    const placed = () => document.querySelector('dialog[open]') !== null || (box !== document.activeElement && box.contains(document.activeElement));
    if (placed()) return;
    box.focus({ preventScroll: true });
    const toHeading = () => {
      const heading = box.querySelector('h1');
      // Only while nobody has moved on: the heading may arrive after the data.
      if (document.activeElement !== box || placed()) return true;
      if (!heading) return false;
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
      return true;
    };
    if (toHeading()) return;
    const waiting = new MutationObserver(() => { if (toHeading()) waiting.disconnect(); });
    waiting.observe(box, { childList: true, subtree: true });
    return () => waiting.disconnect();
  }, [path]);

  const [work, setWork] = useState<{ count: number; urgent: boolean } | null>(null);
  const countWork = useCallback((items: WorklistItem[]) => {
    const found = needsAttention(items);
    setWork({ count: found.length, urgent: found.some((item) => groupOf(item) === 'urgent') });
  }, []);
  // The number is extra: if it cannot load, the button simply stays without one.
  useEffect(() => {
    if (LOADS_WORK.includes(path)) return;
    let active = true;
    void api.worklist().then((list) => { if (active) countWork(list.items); }, () => undefined);
    return () => { active = false; };
  }, [api, path, tick, countWork]);
  useEffect(() => {
    if (me.error?.status !== 401) return;
    endDemo();
    if (demo.persistent) go(sessionEndedPath(location.pathname), true);
  }, [me.error, demo.persistent]);
  useEffect(() => { setMessage(''); setMenu(false); }, [path]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 8000);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!LIVE_PAGES.includes(path)) return;
    // Nothing moves under an open form, and a tab nobody looks at asks for nothing.
    const refresh = () => { if (document.visibilityState === 'visible' && !document.querySelector('dialog[open]')) setTick((n) => n + 1); };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [path]);

  // Urgent messages are watched on every page, also where nothing else refreshes.
  const reloadAlerts = alerts.reload;
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void reloadAlerts(); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [reloadAlerts]);
  const openAlert = useCallback((messageId: string) => { void api.openAlert(messageId).then(reloadAlerts, () => undefined); }, [api, reloadAlerts]);
  const linkedMessage = /^message:(.+)$/.exec(new URLSearchParams(useSearch()).get('item') ?? '')?.[1];
  useEffect(() => { if (path === '/clinic' && linkedMessage) openAlert(linkedMessage); }, [path, linkedMessage, openAlert]);
  // A tap on a browser alert, when this tab was already open.
  useEffect(() => {
    const show = (event: MessageEvent) => { if (event.data === 'show-urgent') { go('/clinic?followup=urgent'); setTick((n) => n + 1); } };
    navigator.serviceWorker?.addEventListener('message', show);
    return () => navigator.serviceWorker?.removeEventListener('message', show);
  }, []);

  const move = (days: number) => void clock.run(async () => {
    const r = await api.advance(days);
    setTick((n) => n + 1);
    setMessage(`Demo clock is now ${longDate(r.today)}.`);
  });

  const adminToken=demo.persistent?sessionStorage.getItem(ADMIN_KEY):null;
  const logout=()=>{void (async()=>{if(demo.authenticated) await call('POST',demo.persistent?'/api/accounts/logout':'/api/clinic/operations/logout',demo.sessions[role],{}).catch(()=>{});if(demo.persistent&&adminToken)await call('POST','/api/accounts/logout',adminToken,{}).catch(()=>{});sessionStorage.removeItem(ADMIN_KEY);endDemo();go(demo.authenticated?'/login':'/clinic');})();};
  const parts = path.split('/').slice(2);
  const page = () => {
    if (!parts[0]) return <Today />;
    if (parts[0] === 'appointments') return <Appointments />;
    if (parts[0] === 'notifications') return <Notifications />;
    if (parts[0] === 'settings'||parts[0]==='switches') return <><h1 className="m-0 text-3xl">Settings</h1><section className="sheet my-5 p-5"><h2 className="mt-0">Clinic access</h2><p>{me.data?.clinic.name} · {role==='doctor'?'Doctor':'Clinic staff'}</p>{adminToken&&<Link to="/admin" className="btn">Manage clinics and team</Link>}{demo.persistent&&<><AccountProfile token={demo.sessions[role]}/><PhoneVerification token={demo.sessions[role]}/></>}</section><AlertsCard/><Switches/></>;

    if (parts[0] === 'reminders') return <Reminders />;
    if (parts[0] === 'review') return <Review />;
    if (parts[0] === 'numbers') return <Numbers />;
    if (parts[0] === 'patients' && !parts[1]) return <Patients />;
    if (parts[0] === 'patients' && parts[1] === 'vaccines') return <VaccineList />;
    if (parts[0] === 'patients' && parts[1] && !parts[2]) return <PatientPage id={parts[1]} />;
    if (parts[0] === 'patients' && parts[1] && parts[2] === 'call') return <PhoneCall key={window.location.search} id={parts[1]} />;
    if (parts[0] === 'patients' && parts[1] && parts[2] === 'plan') return <NewPlan key={window.location.search} id={parts[1]} />;
    if (parts[0] === 'patients' && parts[1] && parts[2] === 'report') return <ReportPage key={window.location.search} id={parts[1]} />;
    return <><h1 className="text-2xl">This page does not exist</h1><Link to="/clinic">Go to today’s list</Link></>;
  };

  const ctx: ClinicCtx | null = me.data ? { api, me: me.data, role, demo, tick, say, countWork, refreshMe: me.reload, openAlert, receivers: alerts.data?.receivers ?? null, reloadAlerts } : null;

  const englishPatient = demo.demoPatients.find((p) => p.language === 'en') ?? demo.demoPatients[0];
  const patientDemo = !demo.authenticated && englishPatient && <Link className="btn btn-plain" to={`/p?showcase=1#t=${englishPatient.patientToken}`}><Icon name="people"/> Patient demo</Link>;
  const roleSwitch = !demo.authenticated && <div role="group" aria-label="Demo: who are you?" className="flex w-fit overflow-hidden rounded-lg border border-pen">{(['doctor','coordinator'] as StaffRole[]).map(r=><button key={r} className={`min-h-11 px-3 font-medium ${role===r?'bg-pen text-white':'bg-white text-pen'}`} aria-pressed={role===r} onClick={()=>setRole(r)}>{r==='doctor'?'Doctor':'Coordinator'}</button>)}</div>;
  const clockControls = me.data && !demo.persistent && <><span>Demo clock: <strong>{longDate(me.data.today)}</strong></span><button className="btn" disabled={clock.busy} onClick={()=>move(1)}>+1 day</button><button className="btn" disabled={clock.busy} onClick={()=>move(7)}>+7 days</button></>;

  return (
    <div className="min-h-dvh clinic-shell">
      <a href="#main" className="btn btn-pen sr-only focus:not-sr-only">Skip to content</a>
      {demo.persistent ? <aside aria-label="Prototype" className="border-b border-line bg-white px-4 py-1.5 text-center text-sm">Prototype workspace. Use fictional patient data.</aside> : <PrototypeLabel/>}
      <div className="clinic-layout mx-auto max-w-[1500px] lg:grid lg:grid-cols-[224px_minmax(0,1fr)]">
        <aside aria-label="Clinic navigation controls" className="clinic-sidebar border-b border-line bg-white lg:min-h-[calc(100dvh-34px)] lg:border-b-0 lg:border-r"><div className="lg:sticky lg:top-0 lg:max-h-dvh lg:overflow-y-auto">
          <div className="flex items-center justify-between gap-2 p-4 lg:block lg:p-5"><Wordmark/><button className="btn min-h-11 lg:hidden" aria-expanded={menu} aria-controls="clinic-navigation" onClick={()=>setMenu(!menu)}><Icon name="list"/> Menu</button></div>
          <nav id="clinic-navigation" aria-label="Clinic" className={`clinic-nav px-3 pb-4 lg:block ${menu?'block':'hidden'}`}>
            {NAV.map(n=>{const active=n.to==='/clinic'?path==='/clinic':path.startsWith(n.to)||(n.to==='/clinic/settings'&&path==='/clinic/switches');return <Link key={n.to} to={n.to} aria-current={active?'page':undefined}><Icon name={n.icon}/>{n.label}</Link>;})}
            <div className="mt-5 border-t border-line pt-3"><button className="btn btn-plain w-full justify-start" onClick={logout}>{demo.authenticated?'Sign out':'Start over'}</button></div>
            {(patientDemo||clockControls)&&<section aria-label="Demo controls" className="mt-3 grid gap-3 border-t border-line pt-3 lg:hidden">
              <div className="flex flex-wrap items-center gap-2">{roleSwitch}{patientDemo}</div>
              {clockControls&&<div className="flex flex-wrap items-center gap-2 text-sm">{clockControls}</div>}
            </section>}
          </nav></div>
        </aside>
        <div className="min-w-0">
          <header className="clinic-topbar flex items-center justify-between gap-3 border-b border-line bg-white px-4 py-3 md:px-7">
            <div className="clinic-identity min-w-0"><span className="clinic-metric-icon"><Icon name="clinic" size={22} /></span><div className="min-w-0"><p className="m-0 font-bold leading-tight line-clamp-2 break-words">{me.data?.clinic.name??'Clinic'}</p><p className="m-0 text-sm text-soft">{role==='doctor'?'Doctor':'Clinic staff'}</p></div></div>
            <div className="flex flex-none items-center gap-2"><span className="hidden lg:block">{patientDemo}</span><Link className="btn" to="/clinic/notifications" aria-current={path==='/clinic/notifications'?'page':undefined}><Icon name="bell"/> Notifications{!!work?.count&&<span className="clinic-count" data-urgent={work.urgent||undefined}>{work.count}<span className="sr-only"> {work.count===1?'needs':'need'} attention{work.urgent&&', some urgent'}</span></span>}</Link>
            <div className="hidden lg:block">{roleSwitch}</div></div>
          </header>
          {clockControls&&<section aria-label="Demo clock" className="clinic-demo-controls hidden flex-wrap items-center justify-end gap-2 px-7 py-2 text-sm lg:flex">{clockControls}</section>}
          <main id="main" ref={main} tabIndex={-1} className="clinic-main mx-auto max-w-[1180px] px-4 pt-6 pb-20 md:px-7">
            {clock.error&&<ErrorNote error={clock.error} title="The demo clock did not move"/>}
            {me.error&&!me.data&&<ErrorNote error={me.error} onRetry={()=>void me.reload()} title="The clinic could not open"/>}
            {!ctx&&!me.error&&<p role="status">Opening the clinic…</p>}
            <AlertBar alerts={alerts.data?.alerts ?? []} offers={alerts.data?.offers ?? []}/>
            {ctx&&<ClinicProvider value={ctx}>{page()}</ClinicProvider>}
          </main>
        </div>
      </div>
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex justify-center px-4">
        {message && <p className="pointer-events-auto m-0 flex items-center gap-2 rounded-lg bg-ink px-4 py-3 font-medium text-white"><Icon name="check" />{message}</p>}
      </div>
    </div>
  );
}
