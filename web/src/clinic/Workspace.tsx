import { useState } from 'react';
import { call } from '../lib/http.ts';
import { go, Link, usePath } from '../lib/router.tsx';
import { adoptStaffSession, type DemoSession } from '../lib/session.ts';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote, PrototypeLabel, Wordmark } from '../ui/common.tsx';

type Directory={clinics:{id:string;name:string;patients:number}[];staff:{id:string;clinic_id:string;name:string;role:string;enabled:boolean}[]};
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
  const action=useAction();
  const directory=useLoad(()=>token && path==='/admin'?call<Directory>('GET',base+'/clinics',token):Promise.resolve(null),[token,path]);
  const save=(t:string)=>{sessionStorage.setItem(key,t);setToken(t);};
  const run=(fn:()=>Promise<void>)=>void action.run(fn);
  return <><PrototypeLabel/><main className="mx-auto max-w-[920px] px-5 py-8">
    <div className="flex flex-wrap justify-between gap-3"><Wordmark/><nav className="flex gap-4"><Link to="/admin">Admin</Link><Link to="/login">Staff sign in</Link><Link to="/">Home</Link></nav></div>
    <h1 className="text-3xl">{path==='/login'?'Clinic staff sign in':'Multi-clinic workspace'}</h1>
    <p>Fictional records only. Private demo workspaces and access codes expire after 24 hours.</p>
    {action.error&&<ErrorNote error={action.error}/>}
    {path==='/login'?<form className="max-w-[540px]" onSubmit={e=>{e.preventDefault();run(async()=>{const d=await call<DemoSession>('POST',base+'/staff-login',undefined,{code:entry.trim()});adoptStaffSession(d);go('/clinic');});}}>
      <label className="block font-semibold">Staff access code<input className="field mt-1" required autoComplete="off" type="password" value={entry} onChange={e=>setEntry(e.target.value)}/></label><button className="btn btn-pen mt-4" disabled={action.busy}>Sign in</button>
    </form>:!token?<section className="max-w-[540px]">
      <button className="btn btn-pen" disabled={action.busy} onClick={()=>run(async()=>{const r=await call<{token:string}>('POST',base+'/start',undefined,{});save(r.token);setCreated(r.token);})}>Create private admin workspace</button>
      <form className="mt-7" onSubmit={e=>{e.preventDefault();run(async()=>{await call('GET',base+'/clinics',entry.trim());save(entry.trim());});}}>
        <label className="block font-semibold">Existing admin access code<input required type="password" autoComplete="off" className="field mt-1" value={entry} onChange={e=>setEntry(e.target.value)}/></label><button className="btn mt-4" disabled={action.busy}>Open workspace</button>
      </form>
    </section>:<>
      <button className="btn" onClick={()=>{sessionStorage.removeItem(key);setToken('');setCreated('');setInvite('');}}>Sign out</button>
      {created&&<section className="my-4 border-2 border-pen rounded-xl bg-white p-4"><h2 className="mt-0">Save your admin access code</h2><p>Copy this private code before you leave the page.</p><input className="field" aria-label="Admin access code" readOnly value={created} onFocus={e=>e.target.select()}/><button className="btn mt-2" onClick={()=>setCreated('')}>I have saved it</button></section>}
      {directory.error&&<ErrorNote error={directory.error} onRetry={()=>void directory.reload()}/>}
      <section className="mt-5 grid gap-4 md:grid-cols-2">
        <form className="rounded-xl border border-line bg-white p-4" onSubmit={e=>{e.preventDefault();run(async()=>{await call('POST',base+'/clinics',token,{name});setName('');await directory.reload();});}}>
          <h2 className="mt-0">Add clinic</h2><label className="block">Clinic name<input className="field mt-1" required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label><button className="btn btn-pen mt-3" disabled={action.busy}>Create clinic</button>
        </form>
        <form className="rounded-xl border border-line bg-white p-4" onSubmit={e=>{e.preventDefault();run(async()=>{const v=await call<{code:string}>('POST',base+'/clinics/'+clinic+'/staff',token,{name:staff,role});setInvite(v.code);setStaff('');await directory.reload();});}}>
          <h2 className="mt-0">Invite staff</h2><label>Clinic<select className="field" required value={clinic} onChange={e=>setClinic(e.target.value)}><option value="">Select a clinic</option>{directory.data?.clinics.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Staff name<input className="field" required maxLength={120} value={staff} onChange={e=>setStaff(e.target.value)}/></label>
          <label>Role<select className="field" value={role} onChange={e=>setRole(e.target.value as typeof role)}><option value="coordinator">Coordinator</option><option value="doctor">Doctor</option></select></label>
          <button className="btn btn-pen mt-3" disabled={action.busy||!clinic}>Generate staff code</button>
          {invite&&<div className="mt-3"><label>Private staff sign-in code<input className="field" readOnly value={invite} onFocus={e=>e.target.select()}/></label><p>Share securely with that staff member only.</p><Link to="/login">Open staff sign in</Link></div>}
        </form>
      </section>
      <h2>Clinics</h2>
      {directory.data?.clinics.map(c=><section key={c.id} className="mb-4 rounded-xl border border-line bg-white p-4"><h3 className="mt-0">{c.name} · {c.patients} patients</h3>{directory.data?.staff.filter(s=>s.clinic_id===c.id).map(s=><div key={s.id} className="flex items-center justify-between gap-3 border-t border-line py-2"><span>{s.name} · {s.role}</span>{s.enabled?<button className="btn" disabled={action.busy} onClick={()=>run(async()=>{await call('POST',base+'/staff/'+s.id+'/revoke',token,{});await directory.reload();})}>Revoke access</button>:<span>Revoked</span>}</div>)}</section>)}
      {directory.data?.clinics.length===0&&<p>No clinics yet. Create your first clinic above.</p>}
    </>}
  </main></>;
}
