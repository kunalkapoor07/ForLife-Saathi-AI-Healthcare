import { useCallback, useEffect, useMemo, useState } from 'react';
import type { StaffRole } from '../../../shared/types.ts';
import { call } from '../lib/http.ts';
import { clinicApi } from '../lib/api.ts';
import { longDate } from '../lib/dates.ts';
import { go, Link, usePath } from '../lib/router.tsx';
import { endDemo, newDemo, setRole, useDemo } from '../lib/session.ts';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote, PrototypeLabel, Wordmark } from '../ui/common.tsx';
import { ADMIN_KEY } from '../lib/account.ts';
import { Appointments } from './Appointments.tsx';
import { Icon } from '../ui/icons.tsx';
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
import { Reminders } from './Reminders.tsx';
import { Today } from './Today.tsx';
import './clinic.css';

const NAV = [
  { to: '/clinic', label: 'Today',icon:'overview' },
  { to: '/clinic/patients', label: 'Patients',icon:'people' },
  { to: '/clinic/appointments', label: 'Calendar',icon:'calendar' },
  { to: '/clinic/reminders', label: 'Reminders',icon:'phone' },
  { to: '/clinic/numbers', label: 'Analytics',icon:'file' },
  { to: '/clinic/settings', label: 'Settings',icon:'settings' },
] as const;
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
  const clock = useAction();
  const path = usePath();
  const say = useCallback((m: string) => setMessage(m), []);

  useEffect(() => { document.title = 'Clinic | ForLife Saathi (prototype)'; }, []);
  useEffect(() => { if (me.error?.status === 401) endDemo(); }, [me.error]);
  useEffect(() => { setMessage(''); setMenu(false); }, [path]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 8000);
    return () => clearTimeout(timer);
  }, [message]);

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
    if (parts[0] === 'notifications') return <Today inbox />;
    if (parts[0] === 'settings'||parts[0]==='switches') return <><h1 className="m-0 text-3xl">Settings</h1><section className="sheet my-5 p-5"><h2 className="mt-0">Clinic access</h2><p>{me.data?.clinic.name} · {role==='doctor'?'Doctor':'Clinic staff'}</p>{adminToken&&<Link to="/admin" className="btn">Manage clinics and team</Link>}{demo.persistent&&<><AccountProfile token={demo.sessions[role]}/><PhoneVerification token={demo.sessions[role]}/></>}</section><Switches/></>;

    if (parts[0] === 'reminders') return <Reminders />;
    if (parts[0] === 'numbers') return <Numbers />;
    if (parts[0] === 'patients' && !parts[1]) return <Patients />;
    if (parts[0] === 'patients' && parts[1] && !parts[2]) return <PatientPage id={parts[1]} />;
    if (parts[0] === 'patients' && parts[1] && parts[2] === 'call') return <PhoneCall key={window.location.search} id={parts[1]} />;
    if (parts[0] === 'patients' && parts[1] && parts[2] === 'plan') return <NewPlan key={window.location.search} id={parts[1]} />;
    if (parts[0] === 'patients' && parts[1] && parts[2] === 'report') return <ReportPage key={window.location.search} id={parts[1]} />;
    return <><h1 className="text-2xl">This page does not exist</h1><Link to="/clinic">Go to today’s list</Link></>;
  };

  const ctx: ClinicCtx | null = me.data ? { api, me: me.data, role, demo, tick, say, refreshMe: me.reload } : null;

  return (
    <div className="min-h-dvh clinic-shell">
      <a href="#main" className="btn btn-pen sr-only focus:not-sr-only">Skip to content</a>
      {demo.persistent ? <aside aria-label="Prototype" className="border-b border-line bg-white px-4 py-1.5 text-center text-sm">Prototype workspace. Use fictional patient data.</aside> : <PrototypeLabel/>}
      <div className="clinic-layout mx-auto max-w-[1500px] lg:grid lg:grid-cols-[224px_minmax(0,1fr)]">
        <aside aria-label="Clinic navigation controls" className="clinic-sidebar border-b border-line bg-white lg:min-h-[calc(100dvh-34px)] lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between gap-2 p-4 lg:block lg:p-5"><Wordmark/><Link className="btn lg:hidden" to="/clinic?followup=attention" aria-label="Follow-up alerts"><Icon name="bell"/></Link></div>
          <nav id="clinic-navigation" aria-label="Clinic" className={`clinic-nav px-3 pb-4 lg:block ${menu?'block':'hidden'}`}>
            {NAV.map(n=>{const active=n.to==='/clinic'?path==='/clinic':path.startsWith(n.to)||(n.to==='/clinic/settings'&&path==='/clinic/switches');return <Link key={n.to} to={n.to} aria-current={active?'page':undefined}><Icon name={n.icon}/>{n.label}</Link>;})}
            <div className="mt-5 border-t border-line pt-3"><button className="btn btn-plain w-full justify-start" onClick={logout}>{demo.authenticated?'Sign out':'Start over'}</button></div>
          </nav>
        </aside>
        <div className="min-w-0">
          <header className="clinic-topbar flex flex-wrap items-center justify-between gap-3 border-b border-line bg-white px-4 py-3 md:px-7">
            <div className="clinic-identity min-w-0"><span className="clinic-metric-icon"><Icon name="clinic" size={22} /></span><div className="min-w-0"><p className="m-0 font-bold truncate">{me.data?.clinic.name??'Clinic'}</p><p className="m-0 text-sm text-soft">{role==='doctor'?'Doctor':'Clinic staff'}</p></div></div>
            <Link className="btn hidden lg:inline-flex" to="/clinic?followup=attention"><Icon name="bell"/> Follow-up alerts</Link>
          </header>
          {me.data&&!demo.persistent&&<section aria-label="Demo environment"><details className="clinic-demo-controls px-4 py-1 text-sm md:px-7"><summary className="flex min-h-11 cursor-pointer items-center gap-2"><Icon name="settings" size={17}/> Demo controls</summary><div className="flex flex-wrap items-center gap-2 pb-2">
            {!demo.authenticated&&demo.demoPatients[0]&&<Link className="btn" to={`/p?showcase=1#t=${(demo.demoPatients.find(p=>p.language==='en')??demo.demoPatients[0]).patientToken}`}>Patient demo</Link>}
            {!demo.authenticated&&(['doctor','coordinator'] as StaffRole[]).map(r=><button key={r} className="btn" aria-pressed={role===r} onClick={()=>setRole(r)}>{r==='doctor'?'Doctor':'Coordinator'}</button>)}
            <span>Demo clock: <strong>{longDate(me.data.today)}</strong></span><button className="btn" disabled={clock.busy} onClick={()=>move(1)}>+1 day</button><button className="btn" disabled={clock.busy} onClick={()=>move(7)}>+7 days</button>
          </div></details></section>}
          <main id="main" className="mx-auto max-w-[1180px] px-4 pt-6 pb-20 md:px-7">
            {clock.error&&<ErrorNote error={clock.error} title="The demo clock did not move"/>}
            {me.error&&!me.data&&<ErrorNote error={me.error} onRetry={()=>void me.reload()} title="The clinic could not open"/>}
            {!ctx&&!me.error&&<p role="status">Opening the clinic…</p>}
            {ctx&&<ClinicProvider value={ctx}>{page()}</ClinicProvider>}
          </main>
        </div>
      </div>
      <nav className="clinic-mobile-nav lg:hidden" aria-label="Clinic mobile">
        {NAV.slice(0,3).map(n => <Link key={n.to} to={n.to} aria-current={(n.to==='/clinic' ? path==='/clinic'||path==='/clinic/notifications' : path.startsWith(n.to)) ? 'page' : undefined}><Icon name={n.icon}/>{n.label}</Link>)}
        <button aria-expanded={menu} aria-controls="clinic-navigation" onClick={()=>setMenu(!menu)}><Icon name="list"/>More</button>
      </nav>
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[4.25rem] z-20 flex justify-center px-4 lg:bottom-4">
        {message && <p className="pointer-events-auto m-0 flex items-center gap-2 rounded-lg bg-ink px-4 py-3 font-medium text-white"><Icon name="check" />{message}</p>}
      </div>
    </div>
  );
}
