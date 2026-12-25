import {call} from '../lib/http.ts';
import {useLoad} from '../lib/useLoad.ts';
import {useAction} from '../lib/useLoad.ts';
import {longDate} from '../lib/dates.ts';
import {TEMPLATES} from '../../../shared/templates.ts';
import type {TemplateKey} from '../../../shared/types.ts';
import {PatientError} from './parts.tsx';
import {ContactPreferences} from './ContactPreferences.tsx';
import type {PatientCtx} from './usePatient.ts';
import {Icon} from '../ui/icons.tsx';
const words={
en:{title:'My reminders',none:'No reminders scheduled yet.',appointment:'Appointment reminder',queued:'Scheduled',ready:'Due now',answered:'Answered',cancelled:'Cancelled',handoff:'Clinic follow-up',morning:'Morning',afternoon:'Afternoon',evening:'Evening',simulation:'Reminder calls are simulated in this prototype.',callback:'Request a call back',callbackSent:'Call request sent'},
hi:{title:'मेरे रिमाइंडर',none:'अभी कोई रिमाइंडर तय नहीं है।',appointment:'अपॉइंटमेंट का रिमाइंडर',queued:'तय है',ready:'अभी देय',answered:'उत्तर दिया',cancelled:'रद्द',handoff:'क्लिनिक से संपर्क',morning:'सुबह',afternoon:'दोपहर',evening:'शाम',simulation:'इस प्रोटोटाइप में कॉल का केवल प्रदर्शन है।',callback:'कॉल बैक का अनुरोध करें',callbackSent:'कॉल अनुरोध भेजा गया'},
kn:{title:'ನನ್ನ ಜ್ಞಾಪನೆಗಳು',none:'ಇನ್ನೂ ಜ್ಞಾಪನೆಗಳಿಲ್ಲ.',appointment:'ಭೇಟಿಯ ಜ್ಞಾಪನೆ',queued:'ನಿಗದಿಯಾಗಿದೆ',ready:'ಈಗ ಬಾಕಿ',answered:'ಉತ್ತರಿಸಲಾಗಿದೆ',cancelled:'ರದ್ದಾಗಿದೆ',handoff:'ಕ್ಲಿನಿಕ್ ಅನುಸರಣೆ',morning:'ಬೆಳಿಗ್ಗೆ',afternoon:'ಮಧ್ಯಾಹ್ನ',evening:'ಸಂಜೆ',simulation:'ಈ ಮಾದರியில் ಕರೆಗಳನ್ನು ಅನುಕರಿಸಲಾಗುತ್ತದೆ.',callback:'ಕರೆ ಮಾಡಲು ವಿನಂತಿಸಿ',callbackSent:'ಕರೆ ವಿನಂತಿ ಕಳುಹಿಸಲಾಗಿದೆ'}
};
export const reminderTitle=(lang:PatientCtx['lang'])=>words[lang].title;
type Job={id:string;scheduled_on:string;next_attempt_on:string|null;status:'queued'|'ready'|'answered'|'cancelled'|'handoff';template_key:TemplateKey|null;custom_title:string|null;appointment_id:string|null;appointment_day:string|null;appointment_slot:string|null;reminder_window:'morning'|'afternoon'|'evening'};
export function PatientReminders({ctx}:{ctx:PatientCtx}){
 const w=words[ctx.lang],load=useLoad(()=>call<{jobs:Job[]}>('GET','/api/p/operations/reminders',ctx.token),[ctx.token]);
 const callback=useAction();
 const requestCallback=()=>void callback.run(async()=>{
   await call('POST','/api/p/operations/callback',ctx.token,{});
   await load.reload();
 });
 return <><h1>{w.title}</h1><p className="rounded-xl bg-white border border-line p-3 text-soft">{w.simulation}</p>{load.error&&<PatientError error={load.error} t={ctx.t} onRetry={()=>void load.reload()}/>}
 {load.loading&&!load.data&&<p role="status">{ctx.t('loading')}…</p>}{load.data?.jobs.length===0&&<p className="sheet p-4">{w.none}</p>}
 {load.data&&load.data.jobs.length > 0&&<ul className="grid gap-3 list-none p-0">{load.data.jobs.map(j=><li key={j.id} className="sheet flex items-start gap-3 p-4"><Icon name={j.appointment_id?'calendar':'bell'} size={24}/><div className="min-w-0">
   <strong>{j.appointment_id?w.appointment:j.custom_title||(j.template_key?TEMPLATES[j.template_key]?.title[ctx.lang]:null)||ctx.t('next')}</strong>
   {j.appointment_day&&<p className="m-0">{longDate(j.appointment_day,ctx.lang)} · {j.appointment_slot}</p>}
   <p className="m-0">{longDate(j.next_attempt_on??j.scheduled_on,ctx.lang)} · {w[j.reminder_window]} · {w[j.status]}</p>
 </div></li>)}</ul>}
 <div className="mt-4"><button className="btn btn-xl w-full" disabled={callback.busy} onClick={requestCallback}><Icon name="phone"/>{callback.busy ? '...' : w.callback}</button></div>
 {callback.error&&<PatientError error={callback.error} t={ctx.t} onRetry={()=>void load.reload()}/>}
 <ContactPreferences ctx={ctx} onSaved={()=>void load.reload()}/></>;
}
