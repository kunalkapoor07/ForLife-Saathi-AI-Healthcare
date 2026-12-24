import { useLoad } from '../lib/useLoad.ts';
import { call } from '../lib/http.ts';
import { useClinic } from './ctx.tsx';
import { Link } from '../lib/router.tsx';
import { ErrorNote } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
export function Notifications(){
 const {api,tick,demo,role}=useClinic();
 const queue=useLoad(()=>api.worklist(),[api,tick]);
 const callbacks=useLoad(()=>call<{callbacks:{id:string;patient_id:string;name:string;created_at:string}[]}>('GET','/api/clinic/operations/reminders',demo.sessions[role]),[demo,role,tick]);
 const alerts=queue.data?.items.filter(x=>x.reason==='red_flag_message'||x.daysOverdue>0||x.state==='needs_help'||x.type==='message')??[];
 return <><h1 className="m-0 text-3xl">Notifications</h1><p className="text-soft">Current care and callback alerts. Open a patient to take action.</p>{queue.error&&<ErrorNote error={queue.error}/>} {callbacks.error&&<ErrorNote error={callbacks.error}/>}
 <h2 className="text-xl">Callback requests</h2>{callbacks.data?.callbacks.length===0&&<p className="text-soft">No pending callbacks.</p>}<ul className="list-none p-0 grid gap-2">{callbacks.data?.callbacks.map(r=><li key={r.id} className="sheet p-4 flex items-center justify-between gap-3"><div><strong>{r.name}</strong><p className="m-0 text-soft">Requested a clinic callback</p></div><Link to="/clinic/reminders" className="btn">Open reminders</Link></li>)}</ul>
 <h2 className="text-xl">Care follow-ups</h2>{queue.data&&alerts.length===0&&<p className="text-soft">No current alerts.</p>}<ul className="list-none p-0 grid gap-2">{alerts.map(a=><li key={a.key} className="sheet p-4 flex items-start gap-3"><Icon name={a.reason==='red_flag_message'?'alert':'bell'}/><div><Link to={'/clinic/patients/'+a.patientId} className="font-bold">{a.patientName}</Link><p className="m-0">{a.title}</p><p className="m-0 text-soft">{a.reasonText}</p></div></li>)}</ul><Link to="/clinic" className="btn">Go to overview</Link></>;
}
