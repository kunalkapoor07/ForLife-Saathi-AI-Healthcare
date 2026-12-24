import { useState } from 'react';
import { call } from '../lib/http.ts';
import { useAction,useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { Link } from '../lib/router.tsx';
import { useClinic } from './ctx.tsx';
import { TEMPLATES } from '../../../shared/templates.ts';
import type { TemplateKey } from '../../../shared/types.ts';
import {Icon} from '../ui/icons.tsx';
import {stamp,longDate} from '../lib/dates.ts';
type Job={id:string;patient_id:string;name:string;language:'en'|'hi'|'kn';reminder_window:string;template_key:TemplateKey;custom_title:string|null;scheduled_on:string;next_attempt_on:string|null;status:string;attempts:number;outcome:string|null};
type Attempt={job_id:string;attempt:number;at:string;outcome:string;classification:string;status:string};
type Data={jobs:Job[];callbacks:{id:string;patient_id:string;name:string;created_at:string}[];history:Attempt[]};
const scripts={en:'Hello, this is Saathi from your clinic. May I remind you about your doctor-approved care plan? Do you need help?',hi:'नमस्ते, मैं आपके क्लिनिक से साथी हूँ। क्या मैं आपको डॉक्टर की देखभाल योजना याद दिला सकता हूँ? क्या आपको मदद चाहिए?',kn:'ನಮಸ್ಕಾರ, ನಾನು ನಿಮ್ಮ ಕ್ಲಿನಿಕ್‌ನ ಸಾಥಿ. ವೈದ್ಯರ ಆರೈಕೆ ಯೋಜನೆಯನ್ನು ನೆನಪಿಸಲೇ? ನಿಮಗೆ ಸಹಾಯ ಬೇಕೇ?'};
const label=(s:string)=>s.replaceAll('_',' ');
const title=(j:Job)=>j.custom_title??TEMPLATES[j.template_key]?.title.en??j.template_key;
export function Reminders(){
 const {demo,role,tick,say}=useClinic(),token=demo.sessions[role],base='/api/clinic/operations';
 const load=useLoad(()=>call<Data>('GET',base+'/reminders',token),[token,tick]),action=useAction();
 const [filter,setFilter]=useState('all'),[search,setSearch]=useState(''),[active,setActive]=useState(''),[outcome,setOutcome]=useState('understood'),[utterance,setUtterance]=useState(''),[classification,setClassification]=useState('');
 const jobs=load.data?.jobs??[],history=load.data?.history??[];
 const rows=jobs.filter(j=>(filter==='all'||j.status===filter)&&(j.name+' '+title(j)).toLowerCase().includes(search.toLowerCase()));
 const run=(fn:()=>Promise<unknown>)=>void action.run(async()=>{await fn();await load.reload();});
 const begin=(id:string)=>{setActive(id);setOutcome('understood');setUtterance('');setClassification('');};
 return <><div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="m-0 text-3xl">AI reminders</h1><p className="mt-1 text-soft">Consent-based care follow-ups · simulated calls only</p></div><button className="btn" onClick={()=>void load.reload()}>Refresh queue</button></div>
 <div className="grid grid-cols-2 gap-3 my-5 lg:grid-cols-4">{[['ready','Ready to call'],['queued','Scheduled'],['answered','Answered'],['handoff','Staff follow-up']].map(([k,v])=><button key={k} className="clinic-stat text-left" aria-pressed={filter===k} onClick={()=>setFilter(filter===k?'all':k!)}><p className="m-0 text-soft">{v}</p><strong className="text-3xl">{load.data?jobs.filter(j=>j.status===k).length:'—'}</strong></button>)}</div>
 {load.error&&<ErrorNote error={load.error}/>} {action.error&&<ErrorNote error={action.error}/>}
 {classification&&<p role="status" className="sheet p-3">Last simulated intent: {label(classification)}</p>}
 <section className="sheet p-4 mb-5"><h2 className="mt-0 text-xl">Callback requests ({load.data?.callbacks.length??0})</h2>{load.data?.callbacks.length===0&&<p className="m-0 text-soft">No pending requests.</p>}{load.data?.callbacks.map(r=><div key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3"><Link to={'/clinic/patients/'+r.patient_id}>{r.name}</Link><button className="btn" disabled={action.busy} onClick={()=>run(()=>call('POST',base+'/callbacks/'+r.id+'/resolve',token,{}))}>Mark handled</button></div>)}</section>
 <div className="flex flex-wrap items-end gap-3 mb-4"><label className="flex-1 min-w-[160px]">Search <input className="field" type="search" placeholder="Patient or care task" value={search} onChange={e=>setSearch(e.target.value)}/></label><label>Status<select className="field" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All reminders</option><option value="ready">Ready</option><option value="queued">Scheduled</option><option value="answered">Answered</option><option value="handoff">Staff follow-up</option><option value="cancelled">Cancelled</option></select></label></div>
 {load.loading&&!load.data&&<p role="status">Loading reminders…</p>}
 {load.data&&rows.length===0&&<div className="sheet p-5"><h2 className="m-0 text-xl">No matching reminders</h2><p>Patient consent and a dated, approved task are required. <Link to="/clinic/patients">Open patients</Link> to prepare care plans.</p></div>}
 {rows.map(j=><article key={j.id} className="sheet mb-3 p-4"><div className="flex flex-wrap justify-between items-center gap-3"><div><h3 className="m-0"><Link to={'/clinic/patients/'+j.patient_id}>{j.name}</Link></h3><p className="m-0">{title(j)}</p><p className="m-0 text-sm text-soft">{longDate(j.next_attempt_on??j.scheduled_on)} · {j.reminder_window} · {j.attempts}/3 attempts</p></div><div className="flex gap-2 items-center"><span className="tag" data-tone={j.status==='answered'?'done':undefined}>{label(j.status)}</span>{j.status==='ready'&&<button className="btn btn-pen" onClick={()=>active===j.id?setActive(''):begin(j.id)}><Icon name="phone"/>{active===j.id?'Close':'Simulate call'}</button>}</div></div>
 {j.outcome&&<p className="mt-2 mb-0 text-soft">Last outcome: {label(j.outcome)}</p>}
 {active===j.id&&j.status==='ready'&&<div className="border-t border-line mt-4 pt-4"><h3 className="mt-0">Voice agent simulation</h3><p lang={j.language} className="rounded-lg bg-wash p-3">{scripts[j.language]}</p><button className="btn" onClick={()=>{if('speechSynthesis' in window){const u=new SpeechSynthesisUtterance(scripts[j.language]);u.lang={en:'en-IN',hi:'hi-IN',kn:'kn-IN'}[j.language];speechSynthesis.cancel();speechSynthesis.speak(u);}}}><Icon name="speaker"/> Listen to greeting</button>
 <label className="block mt-3">Simulated response<select className="field" value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="understood">Understood</option><option value="needs_help">Needs help</option><option value="no_answer">No answer (retry)</option><option value="wrong_number">Wrong number</option><option value="stop">Stop reminders</option></select></label><label className="block mt-2">Or type a fictional reply for intent classification<input className="field" maxLength={500} value={utterance} onChange={e=>setUtterance(e.target.value)}/></label><button className="btn btn-pen mt-3" disabled={action.busy} onClick={()=>run(async()=>{const r=await call<{classification:string;status:string}>('POST',base+'/reminders/'+j.id+'/simulate',token,utterance.trim()?{utterance}:{outcome});setClassification(r.classification);setActive('');say('Simulated outcome saved: '+label(r.status));})}>Save simulated outcome</button></div>}
 {history.some(h=>h.job_id===j.id)&&<details className="mt-3"><summary className="font-medium text-pen">Call history</summary><ul className="list-none p-0">{history.filter(h=>h.job_id===j.id).map(h=><li key={h.attempt} className="border-t border-line py-2 text-sm">Attempt {h.attempt} · {stamp(h.at)} · {label(h.outcome)} · {label(h.classification)}</li>)}</ul></details>}
 </article>)}
 </>;
}
