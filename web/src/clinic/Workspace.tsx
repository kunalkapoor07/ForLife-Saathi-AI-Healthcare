import { useState } from 'react';
import { call } from '../lib/http.ts';
import { go, Link, usePath } from '../lib/router.tsx';
import { adoptStaffSession, endDemo, type DemoSession } from '../lib/session.ts';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote, PrototypeLabel, Wordmark } from '../ui/common.tsx';
import { ClinicFields,emptyClinic,type ClinicInput } from './AccountPages.tsx';
import { AccountProfile } from './AccountProfile.tsx';
import { ClinicsFollowUp } from './ClinicsFollowUp.tsx';
import { PhoneVerification } from './PhoneVerification.tsx';

type Clinic={id:string;name:string;patients:number;phone:string;email:string;address:string;hours:string;registration_number:string;phone_verified:boolean};
type Directory={persistent:boolean;clinics:Clinic[];staff:{id:string;clinic_id:string;name:string;role:string;enabled:boolean}[]};
const key='saathi.workspace';
const base='/api/workspace';
export function Workspace(){
  const path=usePath();
  const [token,setToken]=useState(()=>sessionStorage.getItem(key)??'');
  const [entry,setEntry]=useState('');
  const [created,setCreated]=useState('');
  const [name,setName]=useState('');
  const [staff,setStaff]=useState('');
  const [clinic,setClinic]=useState('');
  const [role,setRole]=useState<'doctor'|'coordinator'>('coordinator');
  const [invite,setInvite]=useState('');
  const [form,setForm]=useState<ClinicInput>(emptyClinic);
  const [editing,setEditing]=useState('');
  const action=useAction();
  const directory=useLoad(()=>token && path==='/admin'?call<Directory>('GET',base+'/clinics',token):Promise.resolve(null),[token,path]);
  const persistent=!!directory.data?.persistent;
  const history=useLoad(()=>persistent?call<{events:{action:string;at:string}[]}>('GET','/api/accounts/admin/audit',token):Promise.resolve({events:[]}),[token,persistent]);
  const save=(t:string)=>{sessionStorage.setItem(key,t);setToken(t);};
  const run=(fn:()=>Promise<void>)=>void action.run(fn);
  const reload=async()=>{await directory.reload();await history.reload();};
  const signout=()=>{if(persistent){void call('POST','/api/accounts/logout',token,{}).catch(()=>{});endDemo();}sessionStorage.removeItem(key);setToken('');setCreated('');setInvite('');};
  return <><PrototypeLabel/><main className="mx-auto max-w-[1020px] px-5 py-8">
    <div className="flex flex-wrap justify-between gap-3"><Wordmark/><nav className="flex flex-wrap gap-4"><Link to="/admin">Admin</Link><Link to="/login">Sign in</Link><Link to="/signup">Create account</Link><Link to="/">Home</Link></nav></div>
    <h1 className="text-3xl">{path==='/demo-login'?'Demo staff sign in':'Multi-clinic workspace'}</h1>
    <p>{persistent?'Persistent clinic management workspace. Contact details are stored with permission. Care records must remain fictional in this prototype.':'Use fictional records only. Demo workspaces expire after 24 hours.'}</p>
    {action.error&&<ErrorNote error={action.error}/>}
    {path==='/demo-login'?<form className="max-w-[540px]" onSubmit={e=>{e.preventDefault();run(async()=>{const d=await call<DemoSession>('POST',base+'/staff-login',undefined,{code:entry.trim()});adoptStaffSession(d);go('/clinic');});}}>
      <label className="block font-semibold">Staff access code<input className="field mt-1" required autoComplete="off" type="password" value={entry} onChange={e=>setEntry(e.target.value)}/></label><button className="btn btn-pen mt-4" disabled={action.busy}>Sign in</button>
    </form>:!token?<section className="max-w-[540px]">
      <div className="flex flex-wrap gap-3"><Link to="/signup" className="btn btn-pen">Create clinic admin account</Link><Link to="/login" className="btn">Sign in with username and password</Link></div>
      <details className="mt-7"><summary>Use the temporary demo instead</summary><button className="btn mt-3" disabled={action.busy} onClick={()=>run(async()=>{const r=await call<{token:string}>('POST',base+'/start',undefined,{});save(r.token);setCreated(r.token);})}>Create private admin workspace</button>
      <form className="mt-5" onSubmit={e=>{e.preventDefault();run(async()=>{await call('GET',base+'/clinics',entry.trim());save(entry.trim());});}}><label className="block font-semibold">Existing admin access code<input required type="password" autoComplete="off" className="field mt-1" value={entry} onChange={e=>setEntry(e.target.value)}/></label><button className="btn mt-3" disabled={action.busy}>Open workspace</button></form></details>
    </section>:<>
      <button className="btn" onClick={signout}>Sign out</button>
      {persistent&&<><AccountProfile token={token}/><PhoneVerification token={token}/></>}
      {created&&<section className="my-4 border-2 border-pen rounded-xl bg-white p-4"><h2 className="mt-0">Save your demo admin access code</h2><input className="field" aria-label="Admin access code" readOnly value={created} onFocus={e=>e.target.select()}/><button className="btn mt-2" onClick={()=>setCreated('')}>I have saved it</button></section>}
      {directory.error&&<ErrorNote error={directory.error} onRetry={()=>void directory.reload()}/>}
      <section className="mt-5 grid gap-4 md:grid-cols-2">
        <form className="rounded-xl border border-line bg-white p-4" onSubmit={e=>{e.preventDefault();run(async()=>{await call(editing?'PUT':'POST',base+'/clinics'+(editing?'/'+editing:''),token,persistent?form:{name});setName('');setEditing('');setForm(emptyClinic);await reload();});}}>
          <h2 className="mt-0">{editing?'Edit clinic':'Add clinic'}</h2>{persistent?<ClinicFields value={form} onChange={setForm}/>:<label className="block">Clinic name<input className="field mt-1" required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label>}
          <button className="btn btn-pen mt-3" disabled={action.busy}>{editing?'Save clinic':'Create clinic'}</button>{editing&&<button type="button" className="btn ml-2" onClick={()=>{setEditing('');setForm(emptyClinic);}}>Cancel</button>}
        </form>
        <form className="rounded-xl border border-line bg-white p-4" onSubmit={e=>{e.preventDefault();run(async()=>{const v=await call<{code:string}>('POST',base+'/clinics/'+clinic+'/staff',token,{name:staff,role});setInvite(v.code);setStaff('');await reload();});}}>
          <h2 className="mt-0">Invite staff</h2><label>Clinic<select className="field" required value={clinic} onChange={e=>setClinic(e.target.value)}><option value="">Select a clinic</option>{directory.data?.clinics.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Staff name<input className="field" required maxLength={120} value={staff} onChange={e=>setStaff(e.target.value)}/></label>
          <label>Role<select className="field" value={role} onChange={e=>setRole(e.target.value as typeof role)}><option value="coordinator">Coordinator</option><option value="doctor">Doctor</option></select></label>
          <button className="btn btn-pen mt-3" disabled={action.busy||!clinic}>Generate {persistent?'invitation':'staff code'}</button>
          {invite&&<div className="mt-3"><label>Private staff {persistent?'invitation code':'sign-in code'}<input className="field" readOnly value={invite} onFocus={e=>e.target.select()}/></label><p>{persistent?'Single-use invitation valid for seven days.':'Share securely with that staff member only.'}</p><Link to={persistent?'/signup?role=clinic&invite=1':'/demo-login'}>{persistent?'Open account registration':'Open demo staff sign in'}</Link></div>}
        </form>
      </section>
      <h2>Clinics</h2>
      {directory.data?.clinics.map(c=><section key={c.id} className="mb-4 rounded-xl border border-line bg-white p-4"><h3 className="mt-0">{c.name} · {c.patients} patients</h3>
        {persistent&&<><p className="m-0">{c.email} · {c.address||'No address'} · {c.hours||'Hours not set'}</p><PhoneVerification token={token} clinicId={c.id} clinicPhone={c.phone} clinicVerified={c.phone_verified} onVerified={()=>void reload()}/><div className="flex gap-2 mb-3"><button className="btn btn-pen" onClick={()=>run(async()=>{const d=await call<DemoSession>('POST','/api/accounts/admin/clinic/'+c.id+'/open',token,{});adoptStaffSession(d);go('/clinic');})}>Manage patients</button><button className="btn" onClick={()=>{setEditing(c.id);setForm({name:c.name,phone:c.phone,email:c.email,address:c.address,hours:c.hours,registrationNumber:c.registration_number});window.scrollTo(0,0);}}>Edit clinic</button></div></>}
        {directory.data?.staff.filter(s=>s.clinic_id===c.id).map(s=><div key={s.id} className="flex items-center justify-between gap-3 border-t border-line py-2"><span>{s.name} · {s.role}</span>{s.enabled?<button className="btn" disabled={action.busy} onClick={()=>run(async()=>{await call('POST',base+'/staff/'+s.id+'/revoke',token,{});await reload();})}>Revoke access</button>:<span>Revoked / expired</span>}</div>)}</section>)}
      {directory.data?.clinics.length===0&&<p>No clinics yet. Create your first clinic above.</p>}
      <ClinicsFollowUp token={token}/>
      {persistent&&<section><h2>Account activity</h2><button className="btn" onClick={()=>void history.reload()}>Refresh activity</button><ul className="list-none p-0">{history.data?.events.map((e,i)=><li key={i} className="border-b border-line py-2">{e.action.replaceAll('.',' ').replaceAll('_',' ')} · {new Date(e.at).toLocaleString()}</li>)}</ul></section>}
    </>}
  </main></>;
}
