import { useState } from 'react';
import { call } from '../lib/http.ts';
import { useAction,useLoad } from '../lib/useLoad.ts';
import { Empty, ErrorNote } from '../ui/common.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { Link } from '../lib/router.tsx';
import { useClinic } from './ctx.tsx';
import { LoadError } from './LoadError.tsx';
import { TEMPLATES } from '../../../shared/templates.ts';
import type { AppointmentStatus, TemplateKey } from '../../../shared/types.ts';
import {Icon} from '../ui/icons.tsx';
import {stamp,longDate} from '../lib/dates.ts';
import { LANG_EN } from './words.ts';
type Job={id:string;patient_id:string;name:string;language:'en'|'hi'|'kn';reminder_window:string;template_key:TemplateKey|null;custom_title:string|null;appointment_id:string|null;appointment_day:string|null;appointment_slot:string|null;appointment_status:AppointmentStatus|null;scheduled_on:string;next_attempt_on:string|null;status:string;attempts:number;outcome:string|null};
type Attempt={job_id:string;attempt:number;at:string;outcome:string;classification:string;status:string};
type Data={jobs:Job[];callbacks:unknown[];history:Attempt[]};
const scripts={
 en:{care:'Hello, this is Saathi from your clinic. This is a care plan reminder. Do you need help?',appointment:'Hello, this is Saathi from your clinic. This is a reminder about an upcoming appointment. Do you need help?',understood:'Thank you. Goodbye.',needs_help:'I’ll ask the clinic team to follow up.',stop:'I’ll stop reminder calls. You can change your preferences any time.'},
 hi:{care:'नमस्ते, मैं आपके क्लिनिक से साथी हूँ। यह आपकी देखभाल योजना का रिमाइंडर है। क्या आपको मदद चाहिए?',appointment:'नमस्ते, मैं आपके क्लिनिक से साथी हूँ। यह आपकी आने वाली अपॉइंटमेंट का रिमाइंडर है। क्या आपको मदद चाहिए?',understood:'धन्यवाद। नमस्ते।',needs_help:'मैं क्लिनिक टीम से आपसे संपर्क करने के लिए कहूँगा।',stop:'रिमाइंडर कॉल बंद कर दिए जाएँगे। आप अपनी पसंद कभी भी बदल सकते हैं।'},
 kn:{care:'ನಮಸ್ಕಾರ, ನಾನು ನಿಮ್ಮ ಕ್ಲಿನಿಕ್‌ನ ಸಾಥಿ. ಇದು ನಿಮ್ಮ ಆರೈಕೆ ಯೋಜನೆಯ ಜ್ಞಾಪನೆ. ನಿಮಗೆ ಸಹಾಯ ಬೇಕೇ?',appointment:'ನಮಸ್ಕಾರ, ನಾನು ನಿಮ್ಮ ಕ್ಲಿನಿಕ್‌ನ ಸಾಥಿ. ಇದು ನಿಮ್ಮ ಮುಂಬರುವ ಭೇಟಿಯ ಜ್ಞಾಪನೆ. ನಿಮಗೆ ಸಹಾಯ ಬೇಕೇ?',understood:'ಧನ್ಯವಾದಗಳು. ವಿದಾಯ.',needs_help:'ನಿಮ್ಮನ್ನು ಸಂಪರ್ಕಿಸಲು ಕ್ಲಿನಿಕ್ ತಂಡಕ್ಕೆ ತಿಳಿಸುತ್ತೇನೆ.',stop:'ಜ್ಞಾಪನೆ ಕರೆಗಳನ್ನು ನಿಲ್ಲಿಸುತ್ತೇನೆ. ನಿಮ್ಮ ಆದ್ಯತೆಗಳನ್ನು ಯಾವಾಗ ಬೇಕಾದರೂ ಬದಲಾಯಿಸಬಹುದು.'},
};
const summary = [{ status: 'ready', name: 'due now' }, { status: 'queued', name: 'scheduled' }, { status: 'answered', name: 'simulated answers' }, { status: 'handoff', name: 'passed to staff' }] as const;
const label=(s:string)=>s.replaceAll('_',' ');
const title=(j:Job)=>j.appointment_id?'Appointment reminder':j.custom_title??(j.template_key?TEMPLATES[j.template_key]?.title.en:null)??'Care reminder';
// A reminder's own state. It says nothing about the visit, and an answer only ever comes from the simulator.
const STATUS:Record<string,string>={ready:'Reminder due now',queued:'Reminder scheduled',answered:'Simulated answer',handoff:'Passed to staff',cancelled:'Reminder cancelled'};
const OUTCOME:Record<string,string>={understood:'Understood',needs_help:'Needs help',no_answer:'No answer',wrong_number:'Wrong number',stop:'Asked to stop reminders'};
const VISIT:Record<AppointmentStatus,string>={booked:'Booked',completed:'Completed',cancelled:'Cancelled',no_show:'No-show'};
const readAloud=(text:string,language:Job['language'])=>{
 if(!('speechSynthesis' in window)) return;
 const utterance=new SpeechSynthesisUtterance(text);
 utterance.lang={en:'en-IN',hi:'hi-IN',kn:'kn-IN'}[language];
 speechSynthesis.cancel();
 speechSynthesis.speak(utterance);
};
export function Reminders(){
 const {api,demo,role,tick,say}=useClinic(),token=demo.sessions[role],base='/api/clinic/operations';
 const load=useLoad(()=>call<Data>('GET',base+'/reminders',token),[token,tick],[api,'reminders']),action=useAction();
 const [filter,setFilter]=useState('all'),[search,setSearch]=useState(''),[active,setActive]=useState(''),[outcome,setOutcome]=useState('understood'),[utterance,setUtterance]=useState(''),[classification,setClassification]=useState('');
 const [source,setSource]=useState('all');
 const jobs=load.data?.jobs??[],history=load.data?.history??[];
 const canSimulate = !demo.persistent;
 const rows=jobs.filter(j=>(filter==='all'||j.status===filter)&&(source==='all'||source===(j.appointment_id?'appointments':'care'))&&(j.name+' '+title(j)).toLowerCase().includes(search.trim().toLowerCase()));
 const run=(fn:()=>Promise<unknown>)=>void action.run(async()=>{await fn();await load.reload();});
 const begin=(id:string)=>{setActive(id);setOutcome('understood');setUtterance('');setClassification('');};
 const filtered=filter!=='all'||source!=='all'||search.trim()!=='';
 const clear=()=>{setFilter('all');setSource('all');setSearch('');};
 return <><div className="clinic-page-heading"><div><h1>Reminders</h1><p>For patients who agreed to reminders. {canSimulate ? 'You can simulate a call here. No phone calls are placed.' : 'This workspace only tracks when a reminder is due. It does not call or message patients. Calls can be simulated in the clinic demo.'}</p></div><button className="btn" onClick={()=>void load.reload()}>Refresh queue</button></div>
 <p className="clinic-also !mt-0 mb-2"><strong className="text-ink">Callbacks</strong><span>{load.data?`${load.data.callbacks.length} waiting. Staff handle them in the follow-up list.`:'Staff handle these in the follow-up list.'}</span><Link to="/clinic?followup=callbacks">Open callbacks</Link></p>
 {load.error&&<LoadError error={load.error} onRetry={load.reload} what="load the reminders" old={!!load.data}/>} {action.error&&<ErrorNote error={action.error}/>}
 {classification&&<p role="status" className="banner mb-3">Last simulated intent: {label(classification)}</p>}
 {load.loading&&!load.data&&<Loading label="Loading reminders…"/>}
 {load.data&&jobs.length===0&&<Empty icon="bell" title="No reminders scheduled yet" action={<><Link to="/clinic/appointments?book=1" className="btn">Book appointment</Link><Link to="/clinic/patients" className="btn">See all patients</Link></>}>A reminder appears here by itself when two things are true: the patient turned reminders on in their own page, and they have a booked visit or an approved task with a date.</Empty>}
 {jobs.length>0&&<section className="clinic-tools" aria-labelledby="reminder-queue">
  <div className="clinic-tools-title"><h2 id="reminder-queue">Reminder queue</h2><p role="status">{`${rows.length} of ${jobs.length} reminders`}</p>{filtered&&<button className="btn btn-plain" onClick={clear}>Clear filters</button>}</div>
  <div role="group" aria-label="Reminders by status" className="clinic-figures !mt-0 !mb-2">{summary.map(({status,name})=><button key={status} aria-pressed={filter===status} onClick={()=>setFilter(filter===status?'all':status)}><strong>{jobs.filter(j=>j.status===status).length}</strong> {name}</button>)}</div>
  <div className="clinic-tools-form"><label className="clinic-search"><span className="sr-only">Search</span><span className="clinic-search-field"><Icon name="search" size={18}/><input className="field" type="search" placeholder="Patient, care task or appointment" value={search} onChange={e=>setSearch(e.target.value)}/></span></label><label><span>Status</span><select className="field" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All reminders</option><option value="ready">Due now</option><option value="queued">Scheduled</option><option value="answered">Simulated answer</option><option value="handoff">Passed to staff</option><option value="cancelled">Cancelled</option></select></label><label><span>Reminder type</span><select className="field" value={source} onChange={event=>setSource(event.target.value)}><option value="all">All types</option><option value="appointments">Appointments</option><option value="care">Care tasks</option></select></label></div>
 </section>}
 {jobs.length>0&&rows.length===0&&<Empty icon="search" title="No matching reminders" action={<button className="btn" onClick={clear}>Show all reminders</button>}>Try a different search, status or type.</Empty>}
 {rows.map(j=><article key={j.id} className="sheet mb-3 p-4"><div className="flex flex-wrap justify-between items-center gap-3"><div><h3 className="m-0"><Link to={'/clinic/patients/'+j.patient_id}>{j.name}</Link></h3><p className="m-0">{title(j)}{j.appointment_day&&` · ${longDate(j.appointment_day)}, ${j.appointment_slot} IST`}</p>{j.appointment_day&&j.appointment_status&&<p className="m-0">Visit status: {VISIT[j.appointment_status]}</p>}{j.appointment_id&&!j.appointment_day&&<p className="m-0">This visit was moved, so this reminder stopped.</p>}<p className="m-0 text-sm text-soft">{longDate(j.next_attempt_on??j.scheduled_on)} · {j.reminder_window} · {LANG_EN[j.language]}{canSimulate&&` · ${j.attempts}/3 simulated attempts`}</p></div><div className="flex gap-2 items-center"><span className="tag" data-tone={j.status==='answered'?'done':undefined}>{STATUS[j.status]??label(j.status)}</span>{canSimulate&&j.status==='ready'&&<button className="btn btn-pen" aria-expanded={active===j.id} onClick={()=>active===j.id?setActive(''):begin(j.id)}><Icon name="phone"/>{active===j.id?'Close':'Simulate call'}</button>}</div></div>
 {j.outcome&&<p className="mt-2 mb-0 text-soft">Last simulated outcome: {OUTCOME[j.outcome]??label(j.outcome)}</p>}
 {canSimulate&&active===j.id&&j.status==='ready'&&<div className="border-t border-line mt-4 pt-4"><h3 className="mt-0">Voice agent simulation</h3><p lang={j.language} className="rounded-lg bg-wash p-3">{scripts[j.language][j.appointment_id?'appointment':'care']}</p>{'speechSynthesis' in window&&<button className="btn" onClick={()=>readAloud(scripts[j.language][j.appointment_id?'appointment':'care'],j.language)}><Icon name="speaker"/> Listen to greeting</button>}
 <label className="block mt-3">Simulated response<select className="field" value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="understood">Understood</option><option value="needs_help">Needs help</option><option value="no_answer">No answer (retry)</option><option value="wrong_number">Wrong number</option><option value="stop">Stop reminders</option></select></label><label className="block mt-2">Or type a fictional reply for intent classification<input className="field" maxLength={500} value={utterance} onChange={e=>setUtterance(e.target.value)}/></label><button className="btn btn-pen mt-3" disabled={action.busy} onClick={()=>run(async()=>{const r=await call<{classification:string;status:string}>('POST',base+'/reminders/'+j.id+'/simulate',token,utterance.trim()?{utterance}:{outcome});setClassification(r.classification);setActive('');say('Simulated outcome saved: '+(STATUS[r.status]??label(r.status))+'.');})}>Save simulated outcome</button></div>}
 {j.outcome&&['understood','needs_help','stop'].includes(j.outcome)&&<p lang={j.language} className="mt-2 mb-0 rounded-lg bg-wash p-3">{scripts[j.language][j.outcome as 'understood'|'needs_help'|'stop']}</p>}
 {history.some(h=>h.job_id===j.id)&&<details className="mt-3"><summary className="font-medium text-pen">Simulated call history</summary><ul className="list-none p-0">{history.filter(h=>h.job_id===j.id).map(h=><li key={h.attempt} className="border-t border-line py-2 text-sm">Attempt {h.attempt} · {stamp(h.at)} · {OUTCOME[h.outcome]??label(h.outcome)} · {label(h.classification)}</li>)}</ul></details>}
 </article>)}
 </>;
}
