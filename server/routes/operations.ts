import { Hono } from 'hono';
import { adminWorkspace, clinicForm, identityAudit, issueInvite, patientPhoneSchema, phoneSchema } from './accounts.ts';
import { audit } from '../audit.ts';
import { MISSED_REASONS, type CallbackReason, type VisitReply } from '../../shared/types.ts';
import { workspaceReview } from '../services/review.ts';
import { timingSafeEqual } from 'node:crypto';
import * as z from 'zod';
import { guessIntent, THRESHOLD } from '../ai/classifier.ts';
import type { AppEnv, HomeSession, Services } from '../context.ts';
import { createSession, hashToken, homeOf, newToken, renewPatientLink, staffOf } from '../auth.ts';
import { many, one, withTx, type Db } from '../db.ts';
import { AppError, notFound } from '../errors.ts';
import { clientIpHash, takeToken } from '../rateLimit.ts';
import { idParam, readBody, zDate, zLang, zTitle, zUuid } from '../validate.ts';
import { closeCallback, openCallback } from '../services/callbacks.ts';
import { SLOT_PROBLEM, slotProblem, USUAL_MINUTES, VISIT_MINUTES, type BookedSlot, type ClinicSchedule, type VisitTime } from '../../shared/appointments.ts';
const code = z.string().regex(/^[\w-]{43}$/);
const patientForm = z.strictObject({name:zTitle, age:z.number().int().min(18).max(120), language:zLang, livesWith:z.enum(['alone','spouse','family']), about:z.string().max(500), textSize:z.enum(['normal','large','xlarge']),phone:patientPhoneSchema.optional(),contactPermission:z.boolean().optional(),birthDate:zDate.nullable().optional(),gender:z.enum(['','female','male','other','prefer_not_to_say']).optional(),address:z.string().trim().max(300).optional(),emergencyName:z.string().trim().max(120).optional(),emergencyPhone:z.union([phoneSchema,z.literal('')]).optional(),assignedDoctorId:zUuid.nullable().optional()});
const appointmentPurpose=z.enum(['follow_up','consultation','report_review','other']);
const appointmentTime=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/,'Use a valid HH:MM time.');
const appointmentSchedule = {day:zDate,slot:appointmentTime,purpose:appointmentPurpose,doctorId:zUuid.nullable().optional(),minutes:z.literal(VISIT_MINUTES).optional()};
const appointmentCreate=z.strictObject({patientId:zUuid,...appointmentSchedule});
// `revision` is optional so that a page opened before this field existed keeps working.
const revision=z.number().int().min(1).optional();
const appointmentUpdate=z.union([z.strictObject({...appointmentSchedule,revision}),z.strictObject({status:z.enum(['completed','cancelled','no_show']),revision})]);
const appointmentBlock = z.strictObject({day:zDate,slot:appointmentTime});
const appointmentFields=`a.id,a.patient_id as "patientId",a.day::text as day,to_char(a.slot,'HH24:MI') as slot,a.minutes,a.purpose,a.status,a.patient_reply as "patientReply"`;
const clinicSchedule=z.strictObject({
  hours:z.strictObject({days:z.array(z.number().int().min(0).max(6)).min(1).max(7),opens:appointmentTime,closes:appointmentTime}).refine(h=>h.opens<h.closes,'Closing time must be after opening time.').nullable(),
  closedDays:z.array(zDate).max(100),
});
const preferences = z.strictObject({consent:z.boolean(), window:z.enum(['morning','afternoon','evening'])});
type PatientForm=z.infer<typeof patientForm>;
async function putPatientDetails(db:Db,clinicId:string,patientId:string,b:PatientForm){
  if(b.assignedDoctorId&&!await one(db,"select id from staff where id=$1 and clinic_id=$2 and role='doctor'",[b.assignedDoctorId,clinicId])) throw notFound('Doctor');
  if(b.birthDate&&b.birthDate>new Date().toISOString().slice(0,10)) throw new AppError('bad_request','Birth date cannot be in the future.');
  if(!!b.emergencyName!==!!b.emergencyPhone) throw new AppError('bad_request','Enter both emergency contact name and number, or leave both blank.');
  await db.query('update patients set birth_date=$3,gender=$4,address=$5,emergency_name=$6,emergency_phone=$7,assigned_doctor_id=$8 where id=$1 and clinic_id=$2',[patientId,clinicId,b.birthDate??null,b.gender??'',b.address??'',b.emergencyName??'',b.emergencyPhone??'',b.assignedDoctorId??null]);
}
const openStates = "('approved','understood','arranged','needs_help')";

function requireScheduleAccess(session: HomeSession) {
  if (session.role === 'caregiver' && !session.caregiver?.scheduleAccess) {
    throw new AppError('forbidden', 'The patient has not shared their appointment and reminder schedules.');
  }
}

async function requireAvailable(
  db: Db, clinicId: string, patientId: string, date: {day:string}&VisitTime, doctorId: string | null, exclude: string | null,
) {
  if (doctorId && !await one(db, `select st.id from staff st where st.id=$1 and st.clinic_id=$2 and st.role='doctor'
    and not exists(select 1 from accounts ac where ac.staff_id=st.id and ac.disabled_at is not null)`, [doctorId,clinicId])) {
    throw notFound('Doctor');
  }
  const booked = await one<{ blocked: string[]; doctors: number; booked: BookedSlot[] }>(db, `select
      coalesce((select jsonb_agg(to_char(slot,'HH24:MI')) from clinic_appointment_blocks where clinic_id=$1 and day=$2),'[]') as blocked,
      (select count(*)::int from staff st where st.clinic_id=$1 and st.role='doctor'
        and not exists(select 1 from accounts ac where ac.staff_id=st.id and ac.disabled_at is not null)) as doctors,
      coalesce((select jsonb_agg(jsonb_build_object('patientId',a.patient_id,'doctorId',a.doctor_id,'slot',to_char(a.slot,'HH24:MI'),'minutes',a.minutes)) from appointments a
        where a.clinic_id=$1 and a.day=$2 and a.status='booked' and a.id is distinct from $3::uuid),'[]') as booked`,
  [clinicId,date.day,exclude]);
  const problem = slotProblem({ patientId, doctorId, slot: date.slot, minutes: date.minutes }, booked!);
  if (problem) throw new AppError('conflict', SLOT_PROBLEM[problem]);
}

export function workspaceRoutes({pool,config}:Services) {
  const app = new Hono<AppEnv>();
  app.use('*',async(c,next)=>{
    if (!await takeToken(pool,'workspace:'+clientIpHash(c,config.secret),90,60)) throw new AppError('rate_limited','Please wait a minute.');
    await next();
  });
  // Optional scheduled worker. Never dials a number; it only advances the durable queue.
  app.get('/reminder-worker',async c=>{
    const secret=process.env.CRON_SECRET;
    const supplied=c.req.header('authorization')??'';
    const expected=secret?'Bearer '+secret:'';
    if(!expected||Buffer.byteLength(supplied)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(supplied),Buffer.from(expected))) throw new AppError('unauthorized','Worker access denied.');
    const clinics=await many<{id:string;today:string;clock:Date}>(pool,`select cl.id,((now()+make_interval(days=>b.clock_offset_days)) at time zone 'Asia/Kolkata')::date as today,
      now()+make_interval(days=>b.clock_offset_days) as clock
      from clinics cl join sandboxes b on b.id=cl.sandbox_id where b.expires_at>now() order by cl.id`);
    for(const cl of clinics) await withTx(pool,async tx=>{
      await tx.query('select id from clinics where id=$1 for update',[cl.id]);
      await schedule(tx,cl.id,cl.today,cl.clock);
    });
    return c.json({ok:true,clinics:clinics.length,mode:'simulation'});
  });
  app.post('/start',async c=>{
    await readBody(c,z.strictObject({}));
    const ip=clientIpHash(c,config.secret);
    if (!await takeToken(pool,'workspace-start:'+ip,10,3600) || !await takeToken(pool,'workspace-start:all',1000,3600)) throw new AppError('rate_limited','Too many workspaces.');
    const token=newToken();
    const workspace=await withTx(pool,async tx=>{
      await tx.query('delete from sandboxes where not persistent and expires_at<now()');
      const b=await one<{id:string;expires_at:Date}>(tx,"insert into sandboxes(ip_hash,expires_at) values($1,now()+interval '24 hours') returning id,expires_at",[ip]);
      await tx.query('insert into workspace_admins(sandbox_id,key_hash) values($1,$2)',[b!.id,hashToken(token)]);
      return b!;
    });
    return c.json({token,expiresAt:workspace.expires_at},201);
  });
  app.post('/staff-login',async c=>{
    const body=await readBody(c,z.strictObject({code}));
    const result=await withTx(pool,async tx=>{
      const row=await one<{id:string;clinic_id:string;role:'doctor'|'coordinator';sandbox_id:string;expires_at:Date}>(tx,
        'select s.id,s.clinic_id,s.role,b.id as sandbox_id,b.expires_at from staff_access a join staff s on s.id=a.staff_id join clinics cl on cl.id=s.clinic_id join sandboxes b on b.id=cl.sandbox_id where a.key_hash=$1 and not b.persistent and b.expires_at>now() for update of a',[hashToken(body.code)]);
      if(!row) throw new AppError('unauthorized','Staff access code is invalid or expired.');
      const token=await createSession(tx,{clinicId:row.clinic_id,staffId:row.id,role:row.role});
      return {sandboxId:row.sandbox_id,expiresAt:row.expires_at.toISOString(),sessions:{doctor:row.role==='doctor'?token:'',coordinator:row.role==='coordinator'?token:''},demoPatients:[],role:row.role,authenticated:true};
    });
    return c.json(result);
  });
  app.get('/clinics',async c=>{
    const w=await adminWorkspace(pool,c.req.header('authorization'));
    const clinics=await many(pool,'select cl.id,cl.name,cl.phone,cl.email,cl.address,cl.hours,cl.registration_number,(cl.phone_verified_at is not null) as phone_verified,(select count(*)::int from patients p where p.clinic_id=cl.id and not p.archived) as patients from clinics cl where sandbox_id=$1 order by name',[w.id]);
    const staff=await many(pool,`select s.id,s.clinic_id,s.name,s.role,(a.staff_id is not null or (ac.id is not null and ac.disabled_at is null) or exists(select 1 from account_invites i where i.staff_id=s.id and i.used_at is null and i.expires_at>now())) as enabled
      from staff s join clinics cl on cl.id=s.clinic_id left join staff_access a on a.staff_id=s.id left join accounts ac on ac.staff_id=s.id where cl.sandbox_id=$1 and not exists(select 1 from admin_clinic_staff m where m.staff_id=s.id) order by s.name`,[w.id]);
    return c.json({clinics,staff,persistent:w.persistent});
  });
  app.get('/review',async c=>{
    const w=await adminWorkspace(pool,c.req.header('authorization'));
    return c.json({clinics:await workspaceReview(pool,w.id)});
  });
  app.post('/clinics',async c=>{
    const w=await adminWorkspace(pool,c.req.header('authorization'));
    const b=await readBody(c,w.persistent?clinicForm:z.strictObject({name:zTitle}));
    return c.json(await withTx(pool,async tx=>{
      await tx.query('select id from sandboxes where id=$1 for update',[w.id]);
      const count=await one<{n:number}>(tx,'select count(*)::int as n from clinics where sandbox_id=$1',[w.id]);
      if(count!.n>=10) throw new AppError('rate_limited','Maximum ten clinics per workspace.');
      const cl=await one(tx,'insert into clinics(sandbox_id,name,phone,email,address,hours,registration_number) values($1,$2,$3,$4,$5,$6,$7) returning id,name',[w.id,b.name,'phone' in b?b.phone:'0000000000','email' in b?b.email:'','address' in b?b.address:'','hours' in b?b.hours:'','registrationNumber' in b?b.registrationNumber:'']);
      if(w.persistent) await identityAudit(tx,w.id,w.account_id,'clinic.created');
      return cl;
    }),201);
  });
  app.put('/clinics/:id',async c=>{
    const w=await adminWorkspace(pool,c.req.header('authorization')),id=idParam(c);
    if(!w.persistent) throw new AppError('forbidden','Use a persistent account.');
    const b=await readBody(c,clinicForm);
    await withTx(pool,async tx=>{
      if(!await one(tx,'update clinics set name=$3,phone_verified_at=case when phone=$4 then phone_verified_at else null end,phone=$4,email=$5,address=$6,hours=$7,registration_number=$8 where id=$1 and sandbox_id=$2 returning id',[id,w.id,b.name,b.phone,b.email,b.address,b.hours,b.registrationNumber])) throw notFound('Clinic');
      await identityAudit(tx,w.id,w.account_id,'clinic.updated');
    });
    return c.json({ok:true});
  });
  app.post('/clinics/:id/staff',async c=>{
    const w=await adminWorkspace(pool,c.req.header('authorization')), sandbox=w.id, id=idParam(c);
    const b=await readBody(c,z.strictObject({name:zTitle,role:z.enum(['doctor','coordinator'])}));
    const key=newToken();
    return c.json(await withTx(pool,async tx=>{
      if(!await one(tx,'select id from clinics where id=$1 and sandbox_id=$2 for update',[id,sandbox])) throw notFound('Clinic');
      const n=await one<{n:number}>(tx,'select count(*)::int as n from staff where clinic_id=$1',[id]);
      if(n!.n>=20) throw new AppError('rate_limited','Maximum twenty staff per clinic.');
      const s=await one<{id:string}>(tx,'insert into staff(clinic_id,name,role) values($1,$2,$3) returning id',[id,b.name,b.role]);
      if(w.persistent){const invite=await issueInvite(tx,id,s!.id,null);await identityAudit(tx,w.id,w.account_id,'staff.invited');return {id:s!.id,code:invite};}
      await tx.query('insert into staff_access(staff_id,clinic_id,key_hash) values($1,$2,$3)',[s!.id,id,hashToken(key)]);
      return {id:s!.id,code:key};
    }),201);
  });
  app.post('/staff/:id/revoke',async c=>{
    const w=await adminWorkspace(pool,c.req.header('authorization')), sandbox=w.id, id=idParam(c);
    await readBody(c,z.strictObject({}));
    await withTx(pool,async tx=>{
      if(!await one(tx,'select s.id from staff s join clinics cl on cl.id=s.clinic_id where s.id=$1 and cl.sandbox_id=$2',[id,sandbox])) throw notFound('Staff');
      await tx.query('delete from staff_access where staff_id=$1',[id]);
      await tx.query('update account_invites set used_at=now() where staff_id=$1 and used_at is null',[id]);
      await tx.query('update accounts set disabled_at=now() where staff_id=$1 and disabled_at is null',[id]);
      if(w.persistent) await identityAudit(tx,w.id,w.account_id,'staff.revoked');
      await tx.query('update sessions set revoked_at=now() where staff_id=$1 and revoked_at is null',[id]);
    });
    return c.json({ok:true});
  });
  return app;
}

export async function schedule(db:Db,clinicId:string,today:string,clock:Date) {
  // The approved task is the source of truth. A unique key prevents duplicate jobs.
  await db.query(`insert into reminder_jobs(clinic_id,patient_id,task_id,scheduled_on)
    select t.clinic_id,t.patient_id,t.id,greatest(t.due_on-1,$2::date)
    from tasks t join patients p on p.id=t.patient_id and p.clinic_id=t.clinic_id
    where t.clinic_id=$1 and t.state in ${openStates} and t.due_on is not null and p.reminder_consent and not p.archived
      and not exists (select 1 from reminder_jobs j where j.task_id=t.id and j.status<>'cancelled')
    on conflict(task_id,scheduled_on) do update set status='queued',outcome=null,updated_at=now() where reminder_jobs.status='cancelled' and reminder_jobs.attempts=0`,[clinicId,today]);
  await db.query(`update reminder_jobs j set status='cancelled',updated_at=now()
    from tasks t, patients p where j.clinic_id=$1 and t.id=j.task_id and p.id=j.patient_id
    and j.status in ('queued','ready') and (not p.reminder_consent or p.archived or t.state not in ${openStates})`,[clinicId]);
  // An appointment revision owns one reminder. Moving a visit cancels its queued job and keeps prior attempts auditable.
  await db.query(`update reminder_jobs j set status='cancelled',updated_at=now()
    from appointments a join patients p on p.id=a.patient_id and p.clinic_id=a.clinic_id
    where j.appointment_id=a.id and j.clinic_id=$1 and j.status in ('queued','ready')
      and (not p.reminder_consent or p.archived or a.status<>'booked' or a.reminder_revision<>j.appointment_revision
        or a.day+a.slot<=($2::timestamptz at time zone 'Asia/Kolkata'))`,[clinicId,clock]);
  await db.query(`insert into reminder_jobs(clinic_id,patient_id,appointment_id,appointment_revision,scheduled_on)
    select a.clinic_id,a.patient_id,a.id,a.reminder_revision,greatest(a.day-1,$2::date)
    from appointments a join patients p on p.id=a.patient_id and p.clinic_id=a.clinic_id
    where a.clinic_id=$1 and a.status='booked' and a.day >= $2::date
      and a.day+a.slot>($3::timestamptz at time zone 'Asia/Kolkata') and p.reminder_consent and not p.archived
    on conflict(appointment_id,appointment_revision) do update set status='queued',scheduled_on=excluded.scheduled_on,outcome=null,updated_at=now()
      where reminder_jobs.status='cancelled' and reminder_jobs.attempts=0`,[clinicId,today,clock]);
  await db.query(`update reminder_jobs set status='ready',updated_at=now()
    where clinic_id=$1 and status='queued' and task_id is not null and coalesce(next_attempt_on,scheduled_on)<=$2`,[clinicId,today]);
  await db.query(`update reminder_jobs j set status='ready',updated_at=now()
    from appointments a join patients p on p.id=a.patient_id and p.clinic_id=a.clinic_id
    where j.clinic_id=$1 and j.status='queued' and a.id=j.appointment_id and least(
          coalesce(j.next_attempt_on,j.scheduled_on)+case p.reminder_window
            when 'afternoon' then time '14:00' when 'evening' then time '18:00' else time '09:00' end,
          a.day+a.slot-interval '30 minutes'
        )<=($2::timestamptz at time zone 'Asia/Kolkata')`,[clinicId,clock]);
}

export function operationsRoutes({pool}:Services) {
  const app=new Hono<AppEnv>();
  app.get('/appointments',async c=>{
    const s=staffOf(c.get('session'));
    return c.json({appointments:await many(pool,`select ${appointmentFields},p.name as "patientName",a.doctor_id as "doctorId",st.name as "doctorName",a.reminder_revision as revision
      from appointments a join patients p on p.id=a.patient_id and p.clinic_id=a.clinic_id
      left join staff st on st.id=a.doctor_id and st.clinic_id=a.clinic_id
      where a.clinic_id=$1 and not p.archived order by a.day,a.slot,a.id`,[s.clinicId])});
  });
  app.get('/schedule',async c=>{
    const s=staffOf(c.get('session'));
    return c.json(await one<ClinicSchedule>(pool,`select
        case when open_days is null then null else jsonb_build_object('days',open_days,'opens',to_char(opens_at,'HH24:MI'),'closes',to_char(closes_at,'HH24:MI')) end as hours,
        coalesce((select jsonb_agg(day::text order by day) from clinic_closed_days where clinic_id=$1 and day>=$2),'[]') as "closedDays"
      from clinics where id=$1`,[s.clinicId,s.today]));
  });
  app.put('/schedule',async c=>{
    const s=staffOf(c.get('session')),b=await readBody(c,clinicSchedule);
    await withTx(pool,async tx=>{
      await tx.query('update clinics set open_days=$2,opens_at=$3,closes_at=$4 where id=$1',[s.clinicId,b.hours?[...new Set(b.hours.days)].sort():null,b.hours?.opens??null,b.hours?.closes??null]);
      await tx.query('delete from clinic_closed_days where clinic_id=$1 and day>=$2',[s.clinicId,s.today]);
      await tx.query('insert into clinic_closed_days(clinic_id,day) select $1,d from unnest($2::date[]) d where d>=$3 on conflict do nothing',[s.clinicId,b.closedDays,s.today]);
      await audit(tx,s,'clinic.hours_changed',{});
    });
    return c.json({ok:true});
  });
  app.get('/appointment-blocks',async c=>{
    const s=staffOf(c.get('session'));
    return c.json({blocks:await many(pool,`select id,day::text as day,to_char(slot,'HH24:MI') as slot
      from clinic_appointment_blocks where clinic_id=$1 and day>=$2 order by day,slot`,[s.clinicId,s.today])});
  });
  app.post('/appointment-blocks',async c=>{
    const s=staffOf(c.get('session')), b=await readBody(c,appointmentBlock);
    if(b.day<s.today) throw new AppError('bad_request','Choose today or a future date.');
    return c.json(await withTx(pool,async tx=>{
      await tx.query('select id from clinics where id=$1 for update',[s.clinicId]);
      if(await one(tx,"select id from appointments where clinic_id=$1 and day=$2 and status='booked' and $3::time>=slot and extract(epoch from $3::time-slot)<minutes*60",[s.clinicId,b.day,b.slot])) {
        throw new AppError('conflict','Reschedule existing appointments before blocking this time.');
      }
      const count=await one<{n:number}>(tx,'select count(*)::int as n from clinic_appointment_blocks where clinic_id=$1 and day>=$2',[s.clinicId,s.today]);
      if(count!.n>=500) throw new AppError('rate_limited','Maximum 500 upcoming blocks per clinic.');
      const block=await one<{id:string}>(tx,`insert into clinic_appointment_blocks(clinic_id,day,slot) values($1,$2,$3)
        on conflict(clinic_id,day,slot) do update set slot=excluded.slot returning id`,[s.clinicId,b.day,b.slot]);
      return block!;
    }),201);
  });
  app.delete('/appointment-blocks/:id',async c=>{
    const s=staffOf(c.get('session'));
    await withTx(pool,async tx=>{
      await tx.query('select id from clinics where id=$1 for update',[s.clinicId]);
      if(!await one(tx,'delete from clinic_appointment_blocks where id=$1 and clinic_id=$2 returning id',[idParam(c),s.clinicId])) throw notFound('Appointment block');
    });
    return c.json({ok:true});
  });
  app.post('/appointments',async c=>{
    const s=staffOf(c.get('session')),b=await readBody(c,appointmentCreate);
    if(b.day<s.today) throw new AppError('bad_request','Choose today or a future date.');
    return c.json(await withTx(pool,async tx=>{
      await tx.query('select id from clinics where id=$1 for update',[s.clinicId]);
      if(!await one(tx,'select id from patients where id=$1 and clinic_id=$2 and not archived for update',[b.patientId,s.clinicId])) throw notFound('Patient');
      const minutes=b.minutes??USUAL_MINUTES;
      await requireAvailable(tx,s.clinicId,b.patientId,{day:b.day,slot:b.slot,minutes},b.doctorId??null,null);
      const total=await one<{n:number}>(tx,'select count(*)::int as n from appointments where clinic_id=$1',[s.clinicId]);
      if(total!.n>=2000) throw new AppError('rate_limited','Maximum 2,000 appointments per prototype clinic.');
      const a=await one<{id:string}>(tx,'insert into appointments(clinic_id,patient_id,day,slot,purpose,doctor_id,minutes) values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing returning id',[s.clinicId,b.patientId,b.day,b.slot,b.purpose,b.doctorId??null,minutes]);
      if(!a) throw new AppError('conflict','This time is no longer available.');
      // The missed visit is booked again.
      await tx.query("update appointments set missed_closed_at=$3 where patient_id=$1 and clinic_id=$2 and status='no_show' and missed_at is not null and missed_closed_at is null",[b.patientId,s.clinicId,s.now]);
      await audit(tx,s,'appointment.booked',{patientId:b.patientId});
      await schedule(tx,s.clinicId,s.today,s.now);
      return a;
    }),201);
  });
  app.patch('/appointments/:id',async c=>{
    const s=staffOf(c.get('session')),id=idParam(c),b=await readBody(c,appointmentUpdate);
    await withTx(pool,async tx=>{
      await tx.query('select id from clinics where id=$1 for update',[s.clinicId]);
      const a=await one<{patient_id:string;status:string;doctor_id:string|null;day:string;slot:string;minutes:number;revision:number;has_started:boolean}>(tx,`select a.patient_id,a.status,a.doctor_id,a.minutes,a.day::text as day,a.reminder_revision as revision,
        to_char(a.slot,'HH24:MI') as slot, a.day+a.slot<=($3::timestamptz at time zone 'Asia/Kolkata') as has_started
        from appointments a join patients p on p.id=a.patient_id and p.clinic_id=a.clinic_id
        where a.id=$1 and a.clinic_id=$2 and not p.archived for update of a`,[id,s.clinicId,s.now]);
      if(!a) throw notFound('Appointment');
      if(a.status!=='booked') throw new AppError('conflict','Only booked appointments can be changed.');
      if(b.revision!==undefined&&b.revision!==a.revision) throw new AppError('conflict','Someone else moved this appointment. Close this, check the new time, then try again.');
      let change:Record<string,string>={};
      if('status' in b) {
        if(b.status==='no_show'&&!a.has_started) throw new AppError('conflict','Mark a no-show after the scheduled visit time.');
        if(b.status==='completed'&&a.day>s.today) throw new AppError('conflict','Mark a visit completed on or after its day.');
        await tx.query('update appointments set status=$3,updated_at=now() where id=$1 and clinic_id=$2',[id,s.clinicId,b.status]);
        // A missed visit becomes work, unless the patient already has another one coming.
        if(b.status==='no_show') await tx.query(`update appointments a set missed_at=$3,missed_closed_at=case when exists(select 1 from appointments n
          where n.patient_id=a.patient_id and n.clinic_id=a.clinic_id and n.status='booked' and n.day+n.slot>($3::timestamptz at time zone 'Asia/Kolkata')) then $3::timestamptz end
          where a.id=$1 and a.clinic_id=$2`,[id,s.clinicId,s.now]);
      }
      else{
        if(b.day<s.today) throw new AppError('bad_request','Choose today or a future date.');
        const doctorId=b.doctorId===undefined?a.doctor_id:b.doctorId;
        const moved=b.day!==a.day||b.slot!==a.slot;
        const minutes=b.minutes??a.minutes;
        if(moved||doctorId!==a.doctor_id||minutes!==a.minutes) await requireAvailable(tx,s.clinicId,a.patient_id,{day:b.day,slot:b.slot,minutes},doctorId,id);
        await tx.query(`update appointments set day=$3,slot=$4,purpose=$5,doctor_id=$6,minutes=$8,
          patient_reply=case when $7::boolean then null else patient_reply end,patient_reply_at=case when $7::boolean then null else patient_reply_at end,
          reminder_revision=reminder_revision+case when $7::boolean then 1 else 0 end,updated_at=now() where id=$1 and clinic_id=$2`,
        [id,s.clinicId,b.day,b.slot,b.purpose,doctorId,moved,minutes]);
        if(moved) change={from:`${a.day} ${a.slot}`,to:`${b.day} ${b.slot}`};
      }
      await audit(tx,s,'appointment.'+('status' in b?b.status:'rescheduled'),{patientId:a.patient_id},change);
      await schedule(tx,s.clinicId,s.today,s.now);
    });
    return c.json({ok:true});
  });
  app.post('/appointments/:id/missed',async c=>{
    const s=staffOf(c.get('session')),id=idParam(c),b=await readBody(c,z.strictObject({reason:z.enum(MISSED_REASONS),close:z.boolean().optional()}));
    await withTx(pool,async tx=>{
      const a=await one<{patient_id:string}>(tx,`update appointments set missed_reason=$3,missed_closed_at=case when $4 then $5::timestamptz end
        where id=$1 and clinic_id=$2 and status='no_show' and missed_at is not null and missed_closed_at is null returning patient_id`,[id,s.clinicId,b.reason,b.close===true,s.now]);
      if(!a) throw notFound('This missed visit');
      await audit(tx,s,'appointment.missed_reason',{patientId:a.patient_id},{reason:b.reason,...(b.close?{closed:true}:{})});
    });
    return c.json({ok:true});
  });
  app.get('/doctors',async c=>{const s=staffOf(c.get('session'));return c.json({doctors:await many(pool,"select st.id,st.name from staff st where st.clinic_id=$1 and st.role='doctor' and not exists(select 1 from accounts a where a.staff_id=st.id and a.disabled_at is not null) order by st.name",[s.clinicId])});});
  app.post('/patients',async c=>{
    const s=staffOf(c.get('session')), b=await readBody(c,patientForm);
    return c.json(await withTx(pool,async tx=>{
      await tx.query('select id from clinics where id=$1 for update',[s.clinicId]);
      const w=await one<{persistent:boolean}>(tx,'select b.persistent from clinics cl join sandboxes b on b.id=cl.sandbox_id where cl.id=$1',[s.clinicId]);
      if(w?.persistent&&(!b.phone||!b.contactPermission)) throw new AppError('consent_required','A phone number and permission to store it are required.');
      const count=await one<{n:number}>(tx,'select count(*)::int as n from patients where clinic_id=$1',[s.clinicId]);
      if(count!.n>=100) throw new AppError('rate_limited','Maximum 100 fictional patients per clinic.');
      const p=await one<{id:string}>(tx,"insert into patients(clinic_id,name,phone,age,language,lives_with,about,text_size) values($1,$2,$8,$3,$4,$5,$6,$7) returning id",[s.clinicId,b.name,b.age,b.language,b.livesWith,b.about,b.textSize,w?.persistent?b.phone:'0000000000']);
      await audit(tx,s,'patient.registered',{patientId:p!.id});
      if(w?.persistent){await putPatientDetails(tx,s.clinicId,p!.id,b);await tx.query('update patients set contact_permission=true,contact_permission_at=now() where id=$1',[p!.id]);return {id:p!.id};}
      return {id:p!.id,...await renewPatientLink(tx,s.clinicId,p!.id)};
    }),201);
  });
  app.put('/patients/:id',async c=>{
    const s=staffOf(c.get('session')), id=idParam(c),b=await readBody(c,patientForm);
    await withTx(pool,async tx=>{
      const w=await one<{persistent:boolean}>(tx,'select b.persistent from clinics cl join sandboxes b on b.id=cl.sandbox_id where cl.id=$1',[s.clinicId]);
      if(w?.persistent&&(!b.phone||!b.contactPermission)) throw new AppError('consent_required','Phone and contact permission required.');
      const old=await one<{phone:string}>(tx,'select phone from patients where clinic_id=$1 and id=$2 and not archived for update',[s.clinicId,id]);
      if(!old) throw notFound('Patient');
      const phone=w?.persistent?b.phone!:old.phone;
      await tx.query('update patients set name=$3,age=$4,language=$5,lives_with=$6,about=$7,text_size=$8,phone_verified_at=case when phone=$9 then phone_verified_at else null end,phone=$9,reminder_consent=case when phone=$9 then reminder_consent else false end where clinic_id=$1 and id=$2',[s.clinicId,id,b.name,b.age,b.language,b.livesWith,b.about,b.textSize,phone]);
      if(w?.persistent){await putPatientDetails(tx,s.clinicId,id,b);await tx.query('update patients set contact_permission=true,contact_permission_at=now() where id=$1',[id]);}
      await audit(tx,s,'patient.updated',{patientId:id});
    });
    return c.json({ok:true});
  });
  app.post('/patients/:id/invite',async c=>{
    const s=staffOf(c.get('session')),id=idParam(c);
    await readBody(c,z.strictObject({}));
    return c.json(await withTx(pool,async tx=>{
      const p=await one(tx,'select p.id from patients p join clinics cl on cl.id=p.clinic_id join sandboxes b on b.id=cl.sandbox_id where p.id=$1 and p.clinic_id=$2 and b.persistent and not p.archived for update of p',[id,s.clinicId]);
      if(!p) throw notFound('Patient');
      if(await one(tx,'select patient_id from patient_clinic_links where patient_id=$1 and revoked_at is null',[id])) throw new AppError('conflict','This patient is already connected to your clinic.');
      const invite=await issueInvite(tx,s.clinicId,null,id);
      await audit(tx,s,'patient.invited',{patientId:id});
      return {invite};
    }));
  });
  app.post('/patients/:id/archive',async c=>{
    const s=staffOf(c.get('session')), id=idParam(c);
    await readBody(c,z.strictObject({}));
    await withTx(pool,async tx=>{
      await tx.query('select id from clinics where id=$1 for update',[s.clinicId]);
      if(!await one(tx,'update patients set archived=true,reminder_consent=false where id=$1 and clinic_id=$2 returning id',[id,s.clinicId])) throw notFound('Patient');
      await tx.query('update sessions set revoked_at=now() where patient_id=$1 and clinic_id=$2 and revoked_at is null',[id,s.clinicId]);
      await tx.query('update patient_clinic_links set revoked_at=now() where patient_id=$1 and clinic_id=$2 and revoked_at is null',[id,s.clinicId]);
      await tx.query("update patient_clinic_requests set status='declined',reviewed_at=now() where patient_id=$1 and clinic_id=$2 and status='pending'",[id,s.clinicId]);
      await tx.query("update appointments set status='cancelled',updated_at=now() where patient_id=$1 and clinic_id=$2 and status='booked'",[id,s.clinicId]);
      await tx.query('update account_invites set used_at=now() where patient_id=$1 and used_at is null',[id]);
      await audit(tx,s,'patient.archived',{patientId:id});
      await tx.query("update reminder_jobs set status='cancelled' where patient_id=$1 and clinic_id=$2 and status in ('queued','ready')",[id,s.clinicId]);
      await tx.query('update callback_requests set resolved_at=now() where patient_id=$1 and clinic_id=$2 and resolved_at is null',[id,s.clinicId]);
    });
    return c.json({ok:true});
  });
  app.post('/logout',async c=>{
    const s=staffOf(c.get('session')); await readBody(c,z.strictObject({}));
    await pool.query('update sessions set revoked_at=now() where id=$1 and revoked_at is null',[s.sessionId]);
    return c.json({ok:true});
  });
  app.get('/reminders',async c=>{
    const s=staffOf(c.get('session'));
    const data=await withTx(pool,async tx=>{
      await tx.query('select id from clinics where id=$1 for update',[s.clinicId]);
      await schedule(tx,s.clinicId,s.today,s.now);
      const jobs=await many(tx,`select j.*,p.name,p.language,p.reminder_window,t.template_key,t.custom_title,
        a.day::text as appointment_day,to_char(a.slot,'HH24:MI') as appointment_slot,a.status as appointment_status
        from reminder_jobs j join patients p on p.id=j.patient_id and p.clinic_id=j.clinic_id
        left join tasks t on t.id=j.task_id and t.clinic_id=j.clinic_id
        left join appointments a on a.id=j.appointment_id and a.reminder_revision=j.appointment_revision
        where j.clinic_id=$1 order by j.scheduled_on,j.id`,[s.clinicId]);
      const callbacks=await many(tx,`select r.id,r.patient_id,p.name,r.created_at,r.reason from callback_requests r
        join patients p on p.id=r.patient_id and p.clinic_id=r.clinic_id
        where r.clinic_id=$1 and r.resolved_at is null order by r.created_at`,[s.clinicId]);
      const history=await many(tx,'select a.job_id,a.attempt,a.at,a.outcome,a.classification,a.status from reminder_attempts a join reminder_jobs j on j.id=a.job_id where j.clinic_id=$1 order by a.at desc limit 500',[s.clinicId]);
      return {jobs,callbacks,history};
    });
    return c.json(data);
  });
  app.post('/reminders/:id/simulate',async c=>{
    const s=staffOf(c.get('session')),id=idParam(c);
    const input=await readBody(c,z.union([z.strictObject({outcome:z.enum(['understood','needs_help','no_answer','wrong_number','stop'])}),z.strictObject({utterance:z.string().trim().min(1).max(500)})]));
    const guess='utterance' in input ? guessIntent(input.utterance)[0] : undefined;
    const explicit='utterance' in input ? input.utterance.trim().toLowerCase().replace(/[.!?।]+$/u,'') : '';
    // Never let a model update a clinical task or infer consent. Unknown responses go to staff.
    const b={outcome:'outcome' in input ? input.outcome : ['stop','stop reminders','कॉल बंद करें','ಕರೆ ನಿಲ್ಲಿಸಿ'].includes(explicit)?'stop':
      ['understood','i understand','समझ गया','समझ गई','ಅರ್ಥವಾಯಿತು'].includes(explicit)?'understood':'needs_help'};
    const classification=guess && guess.confidence>=THRESHOLD?guess.intent:'uncertain';
    return c.json(await withTx(pool,async tx=>{
      const workspace=await one<{persistent:boolean}>(tx,'select b.persistent from clinics cl join sandboxes b on b.id=cl.sandbox_id where cl.id=$1 for update of cl',[s.clinicId]);
      if(!workspace||workspace.persistent) throw new AppError('forbidden','Reminder simulation is available only in demo workspaces.');
      await schedule(tx,s.clinicId,s.today,s.now);
      const j=await one<{patient_id:string;attempts:number;status:string;retry_allowed:boolean}>(tx,`select j.patient_id,j.attempts,j.status,
        (a.id is null or a.day >= $3::date+1) as retry_allowed from reminder_jobs j
        left join appointments a on a.id=j.appointment_id where j.id=$1 and j.clinic_id=$2 for update of j`,[id,s.clinicId,s.today]);
      if(!j) throw notFound('Reminder');
      if(j.status!=='ready') throw new AppError('conflict','Only ready reminders can be simulated.');
      const retry=b.outcome==='no_answer' && j.attempts<2 && j.retry_allowed;
      const status=retry?'queued':b.outcome==='understood'?'answered':b.outcome==='stop'?'cancelled':'handoff';
      await tx.query("update reminder_jobs set status=$3,attempts=attempts+1,outcome=$4,updated_at=now(),next_attempt_on=case when $3='queued' then $5::date+1 else null end where id=$1 and clinic_id=$2",[id,s.clinicId,status,b.outcome,s.today]);
      await tx.query('insert into reminder_attempts(job_id,attempt,outcome,classification,status,at) values($1,$2,$3,$4,$5,$6)',[id,j.attempts+1,b.outcome,classification,status,s.now]);
      await audit(tx,s,'reminder.simulated',{patientId:j.patient_id},{outcome:b.outcome,status});
      if(b.outcome==='stop'){ await tx.query('update patients set reminder_consent=false where id=$1 and clinic_id=$2',[j.patient_id,s.clinicId]); await schedule(tx,s.clinicId,s.today,s.now); }
      if(status==='handoff') await openCallback(tx,s.clinicId,j.patient_id,b.outcome as CallbackReason,s.now);
      return {status,mode:'simulation',classification};
    }));
  });
  app.post('/callbacks/:id/resolve',async c=>{
    const s=staffOf(c.get('session')); await readBody(c,z.strictObject({}));
    await withTx(pool,async tx=>{
      if(!await closeCallback(tx,s,{callbackId:idParam(c)},'worklist')) throw notFound('Callback');
    });
    return c.json({ok:true});
  });
  return app;
}
export function patientOperationsRoutes({pool}:Services) {
  const app=new Hono<AppEnv>();
  app.get('/appointments',async c=>{
    const s=homeOf(c.get('session'));
    requireScheduleAccess(s);
    return c.json({appointments:await many(pool,`select ${appointmentFields} from appointments a where a.clinic_id=$1 and a.patient_id=$2 order by a.day,a.slot,a.id`,[s.clinicId,s.patientId])});
  });
  app.post('/appointments/:id/reply',async c=>{
    const s=homeOf(c.get('session')),id=idParam(c),b=await readBody(c,z.strictObject({reply:z.enum(['coming','change'])}));
    requireScheduleAccess(s);
    if(s.role==='caregiver'&&!s.caregiver?.canAct) throw new AppError('forbidden','The patient has not granted permission to answer for them.');
    await withTx(pool,async tx=>{
      const visit=await one<{reply:VisitReply|null}>(tx,`select patient_reply as reply from appointments where id=$1 and clinic_id=$2 and patient_id=$3
        and status='booked' and day+slot>($4::timestamptz at time zone 'Asia/Kolkata') for update`,[id,s.clinicId,s.patientId,s.now]);
      if(!visit) throw notFound('Appointment');
      if(visit.reply===b.reply) return;
      await tx.query('update appointments set patient_reply=$2,patient_reply_at=$3 where id=$1',[id,b.reply,s.now]);
      await audit(tx,s,'appointment.reply',{patientId:s.patientId},{reply:b.reply});
      if(b.reply==='change') await openCallback(tx,s.clinicId,s.patientId,'change_visit',s.now);
      // They are coming after all, so nobody needs to call about a change unless another visit still asks for one.
      else await tx.query(`update callback_requests set resolved_at=$3 where patient_id=$1 and clinic_id=$2 and resolved_at is null and reason='change_visit'
        and not exists(select 1 from appointments where patient_id=$1 and clinic_id=$2 and status='booked' and patient_reply='change')`,[s.patientId,s.clinicId,s.now]);
    });
    return c.json({ok:true});
  });
  app.get('/reminders',async c=>{
    const s=homeOf(c.get('session'));
    requireScheduleAccess(s);
    return c.json(await withTx(pool,async tx=>{
      await tx.query('select id from clinics where id=$1 for update',[s.clinicId]);
      await schedule(tx,s.clinicId,s.today,s.now);
      const jobs=await many(tx,`select j.id,j.scheduled_on::text,j.next_attempt_on::text,j.status,j.attempts,j.outcome,
        t.template_key,t.custom_title,j.appointment_id,a.day::text as appointment_day,to_char(a.slot,'HH24:MI') as appointment_slot,a.status as appointment_status,p.reminder_window
        from reminder_jobs j join patients p on p.id=j.patient_id and p.clinic_id=j.clinic_id
        left join tasks t on t.id=j.task_id and t.clinic_id=j.clinic_id
        left join appointments a on a.id=j.appointment_id and a.reminder_revision=j.appointment_revision
        where j.clinic_id=$1 and j.patient_id=$2 order by (j.status in ('ready','queued')) desc,j.scheduled_on desc,j.id`,[s.clinicId,s.patientId]);
      return {jobs};
    }));
  });
  app.get('/preferences',async c=>{
    const s=homeOf(c.get('session'));
    requireScheduleAccess(s);
    return c.json(await one(pool,'select reminder_consent as consent,reminder_window as window from patients where id=$1 and clinic_id=$2',[s.patientId,s.clinicId]));
  });
  app.put('/preferences',async c=>{
    const s=homeOf(c.get('session')),b=await readBody(c,preferences);
    if(s.role!=='patient') throw new AppError('forbidden','Only the patient can change reminder consent.');
    await withTx(pool,async tx=>{
      await tx.query('select id from clinics where id=$1 for update',[s.clinicId]);
      await tx.query('update patients set reminder_consent=$3,reminder_window=$4 where id=$1 and clinic_id=$2',[s.patientId,s.clinicId,b.consent,b.window]);
      await audit(tx,s,'reminder.consent',{patientId:s.patientId},{granted:b.consent});
      if(b.consent) await schedule(tx,s.clinicId,s.today,s.now);
      if(!b.consent) await tx.query("update reminder_jobs set status='cancelled' where patient_id=$1 and clinic_id=$2 and status in ('queued','ready')",[s.patientId,s.clinicId]);
    });
    return c.json(b);
  });
  app.post('/callback',async c=>{
    const s=homeOf(c.get('session')); await readBody(c,z.strictObject({}));
    if(s.role==='caregiver'&&!s.caregiver?.canAct) throw new AppError('forbidden','The patient has not granted permission to request callbacks.');
    await openCallback(pool,s.clinicId,s.patientId,'requested',s.now);
    return c.json({ok:true});
  });
  return app;
}
