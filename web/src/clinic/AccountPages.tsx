import { useState } from 'react';
import { call } from '../lib/http.ts';
import { Link,usePath,go } from '../lib/router.tsx';
import { finishLogin,type LoginResult } from '../lib/account.ts';
import { useAction } from '../lib/useLoad.ts';
import { ErrorNote,PrototypeLabel,Wordmark } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';

export type ClinicInput={name:string;phone:string;email:string;address:string;hours:string;registrationNumber:string};
export const emptyClinic:ClinicInput={name:'',phone:'',email:'',address:'',hours:'',registrationNumber:''};
export function ClinicFields({value,onChange}:{value:ClinicInput;onChange:(v:ClinicInput)=>void}){
 return <div className="grid gap-3 sm:grid-cols-2">
   <label>Clinic name<input className="field" required maxLength={120} value={value.name} onChange={e=>onChange({...value,name:e.target.value})}/></label>
   <label>Clinic phone number<input className="field" type="tel" required placeholder="+91 …" value={value.phone} onChange={e=>onChange({...value,phone:e.target.value})}/></label>
   <label>Clinic email<input className="field" type="email" required value={value.email} onChange={e=>onChange({...value,email:e.target.value})}/></label>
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
 const [kind,setKind]=useState<'clinic'|'patient'|null>(initial==='clinic'||initial==='patient'?initial:null);
 const [staffInvite,setStaffInvite]=useState(query.get('invite')==='1');
 const joining=kind==='patient'||staffInvite;
 const [username,setUsername]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState('');
 const [name,setName]=useState(''),[phone,setPhone]=useState(''),[email,setEmail]=useState('');
 const [invite,setInvite]=useState(''),[permission,setPermission]=useState(false);
 const [clinic,setClinic]=useState(emptyClinic);
 const [recovery,setRecovery]=useState(''),[result,setResult]=useState<LoginResult|null>(null),[newCode,setNewCode]=useState('');
 const [show,setShow]=useState(false),[localError,setLocalError]=useState('');
 const action=useAction();
 const submit=()=>void action.run(async()=>{
   setLocalError('');
   if((signup||recover)&&password!==confirm){setLocalError('Passwords do not match.');return;}
   if(recover){const r=await call<{recoveryCode:string}>('POST','/api/accounts/recover',undefined,{username,recoveryCode:recovery,password});setNewCode(r.recoveryCode);return;}
   if(signup){
     const identity={username,password,name,phone,email,contactPermission:permission};
     const r=await call<LoginResult>('POST','/api/accounts/'+(joining?'register-invite':'register-clinic'),undefined,joining?{identity,invite:invite.trim(),audience:kind}:{identity,clinic});
     setResult(r);setNewCode(r.recoveryCode!);
   }else await finishLogin(await call<LoginResult>('POST','/api/accounts/login',undefined,{username,password}));
 });
 return <div className="min-h-dvh bg-paper"><PrototypeLabel/><main className="mx-auto max-w-[760px] px-5 py-6 md:py-10"><div className="flex flex-wrap items-center justify-between gap-3"><Wordmark/><Link to="/">Home</Link></div>
 <section className="mt-6 rounded-[24px] border border-line bg-white p-5 sm:p-9">
 <h1 className="mt-0 text-3xl">{signup?'Create account':recover?'Recover your account':'Welcome back'}</h1>
 {newCode?<><h2>Save your recovery code</h2><p>Keep this private code somewhere safe. It is used to recover your password and will not be shown again.</p><label>Recovery code<input readOnly className="field font-mono" value={newCode} onFocus={e=>e.target.select()}/></label><button className="btn btn-pen mt-5" disabled={action.busy} onClick={()=>result?void action.run(()=>finishLogin(result)):go('/login')}>I have saved my code — continue</button></>:
 signup&&!kind?<><p className="text-soft">Choose how you will use Saathi.</p><div className="grid gap-4 sm:grid-cols-2"><button className="patient-action" onClick={()=>{setKind('clinic');setStaffInvite(false);}}><Icon name="clinic" size={32}/><strong>Clinic &amp; doctor</strong><span className="text-sm font-normal text-soft">Manage care, patients and follow-ups.</span></button><button className="patient-action" onClick={()=>{setKind('patient');setStaffInvite(false);}}><Icon name="people" size={32}/><strong>Patient</strong><span className="text-sm font-normal text-soft">See your care plan and appointments.</span></button></div></>:
 <form onSubmit={e=>{e.preventDefault();submit();}}>
 {signup&&<><div className="mb-4 flex items-center justify-between rounded-xl bg-wash p-3"><strong>{kind==='clinic'?'Clinic & doctor':'Patient'}</strong><button type="button" className="btn btn-plain" onClick={()=>{setKind(null);setStaffInvite(false);}}>Change</button></div>
 {kind==='clinic'&&<label className="flex gap-2 my-3"><input type="checkbox" checked={staffInvite} onChange={e=>setStaffInvite(e.target.checked)}/> I have an invitation from my clinic</label>}
 {joining&&<><p className="text-soft text-sm">Enter the invitation given by your clinic. Patients should use the mobile number registered by their clinic.</p><label className="block">Invitation code<input className="field mb-3" required autoComplete="off" value={invite} onChange={e=>setInvite(e.target.value)}/></label></>}
 <div className="grid gap-3 sm:grid-cols-2"><label>Full name<input className="field" required autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label><label>Mobile number<input className="field" required type="tel" autoComplete="tel" placeholder="+91 …" value={phone} onChange={e=>setPhone(e.target.value)}/></label><label>Email (optional)<input className="field" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label></div></>}
 {!signup&&!recover&&<p className="text-soft">Use your account to open your clinic or patient dashboard.</p>}
 <div className="grid gap-3 mt-3"><label>Username<input className="field min-h-12" required autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={e=>setUsername(e.target.value)}/></label>
 {recover&&<label>Saved recovery code<input className="field" required autoComplete="off" type="password" value={recovery} onChange={e=>setRecovery(e.target.value)}/></label>}
 <label>{recover?'New password':'Password'}<input className="field min-h-12" required type={show?'text':'password'} autoComplete={signup||recover?'new-password':'current-password'} minLength={signup||recover?12:1} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/></label>
 <label className="flex items-center gap-2"><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/> Show password</label>
 {(signup||recover)&&<label>Confirm password<input className="field" type={show?'text':'password'} required minLength={12} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>}
 </div>
 {signup&&!joining&&<div className="my-5 border-t border-line pt-3"><h2>Clinic details</h2><ClinicFields value={clinic} onChange={setClinic}/></div>}
 {signup&&<><label className="flex items-start gap-3 my-4"><input className="mt-1.5" type="checkbox" required checked={permission} onChange={e=>setPermission(e.target.checked)}/> I am authorized to provide these contact details and agree to store them for account and clinic contact.</label><p className="text-sm text-soft">Use fictional care records. Phone numbers remain unverified until verification is configured and completed.</p></>}
 {localError&&<p role="alert">{localError}</p>}{action.error&&<ErrorNote error={action.error}/>}
 <button className="btn btn-pen min-h-14 mt-4 w-full" disabled={action.busy}>{action.busy?'Please wait…':signup?'Create account':recover?'Reset password':'Sign in'}</button>
 </form>}
 {!newCode&&<nav className="mt-5 flex flex-wrap gap-4 border-t border-line pt-4">{path!=='/login'&&<Link to="/login">Sign in</Link>}{!signup&&<Link to="/signup">Create account</Link>}{!recover&&!signup&&<Link to="/recover">Forgot password?</Link>}</nav>}
 </section></main></div>;
}
