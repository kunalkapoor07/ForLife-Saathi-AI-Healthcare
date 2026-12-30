import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { LANG_NAME, UI_LANGS, ui } from '../../../shared/i18n.ts';
import type { Lang } from '../../../shared/types.ts';
import { indiaDialCode } from '../../../shared/patientPhone.ts';
import { inviteInputPattern, normalizePatientInvite } from '../../../shared/patientInvite.ts';
import { PatientPhoneField } from '../clinic/PatientPhoneField.tsx';
import { clearPatientLogin, patientInviteFromUrl, PATIENT_CLINIC_KEY } from '../lib/account.ts';
import { call, type ApiFailure } from '../lib/http.ts';
import { go, Link } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote, PrototypeLabel, Wordmark } from '../ui/common.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { NoTopLine, PatientError } from './parts.tsx';

type Clinic = { id: string; name: string };
type JoinRequest = { id: string; name: string; status: 'pending' | 'approved' | 'declined' };
type Directory = { clinics: Clinic[]; requests: JoinRequest[]; username: string; phone: string };
type Selector = (lang: AccountLang) => ReactNode;
type ClinicView = (scope: string, selector: Selector, refresh: () => Promise<void>) => ReactNode;
type InviteDetails = { clinicId: string; clinicName: string; status: 'new' | 'pending' | 'approved' | 'used' | 'expired'; phoneRequired: boolean; inviteOtpAvailable: boolean };

export type AccountLang = Lang;
/** Before a clinic opens there is no patient record to read a language from, so this device remembers the last one. */
const LANG_KEY = 'saathi.lang.account';
export function accountLang(): AccountLang {
  try { const l = localStorage.getItem(LANG_KEY); return l === 'hi' || l === 'kn' ? l : 'en'; } catch { return 'en'; }
}
export function rememberAccountLang(lang: AccountLang) {
  try { localStorage.setItem(LANG_KEY, lang); } catch { /* still works for this visit */ }
}

const WORDS = {
  en: {
    clinics: 'My clinics', requests: 'Clinic join requests', refresh: 'Refresh requests', language: 'Language',
    pending: 'Waiting for clinic doctor approval', approved: 'Approved. You can open your record at this clinic.', declined: 'Request declined. Contact the clinic for help.',
    signInTitle: 'Sign in to Saathi', ended: 'Your patient session has ended.', signIn: 'Sign in', signOut: 'Sign out',
    loadingClinics: 'Loading your clinics…', opening: 'Opening your clinic…', intro: 'Use an invitation from your clinic to request access to your care record.',
    code: 'Clinic invitation code', useCode: 'Continue with invitation', title: 'Request clinic access', signedInAs: 'Signed in as', other: 'Use another account',
    withPhone: 'Use the mobile number registered with your clinic. A clinic doctor will review your request before you can view your care record.',
    noPhone: 'Your clinic already has your details, so there is nothing more to fill in. A clinic doctor will review your request before you can view your care record.',
    phone: 'Registered mobile number', sms: 'SMS verification code', send: 'Send join request', useSms: 'Use an SMS code', resend: 'Resend SMS code', noSms: 'Continue without an SMS code',
    smsSent: 'Code sent to your clinic’s registered number.', cancel: 'Cancel', open: 'Open my clinic', done: 'Continue',
    already: 'You are already connected to this clinic.', used: 'This invitation has already been used or replaced. Ask your clinic for a new link.', expired: 'This invitation has expired. Ask your clinic for a new link.',
  },
  hi: {
    clinics: 'मेरे क्लिनिक', requests: 'क्लिनिक से जुड़ने के अनुरोध', refresh: 'अनुरोध फिर से देखें', language: 'भाषा',
    pending: 'क्लिनिक के डॉक्टर की मंज़ूरी का इंतज़ार है', approved: 'मंज़ूर हो गया। आप इस क्लिनिक में अपना रिकॉर्ड खोल सकते हैं।', declined: 'अनुरोध स्वीकार नहीं हुआ। मदद के लिए क्लिनिक से संपर्क करें।',
    signInTitle: 'साथी में साइन इन करें', ended: 'आपका सत्र समाप्त हो गया है।', signIn: 'साइन इन', signOut: 'साइन आउट',
    loadingClinics: 'आपके क्लिनिक लोड हो रहे हैं…', opening: 'आपका क्लिनिक खुल रहा है…', intro: 'अपना देखभाल रिकॉर्ड देखने का अनुरोध करने के लिए क्लिनिक से मिला निमंत्रण इस्तेमाल करें।',
    code: 'क्लिनिक का निमंत्रण कोड', useCode: 'निमंत्रण के साथ आगे बढ़ें', title: 'क्लिनिक से जुड़ने का अनुरोध', signedInAs: 'साइन इन खाता', other: 'दूसरा खाता इस्तेमाल करें',
    withPhone: 'वही मोबाइल नंबर डालें जो क्लिनिक में दर्ज है। आपका रिकॉर्ड दिखने से पहले क्लिनिक के डॉक्टर आपका अनुरोध देखेंगे।',
    noPhone: 'क्लिनिक के पास आपकी जानकारी पहले से है, इसलिए और कुछ भरना नहीं है। आपका रिकॉर्ड दिखने से पहले क्लिनिक के डॉक्टर आपका अनुरोध देखेंगे।',
    phone: 'दर्ज मोबाइल नंबर', sms: 'SMS सत्यापन कोड', send: 'जुड़ने का अनुरोध भेजें', useSms: 'SMS कोड इस्तेमाल करें', resend: 'SMS कोड फिर भेजें', noSms: 'SMS कोड के बिना आगे बढ़ें',
    smsSent: 'क्लिनिक में दर्ज आपके नंबर पर कोड भेजा गया है।', cancel: 'रद्द करें', open: 'मेरा क्लिनिक खोलें', done: 'आगे बढ़ें',
    already: 'आप इस क्लिनिक से पहले से जुड़े हैं।', used: 'यह निमंत्रण इस्तेमाल हो चुका है या बदल दिया गया है। क्लिनिक से नया लिंक माँगें।', expired: 'इस निमंत्रण की अवधि समाप्त हो गई है। क्लिनिक से नया लिंक माँगें।',
  },
  kn: {
    clinics: 'ನನ್ನ ಕ್ಲಿನಿಕ್‌ಗಳು', requests: 'ಕ್ಲಿನಿಕ್ ಸೇರುವ ವಿನಂತಿಗಳು', refresh: 'ವಿನಂತಿಗಳನ್ನು ಮತ್ತೆ ನೋಡಿ', language: 'ಭಾಷೆ',
    pending: 'ಕ್ಲಿನಿಕ್ ವೈದ್ಯರ ಅನುಮೋದನೆಗಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ', approved: 'ಅನುಮೋದಿಸಲಾಗಿದೆ. ಈ ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ನಿಮ್ಮ ದಾಖಲೆಯನ್ನು ತೆರೆಯಬಹುದು.', declined: 'ವಿನಂತಿಯನ್ನು ನಿರಾಕರಿಸಲಾಗಿದೆ. ಸಹಾಯಕ್ಕಾಗಿ ಕ್ಲಿನಿಕ್ ಅನ್ನು ಸಂಪರ್ಕಿಸಿ.',
    signInTitle: 'ಸಾಥಿಗೆ ಸೈನ್ ಇನ್ ಮಾಡಿ', ended: 'ನಿಮ್ಮ ಅವಧಿ ಮುಗಿದಿದೆ.', signIn: 'ಸೈನ್ ಇನ್', signOut: 'ಸೈನ್ ಔಟ್',
    loadingClinics: 'ನಿಮ್ಮ ಕ್ಲಿನಿಕ್‌ಗಳನ್ನು ಲೋಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ…', opening: 'ನಿಮ್ಮ ಕ್ಲಿನಿಕ್ ತೆರೆಯುತ್ತಿದೆ…', intro: 'ನಿಮ್ಮ ಆರೈಕೆ ದಾಖಲೆ ನೋಡಲು ವಿನಂತಿಸಲು ಕ್ಲಿನಿಕ್ ನೀಡಿದ ಆಹ್ವಾನವನ್ನು ಬಳಸಿ.',
    code: 'ಕ್ಲಿನಿಕ್ ಆಹ್ವಾನ ಕೋಡ್', useCode: 'ಆಹ್ವಾನದೊಂದಿಗೆ ಮುಂದುವರಿಯಿರಿ', title: 'ಕ್ಲಿನಿಕ್ ಸೇರಲು ವಿನಂತಿ', signedInAs: 'ಸೈನ್ ಇನ್ ಆದ ಖಾತೆ', other: 'ಬೇರೆ ಖಾತೆ ಬಳಸಿ',
    withPhone: 'ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ನೋಂದಾಯಿಸಿದ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ಬಳಸಿ. ನಿಮ್ಮ ದಾಖಲೆ ಕಾಣುವ ಮೊದಲು ಕ್ಲಿನಿಕ್ ವೈದ್ಯರು ನಿಮ್ಮ ವಿನಂತಿಯನ್ನು ಪರಿಶೀಲಿಸುತ್ತಾರೆ.',
    noPhone: 'ಕ್ಲಿನಿಕ್ ಬಳಿ ನಿಮ್ಮ ವಿವರಗಳು ಈಗಾಗಲೇ ಇವೆ, ಆದ್ದರಿಂದ ಬೇರೇನೂ ತುಂಬಬೇಕಿಲ್ಲ. ನಿಮ್ಮ ದಾಖಲೆ ಕಾಣುವ ಮೊದಲು ಕ್ಲಿನಿಕ್ ವೈದ್ಯರು ನಿಮ್ಮ ವಿನಂತಿಯನ್ನು ಪರಿಶೀಲಿಸುತ್ತಾರೆ.',
    phone: 'ನೋಂದಾಯಿತ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ', sms: 'SMS ಪರಿಶೀಲನಾ ಕೋಡ್', send: 'ಸೇರುವ ವಿನಂತಿ ಕಳುಹಿಸಿ', useSms: 'SMS ಕೋಡ್ ಬಳಸಿ', resend: 'SMS ಕೋಡ್ ಮತ್ತೆ ಕಳುಹಿಸಿ', noSms: 'SMS ಕೋಡ್ ಇಲ್ಲದೆ ಮುಂದುವರಿಯಿರಿ',
    smsSent: 'ಕ್ಲಿನಿಕ್‌ನಲ್ಲಿ ನೋಂದಾಯಿಸಿದ ನಿಮ್ಮ ಸಂಖ್ಯೆಗೆ ಕೋಡ್ ಕಳುಹಿಸಲಾಗಿದೆ.', cancel: 'ರದ್ದುಮಾಡಿ', open: 'ನನ್ನ ಕ್ಲಿನಿಕ್ ತೆರೆಯಿರಿ', done: 'ಮುಂದುವರಿಯಿರಿ',
    already: 'ನೀವು ಈಗಾಗಲೇ ಈ ಕ್ಲಿನಿಕ್‌ಗೆ ಸಂಪರ್ಕಗೊಂಡಿದ್ದೀರಿ.', used: 'ಈ ಆಹ್ವಾನವನ್ನು ಈಗಾಗಲೇ ಬಳಸಲಾಗಿದೆ ಅಥವಾ ಬದಲಾಯಿಸಲಾಗಿದೆ. ಕ್ಲಿನಿಕ್‌ನಿಂದ ಹೊಸ ಲಿಂಕ್ ಕೇಳಿ.', expired: 'ಈ ಆಹ್ವಾನದ ಅವಧಿ ಮುಗಿದಿದೆ. ಕ್ಲಿನಿಕ್‌ನಿಂದ ಹೊಸ ಲಿಂಕ್ ಕೇಳಿ.',
  },
};

export function PatientAccount({ login, renderClinic }: { login: string; renderClinic: ClinicView }) {
  const directory = useLoad(() => call<Directory>('GET', '/api/accounts/patient/clinics', login), [login]);
  const [selected, setSelected] = useState(() => sessionStorage.getItem(PATIENT_CLINIC_KEY));
  const [invite, setInvite] = useState(patientInviteFromUrl);
  const [manualCode, setManualCode] = useState('');
  const [lang, setLang] = useState(accountLang);
  const w = WORDS[lang];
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
    <PrototypeLabel lang={lang} />
    <main lang={lang} className="mx-auto max-w-[560px] px-4 py-6">
      <Wordmark />
      <div role="group" aria-label={w.language} className="segmented mt-3 flex-wrap">
        {UI_LANGS.map(l => <button key={l} type="button" lang={l} aria-pressed={l === lang} className="min-h-12"
          onClick={() => { rememberAccountLang(l); setLang(l); }}>{LANG_NAME[l]}</button>)}
      </div>
      {expired ? <section className="sheet mt-5 p-5">
        <h1 className="mt-0 text-[1.5rem]">{w.signInTitle}</h1><p>{w.ended}</p>
        <Link className="btn btn-pen" to={signIn} onClick={clearPatientLogin}>{w.signIn}</Link>
      </section> : directory.error ? <LoadError error={directory.error} lang={lang} onRetry={() => void reload()} /> : !directory.data
        ? <div className="mt-5"><Loading label={w.loadingClinics} rows={2} /></div>
        : invite ? <ConnectClinic key={invite} lang={lang} login={login} invite={invite} username={directory.data.username} accountPhone={directory.data.phone}
          onRequested={async () => { await reload(); setInvite(null); go('/p',true); }}
          onOpen={async clinicId => { await reload(); choose(clinicId); }}
          onCancel={() => { setInvite(null); go('/p', true); }} />
        : <section className="sheet mt-5 p-5">
          <h1 className="mt-0 text-[1.5rem]">{w.clinics}</h1>
          <p>{w.intro}</p>
          <RequestStatus lang={lang} requests={requests} refresh={reload}/>
          <form onSubmit={event => {
            event.preventDefault();
            const code = normalizePatientInvite(manualCode);
            if(!code) return;
            setInvite(code);
            go('/p#invite=' + code, true);
          }}>
            <label>{w.code}<input className="field" required pattern={inviteInputPattern} value={manualCode} onChange={event => setManualCode(event.target.value.trim())} /></label>
            <button className="btn btn-pen mt-3">{w.useCode}</button>
          </form>
          <button type="button" className="btn mt-3" onClick={() => { void signOutPatient(login); }}>{w.signOut}</button>
        </section>}
    </main>
  </>;

  const selector: Selector = shown => <>{clinics.length > 1 ? <label className="mb-4 block">{WORDS[shown].clinics}
    <select className="field" value={active.id} onChange={event => choose(event.target.value)}>
      {clinics.map(clinic => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
    </select>
  </label> : null}<RequestStatus lang={shown} requests={clinics.length > 1 ? requests : requests.filter(request => request.status !== 'approved')} refresh={reload}/></>;
  return <PatientClinicScope key={active.id} login={login} clinicId={active.id}
    selector={selector} refresh={reload} renderClinic={renderClinic} />;
}

function LoadError({ error, lang, onRetry }: { error: ApiFailure; lang: AccountLang; onRetry: () => void }) {
  return <div className="mt-5" lang={lang}><NoTopLine value><PatientError error={error} t={(key, vars) => ui(lang, key, vars)} onRetry={onRetry} /></NoTopLine></div>;
}

function RequestStatus({lang,requests,refresh}:{lang:AccountLang;requests:JoinRequest[];refresh:()=>Promise<void>}){
  const w=WORDS[lang];
  if(!requests.length) return null;
  return <section className="sheet my-3 p-3" aria-label={w.requests}>
    <ul className="m-0 list-none p-0">{requests.map(request=><li key={request.id}><strong>{request.name}</strong> · {w[request.status]}</li>)}</ul>
    {requests.some(request=>request.status==='pending')&&<button type="button" className="btn mt-2" onClick={()=>void refresh()}>{w.refresh}</button>}
  </section>;
}

function PatientClinicScope({ login, clinicId, selector, refresh, renderClinic }: {
  login: string; clinicId: string; selector: Selector; refresh: () => Promise<void>; renderClinic: ClinicView;
}) {
  const scope = useLoad(() => call<{token:string}>('POST', '/api/accounts/patient/clinics/'+clinicId+'/open', login, {}), [login, clinicId]);
  useEffect(() => {
    if (scope.error?.status === 401 || scope.error?.status === 404) void refresh();
  }, [scope.error, refresh]);
  // A clinic scope can end while the login lives on. Open a new one once; if that fails too, stop and let the page say so.
  const reopenedAt = useRef(0);
  const { reload: reopen } = scope;
  const recover = useCallback(async () => {
    await refresh();
    if (Date.now() - reopenedAt.current < 30_000) return;
    reopenedAt.current = Date.now();
    await reopen();
  }, [refresh, reopen]);
  if (scope.data) return renderClinic(scope.data.token, selector, recover);
  return <main className="mx-auto max-w-[560px] px-4 py-6">
    {selector(accountLang())}
    {scope.error ? <LoadError error={scope.error} lang={accountLang()} onRetry={() => void scope.reload()} /> : <Loading label={WORDS[accountLang()].opening} shape="task" />}
  </main>;
}

function ConnectClinic({ lang, login, invite, username, accountPhone, onRequested, onOpen, onCancel }: {
  lang: AccountLang; login: string; invite: string; username: string; accountPhone: string; onRequested: ()=>Promise<void>; onOpen:(clinicId:string)=>Promise<void>; onCancel:()=>void;
}) {
  const w = WORDS[lang];
  const [phone, setPhone] = useState(accountPhone || indiaDialCode);
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const action = useAction();
  const details = useLoad(() => call<InviteDetails>('POST','/api/accounts/patient/invite/details',login,{invite}),[login,invite]);
  const info = details.data;
  return <section className="sheet mt-5 p-5">
    <h1 className="mt-0 text-[1.5rem]">{w.title}</h1>
    {info&&<h2>{info.clinicName}</h2>}
    {details.error&&<><ErrorNote error={details.error} onRetry={()=>void details.reload()}/><button className="btn" type="button" onClick={onCancel}>{w.cancel}</button></>}
    <p>{w.signedInAs} <strong>{username}</strong>. <button type="button" className="btn btn-plain" disabled={action.busy} onClick={()=>void signOutPatient(login,'/login?role=patient#invite='+invite)}>{w.other}</button></p>
    {info&&info.status!=='new'&&<>
      <p role="status" className="font-semibold">{{approved:w.already,pending:w.pending,used:w.used,expired:w.expired}[info.status]}</p>
      <button className="btn btn-pen" type="button" disabled={action.busy} onClick={()=>{
        if(info.status==='approved') void action.run(()=>onOpen(info.clinicId)); else if(info.status==='pending') void action.run(onRequested); else onCancel();
      }}>{info.status==='approved'?w.open:w.done}</button>
    </>}
    {info?.status==='new'&&<><p>{info.phoneRequired?w.withPhone:w.noPhone}</p>
    <form onSubmit={event => {
      event.preventDefault();
      void action.run(async () => {
        await call('POST','/api/accounts/patient/clinics/connect',login,{invite,...(codeSent?{code}:info.phoneRequired?{phone}:{})});
        await onRequested();
      });
    }}>
      {codeSent
        ? <label>{w.sms}<input className="field" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{4,10}" value={code} onChange={event => setCode(event.target.value)} /></label>
        : info.phoneRequired&&<PatientPhoneField label={w.phone} value={phone} onChange={setPhone} />}
      {action.error&&<ErrorNote error={action.error}/>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn btn-pen" disabled={action.busy}>{w.send}</button>
        {info.inviteOtpAvailable&&<button className="btn" type="button" disabled={action.busy} onClick={() => void action.run(async () => {
          await call('POST','/api/accounts/patient/invite/otp',login,{invite});
          setCode('');
          setCodeSent(true);
        })}>{codeSent?w.resend:w.useSms}</button>}
        {codeSent&&<button type="button" className="btn" disabled={action.busy} onClick={()=>{setCodeSent(false);action.clear();}}>{w.noSms}</button>}
        <button className="btn" type="button" disabled={action.busy} onClick={onCancel}>{w.cancel}</button>
      </div>
      {codeSent&&<p role="status">{w.smsSent}</p>}
    </form></>}
  </section>;
}

export async function signOutPatient(token:string, next='/login') {
  try { await call('POST','/api/accounts/logout',token,{}); }
  catch { /* The user can still end the local session. */ }
  clearPatientLogin();
  go(next,true);
}
