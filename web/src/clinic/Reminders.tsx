import { useState } from 'react';
import { call } from '../lib/http.ts';
import { useAction,useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { Link } from '../lib/router.tsx';
import { useClinic } from './ctx.tsx';
import { TEMPLATES } from '../../../shared/templates.ts';
import type { TemplateKey } from '../../../shared/types.ts';
type Job={id:string;patient_id:string;name:string;language:'en'|'hi'|'kn';reminder_window:string;template_key:TemplateKey;custom_title:string|null;scheduled_on:string;next_attempt_on:string|null;status:string;attempts:number;outcome:string|null};
type Data={jobs:Job[];callbacks:{id:string;patient_id:string;name:string;created_at:string}[]};
const scripts={en:'Hello, this is Saathi from your clinic. May I remind you about your doctor-approved care plan? Do you need help?',hi:'नमस्ते, मैं आपके क्लिनिक से साथी हूँ। क्या मैं आपको डॉक्टर की देखभाल योजना याद दिला सकता हूँ? क्या आपको मदद चाहिए?',kn:'ನಮಸ್ಕಾರ, ನಾನು ನಿಮ್ಮ ಕ್ಲಿನಿಕ್‌ನ ಸಾಥಿ. ವೈದ್ಯರ ಆರೈಕೆ ಯೋಜನೆಯನ್ನು ನೆನಪಿಸಲೇ? ನಿಮಗೆ ಸಹಾಯ ಬೇಕೇ?'};
export function Reminders(){
  const {demo,role,tick}=useClinic();const token=demo.sessions[role], base='/api/clinic/operations';
  const load=useLoad(()=>call<Data>('GET',base+'/reminders',token),[token,tick]);
  const action=useAction();const [outcome,setOutcome]=useState('understood');const [utterance,setUtterance]=useState('');const [classification,setClassification]=useState('');
  const run=(fn:()=>Promise<unknown>)=>void action.run(async()=>{await fn();await load.reload();});
  return <><h1 className="text-3xl">Reminder centre</h1><p>Automatic queue for consented patients with dated, doctor-approved tasks. Calls are simulated only: no telephone network or patient data is transmitted.</p>
    <button className="btn btn-pen" onClick={()=>void load.reload()}>Refresh due reminders</button>
    {load.error&&<ErrorNote error={load.error}/>}
    {action.error&&<ErrorNote error={action.error}/>}
    <h2>Staff callback requests ({load.data?.callbacks.length??0})</h2>
    {load.data?.callbacks.map(r=><div key={r.id} className="flex items-center justify-between gap-3 border-b border-line bg-white p-3"><Link to={'/clinic/patients/'+r.patient_id}>{r.name}</Link><button className="btn" disabled={action.busy} onClick={()=>run(()=>call('POST',base+'/callbacks/'+r.id+'/resolve',token,{}))}>Mark handled</button></div>)}
    <h2>Scheduled and completed reminders</h2>{classification&&<p role="status">AI intent: {classification.replaceAll('_',' ')}</p>}
    {load.data?.jobs.length===0&&<p>No reminders. A patient must opt in from their portal and have an approved task with a due date.</p>}
    {load.data?.jobs.map(j=><article key={j.id} className="mb-3 rounded-xl border border-line bg-white p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="m-0"><Link to={'/clinic/patients/'+j.patient_id}>{j.name}</Link></h3><span className="tag">{j.status}</span></div><p>{j.custom_title??TEMPLATES[j.template_key]?.title.en??j.template_key} · {j.next_attempt_on??j.scheduled_on} · {j.reminder_window} · attempts {j.attempts}/3</p>{j.outcome&&<p>Last simulated outcome: {j.outcome.replaceAll('_',' ')}</p>}
    {j.status==='ready'&&<><p lang={j.language} className="rounded-lg bg-cream p-3">{scripts[j.language]}</p><button className="btn" onClick={()=>{if('speechSynthesis' in window){const u=new SpeechSynthesisUtterance(scripts[j.language]);u.lang={en:'en-IN',hi:'hi-IN',kn:'kn-IN'}[j.language];speechSynthesis.cancel();speechSynthesis.speak(u);}}}>Listen to demo greeting</button><label className="block mt-3">Simulated response<select className="field" value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="understood">Understood</option><option value="needs_help">Needs help</option><option value="no_answer">No answer</option><option value="wrong_number">Wrong number</option><option value="stop">Stop reminders</option></select></label><label className="block mt-2">Or type a fictional patient reply for AI intent classification<input className="field" maxLength={500} value={utterance} onChange={e=>setUtterance(e.target.value)}/></label><button className="btn btn-pen mt-2" disabled={action.busy} onClick={()=>run(async()=>{const r=await call<{classification:string}>('POST',base+'/reminders/'+j.id+'/simulate',token,utterance.trim()?{utterance}:{outcome});setClassification(r.classification);setUtterance('');})}>Simulate call outcome</button></>}
    </article>)}
  </>;
}
