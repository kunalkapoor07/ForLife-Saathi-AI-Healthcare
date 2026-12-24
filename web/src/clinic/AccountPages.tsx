import { useState } from 'react';
import { call } from '../lib/http.ts';
import { Link,usePath,go } from '../lib/router.tsx';
import { finishLogin,type LoginResult } from '../lib/account.ts';
import { useAction } from '../lib/useLoad.ts';
import { ErrorNote,PrototypeLabel,Wordmark } from '../ui/common.tsx';

export type ClinicInput={name:string;phone:string;email:string;address:string;hours:string;registrationNumber:string};
export const emptyClinic:ClinicInput={name:'',phone:'',email:'',address:'',hours:'',registrationNumber:''};
export function ClinicFields({value,onChange}:{value:ClinicInput;onChange:(v:ClinicInput)=>void}){
 return <div className="grid gap-3 sm:grid-cols-2">
   <label>Clinic name<input className="field" required maxLength={120} value={value.name} onChange={e=>onChange({...value,name:e.target.value})}/></label>
   <label>Clinic phone number<input className="field" type="tel" required placeholder="+91 …" value={value.phone} onChange={e=>onChange({...value,phone:e.target.value})}/></label>
   <label>Clinic email<input className="field" type="email" required value={value.email} onChange={e=>onChange({...value,email:e.target.value})}/></label>
   <label>Registration number<input className="field" maxLength={100} value={value.registrationNumber} onChange={e=>onChange({...value,registrationNumber:e.target.value})}/></label>
   <label>Address<input className="field" maxLength={300} value={value.address} onChange={e=>onChange({...value,address:e.target.value})}/></label>
   <label>Operating hours<input className="field" maxLength={120} value={value.hours} onChange={e=>onChange({...value,hours:e.target.value})}/></label>
 </div>;
}
export function AccountPages(){
 const path=usePath(), signup=path==='/signup',recover=path==='/recover';
 const [kind,setKind]=useState<'clinic'|'invite'>('clinic');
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
     const r=await call<LoginResult>('POST','/api/accounts/'+(kind==='clinic'?'register-clinic':'register-invite'),undefined,kind==='clinic'?{identity,clinic}:{identity,invite:invite.trim()});
     setResult(r);setNewCode(r.recoveryCode!);
   }else finishLogin(await call<LoginResult>('POST','/api/accounts/login',undefined,{username,password}));
 });
 return <><PrototypeLabel/><main className="mx-auto max-w-[760px] px-5 py-8"><div className="flex flex-wrap items-center justify-between gap-3"><Wordmark/><Link to="/">Home</Link></div>
 <section className="mt-8 rounded-2xl border border-line bg-white p-5 sm:p-8">
 <h1 className="mt-0 text-3xl">{signup?'Create your Saathi account':recover?'Recover your account':'Sign in to Saathi'}</h1>
 {newCode?<><h2>Save your recovery code</h2><p>This one-time code is the only recovery method unless you configure a separate approved recovery service. Store it somewhere private. It will not be shown again.</p><label>Recovery code<input readOnly className="field font-mono" value={newCode} onFocus={e=>e.target.select()}/></label><button className="btn btn-pen mt-5" onClick={()=>result?finishLogin(result):go('/login')}>I have saved my code — continue</button></>:
 <form onSubmit={e=>{e.preventDefault();submit();}}>
 {signup&&<><p className="text-soft">Persistent account and clinic directory. Use fictional care records while Saathi is a prototype. Phone numbers are unverified until SMS verification succeeds.</p>
 <fieldset className="mb-4"><legend className="font-bold">Account type</legend><div className="flex flex-wrap gap-3"><label className="btn"><input type="radio" name="kind" checked={kind==='clinic'} onChange={()=>setKind('clinic')}/> Clinic administrator</label><label className="btn"><input type="radio" name="kind" checked={kind==='invite'} onChange={()=>setKind('invite')}/> Patient or staff with invitation</label></div></fieldset>
 {kind==='invite'&&<label className="block">Invitation code<input className="field mb-3" required autoComplete="off" value={invite} onChange={e=>setInvite(e.target.value)}/></label>}
 <div className="grid gap-3 sm:grid-cols-2"><label>Full name<input className="field" required autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label><label>Mobile number<input className="field" required type="tel" autoComplete="tel" placeholder="+91 …" value={phone} onChange={e=>setPhone(e.target.value)}/></label><label>Email (optional)<input className="field" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label></div></>}
 <div className="grid gap-3 mt-3"><label>Username<input className="field min-h-12" required autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={e=>setUsername(e.target.value)}/></label>
 {recover&&<label>Saved recovery code<input className="field" required autoComplete="off" type="password" value={recovery} onChange={e=>setRecovery(e.target.value)}/></label>}
 <label>{recover?'New password':'Password'}<input className="field min-h-12" required type={show?'text':'password'} autoComplete={signup||recover?'new-password':'current-password'} minLength={signup||recover?12:1} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/></label>
 <label className="flex items-center gap-2"><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/> Show password</label>
 {(signup||recover)&&<label>Confirm password<input className="field" type={show?'text':'password'} required minLength={12} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>}
 </div>
 {signup&&kind==='clinic'&&<div className="my-5 border-t border-line pt-3"><h2>Clinic details</h2><ClinicFields value={clinic} onChange={setClinic}/></div>}
 {signup&&<label className="flex items-start gap-3 my-4"><input className="mt-1.5" type="checkbox" required checked={permission} onChange={e=>setPermission(e.target.checked)}/> I am authorized to provide these contact details and agree to store them for account and clinic contact. Do not enter real medical records.</label>}
 {localError&&<p role="alert">{localError}</p>}{action.error&&<ErrorNote error={action.error}/>}
 <button className="btn btn-pen min-h-14 mt-4 w-full" disabled={action.busy}>{action.busy?'Please wait…':signup?'Create account':recover?'Reset password':'Sign in'}</button>
 </form>}
 {!newCode&&<nav className="mt-5 flex flex-wrap gap-4 border-t border-line pt-4">{path!=='/login'&&<Link to="/login">Sign in</Link>}{!signup&&<Link to="/signup">Create account</Link>}{!recover&&<Link to="/recover">Forgot password?</Link>}<Link to="/demo-login">Existing demo staff code</Link></nav>}
 </section></main></>;
}
