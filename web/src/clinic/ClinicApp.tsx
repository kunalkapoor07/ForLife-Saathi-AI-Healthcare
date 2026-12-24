import { useCallback, useEffect, useMemo, useState } from 'react';
import type { StaffRole } from '../../../shared/types.ts';
import { call } from '../lib/http.ts';
import { clinicApi } from '../lib/api.ts';
import { longDate } from '../lib/dates.ts';
import { go, Link, usePath } from '../lib/router.tsx';
import { endDemo, newDemo, setRole, useDemo } from '../lib/session.ts';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote, PrototypeLabel, Wordmark } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { ClinicProvider, type ClinicCtx } from './ctx.tsx';
import { NewPlan } from './NewPlan.tsx';
import { Numbers } from './Numbers.tsx';
import { PatientPage } from './PatientPage.tsx';
import { PhoneCall } from './PhoneCall.tsx';
import { Patients } from './Patients.tsx';
import { ReportPage } from './ReportPage.tsx';
import { Switches } from './Switches.tsx';
import { PhoneVerification } from './PhoneVerification.tsx';
import { Reminders } from './Reminders.tsx';
import { Today } from './Today.tsx';

const NAV = [
  { to: '/clinic', label: 'Today' },
  { to: '/clinic/patients', label: 'Patients' },
  { to: '/clinic/switches', label: 'AI switches' },
  { to: '/clinic/numbers', label: 'Numbers' },
  { to: '/clinic/reminders', label: 'Reminders' },
];

export function ClinicApp() {
  const demo = useDemo();
  const start = useAction();
  if (!demo) {
    return (
      <>
        <PrototypeLabel />
        <main className="mx-auto max-w-[640px] px-4 py-12">
          <Wordmark />
          <h1 className="mt-8 text-3xl">Start a demo clinic</h1>
          <p>You get your own copy with eight made-up patients. It is deleted after 24 hours. Do not enter real patient information.</p>
          {start.error && <ErrorNote error={start.error} title="The demo could not start" />}
          <button className="btn btn-pen min-h-12 px-6" disabled={start.busy} onClick={() => void start.run(async () => { await newDemo(); })}>{start.busy ? 'Starting…' : 'Open the clinic view'}</button>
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
  const [message, setMessage] = useState('');
  const me = useLoad(() => api.me(), [api, tick]);
  const clock = useAction();
  const path = usePath();
  const say = useCallback((m: string) => setMessage(m), []);

  useEffect(() => { document.title = 'Clinic | ForLife Saathi (prototype)'; }, []);
  useEffect(() => { if (me.error?.status === 401) endDemo(); }, [me.error]);
  useEffect(() => { setMessage(''); }, [path]);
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

  const parts = path.split('/').slice(2);
  const page = () => {
    if (!parts[0]) return <Today />;
    if (parts[0] === 'switches') return <Switches />;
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
    <div className="min-h-dvh">
      <a href="#main" className="btn btn-pen sr-only focus:not-sr-only">Skip to content</a>
      <PrototypeLabel />
      <header className="border-b-2 border-pen bg-white">
        <div className="mx-auto max-w-[1180px] px-4 pt-3">
          <div className="flex items-center gap-x-4">
          <Wordmark to="/clinic" />
          <span className="hidden text-soft md:inline">{me.data?.clinic.name}</span>
          {demo.authenticated ? <div className="ml-auto">{role} · <Link to="/admin">Workspace</Link></div> : <div role="group" aria-label="Demo: who are you?" className="ml-auto flex overflow-hidden rounded-lg border-[1.5px] border-pen">
            {(['doctor', 'coordinator'] as StaffRole[]).map((r) => (
              <button key={r} aria-pressed={role === r} onClick={() => setRole(r)} className={`min-h-10 border-0 px-2 text-[0.95rem] font-semibold sm:px-3 ${role === r ? 'bg-pen text-white' : 'bg-white text-pen'}`}>
                {r === 'doctor' ? 'Doctor' : 'Coordinator'}
              </button>
            ))}
          </div>}
          </div>
          <div className="mt-2 flex flex-wrap items-end gap-x-4">
          <nav aria-label="Clinic" className="order-last flex w-full flex-wrap justify-between sm:justify-start md:order-none md:w-auto md:flex-1">
            {NAV.map((n) => {
              const on = n.to === '/clinic' ? path === '/clinic' : path.startsWith(n.to);
              return <Link key={n.to} to={n.to} aria-current={on ? 'page' : undefined} className={`flex min-h-11 items-center border-b-4 px-1.5 whitespace-nowrap sm:px-3 no-underline ${on ? 'border-marigold font-bold text-ink' : 'border-transparent text-pen'}`}>{n.label}</Link>;
            })}
          </nav>
          {me.data && !demo.persistent && (
            <div role="group" aria-label="Demo clock" className="flex w-full items-center gap-2 pb-2 text-[0.95rem] md:w-auto">
              <span className="mr-auto">Demo clock: <strong>{longDate(me.data.today)}</strong></span>
              <button className="btn px-2.5" disabled={clock.busy} onClick={() => move(1)}>+1 day</button>
              <button className="btn px-2.5" disabled={clock.busy} onClick={() => move(7)}>+7 days</button>
            </div>
          )}
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-[1180px] px-4 pt-5 pb-28">
        {clock.error && <ErrorNote error={clock.error} title="The demo clock did not move" />}
        {me.error && !me.data && <ErrorNote error={me.error} onRetry={() => void me.reload()} title="The clinic could not open" />}
        {!ctx && !me.error && <p role="status">Opening the clinic…</p>}
        {ctx && <ClinicProvider value={ctx}>{page()}</ClinicProvider>}
        <footer className="mt-14 border-t border-line pt-2">{demo.persistent&&<PhoneVerification token={demo.sessions[role]}/> }
          <button className="btn btn-plain -ml-3" onClick={() => { if(demo.authenticated) void call('POST',demo.persistent?'/api/accounts/logout':'/api/clinic/operations/logout',demo.sessions[role],{}).catch(()=>{}); endDemo(); go(demo.authenticated ? '/login' : '/clinic'); }}>{demo.authenticated ? 'Sign out' : 'Start over with a new copy'}</button>
        </footer>
      </main>
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex justify-center px-4">
        {message && <p className="pointer-events-auto m-0 flex items-center gap-2 rounded-lg bg-ink px-4 py-3 font-medium text-white"><Icon name="check" />{message}</p>}
      </div>
    </div>
  );
}
