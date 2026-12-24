import { useState } from 'react';
import type { Appointment, AppointmentPurpose } from '../../../shared/types.ts';
import { longDate,addDays } from '../lib/dates.ts';
import { Link } from '../lib/router.tsx';
import { useAction,useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
const PURPOSE:Record<AppointmentPurpose,string>={consultation:'Consultation',follow_up:'Follow-up visit',report_review:'Report review',other:'Other visit'};
export function Appointments(){
 const {api,tick,me,say}=useClinic();
 const load=useLoad(()=>api.appointments(),[api,tick]),patients=useLoad(()=>api.patients(),[api,tick]),action=useAction();
 const query=new URLSearchParams(location.search);
 const [open,setOpen]=useState(query.get('book')==='1'),[editing,setEditing]=useState<Appointment|null>(null);
 const [id,setId]=useState(query.get('patient')??''),[day,setDay]=useState(me.today),[slot,setSlot]=useState('10:00'),[purpose,setPurpose]=useState<AppointmentPurpose>('follow_up'),[filter,setFilter]=useState('upcoming');
 const [week,setWeek]=useState(me.today),[selected,setSelected]=useState('');
 const rows=(load.data?.appointments??[]).filter(a=>(!selected||a.day===selected)).filter(a=>filter==='all'||(filter==='upcoming'?a.status==='booked'&&a.day>=me.today:filter==='today'?a.status==='booked'&&a.day===me.today:a.status===filter));
 const begin=(a?:Appointment)=>{setEditing(a??null);setId(a?.patientId??'');setDay(a?.day??me.today);setSlot(a?.slot??'10:00');setPurpose(a?.purpose??'follow_up');setOpen(true);};
 return <><div className="flex flex-wrap justify-between items-center gap-3"><div><h1 className="m-0 text-3xl">Appointments</h1><p className="mt-1 mb-0 text-soft">Clinic visit schedule · India time</p></div><button className="btn btn-pen" onClick={()=>begin()}><Icon name="plus"/> Book appointment</button></div>
 {load.error&&<ErrorNote error={load.error} onRetry={()=>void load.reload()}/>}
 {patients.error&&<ErrorNote error={patients.error}/>}
 {action.error&&<ErrorNote error={action.error}/>}
 {open&&<form className="sheet my-5 p-5" onSubmit={e=>{e.preventDefault();void action.run(async()=>{if(editing)await api.updateAppointment(editing.id,{day,slot,purpose});else await api.bookAppointment({patientId:id,day,slot,purpose});setOpen(false);setSelected('');setFilter('upcoming');say(editing?'Appointment rescheduled.':'Appointment booked.');await load.reload();});}}>
 <h2 className="mt-0">{editing?'Reschedule appointment':'Book appointment'}</h2>
 <div className="grid gap-3 sm:grid-cols-2">
 <label>Patient<select aria-label="Patient" className="field" required disabled={!!editing} value={id} onChange={e=>setId(e.target.value)}><option value="">Choose patient</option>{patients.data?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <label>Visit type<select className="field" value={purpose} onChange={e=>setPurpose(e.target.value as AppointmentPurpose)}>{Object.entries(PURPOSE).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Date<input className="field" type="date" required min={me.today} value={day} onChange={e=>setDay(e.target.value)}/></label>
 <label>Time (IST)<input className="field" type="time" required value={slot} onChange={e=>setSlot(e.target.value)}/></label></div>
 <div className="mt-4 flex gap-3"><button className="btn btn-pen" disabled={action.busy||!id}>{editing?'Save changes':'Confirm booking'}</button><button className="btn" type="button" onClick={()=>setOpen(false)}>Close</button></div></form>}
 <section className="sheet p-4 my-5"><div className="flex flex-wrap justify-between items-center gap-2"><h2 className="m-0 text-lg">Week of {longDate(week)}</h2><div className="flex gap-2"><button className="btn" aria-label="Previous week" onClick={()=>{setWeek(addDays(week,-7));setSelected('');}}><Icon name="back"/></button><button className="btn" onClick={()=>{setWeek(me.today);setSelected('');}}>Today</button><button className="btn" aria-label="Next week" onClick={()=>{setWeek(addDays(week,7));setSelected('');}}><Icon name="next"/></button></div></div><div className="grid grid-cols-2 sm:grid-cols-7 gap-2 mt-3">{Array.from({length:7},(_,i)=>addDays(week,i)).map(d=><button key={d} aria-pressed={selected===d} className={`btn flex-col ${selected===d?'btn-pen':''}`} onClick={()=>{setSelected(selected===d?'':d);setFilter('all');}}><span>{longDate(d)}</span><span className="text-sm">{load.data?.appointments.filter(a=>a.day===d&&a.status==='booked').length??0} booked</span></button>)}</div>{selected&&<div className="flex gap-3 mt-3"><button className="btn" onClick={()=>setSelected('')}>Clear date filter</button>{selected>=me.today&&<button className="btn btn-pen" onClick={()=>{begin();setDay(selected);}}>Book this date</button>}</div>}</section>
 <div className="flex items-center gap-3 my-5"><label className="flex items-center gap-2">Show<select className="field w-auto" value={filter} onChange={e=>setFilter(e.target.value)}><option value="upcoming">Upcoming</option><option value="today">Today</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="all">All appointments</option></select></label></div>
 {load.loading&&!load.data?<p role="status">Loading appointments…</p>:rows.length===0?<div className="sheet p-6"><h2 className="mt-0 text-xl">No appointments</h2><p className="mb-0">Book a visit or choose a different filter.</p></div>:<ul className="grid gap-3 list-none p-0">{rows.map(a=><li className="sheet p-4 flex flex-wrap items-center justify-between gap-3" key={a.id}><div><Link to={'/clinic/patients/'+a.patientId} className="font-bold text-lg">{a.patientName}</Link><p className="m-0 text-soft">{PURPOSE[a.purpose]} · {longDate(a.day)} · {a.slot} IST</p><span className="tag" data-tone={a.status==='completed'?'done':a.status==='cancelled'?'quiet':undefined}>{a.status}</span></div>{a.status==='booked'&&<div className="flex flex-wrap gap-2"><button className="btn" onClick={()=>begin(a)}>Reschedule</button><button className="btn" disabled={action.busy} onClick={()=>{if(confirm('Mark this appointment completed?'))void action.run(async()=>{await api.updateAppointment(a.id,{status:'completed'});await load.reload();});}}>Complete</button><button className="btn" disabled={action.busy} onClick={()=>{if(confirm('Cancel this appointment?'))void action.run(async()=>{await api.updateAppointment(a.id,{status:'cancelled'});await load.reload();});}}>Cancel</button></div>}</li>)}</ul>}
 </>;
}
