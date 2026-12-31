import { PatientRegistration } from './PatientRegistration.tsx';
import { PatientSignupLink } from './PatientSignupLink.tsx';
import { ClinicPatientAccess } from './ClinicPatientAccess.tsx';
import { useEffect, useState } from 'react';
import { cameBack, Link } from '../lib/router.tsx';
import { keep, recall } from '../lib/kept.ts';
import { matchesPatient } from './FindPatient.tsx';
import { PatientImport } from './PatientImport.tsx';
import { longDate } from '../lib/dates.ts';
import { call } from '../lib/http.ts';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { Empty, ErrorNote } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { useClinic } from './ctx.tsx';
import { LoadError } from './LoadError.tsx';
import { LANG_EN, LIVES } from './words.ts';
const portalLabel={record_only:'Record only',invite_ready:'Invite ready',approval_pending:'Awaiting doctor approval',connected:'Connected'};
export function Patients(){
 const {api,tick,demo,role,me}=useClinic();
 const {data,error,reload}=useLoad(()=>api.patients(),[api,tick],[api,'patients']);
 // Back from a patient finds the list as it was left. A link to this page starts fresh.
 const [left]=useState(()=>cameBack()?recall<{q:string;filter:string}>(api,'patients-view'):null);
 const [q,setQ]=useState(left?.q??''),[importing,setImporting]=useState(false),[edit,setEdit]=useState(''),[add,setAdd]=useState(new URLSearchParams(location.search).get('add')==='1'),[filter,setFilter]=useState(left?.filter??'all');
 useEffect(()=>keep(api,'patients-view',{q,filter}),[api,q,filter]);
 const [issued,setIssued]=useState<{patientId:string;token:string}|null>(null);
 const [inviteTarget,setInviteTarget]=useState('');
 const inviteAction=useAction();
 const invitePatient=(patientId:string)=>{
   setInviteTarget(patientId);
   void inviteAction.run(async()=>{
     const {invite}=await call<{invite:string}>('POST','/api/clinic/operations/patients/'+patientId+'/invite',demo.sessions[role],{});
     setIssued({patientId,token:invite});
     await reload();
   });
 };
 const accessAction=useAction();
 const endAccess=(patientId:string,name:string)=>{
   if(!window.confirm(`End portal access for ${name}? The connected account, and family it shared this record with, can no longer open it. The record stays, and you can invite the patient again.`)) return;
   void accessAction.run(async()=>{
     await call('POST','/api/clinic/access/patients/'+patientId+'/disconnect',demo.sessions[role],{});
     await reload();
   });
 };
 const resetAction=useAction();
 const [reset,setReset]=useState<{patientId:string;username:string;code:string}|null>(null);
 const resetCode=(patientId:string)=>void resetAction.run(async()=>{
   setReset({patientId,...await call<{username:string;code:string}>('POST','/api/clinic/access/patients/'+patientId+'/reset-code',demo.sessions[role],{})});
 });
 const rows=(data??[]).filter(p=>matchesPatient(p,q)&&(filter==='all'||(filter==='overdue'?p.overdueTasks>0:filter==='open'?p.openTasks>0:filter==='completed'?p.confirmedTasks>0&&p.openTasks===0:!p.phoneVerified)));
 return <><div className="clinic-page-heading"><div><h1>Patients</h1><p>{data?data.length:'–'} registered · fictional care records</p></div><div className="flex flex-wrap gap-2"><Link className="btn" to="/clinic/patients/vaccines">Vaccines to discuss</Link>{data&&<button className="btn" aria-expanded={importing} onClick={()=>{setAdd(false);setImporting(!importing);}}>Import a list</button>}<button className="btn btn-pen" onClick={()=>{setImporting(false);setAdd(!add);}}><Icon name={add?'close':'plus'}/>{add?'Close registration':'Add patient'}</button></div></div>
 {importing&&data&&<PatientImport known={data} onClose={()=>setImporting(false)} onSaved={reload}/>}
 {add&&<PatientRegistration onSaved={()=>{if(demo.persistent)setAdd(false);void reload();}}/>}
 {demo.persistent&&<ClinicPatientAccess onReviewed={reload}/>}
 <div className="clinic-tools clinic-tools-form clinic-tools-short"><label className="clinic-search"><span className="sr-only">Search by name, phone or ID</span><span className="clinic-search-field"><Icon name="search" size={18}/><input type="search" className="field" placeholder="Name, phone or ID" value={q} onChange={e=>setQ(e.target.value)}/></span></label><label><span>Filter</span><select className="field" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All patients</option><option value="open">Open care tasks</option><option value="overdue">Overdue care</option><option value="completed">Completed care</option>{demo.persistent&&<option value="unverified">Unverified phone</option>}</select></label></div>
 {error&&<LoadError error={error} onRetry={reload} what="load the patients" old={!!data}/>}
 {!data&&!error&&<Loading label="Loading patients…" rows={6}/>}
 {data&&rows.length>0&&<ul className="clinic-rows">{rows.map(p=><li key={p.id}><div className="grid gap-x-3 gap-y-2 items-center md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]"><div><Link to={`/clinic/patients/${p.id}`} className="text-lg font-bold">{p.name}</Link><p className="mt-0.5 mb-0 text-sm text-soft">{p.age} years · {LANG_EN[p.language]} · {LIVES[p.livesWith].toLowerCase()}</p>{demo.persistent&&<p className="m-0 text-sm">{p.phone} <span className="tag" data-tone={p.phoneVerified?'done':'quiet'}>{p.phoneVerified?'Verified':'Unverified'}</span> <span className="tag">{portalLabel[p.portalStatus??'record_only']}</span></p>}</div><p className="m-0 flex flex-wrap items-baseline gap-x-3 gap-y-1">{p.openTasks===0&&p.confirmedTasks===0?<span className="text-soft">No care tasks yet</span>:<span>{p.openTasks} open · {p.confirmedTasks} confirmed</span>}{p.overdueTasks>0&&<span className="tag" data-tone="late">{p.overdueTasks} overdue</span>}{p.nextDueOn&&<span className="text-sm text-soft">{p.nextDueOn<me.today?'Due since':'Next due'} {longDate(p.nextDueOn)}</span>}</p><div className="flex flex-wrap gap-2"><Link to={`/clinic/patients/${p.id}/plan`} className="btn" aria-label={`New plan for ${p.name}`}>New plan</Link>{demo.persistent&&p.portalStatus!=='connected'&&p.portalStatus!=='approval_pending'&&<button className="btn" disabled={inviteAction.busy} onClick={()=>invitePatient(p.id)}>{p.portalStatus==='invite_ready'?'Issue new invite':'Invite patient'}</button>}
 <button className="btn btn-plain" onClick={()=>setEdit(edit===p.id?'':p.id)}>{edit===p.id?'Close':'Manage'}</button></div></div>
 {inviteTarget===p.id&&inviteAction.error&&<ErrorNote error={inviteAction.error}/>}
 {issued?.patientId===p.id&&p.portalStatus!=='connected'&&<PatientSignupLink key={issued.token} token={issued.token}/>}
 {edit===p.id&&role==='doctor'&&p.portalStatus==='connected'&&<div className="mt-3"><p className="mt-0 mb-2 text-sm">Lost password and recovery code? Check who you are speaking to, then give them a one-time code.</p><button type="button" className="btn min-h-11" disabled={resetAction.busy} onClick={()=>resetCode(p.id)}>Help with sign-in</button>{resetAction.error&&<ErrorNote error={resetAction.error}/>}
 {reset?.patientId===p.id&&<div role="status" className="my-3 rounded-xl border border-line p-3"><p className="m-0">Username <strong>{reset.username}</strong></p><p className="my-1">One-time code <strong className="font-mono text-lg">{reset.code}</strong></p><p className="m-0 text-sm">On the sign-in page they choose “Forgot password?” and enter both. The code works once, for one hour. You will not see their new password.</p></div>}
 <p className="mt-4 mb-2 text-sm">Approved the wrong account? End its access, then invite the patient again.</p><button type="button" className="btn" disabled={accessAction.busy} onClick={()=>endAccess(p.id,p.name)}>End portal access</button>{accessAction.error&&<ErrorNote error={accessAction.error}/>}</div>}
 {edit===p.id&&<PatientRegistration key={p.id} patient={p} onSaved={()=>{setEdit('');void reload();}}/>}</li>)}</ul>}
 {data&&!rows.length&&(data.length
  ? <Empty icon="search" title="No matching patients" action={<button className="btn" onClick={()=>{setQ('');setFilter('all');}}>Show all patients</button>}>Try another name, or fewer letters.</Empty>
  : <Empty icon="people" title="No patients yet" action={!add&&<button className="btn" onClick={()=>setAdd(true)}>Add the first patient</button>}>Add a patient, then write their first plan.</Empty>)}</>;
}
