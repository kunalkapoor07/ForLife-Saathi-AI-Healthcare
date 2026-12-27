import { useEffect, useState } from 'react';
import { staffSignedIn } from '../lib/session.ts';
import { LANG_NAME, UI_LANGS } from '../../../shared/i18n.ts';
import { clinicPasswordRules, usernamePattern } from '../../../shared/signup.ts';
import { inviteInputPattern, normalizePatientInvite } from '../../../shared/patientInvite.ts';
import { call } from '../lib/http.ts';
import { Link,usePath,go } from '../lib/router.tsx';
import { finishLogin, patientInviteFromUrl, patientInvitePath, patientLoginToken, type LoginResult } from '../lib/account.ts';
import { useAction } from '../lib/useLoad.ts';
import { accountLang, rememberAccountLang } from '../patient/PatientAccount.tsx';
import { copyText,ErrorNote,PrototypeLabel,Wordmark } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { ACCOUNT_WORDS } from './accountWords.ts';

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
 const [lang,setLang]=useState(accountLang), w=ACCOUNT_WORDS[lang];
 const path=usePath(), signup=path==='/signup',recover=path==='/recover';
 const query=new URLSearchParams(location.search);
 const initial=query.get('role');
 const [kind,setKind]=useState<'clinic'|'patient'>(initial==='patient'?'patient':'clinic');
 // Both sign in with the same form. The choice only leaves out what does not concern the person.
 const [who,setWho]=useState<'patient'|'staff'|null>(initial==='patient'?'patient':null);
 const staffSignIn=!signup&&!recover&&who==='staff';
 const [staffInvite,setStaffInvite]=useState(query.get('invite')==='1');
 const joiningStaff=signup&&kind==='clinic'&&staffInvite;
 const usingSignupRules=signup&&!joiningStaff;
 const linkInvite=initial==='patient'?patientInviteFromUrl():null;
 const [patientCode,setPatientCode]=useState(linkInvite??'');
 const [invited,setInvited]=useState(!!linkInvite);
 const [remember,setRemember]=useState(false),[copyStatus,setCopyStatus]=useState('');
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
 const [username,setUsername]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState('');
 const [name,setName]=useState(''),[phone,setPhone]=useState('');
 const [invite,setInvite]=useState(''),[permission,setPermission]=useState(false);
 const [recovery,setRecovery]=useState(''),[result,setResult]=useState<LoginResult|null>(null),[newCode,setNewCode]=useState('');
 const [show,setShow]=useState(false),[localError,setLocalError]=useState('');
 const [submitted,setSubmitted]=useState(false);
 const action=useAction();
 const validUsername=usernamePattern.test(username.trim().toLowerCase());
 const validPassword=clinicPasswordRules.every(rule=>rule.met(password));
 const usernameError=usingSignupRules&&(submitted&&!validUsername?w.usernameHint:action.error?.status===409?w.errors[409]??action.error.message:'');
 const passwordError=usingSignupRules&&submitted&&!validPassword;
 const submit=()=>void action.run(async()=>{
   setLocalError('');
   if(recover&&password!==confirm){setLocalError(w.mismatch);return;}
   if(recover){const r=await call<{recoveryCode:string}>('POST','/api/accounts/recover',undefined,{username,recoveryCode:recovery,password});setNewCode(r.recoveryCode);return;}
   if(signup){
     setSubmitted(true);
     if(usingSignupRules&&(!validUsername||!validPassword)) return;
     const r=joiningStaff
       ? await call<LoginResult>('POST','/api/accounts/register-invite',undefined,{identity:{username,password,name,phone,email:'',contactPermission:permission},invite:invite.trim(),audience:'clinic'})
       : await call<LoginResult>('POST','/api/accounts/'+(kind==='patient'?'register-patient':'register-clinic'),undefined,{username,password,...(kind==='patient'?{remember}:{})});
     setResult(r);setNewCode(r.recoveryCode!);
   }else await finishLogin(await call<LoginResult>('POST','/api/accounts/login',undefined,{username,password,remember,...(patientInvite?{audience:'patient'}:{})}),patientInvite,remember);
 });

 // The server answers in English. The other languages get their own line for the answers people meet here.
 const failure=action.error&&!(usingSignupRules&&action.error.status===409)?action.error:null;
 const rememberChoice=(!signup||kind==='patient')&&!recover&&!staffSignIn&&<label className="flex items-start gap-2"><input className="mt-1.5" type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/><span>{w.remember}<span className="block text-sm text-soft">{w.rememberHelp}</span></span></label>;
 return <div className="min-h-dvh bg-paper" lang={lang}><div className="no-print"><PrototypeLabel lang={lang}/></div><main className="mx-auto max-w-[560px] px-5 py-6 md:py-10"><div className="no-print flex flex-wrap items-center justify-between gap-3"><Wordmark/><Link to="/" className="inline-flex min-h-11 items-center">{w.home}</Link></div>
 <div role="group" aria-label={w.language} className="no-print mt-3 flex flex-wrap gap-2">{UI_LANGS.map(l=><button key={l} type="button" lang={l} aria-pressed={l===lang} className={`btn min-h-11 ${l===lang?'border-pen bg-wash':''}`} onClick={()=>{rememberAccountLang(l);setLang(l);}}>{LANG_NAME[l]}</button>)}</div>
 <section className="mt-4 rounded-[24px] border border-line bg-white p-5 sm:p-9">
 <h1 className="mt-0 text-3xl">{signup?(linkInvite?w.createPatientTitle:w.createTitle):recover?w.recoverTitle:linkInvite?w.requestTitle:w.welcome}</h1>
 {newCode?<><h2>{w.saveTitle}</h2><p>{w.saveIntro}</p><p className="hidden print:block">{w.username}: <strong>{username.trim().toLowerCase()}</strong></p>
 <label>{w.recoveryCode}<input readOnly className="field font-mono text-[0.85rem]" value={newCode} onFocus={e=>e.target.select()}/></label>
 <div className="no-print mt-3 flex flex-wrap items-center gap-2"><button type="button" className="btn min-h-11" onClick={async()=>setCopyStatus(await copyText(newCode)?w.copied:w.copyFailed)}>{w.copy}</button><button type="button" className="btn min-h-11" onClick={()=>window.print()}><Icon name="print"/>{w.print}</button><span role="status">{copyStatus}</span></div>
 {failure&&<ErrorNote error={failure}/>}
 <button className="no-print btn btn-pen mt-5 min-h-12" disabled={action.busy} onClick={()=>result?void action.run(()=>finishLogin(result,patientInvite,remember&&result.role==='patient')):go('/login'+inviteSuffix)}>{w.saved}</button></>:
 <form onSubmit={e=>{e.preventDefault();submit();}}>
 {patientInvite&&signup&&kind==='patient'&&<p>{w.haveAccount} <Link to={'/login'+inviteSuffix}>{w.requestTitle}</Link>.</p>}
 {signup&&!linkInvite&&<div role="group" aria-label={w.accountType} className="grid grid-cols-2 gap-2 mb-4">{(['clinic','patient'] as const).map(k=><button key={k} type="button" className={`btn min-h-12 ${kind===k?'btn-pen':'btn-plain border border-line'}`} aria-pressed={kind===k} onClick={()=>{setKind(k);setStaffInvite(false);if(k==='clinic'){setPatientCode('');setInvited(false);}}}><Icon name={k==='clinic'?'clinic':'people'}/>{w[k]}</button>)}</div>}
 {joiningStaff&&<>
 <label className="block mb-3">{w.invite}<input className="field" required autoComplete="off" value={invite} onChange={e=>setInvite(e.target.value)}/><span className="text-sm text-soft">{w.inviteHelp}</span></label>
 <div className="grid gap-3 sm:grid-cols-2"><label>{w.fullName}<input className="field" required autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label><label>{w.mobile}<input className="field" required type="tel" autoComplete="tel" placeholder="+91 …" value={phone} onChange={e=>setPhone(e.target.value)}/></label></div>
 </>}
 {!signup&&!recover&&<>
 {!linkInvite&&<div role="group" aria-label={w.whoAreYou} className="grid gap-3 sm:grid-cols-2">{(['patient','staff'] as const).map(k=><button key={k} type="button" className={`btn min-h-16 justify-start px-4 text-left text-[1.1rem] ${who===k?'btn-pen':''}`} aria-pressed={who===k} onClick={()=>{setWho(k);if(k==='staff'){setRemember(false);setInvited(false);setPatientCode('');}}}><Icon name={k==='staff'?'clinic':'people'}/>{k==='staff'?w.iAmStaff:w.iAmPatient}</button>)}</div>}
 <p className="text-soft">{who==='patient'?w.introPatient:who==='staff'?w.introStaff:w.intro}</p></>}
 <div className="grid gap-3 mt-3"><div><label>{w.username}<input className="field min-h-12" required autoComplete="username" autoCapitalize="none" spellCheck={false} aria-invalid={!!usernameError||undefined} aria-describedby={usingSignupRules?'signup-username-hint':undefined} value={username} onChange={e=>{setUsername(e.target.value);action.clear();}}/></label>
 {usingSignupRules&&<p id="signup-username-hint" className={usernameError?'text-sm font-semibold':'text-sm text-soft'} role={usernameError?'alert':undefined}>{usernameError||w.usernameHint}</p>}</div>
 {recover&&<label>{w.code}<input className="field" required autoComplete="off" type={show?'text':'password'} aria-describedby="recovery-code-help" value={recovery} onChange={e=>setRecovery(e.target.value.trim())}/><span id="recovery-code-help" className="text-sm text-soft">{w.codeHelp}</span></label>}
 <label>{recover?w.newPassword:w.password}<input className="field min-h-12" required type={show?'text':'password'} autoComplete={signup||recover?'new-password':'current-password'} minLength={joiningStaff||recover?12:undefined} maxLength={128} aria-invalid={passwordError||undefined} aria-describedby={usingSignupRules?'signup-password-rules':undefined} value={password} onChange={e=>setPassword(e.target.value)}/></label>
 {usingSignupRules&&<ul id="signup-password-rules" className="m-0 grid gap-1 list-none p-0 text-sm text-soft">{clinicPasswordRules.map((rule,i)=><li key={rule.label}>
   <span aria-hidden="true">{rule.met(password)?'✓':'○'} </span><span className="sr-only">{rule.met(password)?w.met:w.required}: </span>{w.rules[i]}
 </li>)}</ul>}
 {passwordError&&<p role="alert" className="m-0 text-sm">{w.rulesError}</p>}
 <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/> {w.show}</label>
 {recover&&<label>{w.confirm}<input className="field" type={show?'text':'password'} required minLength={12} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>}
 {rememberChoice}
 </div>
 {!recover&&!staffSignIn&&(!signup||kind==='patient')&&(invited?<label className="block mt-3">{linkInvite?w.invite:w.inviteOptional}
   <input className="field" autoComplete="off" spellCheck={false} pattern={inviteInputPattern} maxLength={43} readOnly={!!linkInvite} value={patientCode} onChange={e=>setPatientCode(e.target.value.trim())}/>
 </label>:<button type="button" className="btn btn-plain mt-2 min-h-11 px-0" onClick={()=>setInvited(true)}>{w.haveInvite}</button>)}
 {joiningStaff&&<label className="flex items-start gap-3 my-4 text-sm"><input className="mt-1" type="checkbox" required checked={permission} onChange={e=>setPermission(e.target.checked)}/> {w.permission}</label>}
 {localError&&<p role="alert">{localError}</p>}
 {failure&&(lang==='en'?<ErrorNote error={failure}/>:<div role="alert" className="my-3 rounded-lg border-2 border-marigold-ink bg-marigold-wash px-4 py-3"><p className="m-0 font-semibold">{failure.offline?w.offline:w.errorTitle}</p>{!failure.offline&&<p className="m-0">{w.errors[failure.status]??failure.message}</p>}</div>)}
 <button className="btn btn-pen min-h-14 mt-4 w-full" disabled={action.busy}>{action.busy?w.wait:signup?w.create:recover?w.reset:w.signIn}</button>
 </form>}
 {!newCode&&<nav className="mt-5 flex flex-wrap gap-x-4 border-t border-line pt-3 [&>*]:inline-flex [&>*]:min-h-11 [&>*]:items-center">{path!=='/login'&&!patientInvite&&<Link to="/login">{w.signIn}</Link>}{!signup&&<Link to={'/signup'+(inviteSuffix||(who==='patient'?'?role=patient':''))}>{w.create}</Link>}{!recover&&!signup&&<Link to={'/recover'+inviteSuffix}>{w.forgot}</Link>}{signup&&kind==='clinic'&&!joiningStaff&&<button type="button" className="btn btn-plain px-0" onClick={()=>setStaffInvite(true)}>{w.join}</button>}<Link to="/demo">{w.demo}</Link></nav>}
 </section></main></div>;
}
