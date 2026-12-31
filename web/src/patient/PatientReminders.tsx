import {call} from '../lib/http.ts';
import {useLoad} from '../lib/useLoad.ts';
import {longDate,weekday} from '../lib/dates.ts';
import {TEMPLATES} from '../../../shared/templates.ts';
import type {AppointmentStatus,TemplateKey} from '../../../shared/types.ts';
import {DayLeaf,PatientError,visitDate} from './parts.tsx';
import {ContactPreferences} from './ContactPreferences.tsx';
import {ownerWords} from './ownerWords.ts';
import type {PatientCtx} from './usePatient.ts';
import {Empty} from '../ui/common.tsx';
import {Loading} from '../ui/skeletons.tsx';
const words={
en:{none:'No reminders scheduled yet.',appointment:'Appointment reminder',queued:'Scheduled',ready:'Due now',answered:'Answered in a demo call',cancelled:'Reminder cancelled',visit:'Visit',moved:'This visit was moved, so this reminder stopped.',visits:{booked:'Booked',completed:'Completed',cancelled:'Cancelled',no_show:'Missed'},handoff:'Clinic follow-up',morning:'Morning',afternoon:'Afternoon',evening:'Evening',simulation:'Reminder calls are simulated in this prototype.'},
hi:{none:'अभी कोई रिमाइंडर तय नहीं है।',appointment:'अपॉइंटमेंट का रिमाइंडर',queued:'तय है',ready:'अभी देय',answered:'डेमो कॉल में उत्तर दिया',cancelled:'रिमाइंडर रद्द',visit:'अपॉइंटमेंट',moved:'इस अपॉइंटमेंट का समय बदल गया, इसलिए यह रिमाइंडर बंद हो गया।',visits:{booked:'बुक की गई',completed:'पूरी हुई',cancelled:'रद्द हुई',no_show:'छूट गई'},handoff:'क्लिनिक से संपर्क',morning:'सुबह',afternoon:'दोपहर',evening:'शाम',simulation:'इस प्रोटोटाइप में कॉल का केवल प्रदर्शन है।'},
kn:{none:'ಇನ್ನೂ ಜ್ಞಾಪನೆಗಳಿಲ್ಲ.',appointment:'ಭೇಟಿಯ ಜ್ಞಾಪನೆ',queued:'ನಿಗದಿಯಾಗಿದೆ',ready:'ಈಗ ಬಾಕಿ',answered:'ಡೆಮೊ ಕರೆಯಲ್ಲಿ ಉತ್ತರಿಸಲಾಗಿದೆ',cancelled:'ಜ್ಞಾಪನೆ ರದ್ದಾಗಿದೆ',visit:'ಭೇಟಿ',moved:'ಈ ಭೇಟಿಯ ಸಮಯ ಬದಲಾಗಿದೆ, ಆದ್ದರಿಂದ ಈ ಜ್ಞಾಪನೆ ನಿಂತಿದೆ.',visits:{booked:'ಕಾಯ್ದಿರಿಸಲಾಗಿದೆ',completed:'ಪೂರ್ಣಗೊಂಡಿದೆ',cancelled:'ರದ್ದಾಗಿದೆ',no_show:'ತಪ್ಪಿದ ಭೇಟಿ'},handoff:'ಕ್ಲಿನಿಕ್ ಅನುಸರಣೆ',morning:'ಬೆಳಿಗ್ಗೆ',afternoon:'ಮಧ್ಯಾಹ್ನ',evening:'ಸಂಜೆ',simulation:'ಈ ಮಾದರಿಯಲ್ಲಿ ಕರೆಗಳನ್ನು ಅನುಕರಿಸಲಾಗುತ್ತದೆ.'}
};
type Job={id:string;scheduled_on:string;next_attempt_on:string|null;status:'queued'|'ready'|'answered'|'cancelled'|'handoff';template_key:TemplateKey|null;custom_title:string|null;appointment_id:string|null;appointment_day:string|null;appointment_slot:string|null;appointment_status:AppointmentStatus|null;reminder_window:'morning'|'afternoon'|'evening'};
export function PatientReminders({ctx}:{ctx:PatientCtx}){
 const w=words[ctx.lang],load=useLoad(()=>call<{jobs:Job[]}>('GET','/api/p/operations/reminders',ctx.token),[ctx.token]);

 return <><h1 className="patient-title">{ownerWords(ctx.home,ctx.lang).reminders}</h1>
 <div className="patient-cols"><div>
 {load.error&&<PatientError error={load.error} t={ctx.t} onRetry={()=>void load.reload()}/>}
 {load.loading&&!load.data&&<Loading label={`${ctx.t('loading')}…`} rows={2}/>}
 {load.data?.jobs.length===0&&<Empty icon="bell" title={w.none}/>}
 {load.data&&load.data.jobs.length > 0&&<ul className="m-0 grid gap-3 list-none p-0">{load.data.jobs.map(j=>{const day=j.next_attempt_on??j.scheduled_on;return <li key={j.id} className="patient-card patient-visit">
   <DayLeaf day={day} lang={ctx.lang} tone={j.status==='queued'||j.status==='ready'?'plain':'past'}/>
   <div>
    <strong className="block text-[1.1rem]">{j.appointment_id?w.appointment:j.custom_title||(j.template_key?TEMPLATES[j.template_key]?.title[ctx.lang]:null)||ctx.t('next')}</strong>
    <p className="m-0"><time dateTime={day}>{weekday(day,ctx.lang)}<span className="sr-only">, {longDate(day,ctx.lang)}</span></time>, {w[j.reminder_window]} · {w[j.status]}</p>
    {j.appointment_day&&<p className="m-0 text-soft">{w.visit}: {j.appointment_status&&<>{w.visits[j.appointment_status]} · </>}{j.appointment_slot?visitDate(j.appointment_day,j.appointment_slot,ctx.lang):longDate(j.appointment_day,ctx.lang)}</p>}
    {j.appointment_id&&!j.appointment_day&&<p className="m-0 text-soft">{w.moved}</p>}
   </div>
 </li>;})}</ul>}
 <p className="text-soft">{w.simulation}</p>
 </div><ContactPreferences ctx={ctx} onSaved={()=>void load.reload()}/></div></>;
}
