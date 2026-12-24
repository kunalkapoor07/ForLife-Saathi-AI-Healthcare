import { Hono } from 'hono';
import { timingSafeEqual } from 'node:crypto';
import * as z from 'zod';
import { guessIntent, THRESHOLD } from '../ai/classifier.ts';
import type { AppEnv, Services } from '../context.ts';
import { createSession, hashToken, homeOf, newToken, renewPatientLink, staffOf } from '../auth.ts';
import { many, one, withTx, type Db } from '../db.ts';
import { AppError, notFound } from '../errors.ts';
import { clientIpHash, takeToken } from '../rateLimit.ts';
import { idParam, readBody, zDate, zLang, zTitle } from '../validate.ts';
const code = z.string().regex(/^[\w-]{43}$/);
const patientForm = z.strictObject({name:zTitle, age:z.number().int().min(18).max(120), language:zLang, livesWith:z.enum(['alone','spouse','family']), about:z.string().max(500), textSize:z.enum(['normal','large','xlarge'])});
const preferences = z.strictObject({consent:z.boolean(), window:z.enum(['morning','afternoon','evening'])});
const openStates = "('approved','understood','arranged','needs_help')";

export function workspaceRoutes({pool,config}:Services) {
  const app = new Hono<AppEnv>();
  const admin = async (authorization:string|undefined) => {
    const token = /^Bearer ([\w-]{43})$/.exec(authorization ?? '')?.[1];
    const row = token && await one<{id:string}>(pool, 'select b.id from workspace_admins a join sandboxes b on b.id=a.sandbox_id where a.key_hash=$1 and b.expires_at>now()', [hashToken(token)]);
    if (!row) throw new AppError('unauthorized','Workspace access code is invalid or expired.');
    return row.id;
  };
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
    const clinics=await many<{id:string;today:string}>(pool,`select cl.id,((now()+make_interval(days=>b.clock_offset_days)) at time zone 'Asia/Kolkata')::date as today
      from clinics cl join sandboxes b on b.id=cl.sandbox_id where b.expires_at>now() order by cl.id`);
    for(const cl of clinics) await withTx(pool,async tx=>{
      await tx.query('select id from clinics where id=$1 for update',[cl.id]);
      await schedule(tx,cl.id,cl.today);
    });
    return c.json({ok:true,clinics:clinics.length,mode:'simulation'});
  });
  app.post('/start',async c=>{
    await readBody(c,z.strictObject({}));
    const ip=clientIpHash(c,config.secret);
    if (!await takeToken(pool,'workspace-start:'+ip,10,3600) || !await takeToken(pool,'workspace-start:all',1000,3600)) throw new AppError('rate_limited','Too many workspaces.');
    const token=newToken();
    const workspace=await withTx(pool,async tx=>{
      await tx.query('delete from sandboxes where expires_at<now()');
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
        'select s.id,s.clinic_id,s.role,b.id as sandbox_id,b.expires_at from staff_access a join staff s on s.id=a.staff_id join clinics cl on cl.id=s.clinic_id join sandboxes b on b.id=cl.sandbox_id where a.key_hash=$1 and b.expires_at>now() for update of a',[hashToken(body.code)]);
      if(!row) throw new AppError('unauthorized','Staff access code is invalid or expired.');
      const token=await createSession(tx,{clinicId:row.clinic_id,staffId:row.id,role:row.role});
      return {sandboxId:row.sandbox_id,expiresAt:row.expires_at.toISOString(),sessions:{doctor:row.role==='doctor'?token:'',coordinator:row.role==='coordinator'?token:''},demoPatients:[],role:row.role,authenticated:true};
    });
    return c.json(result);
  });
  app.get('/clinics',async c=>{
    const id=await admin(c.req.header('authorization'));
    const clinics=await many(pool,'select cl.id,cl.name,(select count(*)::int from patients p where p.clinic_id=cl.id and not p.archived) as patients from clinics cl where sandbox_id=$1 order by name',[id]);
    const staff=await many(pool,'select s.id,s.clinic_id,s.name,s.role,(a.staff_id is not null) as enabled from staff s join clinics cl on cl.id=s.clinic_id left join staff_access a on a.staff_id=s.id where cl.sandbox_id=$1 order by s.name',[id]);
    return c.json({clinics,staff});
  });
  app.post('/clinics',async c=>{
    const id=await admin(c.req.header('authorization'));
    const b=await readBody(c,z.strictObject({name:zTitle}));
    return c.json(await withTx(pool,async tx=>{
      await tx.query('select id from sandboxes where id=$1 for update',[id]);
      const count=await one<{n:number}>(tx,'select count(*)::int as n from clinics where sandbox_id=$1',[id]);
      if(count!.n>=10) throw new AppError('rate_limited','Maximum ten clinics per demo workspace.');
      return one(tx,"insert into clinics(sandbox_id,name,phone) values($1,$2,'0000000000') returning id,name",[id,b.name]);
    }),201);
  });
  app.post('/clinics/:id/staff',async c=>{
    const sandbox=await admin(c.req.header('authorization')), id=idParam(c);
    const b=await readBody(c,z.strictObject({name:zTitle,role:z.enum(['doctor','coordinator'])}));
    const key=newToken();
    return c.json(await withTx(pool,async tx=>{
      if(!await one(tx,'select id from clinics where id=$1 and sandbox_id=$2 for update',[id,sandbox])) throw notFound('Clinic');
      const n=await one<{n:number}>(tx,'select count(*)::int as n from staff where clinic_id=$1',[id]);
      if(n!.n>=20) throw new AppError('rate_limited','Maximum twenty staff per clinic.');
      const s=await one<{id:string}>(tx,'insert into staff(clinic_id,name,role) values($1,$2,$3) returning id',[id,b.name,b.role]);
      await tx.query('insert into staff_access(staff_id,clinic_id,key_hash) values($1,$2,$3)',[s!.id,id,hashToken(key)]);
      return {id:s!.id,code:key};
    }),201);
  });
  app.post('/staff/:id/revoke',async c=>{
    const sandbox=await admin(c.req.header('authorization')), id=idParam(c);
    await readBody(c,z.strictObject({}));
    await withTx(pool,async tx=>{
      if(!await one(tx,'select s.id from staff s join clinics cl on cl.id=s.clinic_id where s.id=$1 and cl.sandbox_id=$2',[id,sandbox])) throw notFound('Staff');
      await tx.query('delete from staff_access where staff_id=$1',[id]);
      await tx.query('update sessions set revoked_at=now() where staff_id=$1 and revoked_at is null',[id]);
    });
    return c.json({ok:true});
  });
  return app;
}

export async function schedule(db:Db,clinicId:string,today:string) {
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
  await db.query("update reminder_jobs set status='ready',updated_at=now() where clinic_id=$1 and status='queued' and coalesce(next_attempt_on,scheduled_on)<=$2",[clinicId,today]);
}

export function operationsRoutes({pool}:Services) {
  const app=new Hono<AppEnv>();
  app.post('/patients',async c=>{
    const s=staffOf(c.get('session')), b=await readBody(c,patientForm);
    return c.json(await withTx(pool,async tx=>{
      await tx.query('select id from clinics where id=$1 for update',[s.clinicId]);
      const count=await one<{n:number}>(tx,'select count(*)::int as n from patients where clinic_id=$1',[s.clinicId]);
      if(count!.n>=100) throw new AppError('rate_limited','Maximum 100 fictional patients per clinic.');
      const p=await one<{id:string}>(tx,"insert into patients(clinic_id,name,phone,age,language,lives_with,about,text_size) values($1,$2,'0000000000',$3,$4,$5,$6,$7) returning id",[s.clinicId,b.name,b.age,b.language,b.livesWith,b.about,b.textSize]);
      return {id:p!.id,...await renewPatientLink(tx,s.clinicId,p!.id)};
    }),201);
  });
  app.put('/patients/:id',async c=>{
    const s=staffOf(c.get('session')), id=idParam(c),b=await readBody(c,patientForm);
    if(!await one(pool,'update patients set name=$3,age=$4,language=$5,lives_with=$6,about=$7,text_size=$8 where clinic_id=$1 and id=$2 and not archived returning id',[s.clinicId,id,b.name,b.age,b.language,b.livesWith,b.about,b.textSize])) throw notFound('Patient');
    return c.json({ok:true});
  });
  app.post('/patients/:id/archive',async c=>{
    const s=staffOf(c.get('session')), id=idParam(c);
    await readBody(c,z.strictObject({}));
    await withTx(pool,async tx=>{
      await tx.query('select id from clinics where id=$1 for update',[s.clinicId]);
      if(!await one(tx,'update patients set archived=true,reminder_consent=false where id=$1 and clinic_id=$2 returning id',[id,s.clinicId])) throw notFound('Patient');
      await tx.query('update sessions set revoked_at=now() where patient_id=$1 and clinic_id=$2 and revoked_at is null',[id,s.clinicId]);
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
      await schedule(tx,s.clinicId,s.today);
      const jobs=await many(tx,'select j.*,p.name,p.language,p.reminder_window,t.template_key,t.custom_title from reminder_jobs j join patients p on p.id=j.patient_id join tasks t on t.id=j.task_id where j.clinic_id=$1 order by j.scheduled_on,j.id',[s.clinicId]);
      const callbacks=await many(tx,'select r.id,r.patient_id,p.name,r.created_at from callback_requests r join patients p on p.id=r.patient_id where r.clinic_id=$1 and r.resolved_at is null order by r.created_at',[s.clinicId]);
      return {jobs,callbacks};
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
      await tx.query('select id from clinics where id=$1 for update',[s.clinicId]);
      await schedule(tx,s.clinicId,s.today);
      const j=await one<{patient_id:string;attempts:number;status:string}>(tx,'select patient_id,attempts,status from reminder_jobs where id=$1 and clinic_id=$2 for update',[id,s.clinicId]);
      if(!j) throw notFound('Reminder');
      if(j.status!=='ready') throw new AppError('conflict','Only ready reminders can be simulated.');
      const retry=b.outcome==='no_answer' && j.attempts<2;
      const status=retry?'queued':b.outcome==='understood'?'answered':b.outcome==='stop'?'cancelled':'handoff';
      await tx.query("update reminder_jobs set status=$3,attempts=attempts+1,outcome=$4,updated_at=now(),next_attempt_on=case when $3='queued' then $5::date+1 else null end where id=$1 and clinic_id=$2",[id,s.clinicId,status,b.outcome,s.today]);
      if(b.outcome==='stop'){ await tx.query('update patients set reminder_consent=false where id=$1 and clinic_id=$2',[j.patient_id,s.clinicId]); await schedule(tx,s.clinicId,s.today); }
      if(status==='handoff') await tx.query('insert into callback_requests(clinic_id,patient_id) values($1,$2) on conflict do nothing',[s.clinicId,j.patient_id]);
      return {status,mode:'simulation',classification};
    }));
  });
  app.post('/callbacks/:id/resolve',async c=>{
    const s=staffOf(c.get('session')); await readBody(c,z.strictObject({}));
    if(!await one(pool,'update callback_requests set resolved_at=now() where id=$1 and clinic_id=$2 and resolved_at is null returning id',[idParam(c),s.clinicId])) throw notFound('Callback');
    return c.json({ok:true});
  });
  return app;
}
export function patientOperationsRoutes({pool}:Services) {
  const app=new Hono<AppEnv>();
  app.get('/preferences',async c=>{
    const s=homeOf(c.get('session'));
    return c.json(await one(pool,'select reminder_consent as consent,reminder_window as window from patients where id=$1 and clinic_id=$2',[s.patientId,s.clinicId]));
  });
  app.put('/preferences',async c=>{
    const s=homeOf(c.get('session')),b=await readBody(c,preferences);
    if(s.role!=='patient') throw new AppError('forbidden','Only the patient can change reminder consent.');
    await withTx(pool,async tx=>{
      await tx.query('select id from clinics where id=$1 for update',[s.clinicId]);
      await tx.query('update patients set reminder_consent=$3,reminder_window=$4 where id=$1 and clinic_id=$2',[s.patientId,s.clinicId,b.consent,b.window]);
      if(b.consent) await schedule(tx,s.clinicId,s.today);
      if(!b.consent) await tx.query("update reminder_jobs set status='cancelled' where patient_id=$1 and clinic_id=$2 and status in ('queued','ready')",[s.patientId,s.clinicId]);
    });
    return c.json(b);
  });
  app.post('/callback',async c=>{
    const s=homeOf(c.get('session')); await readBody(c,z.strictObject({}));
    await pool.query('insert into callback_requests(clinic_id,patient_id) values($1,$2) on conflict do nothing',[s.clinicId,s.patientId]);
    return c.json({ok:true});
  });
  return app;
}
