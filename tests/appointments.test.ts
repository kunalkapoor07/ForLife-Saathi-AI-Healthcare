import { afterAll, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { addDays } from '../server/domain/dates.ts';
import { startApp } from './helpers.ts';
const {call,stop,demo}=startApp();
afterAll(stop);
const ops='/api/clinic/operations',pops='/api/p/operations',base='/api/workspace';
it('books, reschedules, completes and isolates appointments for clinic and patient accounts',async()=>{
 const start=await call(null,'POST',base+'/start',{}, {'x-forwarded-for':randomUUID()});
 expect(start.status).toBe(201);
 const admin=start.body.token;
 const a=await call(admin,'POST',base+'/clinics',{name:'Fictional appointment clinic'});
 const b=await call(admin,'POST',base+'/clinics',{name:'Different fictional clinic'});
 const staff=async(id:string)=>{
  const invite=await call(admin,'POST',base+'/clinics/'+id+'/staff',{name:'Fictional doctor',role:'doctor'});
  const login=await call(null,'POST',base+'/staff-login',{code:invite.body.code});
  expect(login.status).toBe(200);return login.body.sessions.doctor;
 };
 const doctor=await staff(a.body.id),other=await staff(b.body.id);
 const profile={name:'Fictional senior',age:74,language:'en',livesWith:'family',about:'Demo only',textSize:'xlarge'};
 const p=await call(doctor,'POST',ops+'/patients',profile);
 const p2=await call(doctor,'POST',ops+'/patients',{...profile,name:'Other fictional senior'});
 expect([p.status,p2.status]).toEqual([201,201]);
 const token=p.body.patientLink.split('#t=')[1],otherPatient=p2.body.patientLink.split('#t=')[1];
 const me=await call(doctor,'GET','/api/me');
 const body={patientId:p.body.id,day:me.body.today,slot:'10:00',purpose:'follow_up'};
 expect((await call(other,'POST',ops+'/appointments',body)).status).toBe(404);
 expect((await call(doctor,'POST',ops+'/appointments',{...body,slot:'25:00'})).status).toBe(400);
 const booked=await call(doctor,'POST',ops+'/appointments',body);
 expect(booked.status).toBe(201);
 expect((await call(doctor,'POST',ops+'/appointments',body)).status).toBe(409);
 expect((await call(other,'GET',ops+'/appointments')).body.appointments).toEqual([]);
 expect((await call(otherPatient,'GET',pops+'/appointments')).body.appointments).toEqual([]);
 const path=ops+'/appointments/'+booked.body.id;
 expect((await call(other,'PATCH',path,{status:'cancelled'})).status).toBe(404);
 expect((await call(doctor,'PATCH',path,{day:body.day,slot:'14:15',purpose:'report_review'})).status).toBe(200);
 const own=await call(token,'GET',pops+'/appointments');
 expect(own.status).toBe(200);
 expect(own.body.appointments).toEqual([{id:booked.body.id,patientId:p.body.id,day:body.day,slot:'14:15',minutes:30,purpose:'report_review',status:'booked',patientReply:null}]);
 expect((await call(doctor,'PATCH',path,{status:'completed'})).status).toBe(200);
 expect((await call(doctor,'PATCH',path,{status:'cancelled'})).status).toBe(409);
 const second=await call(doctor,'POST',ops+'/appointments',body);
 expect(second.status).toBe(201);
 expect((await call(doctor,'PATCH',ops+'/appointments/'+second.body.id,{status:'cancelled'})).status).toBe(200);
 expect((await call(token,'GET',pops+'/appointments')).body.appointments.map((x:{status:string})=>x.status)).toEqual(['cancelled','completed']);
 expect((await call(doctor,'POST',ops+'/patients/'+p.body.id+'/archive',{})).status).toBe(200);
 expect((await call(doctor,'GET',ops+'/appointments')).body.appointments).toEqual([]);
 expect((await call(token,'GET',pops+'/appointments')).status).toBe(401);
});

it('blocks unavailable times, serializes doctor bookings, refreshes appointment reminders and records past no-shows', async () => {
 const box=await demo();
 const other=await demo();
 const patient=box.start.demoPatients[0]!, second=box.start.demoPatients[1]!;
 const me=await call(box.doctor,'GET','/api/me');
 const doctor=(await call(box.doctor,'GET',ops+'/doctors')).body.doctors[0];
 const day=addDays(me.body.today,3), movedDay=addDays(day,1);
 const body={patientId:patient.id,doctorId:doctor.id,day,slot:'14:15',purpose:'consultation'};
 const block=await call(box.coordinator,'POST',ops+'/appointment-blocks',{day,slot:body.slot});
 expect(block.status).toBe(201);
 expect((await call(other.doctor,'GET',ops+'/appointment-blocks')).body.blocks).toEqual([]);
 expect((await call(other.doctor,'DELETE',ops+'/appointment-blocks/'+block.body.id)).status).toBe(404);
 expect((await call(box.doctor,'POST',ops+'/appointments',body)).status).toBe(409);
 expect((await call(box.coordinator,'DELETE',ops+'/appointment-blocks/'+block.body.id)).status).toBe(200);

 const attempts=await Promise.all([
    call(box.doctor,'POST',ops+'/appointments',body),
    call(box.coordinator,'POST',ops+'/appointments',{...body,patientId:second.id}),
 ]);
 expect(attempts.map(r=>r.status).sort()).toEqual([201,409]);
 const winner=attempts[0]!.status===201?patient:second;
 const appointment=attempts.find(r=>r.status===201)!.body.id;
 const path=ops+'/appointments/'+appointment;
 expect((await call(box.coordinator,'POST',ops+'/appointment-blocks',{day,slot:body.slot})).status).toBe(409);
 expect((await call(box.doctor,'PATCH',path,{status:'no_show'})).status).toBe(409);

 const readJobs=async()=> (await call(winner.patientToken,'GET',pops+'/reminders')).body.jobs.filter((job:{appointment_id:string|null})=>job.appointment_id===appointment);
 expect(await readJobs()).toEqual([]);
 expect((await call(winner.patientToken,'PUT',pops+'/preferences',{consent:true,window:'evening'})).status).toBe(200);
 expect(await readJobs()).toMatchObject([{status:'queued',appointment_day:day,reminder_window:'evening',scheduled_on:addDays(day,-1)}]);
 expect((await call(box.doctor,'PATCH',path,{day:movedDay,slot:'11:00',purpose:'follow_up'})).status).toBe(200);
 expect(await readJobs()).toEqual([
    expect.objectContaining({status:'queued',appointment_day:movedDay}),
    expect.objectContaining({status:'cancelled',appointment_day:null}),
 ]);
 expect((await call(winner.patientToken,'PUT',pops+'/preferences',{consent:false,window:'evening'})).status).toBe(200);
 expect((await readJobs()).every((job:{status:string})=>job.status==='cancelled')).toBe(true);
 expect((await call(box.doctor,'POST','/api/clinic/demo/advance',{days:7})).status).toBe(200);
 expect((await call(box.doctor,'PATCH',path,{status:'no_show'})).status).toBe(200);
 expect((await call(winner.patientToken,'GET',pops+'/appointments')).body.appointments).toContainEqual(expect.objectContaining({id:appointment,status:'no_show'}));
});
