import { useEffect, useState, type ReactNode } from 'react';
import { indiaDialCode } from '../../../shared/patientPhone.ts';
import { inviteInputPattern, normalizePatientInvite } from '../../../shared/patientInvite.ts';
import { PatientPhoneField } from '../clinic/PatientPhoneField.tsx';
import { clearPatientLogin, patientInviteFromUrl, PATIENT_CLINIC_KEY } from '../lib/account.ts';
import { call } from '../lib/http.ts';
import { go, Link } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote, PrototypeLabel, Wordmark } from '../ui/common.tsx';

type Clinic = { id: string; name: string };
type JoinRequest = { id: string; name: string; status: 'pending' | 'declined' };
type Directory = { clinics: Clinic[]; requests: JoinRequest[]; username: string };
type ClinicView = (scope: string, selector: ReactNode, refresh: () => Promise<void>) => ReactNode;

export function PatientAccount({ login, renderClinic }: { login: string; renderClinic: ClinicView }) {
  const directory = useLoad(() => call<Directory>('GET', '/api/accounts/patient/clinics', login), [login]);
  const [selected, setSelected] = useState(() => sessionStorage.getItem(PATIENT_CLINIC_KEY));
  const [invite, setInvite] = useState(patientInviteFromUrl);
  const [manualCode, setManualCode] = useState('');
  const { reload } = directory;
  const clinics = directory.data?.clinics ?? [];
  const active = clinics.find(clinic => clinic.id === selected) ?? clinics[0];
  const requests=directory.data?.requests ?? [];
  const pending=requests.some(request=>request.status==='pending');

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') void reload(); };
    const readInvite = () => setInvite(patientInviteFromUrl());
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('hashchange', readInvite);
    window.addEventListener('popstate', readInvite);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('hashchange', readInvite);
      window.removeEventListener('popstate', readInvite);
    };
  }, [reload]);
  useEffect(() => {
    if(!pending) return;
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void reload();},15000);
    return ()=>window.clearInterval(timer);
  },[pending,reload]);
  useEffect(() => {
    if (active) sessionStorage.setItem(PATIENT_CLINIC_KEY, active.id);
    else if (directory.data) sessionStorage.removeItem(PATIENT_CLINIC_KEY);
  }, [active, directory.data]);

  const choose = (clinicId: string) => {
    sessionStorage.setItem(PATIENT_CLINIC_KEY, clinicId);
    setSelected(clinicId);
    go('/p', true);
    setInvite(null);
  };
  const expired = directory.error?.status === 401;
  const signIn = '/login' + (invite ? '?role=patient#invite=' + invite : '');
  if (expired || !directory.data || invite || !active) return <>
    <PrototypeLabel />
    <main className="mx-auto max-w-[560px] px-4 py-6">
      <Wordmark />
      {expired ? <section className="sheet mt-5 p-5">
        <h1>Sign in to Saathi</h1><p>Your patient session has ended.</p>
        <Link className="btn btn-pen" to={signIn} onClick={clearPatientLogin}>Sign in</Link>
      </section> : directory.error ? <ErrorNote error={directory.error} onRetry={() => void reload()} /> : !directory.data
        ? <p role="status">Loading your clinics…</p>
        : invite ? <ConnectClinic key={invite} login={login} invite={invite} username={directory.data.username}
          onRequested={async () => { await reload(); setInvite(null); go('/p',true); }}
          onCancel={() => { setInvite(null); go('/p', true); }} />
        : <section className="sheet mt-5 p-5">
          <h1>My clinics</h1>
          <p>Use an invitation from your clinic to request access to your care record.</p>
          <RequestStatus requests={requests} refresh={reload}/>
          <form onSubmit={event => {
            event.preventDefault();
            const code = normalizePatientInvite(manualCode);
            if(!code) return;
            setInvite(code);
            go('/p#invite=' + code, true);
          }}>
            <label>Clinic invitation code<input className="field" required pattern={inviteInputPattern} value={manualCode} onChange={event => setManualCode(event.target.value.trim())} /></label>
            <button className="btn btn-pen mt-3">Continue with invitation</button>
          </form>
          <button type="button" className="btn mt-3" onClick={() => { void signOutPatient(login); }}>Sign out</button>
        </section>}
    </main>
  </>;

  const selector = clinics.length > 1 ? <label className="mb-4 block">My clinics
    <select className="field" value={active.id} onChange={event => choose(event.target.value)}>
      {clinics.map(clinic => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
    </select>
  </label> : null;
  return <PatientClinicScope key={active.id} login={login} clinicId={active.id}
    selector={<>{selector}<RequestStatus requests={requests} refresh={reload}/></>} refresh={reload} renderClinic={renderClinic} />;
}

function RequestStatus({requests,refresh}:{requests:JoinRequest[];refresh:()=>Promise<void>}){
  if(!requests.length) return null;
  return <section className="my-3 rounded-xl border border-line bg-white p-3" aria-label="Clinic join requests">
    <ul className="m-0 list-none p-0">{requests.map(request=><li key={request.id}><strong>{request.name}</strong> · {request.status==='pending'?'Waiting for clinic doctor approval':'Request declined. Contact the clinic for help.'}</li>)}</ul>
    {requests.some(request=>request.status==='pending')&&<button type="button" className="btn mt-2" onClick={()=>void refresh()}>Refresh requests</button>}
  </section>;
}

function PatientClinicScope({ login, clinicId, selector, refresh, renderClinic }: {
  login: string; clinicId: string; selector: ReactNode; refresh: () => Promise<void>; renderClinic: ClinicView;
}) {
  const scope = useLoad(() => call<{token:string}>('POST', '/api/accounts/patient/clinics/'+clinicId+'/open', login, {}), [login, clinicId]);
  useEffect(() => {
    if (scope.error?.status === 401 || scope.error?.status === 404) void refresh();
  }, [scope.error, refresh]);
  if (scope.data) return renderClinic(scope.data.token, selector, refresh);
  return <main className="mx-auto max-w-[560px] px-4 py-6">
    {selector}
    {scope.error ? <ErrorNote error={scope.error} onRetry={() => void scope.reload()}/> : <p role="status">Opening your clinic…</p>}
  </main>;
}

function ConnectClinic({ login, invite, username, onRequested, onCancel }: {
  login: string; invite: string; username: string; onRequested: ()=>Promise<void>; onCancel:()=>void;
}) {
  const [phone, setPhone] = useState(indiaDialCode);
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const action = useAction();
  const details = useLoad(() => call<{clinicName:string;inviteOtpAvailable:boolean}>('POST','/api/accounts/patient/invite/details',login,{invite}),[login,invite]);
  return <section className="sheet mt-5 p-5">
    <h1>Request clinic access</h1>
    {details.data&&<h2>{details.data.clinicName}</h2>}
    {details.error&&<ErrorNote error={details.error}/>}
    <p>Signed in as <strong>{username}</strong>. <button type="button" className="btn btn-plain" disabled={action.busy} onClick={()=>void signOutPatient(login,'/login?role=patient#invite='+invite)}>Use another account</button></p>
    <p>Use the mobile number registered with your clinic. A clinic doctor will review your request before you can view your care record.</p>
    <form onSubmit={event => {
      event.preventDefault();
      void action.run(async () => {
        await call('POST','/api/accounts/patient/clinics/connect',login,{invite,...(codeSent?{code}:{phone})});
        await onRequested();
      });
    }}>
      {codeSent
        ? <label>SMS verification code<input className="field" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{4,10}" value={code} onChange={event => setCode(event.target.value)} /></label>
        : <PatientPhoneField label="Registered mobile number" value={phone} onChange={setPhone} />}
      {action.error&&<ErrorNote error={action.error}/>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn btn-pen" disabled={action.busy||!details.data}>Send join request</button>
        {details.data?.inviteOtpAvailable&&<button className="btn" type="button" disabled={action.busy} onClick={() => void action.run(async () => {
          await call('POST','/api/accounts/patient/invite/otp',login,{invite});
          setCode('');
          setCodeSent(true);
        })}>{codeSent?'Resend SMS code':'Use an SMS code'}</button>}
        {codeSent&&<button type="button" className="btn" disabled={action.busy} onClick={()=>{setCodeSent(false);action.clear();}}>Enter mobile number instead</button>}
        <button className="btn" type="button" disabled={action.busy} onClick={onCancel}>Cancel</button>
      </div>
      {codeSent&&<p role="status">Code sent to your clinic’s registered number.</p>}
    </form>
  </section>;
}

export async function signOutPatient(token:string, next='/login') {
  try { await call('POST','/api/accounts/logout',token,{}); }
  catch { /* The user can still end the local session. */ }
  clearPatientLogin();
  go(next,true);
}
