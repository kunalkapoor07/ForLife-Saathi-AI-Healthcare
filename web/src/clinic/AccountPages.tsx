import { useEffect, useRef, useState, type ReactNode } from 'react';
import { staffSignedIn } from '../lib/session.ts';
import { LANG_NAME, UI_LANGS } from '../../../shared/i18n.ts';
import { usernamePattern } from '../../../shared/signup.ts';
import { clinicInvitePattern, inviteInputPattern, normalizePatientInvite } from '../../../shared/patientInvite.ts';
import type { Lang } from '../../../shared/types.ts';
import { indiaDialCode } from '../../../shared/patientPhone.ts';
import { call } from '../lib/http.ts';
import { PatientPhoneField } from './PatientPhoneField.tsx';
import { Link,usePath,go } from '../lib/router.tsx';
import { finishLogin, nextClinicPage, patientInviteFromUrl, patientInvitePath, patientLoginToken, type LoginResult } from '../lib/account.ts';
import { useAction } from '../lib/useLoad.ts';
import { accountLang, rememberAccountLang } from '../patient/PatientAccount.tsx';
import { ErrorNote,PrototypeLabel,Wordmark } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { ACCOUNT_WORDS } from './accountWords.ts';
import { PasswordField, passwordMeetsRules } from './PasswordField.tsx';
import { RecoveryCode } from './RecoveryCode.tsx';

/** A username typed on one account page is still there on the next one, for example after "that username is taken". */
let typedUsername='';
/** Sign-up opens in English, whatever was used on this device before, unless a language was picked during this visit. */
let pickedLang:Lang|null=null;

/** Headings that split the long sign-up form. The Hindi and Kannada still need a check by a native speaker. */
const GROUPS:Record<Lang,{you:string;clinic:string;signIn:string}>={
 en:{you:'About you',clinic:'Your clinic',signIn:'Sign-in details'},
 hi:{you:'आपके बारे में',clinic:'आपका क्लिनिक',signIn:'साइन इन की जानकारी'},
 kn:{you:'ನಿಮ್ಮ ಬಗ್ಗೆ',clinic:'ನಿಮ್ಮ ಕ್ಲಿನಿಕ್',signIn:'ಸೈನ್ ಇನ್ ವಿವರಗಳು'},
};
function Group({title,children}:{title:string|null;children:ReactNode}){
 if(!title) return <div className="mt-5 grid gap-4">{children}</div>;
 return <fieldset className="m-0 mt-6 min-w-0 border-0 border-t border-hair p-0 pt-5"><legend className="float-left mb-3 w-full p-0 text-xl font-semibold">{title}</legend><div className="clear-both grid gap-4">{children}</div></fieldset>;
}

export type ClinicInput={name:string;phone:string;email:string;address:string;hours:string;registrationNumber:string};
export const emptyClinic:ClinicInput={name:'',phone:'',email:'',address:'',hours:'',registrationNumber:''};
export function ClinicFields({value,onChange}:{value:ClinicInput;onChange:(v:ClinicInput)=>void}){
 return <div className="grid gap-3 sm:grid-cols-2">
   <label>Clinic name<input className="field" required maxLength={120} value={value.name} onChange={e=>onChange({...value,name:e.target.value})}/></label>
   <label>Clinic phone number<input className="field" type="tel" required placeholder="+91 …" value={value.phone} onChange={e=>onChange({...value,phone:e.target.value})}/></label>
   <label>Clinic email (optional)<input className="field" type="email" value={value.email} onChange={e=>onChange({...value,email:e.target.value})}/></label>
   <details className="sm:col-span-2"><summary className="font-semibold text-pen py-2">Additional clinic details (optional)</summary><div className="grid gap-3 sm:grid-cols-2 mt-2">
   <label>Registration number<input className="field" maxLength={100} value={value.registrationNumber} onChange={e=>onChange({...value,registrationNumber:e.target.value})}/></label>
   <label>Address<input className="field" maxLength={300} value={value.address} onChange={e=>onChange({...value,address:e.target.value})}/></label>
   <label>Operating hours<input className="field" maxLength={120} value={value.hours} onChange={e=>onChange({...value,hours:e.target.value})}/></label></div></details>
 </div>;
}
export function AccountPages(){
 const path=usePath(), signup=path==='/signup';
 const [lang,setLang]=useState<Lang>(()=>pickedLang??(signup?'en':accountLang())), w=ACCOUNT_WORDS[lang];
 const recover=path==='/recover';
 useEffect(()=>{document.title=(signup?w.createTitle:recover?w.recoverTitle:w.signIn)+' | ForLife Saathi (prototype)';},[signup,recover,w]);
 // Screen readers choose the voice from the page itself. It goes back to English when someone leaves.
 useEffect(()=>{const root=document.documentElement,before=root.lang;root.lang=lang;return()=>{root.lang=before;};},[lang]);
 const query=new URLSearchParams(location.search);
 const initial=query.get('role');
 const [kind,setKind]=useState<'clinic'|'patient'>(initial==='patient'?'patient':'clinic');
 const sessionEnded=path==='/login'&&query.get('ended')==='1';
 // Both sign in with the same form. The choice only leaves out what does not concern the person.
 const [who,setWho]=useState<'patient'|'staff'>(sessionEnded?'staff':'patient');
 const staffSignIn=!signup&&!recover&&who==='staff';
 const [staffInvite,setStaffInvite]=useState(query.get('invite')==='1');
 const joiningStaff=signup&&kind==='clinic'&&staffInvite;
 const linkInvite=initial==='patient'?patientInviteFromUrl():null;
 const [patientCode,setPatientCode]=useState(linkInvite??'');
 const [invited,setInvited]=useState(!!linkInvite);
 const [remember,setRemember]=useState(false);
 const patientInvite=normalizePatientInvite(patientCode);
 const inviteSuffix=patientInvite?'?role=patient#invite='+patientInvite:'';
 useEffect(()=>{
   if(!recover&&linkInvite&&patientLoginToken()) go(patientInvitePath(linkInvite),true);
 },[linkInvite,recover]);
 // Opened from the home screen icon: people who are still signed in go straight to their own pages.
 useEffect(()=>{
   if(new URLSearchParams(location.search).get('app')!=='1') return;
   if(patientLoginToken()) go('/p',true); else if(staffSignedIn()) go('/clinic',true);
 },[]);
 const [username,setUsernameState]=useState(typedUsername),[password,setPassword]=useState(''),[confirm,setConfirm]=useState('');
 const [name,setName]=useState(''),[phone,setPhone]=useState(indiaDialCode),[email,setEmail]=useState('');
 const [clinicName,setClinicName]=useState(''),[clinicPhone,setClinicPhone]=useState('');
 const [invite,setInvite]=useState(''),[permission,setPermission]=useState(false);
 const [recovery,setRecovery]=useState(''),[result,setResult]=useState<LoginResult|null>(null),[newCode,setNewCode]=useState('');
 const [show,setShow]=useState(false),[localError,setLocalError]=useState('');
 const [submitted,setSubmitted]=useState(false);
 const setUsername=(value:string)=>{typedUsername=value;setUsernameState(value);};
 const usernameBox=useRef<HTMLInputElement>(null);
 // Read once: signing in below must not flash this note before the page changes.
 const [here]=useState<'clinic'|'patient'|null>(()=>recover||linkInvite?null:staffSignedIn()?'clinic':patientLoginToken()?'patient':null);
 const action=useAction();
 // A private link belongs to one patient record, so the clinic already holds that person's name and number.
 const askDetails=signup&&!(linkInvite&&!clinicInvitePattern.test(linkInvite));
 const validUsername=usernamePattern.test(username.trim().toLowerCase());
 const validPassword=passwordMeetsRules(password);
 const usernameTaken=signup&&!joiningStaff&&action.error?.status===409;
 const usernameError=signup&&(submitted&&!validUsername?w.usernameHint:usernameTaken?w.errors[409]??action.error!.message:'');
 const passwordError=(signup||recover)&&submitted&&!validPassword;
 const submit=()=>void action.run(async()=>{
   setLocalError('');
   if(signup||recover){
     setSubmitted(true);
     if(signup&&!validUsername){usernameBox.current?.focus();return;}
     if(!validPassword) return;
   }
   if(recover&&password!==confirm){setLocalError(w.mismatch);return;}
   if(recover){const r=await call<{recoveryCode:string}>('POST','/api/accounts/recover',undefined,{username,recoveryCode:recovery,password});setNewCode(r.recoveryCode);return;}
   if(signup){
     const identity={username,password,name,phone,email,contactPermission:permission};
     const r=joiningStaff
       ? await call<LoginResult>('POST','/api/accounts/register-invite',undefined,{identity,invite:invite.trim(),audience:'clinic'})
       : await call<LoginResult>('POST','/api/accounts/'+(kind==='patient'?'register-patient':'register-clinic'),undefined,kind==='patient'
           ?{username,password,remember,...(askDetails?{profile:{name,phone,email,contactPermission:permission}}:{})}
           :{identity,clinic:{...emptyClinic,name:clinicName,phone:clinicPhone}});
     rememberAccountLang(lang);
     setResult(r);setNewCode(r.recoveryCode!);
   }else await finishLogin(await call<LoginResult>('POST','/api/accounts/login',undefined,{username,password,remember,...(patientInvite?{audience:'patient'}:{})}),patientInvite,remember,nextClinicPage());
   // The next person at a shared computer should not see who signed in last.
   typedUsername='';
 });
 // A new password was just set, so sign in with it instead of asking for it again. If that fails, the sign-in page takes over.
 const afterRecovery=async()=>{
   try{
     await finishLogin(await call<LoginResult>('POST','/api/accounts/login',undefined,{username,password,...(patientInvite?{audience:'patient'}:{})}),patientInvite);
     typedUsername='';
   }catch{go('/login'+inviteSuffix);}
 };

 // The server answers in English. The other languages get their own line for the answers people meet here.
 const failure=action.error&&!usernameTaken?action.error:null;
 const rememberChoice=(!signup||kind==='patient')&&!recover&&!staffSignIn&&<label className="flex min-h-11 items-start gap-3"><input className="mt-1 size-5 flex-none accent-pen" type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/><span>{w.remember}<span className="block text-sm text-soft">{w.rememberHelp}</span></span></label>;
 return <div className="min-h-window bg-canvas" lang={lang}><div className="no-print"><PrototypeLabel lang={lang}/></div><main className="mx-auto max-w-[560px] px-5 py-6 md:py-10"><div className="no-print flex flex-wrap items-center justify-between gap-3"><Wordmark/><Link to="/" className="inline-flex min-h-11 items-center">{w.home}</Link></div>
 <div role="group" aria-label={w.language} className="no-print segmented mt-3">{UI_LANGS.map(l=><button key={l} type="button" lang={l} aria-pressed={l===lang} className="min-h-11" onClick={()=>{pickedLang=l;rememberAccountLang(l);setLang(l);}}>{LANG_NAME[l]}</button>)}</div>
 <section className="mt-4 rounded-xl border border-line bg-white p-5 sm:p-8">
 <h1 className="mt-0 mb-4 text-3xl">{signup?(linkInvite?w.createPatientTitle:w.createTitle):recover?w.recoverTitle:linkInvite?w.requestTitle:w.welcome}</h1>
 {newCode?<><h2>{w.saveTitle}</h2><p>{w.saveIntro}</p><p className="hidden print:block">{w.username}: <strong>{username.trim().toLowerCase()}</strong></p>
 <RecoveryCode lang={lang} code={newCode} print/>
 {failure&&<ErrorNote error={failure}/>}
 <button className="no-print btn btn-pen mt-5 min-h-12" disabled={action.busy} onClick={()=>void action.run(()=>result?finishLogin(result,patientInvite,remember&&result.role==='patient').then(()=>{typedUsername='';}):afterRecovery())}>{w.saved}</button></>:
 <form onSubmit={e=>{e.preventDefault();submit();}}>
 {sessionEnded&&<p role="status" className="mt-0 rounded-lg bg-wash px-4 py-3">{w.ended}</p>}
 {here&&!sessionEnded&&<div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-wash px-4 py-3"><span>{w.signedIn}</span><Link className="btn min-h-11" to={here==='clinic'?'/clinic':'/p'}>{here==='clinic'?w.openClinic:w.openPatient}</Link></div>}
 {patientInvite&&signup&&kind==='patient'&&<p>{w.haveAccount} <Link to={'/login'+inviteSuffix}>{w.requestTitle}</Link>.</p>}
 {signup&&!linkInvite&&<div role="group" aria-label={w.accountType} className="grid grid-cols-2 gap-2 mb-2">{(['clinic','patient'] as const).map(k=><button key={k} type="button" className={`btn min-h-12 ${kind===k?'btn-pen':'btn-plain border border-line'}`} aria-pressed={kind===k} onClick={()=>{setKind(k);setStaffInvite(false);if(k==='clinic'){setPatientCode('');setInvited(false);}}}><Icon name={k==='clinic'?'clinic':'people'}/>{w[k]}</button>)}</div>}
 {signup&&!joiningStaff&&<p className="mt-0 mb-2 text-soft">{kind==='clinic'?w.clinicStart:w.patientStart}</p>}
 {signup&&kind==='clinic'&&(joiningStaff?<button type="button" className="btn btn-plain min-h-11 px-0" onClick={()=>setStaffInvite(false)}>{w.newClinic}</button>
   :<p className="mt-0 mb-2 flex flex-wrap items-center gap-x-2">{w.staffCode} <button type="button" className="btn btn-plain min-h-11 px-0" onClick={()=>setStaffInvite(true)}>{w.join}</button></p>)}
 {askDetails&&<Group title={GROUPS[lang].you}>
 <label>{w.fullName}<input className="field min-h-12" required maxLength={120} autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label>
 <PatientPhoneField label={w.mobile} hint={w.mobileHint} className="field min-h-12" value={phone} onChange={setPhone}/>
 <label>{w.email}<input className="field min-h-12" type="email" maxLength={254} autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
 </Group>}
 {signup&&kind==='clinic'&&<Group title={GROUPS[lang].clinic}>{joiningStaff
  ?<label>{w.invite}<input className="field min-h-12" required autoComplete="off" value={invite} onChange={e=>setInvite(e.target.value)}/><span className="text-sm text-soft">{w.inviteHelp}</span></label>
  :<><label>{w.clinicName}<input className="field min-h-12" required maxLength={120} autoComplete="organization" value={clinicName} onChange={e=>setClinicName(e.target.value)}/></label>
  <PatientPhoneField label={w.clinicPhone} hint={w.clinicPhoneHint} className="field min-h-12" required={false} value={clinicPhone} onChange={setClinicPhone}/></>}
 </Group>}
 {!signup&&!recover&&<>
 {!linkInvite&&<div role="group" aria-label={w.whoAreYou} className="grid gap-3 sm:grid-cols-2">{(['patient','staff'] as const).map(k=><button key={k} type="button" className={`btn min-h-16 justify-start px-4 text-left text-[1.1rem] ${who===k?'btn-pen':''}`} aria-pressed={who===k} onClick={()=>{setWho(k);if(k==='staff'){setRemember(false);setInvited(false);setPatientCode('');}}}><Icon name={k==='staff'?'clinic':'people'}/>{k==='staff'?w.iAmStaff:w.iAmPatient}</button>)}</div>}
 {!sessionEnded&&<p className="text-soft">{who==='patient'?w.introPatient:w.introStaff}</p>}</>}
 <Group title={signup?GROUPS[lang].signIn:null}><div><label>{w.username}<input ref={usernameBox} className="field min-h-12" required autoComplete="username" autoCapitalize="none" spellCheck={false} aria-invalid={!!usernameError||undefined} aria-describedby={signup?'signup-username-hint':undefined} value={username} onChange={e=>{setUsername(e.target.value);action.clear();}}/></label>
 {signup&&<p id="signup-username-hint" className={usernameError?'text-sm font-semibold':'text-sm text-soft'} role={usernameError?'alert':undefined}>{usernameError||w.usernameHint}</p>}
 {usernameTaken&&<Link to={'/login'+inviteSuffix} className="inline-flex min-h-11 items-center">{w.signInInstead}</Link>}</div>
 {recover&&<label>{w.code}<input className="field min-h-12" required autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="recovery-code-help" value={recovery} onChange={e=>setRecovery(e.target.value.trim())}/><span id="recovery-code-help" className="text-sm text-soft">{w.codeHelp}</span></label>}
 <PasswordField lang={lang} label={recover?w.newPassword:w.password} value={password} onChange={setPassword} show={show} onShow={setShow} rules={signup||recover} error={passwordError?w.rulesError:undefined} autoComplete={signup||recover?'new-password':'current-password'}/>
 {recover&&<PasswordField lang={lang} label={w.confirm} value={confirm} onChange={setConfirm} show={show} autoComplete="new-password"/>}
 {rememberChoice}
 </Group>
 {!recover&&!staffSignIn&&(!signup||kind==='patient')&&(invited?<label className="block mt-3">{linkInvite?w.invite:w.inviteOptional}
   <input className="field" autoComplete="off" spellCheck={false} pattern={inviteInputPattern} maxLength={43} readOnly={!!linkInvite} value={patientCode} onChange={e=>setPatientCode(e.target.value.trim())}/>
 </label>:<button type="button" className="btn btn-plain mt-2 min-h-11 px-0" onClick={()=>setInvited(true)}>{w.haveInvite}</button>)}
 {askDetails&&<label className="flex min-h-11 items-center gap-3 my-4 text-sm"><input className="size-5 flex-none accent-pen" type="checkbox" required checked={permission} onChange={e=>setPermission(e.target.checked)}/> {w.permission}</label>}
 {localError&&<p role="alert">{localError}</p>}
 {failure&&(lang==='en'?<ErrorNote error={failure}/>:<div role="alert" className="my-3 rounded-lg border-2 border-marigold-ink bg-marigold-wash px-4 py-3"><p className="m-0 font-semibold">{failure.offline?w.offline:w.errorTitle}</p>{!failure.offline&&<p className="m-0">{w.errors[failure.status]??failure.message}</p>}</div>)}
 <button className="btn btn-pen min-h-14 mt-4 w-full" disabled={action.busy}>{action.busy?w.wait:signup?w.create:recover?w.reset:w.signIn}</button>
 </form>}
 {!newCode&&<nav aria-label={w.otherPages} className="mt-5 flex flex-wrap gap-x-4 border-t border-line pt-3 [&>*]:inline-flex [&>*]:min-h-11 [&>*]:items-center">{path!=='/login'&&!patientInvite&&<Link to="/login">{w.signIn}</Link>}{!signup&&<Link to={'/signup'+(inviteSuffix||(who==='patient'?'?role=patient':''))}>{w.create}</Link>}{!recover&&!signup&&<Link to={'/recover'+inviteSuffix}>{w.forgot}</Link>}<Link to="/demo">{w.demo}</Link></nav>}
 </section></main></div>;
}
