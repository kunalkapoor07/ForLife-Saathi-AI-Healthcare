import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { StaffRole, WorklistItem } from '../../../shared/types.ts';
import { call } from '../lib/http.ts';
import { clinicApi } from '../lib/api.ts';
import { longDate } from '../lib/dates.ts';
import { go, Link, usePath, useSearch } from '../lib/router.tsx';
import { demoEnded, endDemo, newDemo, setRole, useDemo } from '../lib/session.ts';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote, PrototypeLabel, Sheet, Wordmark } from '../ui/common.tsx';
import { LoadError } from './LoadError.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { ADMIN_KEY, sessionEndedPath } from '../lib/account.ts';
import { AlertBar, AlertsCard } from './Alerts.tsx';
import { Appointments } from './Appointments.tsx';
import { Notifications } from './Notifications.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { ClinicProvider, type ClinicCtx } from './ctx.tsx';
import { FindPatient } from './FindPatient.tsx';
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

const DAILY:{to:string;label:string;icon:IconName}[] = [
  { to: '/clinic', label: 'Overview', icon: 'overview' },
  { to: '/clinic/patients', label: 'Patients', icon: 'people' },
  { to: '/clinic/appointments', label: 'Appointments', icon: 'calendar' },
  { to: '/clinic/reminders', label: 'Reminders', icon: 'bell' },
];
const OTHER: typeof DAILY = [
  { to: '/clinic/review', label: 'Weekly review', icon: 'review' },
  { to: '/clinic/numbers', label: 'Analytics', icon: 'chart' },
  { to: '/clinic/settings', label: 'Settings', icon: 'settings' },
];
const NAV = [...DAILY, ...OTHER];
/** On a phone these stay in reach of the thumb. The rest is in the menu. */
const BAR = DAILY.slice(0, 3);
/** Pages where people write have their own bar or need the whole screen. The menu moves to the top there. */
const WRITING = /^\/clinic\/patients\/[^/]+\/(plan|call|report)$/;
/** Lists that change while staff watch them. Pages where people write are left alone. */
const LIVE_PAGES = ['/clinic', '/clinic/notifications', '/clinic/patients', '/clinic/appointments', '/clinic/reminders', '/clinic/patients/vaccines', '/clinic/review'];
const REFRESH_MS = 30_000;
/** Lists use the width of a large screen. Pages to read or write on keep a shorter line. */
const WIDE_PAGES = LIVE_PAGES;
/** Whether this browser shows the small menu. It is a habit of one desk, so it stays on this device. */
const SMALL_MENU = 'saathi.clinic.small-menu';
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
    const begin = () => void start.run(async () => { await newDemo(); go('/clinic', true); });
    if (demoEnded()) return (
      <>
        <PrototypeLabel />
        <main className="mx-auto max-w-[640px] px-4 py-12">
          <Wordmark />
          <h1 className="mt-8 text-3xl">Your demo has ended</h1>
          <p>Demo copies are deleted after 24 hours.</p>
          {start.error && <ErrorNote error={start.error} title="The demo could not start" />}
          <div className="flex flex-wrap gap-3"><button className="btn btn-pen min-h-12 px-6" disabled={start.busy} onClick={begin}>{start.busy ? 'Starting…' : 'Start a new demo'}</button><Link to="/login" className="btn min-h-12 px-6">Sign in</Link></div>
        </main>
      </>
    );
    return (
      <>
        <PrototypeLabel />
        <main className="mx-auto max-w-[640px] px-4 py-12">
          <Wordmark />
          <h1 className="mt-8 text-3xl">Open your clinic</h1><Link to="/login" className="btn btn-pen min-h-12 px-6">Sign in</Link><details className="mt-5"><summary>Try a fictional demo</summary>
          <p>You get your own copy with eight made-up patients. It is deleted after 24 hours. Do not enter real patient information.</p>
          {start.error && <ErrorNote error={start.error} title="The demo could not start" />}
          <button className="btn btn-pen min-h-12 px-6" disabled={start.busy} onClick={begin}>{start.busy ? 'Starting…' : 'Open the clinic view'}</button></details>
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
  const [small, setSmall] = useState(() => localStorage.getItem(SMALL_MENU) === '1');
  const resize = () => { localStorage.setItem(SMALL_MENU, small ? '0' : '1'); setSmall(!small); };
  const [finding, setFinding] = useState(false);
  const [message, setMessage] = useState('');
  const me = useLoad(() => api.me(), [api, tick]);
  const alerts = useLoad(() => api.alerts(), [api]);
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
    endDemo(true);
    if (demo.persistent) go(sessionEndedPath(location.pathname), true);
  }, [me.error, demo.persistent]);
  useEffect(() => { setMessage(''); setMenu(false); }, [path]);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (document.getElementById('clinic-navigation')?.contains(document.activeElement)) document.querySelector<HTMLElement>('[aria-controls="clinic-navigation"]')?.focus();
        setMenu(false);
      }
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (!document.querySelector('dialog[open]')) setFinding(true);
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  }, []);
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
    const look = () => { if (document.visibilityState === 'visible') void reloadAlerts(); };
    const timer = setInterval(look, REFRESH_MS);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, [reloadAlerts]);
  const openAlert = useCallback((messageId: string) => { void api.openAlert(messageId).then(reloadAlerts, () => undefined); }, [api, reloadAlerts]);
  const linkedMessage = /^message:(.+)$/.exec(new URLSearchParams(useSearch()).get('item') ?? '')?.[1];
  useEffect(() => { if (path === '/clinic' && linkedMessage) openAlert(linkedMessage); }, [path, linkedMessage, openAlert]);
  // A tap on a browser alert, when this tab was already open.
  useEffect(() => {
    const show = (event: MessageEvent) => { if (event.data === 'show-urgent') { go('/clinic?followup=urgent'); setTick((n) => n + 1); void reloadAlerts(); } };
    navigator.serviceWorker?.addEventListener('message', show);
    return () => navigator.serviceWorker?.removeEventListener('message', show);
  }, [reloadAlerts]);

  // The answer comes so fast that the second half of a double click would move the clock again.
  const move = (days: number) => void clock.run(async () => {
    const r = await api.advance(days);
    setTick((n) => n + 1);
    void reloadAlerts();
    setMessage(`Demo clock is now ${longDate(r.today)}.`);
    await new Promise((resolve) => setTimeout(resolve, 400));
  });

  const adminToken=demo.persistent?sessionStorage.getItem(ADMIN_KEY):null;
  const logout=()=>{void (async()=>{if(demo.authenticated) await call('POST',demo.persistent?'/api/accounts/logout':'/api/clinic/operations/logout',demo.sessions[role],{}).catch(()=>{});if(demo.persistent&&adminToken)await call('POST','/api/accounts/logout',adminToken,{}).catch(()=>{});sessionStorage.removeItem(ADMIN_KEY);endDemo();go(demo.authenticated?'/login':'/demo#demo-sandbox');})();};
  const [leaving, setLeaving] = useState(false);
  const parts = path.split('/').slice(2);
  const page = () => {
    if (!parts[0]) return <Today />;
    if (parts[0] === 'appointments') return <Appointments />;
    if (parts[0] === 'notifications') return <Notifications />;
    if (parts[0] === 'settings'||parts[0]==='switches') return <><div className="clinic-page-heading"><div><h1>Settings</h1><p>{me.data?.clinic.name} · {roleName}</p></div>{adminToken&&<Link to="/admin" className="btn">Manage clinics and team</Link>}</div>{demo.persistent&&<><AccountProfile token={demo.sessions[role]}/><PhoneVerification token={demo.sessions[role]}/></>}<AlertsCard/><Switches/></>;

    if (parts[0] === 'reminders') return <Reminders />;
    if (parts[0] === 'review') return <Review />;
    if (parts[0] === 'numbers') return <Numbers />;
    if (parts[0] === 'patients' && !parts[1]) return <Patients />;
    if (parts[0] === 'patients' && parts[1] === 'vaccines') return <VaccineList />;
    if (parts[0] === 'patients' && parts[1] && !parts[2]) return <PatientPage key={parts[1]} id={parts[1]} />;
    if (parts[0] === 'patients' && parts[1] && parts[2] === 'call') return <PhoneCall key={window.location.search} id={parts[1]} />;
    if (parts[0] === 'patients' && parts[1] && parts[2] === 'plan') return <NewPlan key={window.location.search} id={parts[1]} />;
    if (parts[0] === 'patients' && parts[1] && parts[2] === 'report') return <ReportPage key={window.location.search} id={parts[1]} />;
    return <><h1 className="text-2xl">This page does not exist</h1><Link to="/clinic">Go to today’s list</Link></>;
  };

  const ctx: ClinicCtx | null = me.data ? { api, me: me.data, role, demo, tick, say, countWork, refreshMe: me.reload, openAlert, receivers: alerts.data?.receivers ?? null, reloadAlerts } : null;

  const englishPatient = demo.demoPatients.find((p) => p.language === 'en') ?? demo.demoPatients[0];
  const showDemo = !demo.persistent && !!me.data;
  const patientDemo = !demo.authenticated && englishPatient;
  const roleSwitch = !demo.authenticated && <div role="group" aria-label="Demo: who are you?" className="segmented">{(['doctor','coordinator'] as StaffRole[]).map(r=><button key={r} aria-pressed={role===r} onClick={()=>setRole(r)}>{r==='doctor'?'Doctor':'Coordinator'}</button>)}</div>;
  const roleName = adminToken?'Clinic admin':role==='doctor'?'Doctor':'Coordinator';
  const clinicName = me.data?.clinic.name??'Clinic';
  // One link for the bar of a phone and one for the bar of a desktop. Only one of them is ever shown.
  const notifications = (short: boolean) => (
    <Link className="btn" to="/clinic/notifications" aria-current={path==='/clinic/notifications'?'page':undefined}>
      <Icon name="bell"/><span className={short?'sr-only':undefined}>Notifications</span>
      {!!work?.count&&<span className="clinic-count" data-urgent={work.urgent||undefined}>{work.count}<span className="sr-only"> {work.count===1?'needs':'need'} attention{work.urgent&&', some urgent'}</span></span>}
    </Link>
  );
  const navLink = (n: (typeof NAV)[number]) => {
    const active=n.to==='/clinic'?path==='/clinic':path.startsWith(n.to)||(n.to==='/clinic/settings'&&path==='/clinic/switches');
    return <Link key={n.to} to={n.to} className={BAR.includes(n)?'clinic-nav-daily':undefined} aria-current={active?'page':undefined}><Icon name={n.icon}/><span>{n.label}</span></Link>;
  };
  const findButton = (short: boolean) => <button className="btn" disabled={!me.data} aria-keyshortcuts="Control+K" onClick={()=>setFinding(true)}><Icon name="search"/><span className={short?'sr-only':undefined}>Find a patient</span>{!short&&<kbd aria-hidden="true" className="clinic-key">Ctrl K</kbd>}</button>;
  const bar = !WRITING.test(path);

  return (
    <div className="min-h-window clinic-shell" data-bar={bar||undefined}>
      <a href="#main" className="btn btn-pen sr-only focus:not-sr-only">Skip to content</a>
      {demo.persistent ? <aside aria-label="Prototype" className="border-b border-line bg-white px-4 py-1.5 text-center text-sm">Prototype workspace. Use fictional patient data.</aside> : <PrototypeLabel/>}
      <div className="clinic-layout" data-small={small||undefined}>
        <aside aria-label="Clinic navigation controls" className="clinic-sidebar border-b border-line bg-white lg:border-b-0 lg:border-r"><div className="clinic-sidebar-inner">
          <div className="clinic-brand flex items-center justify-between gap-2 px-4 pt-2 lg:pt-3 lg:pr-2 lg:pb-2"><Wordmark/><button className="clinic-resize btn btn-plain" aria-label={small?'Show the full menu':'Make the menu smaller'} title={small?'Show the full menu':'Make the menu smaller'} onClick={resize}><Icon name={small?'next':'back'}/></button><div className="flex flex-none gap-2 lg:hidden">{bar&&findButton(true)}{notifications(true)}{!bar&&<button className="btn" aria-expanded={menu} aria-controls="clinic-navigation" onClick={()=>setMenu(!menu)}><Icon name={menu?'close':'list'}/><span className="max-[379px]:sr-only">Menu</span></button>}</div></div>
          <p className="m-0 px-4 pb-2 text-sm text-soft lg:hidden"><strong className="text-ink">{clinicName}</strong><span className="ml-2">{roleName}</span></p>
          {bar&&<nav aria-label="Main pages" className="clinic-bar lg:hidden">
            {BAR.map((n)=><Link key={n.to} to={n.to} aria-current={(n.to==='/clinic'?path==='/clinic':path.startsWith(n.to))?'page':undefined}><Icon name={n.icon} size={22}/>{n.label}</Link>)}
            <button aria-expanded={menu} aria-controls="clinic-navigation" onClick={()=>setMenu(!menu)}><Icon name={menu?'close':'list'} size={22}/>Menu</button>
          </nav>}
          <nav id="clinic-navigation" aria-label="Clinic" className={`clinic-nav px-3 pb-4 lg:flex lg:flex-1 lg:flex-col ${menu?'block':'hidden'}`}>
            {DAILY.map(navLink)}
            <div className="clinic-nav-group">{OTHER.map(navLink)}</div>
            <div className="clinic-nav-foot">
              {(showDemo||patientDemo)&&<section aria-label="Demo controls" className="clinic-demo">
                <p className="m-0 text-sm font-semibold">Demo</p>
                <div className="lg:hidden">{roleSwitch}</div>
                {me.data&&showDemo&&<>
                  <p className="m-0 text-sm">Clock: <strong>{longDate(me.data.today)}</strong></p>
                  <div className="flex gap-2"><button className="btn flex-1" disabled={clock.busy} onClick={()=>move(1)}>+1 day</button><button className="btn flex-1" disabled={clock.busy} onClick={()=>move(7)}>+7 days</button></div>
                </>}
                {patientDemo&&<Link className="clinic-demo-link" to={`/p?showcase=1#t=${patientDemo.patientToken}`}><Icon name="people"/>Patient demo</Link>}
              </section>}
              <button className="clinic-leave btn btn-plain w-full justify-start" data-demo={!demo.authenticated||undefined} onClick={demo.authenticated?logout:()=>setLeaving(true)}>{demo.authenticated?'Sign out':'Leave demo'}</button>
            </div>
          </nav></div>
        </aside>
        <div className="min-w-0">
          <header className="clinic-topbar hidden items-center justify-between gap-4 border-b border-line bg-white px-7 py-2 lg:flex">
            <p className="clinic-identity" title={clinicName}><strong>{clinicName}</strong> <span>{roleName}</span></p>
            <div className="flex flex-none items-center gap-2 xl:gap-3">{findButton(false)}{notifications(false)}{roleSwitch}</div>
          </header>
          <main id="main" ref={main} tabIndex={-1} className="clinic-main mx-auto px-4 pt-5 pb-20 md:px-7" data-wide={WIDE_PAGES.includes(path)||undefined}>
            {clock.error&&<ErrorNote error={clock.error} title="The demo clock did not move"/>}
            {me.error&&!me.data&&<LoadError error={me.error} onRetry={me.reload} what="open the clinic"/>}
            {!ctx&&!me.error&&<Loading label="Opening the clinic…"/>}
            <AlertBar alerts={alerts.data?.alerts ?? []} offers={alerts.data?.offers ?? []}/>
            {ctx&&<ClinicProvider value={ctx}>{page()}{finding&&<FindPatient onClose={()=>setFinding(false)}/>}</ClinicProvider>}
          </main>
        </div>
      </div>
      {leaving&&<Sheet title="Leave this demo?" onClose={()=>setLeaving(false)}>
        <p className="mt-0">You cannot open this copy again, and what you changed in it is lost. You can start a new demo at any time.</p>
        <div className="mt-4 flex flex-wrap gap-3"><button className="btn btn-pen min-h-11 px-5" onClick={logout}>Leave demo</button><button className="btn min-h-11" onClick={()=>setLeaving(false)}>Stay here</button></div>
      </Sheet>}
      <div aria-live="polite" className="clinic-toast pointer-events-none fixed inset-x-0 z-20 flex justify-center px-4">
        {message && <p className="pointer-events-auto m-0 flex items-center gap-2 rounded-lg bg-ink px-4 py-3 font-medium text-white"><Icon name="check" />{message}</p>}
      </div>
    </div>
  );
}
