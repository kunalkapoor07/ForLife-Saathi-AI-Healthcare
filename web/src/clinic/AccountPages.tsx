import { useEffect, useState } from 'react';
import { clinicPasswordRules, usernameHint, usernamePattern } from '../../../shared/signup.ts';
import { inviteInputPattern, normalizePatientInvite } from '../../../shared/patientInvite.ts';
import { call } from '../lib/http.ts';
import { Link,usePath,go } from '../lib/router.tsx';
import { finishLogin, patientInviteFromUrl, patientInvitePath, PATIENT_LOGIN_KEY, type LoginResult } from '../lib/account.ts';
import { useAction } from '../lib/useLoad.ts';
import { ErrorNote,PrototypeLabel,Wordmark } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';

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
 const path=usePath(), signup=path==='/signup',recover=path==='/recover';
 const query=new URLSearchParams(location.search);
 const initial=query.get('role');
 const [kind,setKind]=useState<'clinic'|'patient'>(initial==='patient'?'patient':'clinic');
 const [staffInvite,setStaffInvite]=useState(query.get('invite')==='1');
 const joiningStaff=signup&&kind==='clinic'&&staffInvite;
 const usingSignupRules=signup&&!joiningStaff;
 const linkInvite=initial==='patient'?patientInviteFromUrl():null;
 const [patientCode,setPatientCode]=useState(linkInvite??'');
 const patientInvite=normalizePatientInvite(patientCode);
 const inviteSuffix=patientInvite?'?role=patient#invite='+patientInvite:'';
 useEffect(()=>{
   if(!recover&&linkInvite&&sessionStorage.getItem(PATIENT_LOGIN_KEY)) go(patientInvitePath(linkInvite),true);
 },[linkInvite,recover]);
 const [username,setUsername]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState('');
 const [name,setName]=useState(''),[phone,setPhone]=useState('');
 const [invite,setInvite]=useState(''),[permission,setPermission]=useState(false);
 const [recovery,setRecovery]=useState(''),[result,setResult]=useState<LoginResult|null>(null),[newCode,setNewCode]=useState('');
 const [show,setShow]=useState(false),[localError,setLocalError]=useState('');
 const [submitted,setSubmitted]=useState(false);
 const action=useAction();
 const validUsername=usernamePattern.test(username.trim().toLowerCase());
 const validPassword=clinicPasswordRules.every(rule=>rule.met(password));
 const usernameError=usingSignupRules&&(submitted&&!validUsername?usernameHint:action.error?.status===409? action.error.message:'');
 const passwordError=usingSignupRules&&submitted&&!validPassword;
 const submit=()=>void action.run(async()=>{
   setLocalError('');
   if(recover&&password!==confirm){setLocalError('Passwords do not match.');return;}
   if(recover){const r=await call<{recoveryCode:string}>('POST','/api/accounts/recover',undefined,{username,recoveryCode:recovery,password});setNewCode(r.recoveryCode);return;}
   if(signup){
     setSubmitted(true);
     if(usingSignupRules&&(!validUsername||!validPassword)) return;
     const r=joiningStaff
       ? await call<LoginResult>('POST','/api/accounts/register-invite',undefined,{identity:{username,password,name,phone,email:'',contactPermission:permission},invite:invite.trim(),audience:'clinic'})
       : await call<LoginResult>('POST','/api/accounts/'+(kind==='patient'?'register-patient':'register-clinic'),undefined,{username,password});
     setResult(r);setNewCode(r.recoveryCode!);
   }else await finishLogin(await call<LoginResult>('POST','/api/accounts/login',undefined,{username,password,...(patientInvite?{audience:'patient'}:{})}),patientInvite);
 });
 return <div className="min-h-dvh bg-paper"><PrototypeLabel/><main className="mx-auto max-w-[560px] px-5 py-6 md:py-10"><div className="flex flex-wrap items-center justify-between gap-3"><Wordmark/><Link to="/">Home</Link></div>
 <section className="mt-6 rounded-[24px] border border-line bg-white p-5 sm:p-9">
 <h1 className="mt-0 text-3xl">{signup?(linkInvite?'Create patient account':'Create account'):recover?'Recover your account':linkInvite?'Sign in to request clinic access':'Welcome back'}</h1>
 {newCode?<><h2>Save your recovery code</h2><p>Keep this private code somewhere safe. It is used to recover your password and will not be shown again.</p><label>Recovery code<input readOnly className="field font-mono" value={newCode} onFocus={e=>e.target.select()}/></label><button className="btn btn-pen mt-5" disabled={action.busy} onClick={()=>result?void action.run(()=>finishLogin(result,patientInvite)):go('/login'+inviteSuffix)}>I have saved my code — continue</button></>:
 <form onSubmit={e=>{e.preventDefault();submit();}}>
 {patientInvite&&signup&&kind==='patient'&&<p>Already have a Saathi account? <Link to={'/login'+inviteSuffix}>Sign in to request clinic access</Link>.</p>}
 {signup&&<>
 {!linkInvite&&<div role="group" aria-label="Account type" className="grid grid-cols-2 gap-2 mb-4">{(['clinic','patient'] as const).map(k=><button key={k} type="button" className={`btn min-h-12 ${kind===k?'btn-pen':'btn-plain border border-line'}`} aria-pressed={kind===k} onClick={()=>{setKind(k);setStaffInvite(false);if(k==='clinic')setPatientCode('');}}><Icon name={k==='clinic'?'clinic':'people'}/>{k==='clinic'?'Clinic / Doctor':'Patient'}</button>)}</div>}
 {joiningStaff&&<>
 <label className="block mb-3">Clinic invitation code<input className="field" required autoComplete="off" value={invite} onChange={e=>setInvite(e.target.value)}/><span className="text-sm text-soft">Use the code supplied by your clinic.</span></label>
 <div className="grid gap-3 sm:grid-cols-2"><label>Full name<input className="field" required autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label><label>Mobile number<input className="field" required type="tel" autoComplete="tel" placeholder="+91 …" value={phone} onChange={e=>setPhone(e.target.value)}/></label></div>
 </>}</>}
 {!signup&&!recover&&<p className="text-soft">Use your account to open your clinic or patient dashboard.</p>}
 {!recover&&(!signup||kind==='patient')&&<label className="block mb-3">{linkInvite?'Clinic invitation code':'Clinic invitation code (optional)'}
   <input className="field" autoComplete="off" spellCheck={false} pattern={inviteInputPattern} maxLength={43} readOnly={!!linkInvite} value={patientCode} onChange={e=>setPatientCode(e.target.value.trim())}/>
 </label>}
 <div className="grid gap-3 mt-3"><div><label>Username<input className="field min-h-12" required autoComplete="username" autoCapitalize="none" spellCheck={false} aria-invalid={!!usernameError||undefined} aria-describedby={usingSignupRules?'signup-username-hint':undefined} value={username} onChange={e=>{setUsername(e.target.value);action.clear();}}/></label>
 {usingSignupRules&&<p id="signup-username-hint" className={usernameError?'text-sm font-semibold':'text-sm text-soft'} role={usernameError?'alert':undefined}>{usernameError||usernameHint}</p>}</div>
 {recover&&<label>Saved recovery code<input className="field" required autoComplete="off" type="password" value={recovery} onChange={e=>setRecovery(e.target.value)}/></label>}
 <label>{recover?'New password':'Password'}<input className="field min-h-12" required type={show?'text':'password'} autoComplete={signup||recover?'new-password':'current-password'} minLength={joiningStaff||recover?12:undefined} maxLength={128} aria-invalid={passwordError||undefined} aria-describedby={usingSignupRules?'signup-password-rules':undefined} value={password} onChange={e=>setPassword(e.target.value)}/></label>
 {usingSignupRules&&<ul id="signup-password-rules" className="m-0 grid gap-1 list-none p-0 text-sm text-soft">{clinicPasswordRules.map(rule=><li key={rule.label}>
   <span aria-hidden="true">{rule.met(password)?'✓':'○'} </span><span className="sr-only">{rule.met(password)?'Met: ':'Required: '}</span>{rule.label}
 </li>)}</ul>}
 {passwordError&&<p role="alert" className="m-0 text-sm">Your password must meet all four requirements.</p>}
 <label className="flex items-center gap-2"><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/> Show password</label>
 {recover&&<label>Confirm password<input className="field" type={show?'text':'password'} required minLength={12} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>}
 </div>
 {joiningStaff&&<label className="flex items-start gap-3 my-4 text-sm"><input className="mt-1" type="checkbox" required checked={permission} onChange={e=>setPermission(e.target.checked)}/> I authorize storing these contact details for this fictional-data prototype.</label>}
 {localError&&<p role="alert">{localError}</p>}{action.error&&!(usingSignupRules&&action.error.status===409)&&<ErrorNote error={action.error}/>}
 <button className="btn btn-pen min-h-14 mt-4 w-full" disabled={action.busy}>{action.busy?'Please wait…':signup?'Create account':recover?'Reset password':'Sign in'}</button>
 </form>}
 {!newCode&&<nav className="mt-5 flex flex-wrap gap-4 border-t border-line pt-4">{path!=='/login'&&!patientInvite&&<Link to="/login">Sign in</Link>}{!signup&&<Link to={'/signup'+inviteSuffix}>Create account</Link>}{!recover&&!signup&&<Link to={'/recover'+inviteSuffix}>Forgot password?</Link>}{signup&&kind==='clinic'&&!joiningStaff&&<button type="button" className="btn btn-plain px-0" onClick={()=>setStaffInvite(true)}>Join an existing clinic</button>}<Link to="/demo">Try demo</Link></nav>}
 </section></main></div>;
}
