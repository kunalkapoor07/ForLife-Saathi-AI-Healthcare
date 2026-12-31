import { useState } from 'react';
import { call } from '../lib/http.ts';
import { useAction,useLoad } from '../lib/useLoad.ts';
import { Icon } from '../ui/icons.tsx';
import { demoWords } from './demoWords.ts';
import type { PatientCtx } from './usePatient.ts';
const words={
 en:{heading:'Reminders and help',consent:'Allow reminder calls (demo only)',time:'Preferred time',morning:'Morning',afternoon:'Afternoon',evening:'Evening',save:'Save my choice',callback:'Ask the clinic to call me',saved:'Your choice is saved.',sent:'Your request was sent to the clinic.',error:'Could not save. Try again.'},
 hi:{heading:'याद दिलाना और मदद',consent:'याद दिलाने वाली कॉल की अनुमति (केवल डेमो)',time:'पसंदीदा समय',morning:'सुबह',afternoon:'दोपहर',evening:'शाम',save:'मेरी पसंद सहेजें',callback:'क्लिनिक से मुझे फ़ोन करने को कहें',saved:'आपकी पसंद सहेज ली गई है।',sent:'आपका अनुरोध क्लिनिक को भेज दिया गया है।',error:'सहेजा नहीं जा सका। फिर कोशिश करें।'},
 kn:{heading:'ಜ್ಞಾಪನೆಗಳು ಮತ್ತು ಸಹಾಯ',consent:'ಜ್ಞಾಪನೆ ಕರೆಗಳಿಗೆ ಅನುಮತಿ (ಡೆಮೊ ಮಾತ್ರ)',time:'ಆದ್ಯತೆಯ ಸಮಯ',morning:'ಬೆಳಿಗ್ಗೆ',afternoon:'ಮಧ್ಯಾಹ್ನ',evening:'ಸಂಜೆ',save:'ನನ್ನ ಆಯ್ಕೆ ಉಳಿಸಿ',callback:'ನನಗೆ ಕರೆ ಮಾಡಲು ಕ್ಲಿನಿಕ್‌ಗೆ ಕೇಳಿ',saved:'ನಿಮ್ಮ ಆಯ್ಕೆಯನ್ನು ಉಳಿಸಲಾಗಿದೆ.',sent:'ನಿಮ್ಮ ವಿನಂತಿಯನ್ನು ಕ್ಲಿನಿಕ್‌ಗೆ ಕಳುಹಿಸಲಾಗಿದೆ.',error:'ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'}
};
type Pref={consent:boolean;window:'morning'|'afternoon'|'evening'};
/** Works without Ask Saathi and without a clinic phone number. Asking again does not add a second request. */
export function CallbackButton({ctx,className,size}:{ctx:PatientCtx;className:string;size?:number|string}){
 const w=words[ctx.lang],action=useAction(),[sent,setSent]=useState(false);
 const line=action.error?w.error:sent?demoWords(ctx.home,ctx.lang)?.callbackSent??w.sent:'';
 return <><button className={className} disabled={action.busy} onClick={()=>void action.run(async()=>{setSent(false);await call('POST','/api/p/operations/callback',ctx.token,{});setSent(true);})}><Icon name="clinic" {...(size?{size}:{})}/>{w.callback}</button>
 <p role="status" className={line?'patient-callback-status':'sr-only'}>{line}</p></>;
}
export function ContactPreferences({ctx,onSaved}:{ctx:PatientCtx;onSaved?:()=>void}){
 const w=words[ctx.lang],base='/api/p/operations',token=ctx.token;
 const canEdit=ctx.home.role==='patient';
 const canRequest=canEdit||ctx.home.canAct;
 const load=useLoad(()=>canEdit?call<Pref>('GET',base+'/preferences',token):Promise.resolve(null),[token,canEdit]);
 const [draft,setDraft]=useState<Pref|null>(null),[message,setMessage]=useState('');
 const p=draft??load.data,action=useAction();
 if(!canEdit&&!canRequest) return null;
 return <section className="patient-card patient-prefs" lang={ctx.lang}>
 <h2 className="mt-0 mb-1 text-[1.2rem]">{w.heading}</h2>
 {canEdit&&p&&<><label className="flex min-h-14 items-center gap-3"><input type="checkbox" className="size-7 flex-none accent-pen" checked={p.consent} onChange={e=>setDraft({...p,consent:e.target.checked})}/>{w.consent}</label><label className="block mt-3 font-semibold">{w.time}<select className="field mt-1" value={p.window} onChange={e=>setDraft({...p,window:e.target.value as Pref['window']})}><option value="morning">{w.morning}</option><option value="afternoon">{w.afternoon}</option><option value="evening">{w.evening}</option></select></label>
 <button className="btn btn-xl mt-3 w-full" disabled={action.busy} onClick={()=>void action.run(async()=>{await call('PUT',base+'/preferences',token,p);setMessage(w.saved);setDraft(null);await load.reload();onSaved?.();})}>{w.save}</button></>}
 <button className="btn btn-xl mt-3 w-full" disabled={action.busy} onClick={()=>void action.run(async()=>{await call('POST',base+'/callback',token,{});setMessage(demoWords(ctx.home,ctx.lang)?.callbackSent??w.sent);})}><Icon name="phone"/>{w.callback}</button>
 <p role="status" className={action.error||load.error||message?'mt-3 mb-0 font-semibold':'sr-only'}>{action.error||load.error?w.error:message}</p></section>;
}
