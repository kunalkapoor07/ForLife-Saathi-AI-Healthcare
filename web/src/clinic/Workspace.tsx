import { useEffect, useState, type ReactNode } from 'react';
import { MarketingFooter, MarketingHeader } from '../Landing.tsx';
import { call } from '../lib/http.ts';
import { stamp } from '../lib/dates.ts';
import { go, Link, usePath } from '../lib/router.tsx';
import { adoptStaffSession, endDemo, type DemoSession } from '../lib/session.ts';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { Empty, ErrorNote, PrototypeLabel, Wordmark } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { ClinicFields, emptyClinic, type ClinicInput } from './AccountPages.tsx';
import { AccountProfile } from './AccountProfile.tsx';
import { ClinicsFollowUp } from './ClinicsFollowUp.tsx';
import { FormSheet } from './FormSheet.tsx';
import { LoadError } from './LoadError.tsx';
import { PhoneVerification } from './PhoneVerification.tsx';
import './clinic.css';

type Clinic = { id: string; name: string; patients: number; phone: string; email: string; address: string; hours: string; registration_number: string; phone_verified: boolean };
type Staff = { id: string; clinic_id: string; name: string; role: string; enabled: boolean };
type Directory = { persistent: boolean; clinics: Clinic[]; staff: Staff[] };
type Open = { kind: 'clinic'; clinic?: Clinic } | { kind: 'invite'; clinic: Clinic };

const key = 'saathi.workspace';
const base = '/api/workspace';
const ROLE: Record<string, string> = { doctor: 'Doctor', coordinator: 'Coordinator' };
/** What the server writes in the account record, in words. A new kind still shows, as it is stored. */
const EVENT: Record<string, string> = {
  'admin.registered': 'Admin account created',
  'admin.clinic_opened': 'Admin opened a clinic',
  'account.enrolled': 'A staff member created an account',
  'account.signed_in': 'Signed in',
  'account.signed_out': 'Signed out',
  'account.password_changed': 'Password changed',
  'account.password_recovered': 'Password reset with a recovery code',
  'account.recovery_code_replaced': 'New recovery code made',
  'account.profile_updated': 'Account details changed',
  'clinic.created': 'Clinic added',
  'clinic.updated': 'Clinic details changed',
  'staff.invited': 'Staff member invited',
  'staff.revoked': 'Staff access removed',
  'phone.verified': 'Phone number checked',
  'patient.registered': 'Patient account created',
  'patient.clinic_requested': 'A patient asked to join a clinic',
  'patient.clinic_request_updated': 'A patient changed a request to join',
  'patient.clinic_approved': 'Patient request approved',
  'patient.clinic_declined': 'Patient request declined',
  'patient.clinic_disconnected': 'Patient access ended',
  'patient.reset_code_issued': 'Sign-in code made for a patient',
};
const eventText = (action: string) => EVENT[action] ?? action.replace(/[._]/g, ' ');

export function Workspace() {
  const path = usePath();
  const login = path === '/demo-login';
  const [token, setToken] = useState(() => sessionStorage.getItem(key) ?? '');
  const [entry, setEntry] = useState('');
  const [created, setCreated] = useState('');
  const [invite, setInvite] = useState<{ code: string; name: string; clinic: string } | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const action = useAction();
  const directory = useLoad(() => (token && !login ? call<Directory>('GET', `${base}/clinics`, token) : Promise.resolve(null)), [token, login]);
  const persistent = !!directory.data?.persistent;
  const history = useLoad(() => (persistent ? call<{ events: { action: string; at: string }[] }>('GET', '/api/accounts/admin/audit', token) : Promise.resolve({ events: [] })), [token, persistent]);
  const title = login ? 'Demo staff sign in' : token ? 'Your clinics' : 'Multi-clinic workspace';
  useEffect(() => { document.title = `${title} | ForLife Saathi (prototype)`; }, [title]);

  const save = (t: string) => { sessionStorage.setItem(key, t); setToken(t); };
  const run = (fn: () => Promise<void>) => void action.run(fn);
  const reload = async () => { await directory.reload(); await history.reload(); };
  const signout = () => {
    if (persistent) { void call('POST', '/api/accounts/logout', token, {}).catch(() => {}); endDemo(); }
    sessionStorage.removeItem(key);
    setToken('');
    setCreated('');
    setInvite(null);
  };
  const manage = (clinic: Clinic) => run(async () => { adoptStaffSession(await call<DemoSession>('POST', `/api/accounts/admin/clinic/${clinic.id}/open`, token, {})); go('/clinic'); });
  const revoke = (person: Staff) => {
    if (!window.confirm(`Remove access for ${person.name}? They are signed out at once and need a new ${persistent ? 'invitation' : 'code'} to come back.`)) return;
    run(async () => { await call('POST', `${base}/staff/${person.id}/revoke`, token, {}); await reload(); });
  };

  const page = (lead: string, children: ReactNode, wide = false) => (
    <div className="min-h-window [--page:1160px]">
      {token && !login ? (
        <><PrototypeLabel /><header className="sm-header"><div className="sm-container sm-header-inner"><Wordmark /><button className="btn" onClick={signout}>Sign out</button></div></header></>
      ) : <MarketingHeader />}
      <main className={`mx-auto px-5 py-8 md:py-10 ${wide ? 'max-w-[1020px]' : 'max-w-[600px]'}`}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="m-0 text-3xl">{title}</h1><p className="mt-1 mb-0 max-w-[70ch] text-soft">{lead}</p></div>
          {wide && directory.data && <button className="btn btn-pen min-h-11" onClick={() => setOpen({ kind: 'clinic' })}><Icon name="plus" />Add clinic</button>}
        </div>
        {action.error && <ErrorNote error={action.error} />}
        {children}
      </main>
      <MarketingFooter />
    </div>
  );

  if (login) return page('For staff who got a code from their demo admin.', (
    <form className="sheet mt-5 p-5 sm:p-8" onSubmit={(e) => { e.preventDefault(); run(async () => { adoptStaffSession(await call<DemoSession>('POST', `${base}/staff-login`, undefined, { code: entry.trim() })); go('/clinic'); }); }}>
      <label className="block font-semibold">Staff access code<input className="field mt-1 min-h-12 font-normal" required autoComplete="off" type="password" value={entry} onChange={(e) => setEntry(e.target.value)} /></label>
      <button className="btn btn-pen mt-4 min-h-12 w-full" disabled={action.busy}>Open the clinic</button>
    </form>
  ));

  if (!token) return page('One admin account for several clinics, with staff for each of them.', <>
    <section className="sheet mt-5 p-5 sm:p-8" aria-labelledby="try-workspace">
      <h2 id="try-workspace" className="mt-0 text-xl">Try it with invented data</h2>
      <p>You get a private workspace without an account. It is deleted after 24 hours. Do not type real patient details.</p>
      <button className="btn btn-pen min-h-12 w-full" disabled={action.busy} onClick={() => run(async () => { const r = await call<{ token: string }>('POST', `${base}/start`, undefined, {}); save(r.token); setCreated(r.token); })}>Create a demo workspace</button>
      <form className="mt-6 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); run(async () => { await call('GET', `${base}/clinics`, entry.trim()); save(entry.trim()); }); }}>
        <label className="block font-semibold">Admin access code, if you already have a workspace<input required type="password" autoComplete="off" className="field mt-1 min-h-12 font-normal" value={entry} onChange={(e) => setEntry(e.target.value)} /></label>
        <button className="btn mt-3 min-h-12" disabled={action.busy}>Open workspace</button>
      </form>
    </section>
    <p className="mt-5">To keep a clinic for longer, use the account links at the top of this page.</p>
  </>);

  const { clinics = [], staff = [] } = directory.data ?? {};
  return <>
    {page(persistent ? 'Contact details are stored with permission. Care records must stay fictional in this prototype.' : 'Demo workspace with fictional records only. It is deleted after 24 hours.', <>
      {created && <section className="sheet mt-5 p-5" aria-labelledby="save-code"><h2 id="save-code" className="mt-0 text-xl">Save your admin access code</h2><p>You need it to open this workspace again. It is shown once.</p><input className="field" aria-label="Admin access code" readOnly value={created} onFocus={(e) => e.target.select()} /><button className="btn mt-3" onClick={() => setCreated('')}>I have saved it</button></section>}
      {invite && <section className="sheet mt-5 p-5" role="status"><h2 className="mt-0 text-xl">{persistent ? 'Invitation' : 'Sign-in code'} for {invite.name}, {invite.clinic}</h2>
        <p>{persistent ? 'It works once and for seven days. Give it to that person only.' : 'Give it to that person only.'} It is shown once.</p>
        <input className="field" aria-label={persistent ? 'Staff invitation code' : 'Staff sign-in code'} readOnly value={invite.code} onFocus={(e) => e.target.select()} />
        <div className="mt-3 flex flex-wrap gap-3"><button className="btn" onClick={() => setInvite(null)}>Done</button><Link className="btn btn-plain" to={persistent ? '/signup?role=clinic&invite=1' : '/demo-login'}>{persistent ? 'Page where they create their account' : 'Page where they sign in'}</Link></div>
      </section>}

      {directory.error && <LoadError error={directory.error} onRetry={directory.reload} what="load your clinics" old={!!directory.data} />}
      {!directory.data && !directory.error && <Loading label="Loading your clinics…" rows={2} />}
      {directory.data && clinics.length === 0 && <div className="mt-5"><Empty icon="clinic" title="No clinics yet" action={<button className="btn" onClick={() => setOpen({ kind: 'clinic' })}>Add the first clinic</button>}>Add a clinic, then invite its doctor and its staff.</Empty></div>}
      <div className="mt-5 grid gap-4">{clinics.map((clinic) => {
        const team = staff.filter((person) => person.clinic_id === clinic.id);
        return (
          <section key={clinic.id} className="sheet p-5" aria-label={clinic.name}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0"><h2 className="m-0 text-xl [overflow-wrap:anywhere]">{clinic.name}</h2>
                <p className="m-0 text-soft">{clinic.patients} {clinic.patients === 1 ? 'patient' : 'patients'}{persistent && [clinic.email, clinic.address, clinic.hours].filter(Boolean).map((part) => ` · ${part}`)}</p></div>
              <div className="flex flex-wrap gap-2">
                {persistent && <button className="btn btn-pen" disabled={action.busy} onClick={() => manage(clinic)}>Open clinic</button>}
                <button className="btn" aria-label={`Invite staff to ${clinic.name}`} onClick={() => setOpen({ kind: 'invite', clinic })}>Invite staff</button>
                {persistent && <button className="btn" aria-label={`Edit ${clinic.name}`} onClick={() => setOpen({ kind: 'clinic', clinic })}>Edit</button>}
              </div>
            </div>
            {persistent && <PhoneVerification token={token} clinicId={clinic.id} clinicPhone={clinic.phone} clinicVerified={clinic.phone_verified} onVerified={() => void reload()} />}
            {team.length === 0 ? <p className="mt-3 mb-0">No staff yet.</p> : <ul className="mt-3 mb-0 list-none p-0">{team.map((person) => (
              <li key={person.id} className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 border-t border-hair py-1.5">
                <span className="min-w-0 [overflow-wrap:anywhere]"><strong>{person.name}</strong> <span className="text-soft">{ROLE[person.role] ?? person.role}</span></span>
                {person.enabled ? <button className="btn btn-plain" aria-label={`Remove access for ${person.name}`} disabled={action.busy} onClick={() => revoke(person)}>Remove access</button> : <span className="text-soft">No access</span>}
              </li>
            ))}</ul>}
          </section>
        );
      })}</div>

      <ClinicsFollowUp token={token} />
      {persistent && <>
        <h2>Your account</h2>
        <AccountProfile token={token} /><PhoneVerification token={token} />
        <details className="clinic-fold sheet mt-4 p-4" onToggle={(e) => { if (e.currentTarget.open) void history.reload(); }}>
          <summary><h3 className="text-base">What happened in this workspace</h3></summary>
          {history.error && <LoadError error={history.error} onRetry={history.reload} what="load the activity" old={!!history.data} />}
          <ul className="m-0 list-none p-0">{history.data?.events.map((event, i) => <li key={i} className="flex flex-wrap justify-between gap-x-4 border-t border-hair py-2"><span>{eventText(event.action)}</span><span className="text-soft">{stamp(event.at)}</span></li>)}</ul>
        </details>
      </>}
    </>, true)}
    {open?.kind === 'clinic' && <ClinicSheet token={token} persistent={persistent} clinic={open.clinic} onClose={() => setOpen(null)} onDone={() => { setOpen(null); void reload(); }} />}
    {open?.kind === 'invite' && <InviteSheet token={token} persistent={persistent} clinic={open.clinic} onClose={() => setOpen(null)} onDone={(made) => { setOpen(null); setInvite(made); window.scrollTo(0, 0); void reload(); }} />}
  </>;
}

function ClinicSheet({ token, persistent, clinic, onClose, onDone }: { token: string; persistent: boolean; clinic: Clinic | undefined; onClose: () => void; onDone: () => void }) {
  const [first] = useState<ClinicInput>(() => (clinic ? { name: clinic.name, phone: clinic.phone, email: clinic.email, address: clinic.address, hours: clinic.hours, registrationNumber: clinic.registration_number } : emptyClinic));
  const [form, setForm] = useState(first);
  const action = useAction();
  return (
    <FormSheet title={clinic ? `Edit ${clinic.name}` : 'Add clinic'} dirty={JSON.stringify(form) !== JSON.stringify(first)} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void action.run(async () => { await call(clinic ? 'PUT' : 'POST', `${base}/clinics${clinic ? `/${clinic.id}` : ''}`, token, persistent ? form : { name: form.name }); onDone(); }); }}>
        {persistent ? <ClinicFields value={form} onChange={setForm} /> : <label className="block font-semibold">Clinic name<input className="field mt-1 font-normal" required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>}
        {action.error && <ErrorNote error={action.error} />}
        <div className="mt-4 flex gap-3"><button className="btn btn-pen min-h-11 px-5" disabled={action.busy}>{clinic ? 'Save changes' : 'Add clinic'}</button><button type="button" className="btn min-h-11" onClick={onClose}>Cancel</button></div>
      </form>
    </FormSheet>
  );
}

function InviteSheet({ token, persistent, clinic, onClose, onDone }: { token: string; persistent: boolean; clinic: Clinic; onClose: () => void; onDone: (made: { code: string; name: string; clinic: string }) => void }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState<'doctor' | 'coordinator'>('coordinator');
  const action = useAction();
  return (
    <FormSheet title={`Invite staff to ${clinic.name}`} dirty={name.trim() !== ''} onClose={onClose}>
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void action.run(async () => { const { code } = await call<{ code: string }>('POST', `${base}/clinics/${clinic.id}/staff`, token, { name, role }); onDone({ code, name, clinic: clinic.name }); }); }}>
        <label className="font-semibold">Name<input className="field mt-1 font-normal" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="font-semibold">Role<select className="field mt-1 font-normal" value={role} onChange={(e) => setRole(e.target.value as typeof role)}><option value="coordinator">Coordinator</option><option value="doctor">Doctor</option></select></label>
        <p className="m-0 text-soft">You get a private {persistent ? 'invitation' : 'sign-in'} code to give to this person. Saathi does not send it.</p>
        {action.error && <ErrorNote error={action.error} />}
        <div className="flex gap-3"><button className="btn btn-pen min-h-11 px-5" disabled={action.busy}>Make the code</button><button type="button" className="btn min-h-11" onClick={onClose}>Cancel</button></div>
      </form>
    </FormSheet>
  );
}
