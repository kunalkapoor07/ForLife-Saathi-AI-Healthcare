import { randomBytes, randomInt, scrypt, timingSafeEqual, createHmac } from 'node:crypto';
import { Hono } from 'hono';
import * as z from 'zod';
import type { AppEnv, Services } from '../context.ts';
import { createSession, hashToken, newToken } from '../auth.ts';
import { many, one, withTx, type Db } from '../db.ts';
import { AppError, notFound } from '../errors.ts';
import { clientIpHash, takeToken } from '../rateLimit.ts';
import { check, idParam, readBody, zTitle, zUuid } from '../validate.ts';
import { clinicPasswordRules, usernameHint, usernamePattern } from '../../shared/signup.ts';
import { compactPhone, indiaDialCode, indianPhoneHint, patientPhonePattern } from '../../shared/patientPhone.ts';
import { clinicInvitePattern, normalizePatientInvite } from '../../shared/patientInvite.ts';

const keyOptions={N:32768,r:8,p:1,maxmem:64*1024*1024};
async function passwordHash(password:string,salt=randomBytes(16).toString('hex')){
  const hash=await new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,64,keyOptions,(e,k)=>e?reject(e):resolve(k)));
  return salt+':'+hash.toString('hex');
}
async function matches(password:string,stored:string){
  const [salt,value]=stored.split(':');
  const result=await passwordHash(password,salt);
  return !!value&&timingSafeEqual(Buffer.from(result),Buffer.from(stored));
}
const user=z.string().trim().toLowerCase().regex(usernamePattern,usernameHint);
/** Every new password, at sign-up, when joining a clinic, after recovery and in Settings, follows the same rules. */
const newPassword=clinicPasswordRules.reduce((schema,rule)=>schema.refine(rule.met,rule.label+'.'),z.string());
const tokenSchema=z.string().regex(/^[\w-]{43}$/);
/** Ten characters without look-alikes, shown in two groups so that it can be read out over the phone. */
const RESET_LETTERS='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newResetCode=()=>Array.from({length:10},()=>RESET_LETTERS[randomInt(RESET_LETTERS.length)]).join('');
const resetCodeSchema=z.string().transform(v=>v.replace(/[\s-]/g,'').toUpperCase()).refine(v=>/^[A-HJKMNP-Z2-9]{10}$/.test(v),'Enter the recovery code.');
const patientCodeSchema=z.string().transform((value,c)=>{
  const code=normalizePatientInvite(value);
  if(code) return code;
  c.issues.push({code:'custom',message:'Enter the clinic invitation code.',input:value});
  return z.NEVER;
});
export const phoneSchema=z.string().transform(compactPhone).transform(v=>/^\d{10}$/.test(v)?indiaDialCode+v:v).refine(v=>/^\+[1-9]\d{7,14}$/.test(v),'Use a valid international phone format, e.g. +91 followed by 10 digits.');
export const patientPhoneSchema=phoneSchema.refine(v=>patientPhonePattern.test(v),indianPhoneHint);
export const clinicForm=z.strictObject({name:zTitle,phone:phoneSchema,email:z.union([z.email().max(254),z.literal('')]),address:z.string().trim().max(300),hours:z.string().trim().max(120),registrationNumber:z.string().trim().max(100)});
const identityForm=z.strictObject({username:user,password:newPassword,name:zTitle,phone:phoneSchema,email:z.union([z.email().max(254),z.literal('')]),contactPermission:z.literal(true)});
const clinicSignup=z.union([
  z.strictObject({username:user,password:newPassword}),
  // The clinic phone is the number patients call. It can be added later, so sign-up does not insist on it.
  z.strictObject({identity:identityForm,clinic:clinicForm.extend({phone:z.union([phoneSchema,z.literal('')])})}),
]);
type Account={id:string;sandbox_id:string|null;clinic_id:string|null;staff_id:string|null;role:'admin'|'doctor'|'coordinator'|'patient';username:string;password_hash:string;name:string;email:string;phone:string;phone_verified_at:Date|null;disabled_at:Date|null};
type PatientInvite={id:string;clinic_id:string;patient_id:string;sandbox_id:string;phone:string;name:string};
type RequestTarget={id:string|null;clinic_id:string;patient_id:string|null;sandbox_id:string;phone:string|null};
const bearer=(authorization:string|undefined)=>/^Bearer ([\w-]{43})$/.exec(authorization??'')?.[1];
export async function identityAudit(db:Db,sandboxId:string|null,accountId:string|null,action:string){
  await db.query('insert into identity_audit(sandbox_id,account_id,action) values($1,$2,$3)',[sandboxId,accountId,action]);
}
export async function adminWorkspace(db:Db,authorization:string|undefined){
  const token=bearer(authorization);
  if(!token) throw new AppError('unauthorized','Sign in to the workspace.');
  const row=await one<{id:string;persistent:boolean;account_id:string|null}>(db,`select b.id,b.persistent,null::uuid as account_id
    from workspace_admins a join sandboxes b on b.id=a.sandbox_id
    where a.key_hash=$1 and not b.persistent and b.expires_at>now()
    union all select b.id,b.persistent,a.id from account_sessions s join accounts a on a.id=s.account_id join sandboxes b on b.id=a.sandbox_id
    where s.token_hash=$1 and s.revoked_at is null and s.expires_at>now() and a.role='admin' and a.disabled_at is null`,[hashToken(token)]);
  if(!row) throw new AppError('unauthorized','Workspace session is invalid or expired.');
  return row;
}
async function accountSession(db:Db,authorization:string|undefined){
  const token=bearer(authorization);
  if(!token) throw new AppError('unauthorized','Sign in first.');
  const row=await one<Account>(db,`select a.* from accounts a where a.disabled_at is null and (
    exists(select 1 from account_sessions s where s.account_id=a.id and s.token_hash=$1 and s.revoked_at is null and s.expires_at>now())
    or exists(select 1 from sessions s where s.account_id=a.id and s.token_hash=$1 and s.revoked_at is null and s.expires_at>now()
      and (s.patient_id is null or exists(select 1 from patients p join patient_clinic_links l on l.patient_id=p.id and l.clinic_id=p.clinic_id
        where p.id=s.patient_id and p.clinic_id=s.clinic_id and not p.archived and l.account_id=a.id and l.revoked_at is null))))`,[hashToken(token)]);
  if(!row) throw new AppError('unauthorized','Sign in again.');
  return row;
}
async function patientLogin(db:Db,authorization:string|undefined,lock=false){
  const token=bearer(authorization);
  if(!token) throw new AppError('unauthorized','Sign in with your patient account.');
  const login=await one<{account_id:string;username:string;phone:string;expires_at:Date}>(db,`select a.id as account_id,a.username,a.phone,s.expires_at
    from account_sessions s join accounts a on a.id=s.account_id
    where s.token_hash=$1 and s.revoked_at is null and s.expires_at>now() and a.role='patient' and a.disabled_at is null`,[hashToken(token)]);
  if(!login) throw new AppError('unauthorized','Sign in with your patient account.');
  if(lock){
    await one(db,'select id from accounts where id=$1 for update',[login.account_id]);
    return patientLogin(db,authorization);
  }
  return login;
}

async function patientInvitation(db:Db,token:string){
  const hash=hashToken(token);
  const target=await one<{patient_id:string;clinic_id:string;used:boolean;expired:boolean}>(db,
    'select patient_id,clinic_id,used_at is not null as used,expires_at<=now() as expired from account_invites where token_hash=$1 and patient_id is not null',[hash]);
  if(!target) throw new AppError('unauthorized','This invitation is unavailable. Ask your clinic for a new link.');
  if(target.used) throw new AppError('unauthorized','This invitation has already been used or replaced. Ask your clinic for a new link.');
  if(target.expired) throw new AppError('unauthorized','This invitation has expired. Ask your clinic for a new link.');
  // Clinic edits, link replacement and archiving all serialize on this patient row.
  await one(db,'select id from patients where id=$1 and clinic_id=$2 for update',[target.patient_id,target.clinic_id]);
  const invite=await one<PatientInvite>(db,`select i.id,i.clinic_id,i.patient_id,cl.sandbox_id,p.phone,p.name
    from account_invites i join patients p on p.id=i.patient_id and p.clinic_id=i.clinic_id
    join clinics cl on cl.id=i.clinic_id join sandboxes b on b.id=cl.sandbox_id
    where i.token_hash=$1 and i.used_at is null and i.expires_at>now() and b.persistent and not p.archived
    for update of i`,[hash]);
  if(!invite) throw new AppError('unauthorized','This invitation is unavailable. Ask your clinic for a new link.');
  return invite;
}

async function clinicRequestTarget(db:Db,code:string):Promise<RequestTarget>{
  if(!clinicInvitePattern.test(code)) return patientInvitation(db,code);
  const clinic=await one<{id:string;sandbox_id:string}>(db,`select cl.id,cl.sandbox_id
    from clinic_patient_invite_codes k join clinics cl on cl.id=k.clinic_id join sandboxes b on b.id=cl.sandbox_id
    where k.code=$1 and b.persistent`,[code]);
  if(!clinic) throw new AppError('bad_request','This invitation is unavailable. Ask your clinic for a new code.');
  return {id:null,clinic_id:clinic.id,patient_id:null,sandbox_id:clinic.sandbox_id,phone:null};
}
async function requestPatientClinic(db:Db,invite:RequestTarget,accountId:string,phone:string,verified=false){
  if(await one(db,'select patient_id from patient_clinic_links where account_id=$1 and clinic_id=$2 and revoked_at is null',[accountId,invite.clinic_id])){
    throw new AppError('conflict','Your account is already connected to this clinic.');
  }
  // The caller holds the account row, so one account cannot race itself here.
  const waiting=await one<{id:string;patient_id:string|null}>(db,
    "select id,patient_id from patient_clinic_requests where account_id=$1 and clinic_id=$2 and status='pending' for update",[accountId,invite.clinic_id]);
  if(waiting&&invite.patient_id){
    if(waiting.patient_id&&waiting.patient_id!==invite.patient_id){
      throw new AppError('conflict','You already have a request waiting for another record at this clinic. Ask the clinic to review it first.');
    }
    // A private invitation is more specific than the clinic code, so it binds the waiting request to its record.
    await db.query('update patient_clinic_requests set patient_id=$2,phone=$3,phone_verified=$4 or (phone_verified and phone=$3) where id=$1',
      [waiting.id,invite.patient_id,phone,verified]);
    await identityAudit(db,invite.sandbox_id,accountId,'patient.clinic_request_updated');
  }else if(!waiting){
    await db.query('insert into patient_clinic_requests(account_id,clinic_id,patient_id,phone,phone_verified) values($1,$2,$3,$4,$5)',
      [accountId,invite.clinic_id,invite.patient_id,phone,verified]);
    await identityAudit(db,invite.sandbox_id,accountId,'patient.clinic_requested');
  }
  if(invite.id) await db.query('update account_invites set used_at=now() where id=$1',[invite.id]);
  return {clinicId:invite.clinic_id,status:'pending' as const};
}
async function createPatientAccount(db:Db,details:{username:string;name:string;phone:string;email?:string;passwordHash:string;recoveryCode:string}){
  const account=await one<Account>(db,`insert into accounts(role,username,name,phone,password_hash,recovery_hash,email)
    values('patient',$1,$2,$3,$4,$5,$6) on conflict(username) do nothing returning *`,
    [details.username,details.name,details.phone,details.passwordHash,hashToken(details.recoveryCode),details.email??'']);
  if(!account) throw new AppError('conflict','That username is unavailable. Sign in if you already have an account.');
  return account;
}
/**
 * A clinic may reset a patient's password only while it is the account's one clinic,
 * so that no clinic can use a reset to reach a record held somewhere else.
 */
export const ONLY_THIS_CLINIC=`exists(select 1 from patient_clinic_links l join patients p on p.id=l.patient_id and p.clinic_id=l.clinic_id
    where l.account_id=a.id and l.clinic_id=$2 and l.revoked_at is null and not p.archived)
  and not exists(select 1 from patient_clinic_links l where l.account_id=a.id and l.clinic_id<>$2 and l.revoked_at is null)
  and not exists(select 1 from patient_clinic_requests r where r.account_id=a.id and r.clinic_id<>$2 and r.status='pending')`;
export async function issueInvite(db:Db,clinicId:string,staffId:string|null,patientId:string|null){
  const t=newToken();
  await db.query('update account_invites set used_at=now() where clinic_id=$1 and (($2::uuid is not null and staff_id=$2) or ($3::uuid is not null and patient_id=$3)) and used_at is null',[clinicId,staffId,patientId]);
  await db.query("insert into account_invites(token_hash,clinic_id,staff_id,patient_id,expires_at) values($1,$2,$3,$4,now()+interval '7 days')",[hashToken(t),clinicId,staffId,patientId]);
  return t;
}
/** Only a patient can stay signed in, on their own phone. Staff and admin sessions always end after 12 hours. */
const REMEMBER_DAYS=30;
async function loginResult(db:Db,a:Account,remember=false){
  const hours=remember&&a.role==='patient'?REMEMBER_DAYS*24:12;
  const expiresAt=new Date(Date.now()+hours*3600000).toISOString();
  if(a.role==='admin'||a.role==='patient'){
    const token=newToken();
    await db.query('insert into account_sessions(token_hash,account_id,expires_at) values($1,$2,$3)',[hashToken(token),a.id,expiresAt]);
    return {role:a.role,token,expiresAt};
  }
  const token=await createSession(db,{clinicId:a.clinic_id!,role:a.role,staffId:a.staff_id!,accountId:a.id});
  return {role:a.role,token,expiresAt,staffSession:{sandboxId:a.sandbox_id!,expiresAt,sessions:{doctor:a.role==='doctor'?token:'',coordinator:a.role==='coordinator'?token:''},demoPatients:[],role:a.role,authenticated:true,persistent:true}};
}
async function revoke(db:Db,id:string){
  await db.query('update account_sessions set revoked_at=now() where account_id=$1 and revoked_at is null',[id]);
  await db.query('update sessions set revoked_at=now() where account_id=$1 and revoked_at is null',[id]);
}
function provider(){
  const sid=process.env.TWILIO_ACCOUNT_SID,secret=process.env.TWILIO_AUTH_TOKEN,service=process.env.TWILIO_VERIFY_SERVICE_SID;
  return sid&&secret&&service?{sid,secret,service}:null;
}
async function verifyRequest(path:'Verifications'|'VerificationCheck',form:Record<string,string>){
  const p=provider();
  if(!p) throw new AppError('feature_off','SMS verification is not configured. Your number remains unverified.');
  const response=await fetch('https://verify.twilio.com/v2/Services/'+encodeURIComponent(p.service)+'/'+path,{
    method:'POST',headers:{Authorization:'Basic '+Buffer.from(p.sid+':'+p.secret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams(form),signal:AbortSignal.timeout(10000)
  }).catch(()=>null);
  if(!response?.ok) throw new AppError('bad_request','Verification could not be completed. Check the number or code and try again later.');
  const data=await response.json() as {sid?:string;status?:string;to?:string};
  return data;
}

export function accountRoutes({pool,config}:Services){
  const app=new Hono<AppEnv>();
  const limit=async(key:string,n:number,seconds:number)=>{
    if(await takeToken(pool,key,n,seconds)) return;
    const wait=seconds>=3600?'in about an hour':seconds>60?`in about ${Math.round(seconds/60)} minutes`:'in a minute';
    throw new AppError('rate_limited',`Too many attempts. Try again ${wait}.`);
  };
  /** Asks for the password again before a signed-in person changes how the account is opened. */
  const confirmPassword=async(account:Account,password:string)=>{
    const key='identity-confirm:'+account.id;
    await limit(key,10,900);
    if(!await matches(password,account.password_hash)) throw new AppError('bad_request','Your current password is not correct.');
    await pool.query('delete from rate_limits where key=$1',[key]);
  };
  /** The account row, locked, if its password is still the one that was just checked. */
  const lockUnchanged=async(db:Db,account:Account)=>{
    const current=await one<Account>(db,'select * from accounts where id=$1 and disabled_at is null for update',[account.id]);
    if(!current||current.password_hash!==account.password_hash) throw new AppError('conflict','Your password was changed somewhere else. Sign in again.');
  };
  app.use('*',async(c,next)=>{await limit('identity-ip:'+clientIpHash(c,config.secret),80,60);await next();});
  app.post('/register-clinic',async c=>{
    const b=await readBody(c,clinicSignup);
    await limit('identity-signup:'+clientIpHash(c,config.secret),5,3600);
    await limit('identity-signup:all',100,3600);
    const identity='identity' in b?b.identity:{...b,name:b.username,phone:'',email:''};
    const clinic='clinic' in b?b.clinic:{name:'My clinic',phone:'',email:'',address:'',hours:'',registrationNumber:''};
    const hashed=await passwordHash(identity.password), recoveryCode=newToken();
    return c.json(await withTx(pool,async tx=>{
      const ws=await one<{id:string}>(tx,"insert into sandboxes(ip_hash,expires_at,persistent) values($1,now()+interval '100 years',true) returning id",[clientIpHash(c,config.secret)]);
      const a=await one<Account>(tx,`insert into accounts(sandbox_id,role,username,password_hash,recovery_hash,name,email,phone)
        values($1,'admin',$2,$3,$4,$5,$6,$7) on conflict(username) do nothing returning *`,[ws!.id,identity.username,hashed,hashToken(recoveryCode),identity.name,identity.email,identity.phone]);
      if(!a) throw new AppError('conflict','That username is unavailable.');
      await tx.query('insert into clinics(sandbox_id,name,phone,email,address,hours,registration_number) values($1,$2,$3,$4,$5,$6,$7)',[ws!.id,clinic.name,clinic.phone,clinic.email,clinic.address,clinic.hours,clinic.registrationNumber]);
      await identityAudit(tx,ws!.id,a.id,'admin.registered');
      return {...await loginResult(tx,a),recoveryCode};
    }),201);
  });
  app.post('/register-invite',async c=>{
    const b=await readBody(c,z.strictObject({invite:tokenSchema,identity:identityForm,audience:z.enum(['clinic','patient']).optional()}));
    await limit('identity-enroll:'+clientIpHash(c,config.secret),10,3600);
    const hashed=await passwordHash(b.identity.password),recoveryCode=newToken();
    return c.json(await withTx(pool,async tx=>{
      const target=await one<{patient_id:string|null}>(tx,'select patient_id from account_invites where token_hash=$1',[hashToken(b.invite)]);
      if(!target) throw new AppError('unauthorized','Invitation is invalid or expired.');
      if(b.audience&&((b.audience==='patient')!==!!target.patient_id)) throw new AppError('bad_request','This invitation belongs to a different account type.');
      if(target.patient_id){
        const invite=await patientInvitation(tx,b.invite);
        if(check(patientPhoneSchema,b.identity.phone)!==invite.phone) throw new AppError('bad_request','Use the phone number registered with your clinic.');
        const account=await createPatientAccount(tx,{username:b.identity.username,name:invite.name,phone:invite.phone,passwordHash:hashed,recoveryCode});
        await requestPatientClinic(tx,invite,account.id,invite.phone);
        return {...await loginResult(tx,account),recoveryCode,status:'pending'};
      }
      const i=await one<{id:string;clinic_id:string;staff_id:string;sandbox_id:string;role:'doctor'|'coordinator'}>(tx,`select i.id,i.clinic_id,i.staff_id,cl.sandbox_id,s.role
        from account_invites i join clinics cl on cl.id=i.clinic_id join sandboxes b on b.id=cl.sandbox_id join staff s on s.id=i.staff_id and s.clinic_id=i.clinic_id
        where i.token_hash=$1 and i.used_at is null and i.expires_at>now() and b.persistent for update of i`,[hashToken(b.invite)]);
      if(!i) throw new AppError('unauthorized','Invitation is invalid or expired.');
      const a=await one<Account>(tx,`insert into accounts(sandbox_id,clinic_id,staff_id,role,username,password_hash,recovery_hash,name,email,phone)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict do nothing returning *`,[i.sandbox_id,i.clinic_id,i.staff_id,i.role,b.identity.username,hashed,hashToken(recoveryCode),b.identity.name,b.identity.email,b.identity.phone]);
      if(!a) throw new AppError('conflict','Username unavailable or invitation already used.');
      await tx.query('update account_invites set used_at=now() where id=$1',[i.id]);
      await identityAudit(tx,i.sandbox_id,a.id,'account.enrolled');
      return {...await loginResult(tx,a),recoveryCode};
    }),201);
  });
  app.post('/register-patient',async c=>{
    // Someone with a private invitation gives no name or number: the clinic already holds both.
    const {username,password,remember,profile}=await readBody(c,z.strictObject({username:user,password:newPassword,remember:z.boolean().optional(),
      profile:z.strictObject({name:zTitle,phone:patientPhoneSchema,email:z.union([z.email().max(254),z.literal('')]),contactPermission:z.literal(true)}).optional()}));
    // Patients in one waiting room share the clinic's internet address, so this allows more than a clinic sign-up.
    await limit('identity-patient-signup:'+clientIpHash(c,config.secret),20,3600);
    await limit('identity-signup:all',100,3600);
    const hashed=await passwordHash(password), recoveryCode=newToken();
    return c.json(await withTx(pool,async tx=>{
      const a=await createPatientAccount(tx,{username,name:profile?.name??username,phone:profile?.phone??'',email:profile?.email,passwordHash:hashed,recoveryCode});
      await identityAudit(tx,null,a.id,'patient.registered');
      return {...await loginResult(tx,a,remember),recoveryCode};
    }),201);
  });
  app.get('/patient/clinics',async c=>{
    const login=await patientLogin(pool,c.req.header('authorization'));
    const clinics=await many(pool,`select cl.id,cl.name from patient_clinic_links l
      join clinics cl on cl.id=l.clinic_id join patients p on p.id=l.patient_id and p.clinic_id=l.clinic_id
      where l.account_id=$1 and l.revoked_at is null and not p.archived order by l.linked_at,cl.id`,[login.account_id]);
    const requests=await many(pool,`select latest.id,latest.name,latest.status from (
      select distinct on (r.clinic_id) r.id,r.clinic_id,cl.name,r.status,r.created_at,r.reviewed_at from patient_clinic_requests r
      join clinics cl on cl.id=r.clinic_id where r.account_id=$1
      order by r.clinic_id,r.created_at desc,r.id desc
    ) latest where latest.status<>'approved' or (latest.reviewed_at>now()-interval '1 day' and exists(
      select 1 from patient_clinic_links l join patients p on p.id=l.patient_id and p.clinic_id=l.clinic_id
      where l.account_id=$1 and l.clinic_id=latest.clinic_id and l.revoked_at is null and not p.archived))
    order by latest.created_at desc limit 50`,[login.account_id]);
    return c.json({clinics,requests,username:login.username,phone:login.phone});
  });
  app.post('/patient/invite/details',async c=>{
    const {invite}=await readBody(c,z.strictObject({invite:patientCodeSchema}));
    const login=await patientLogin(pool,c.req.header('authorization'));
    const general=clinicInvitePattern.test(invite);
    type Target={id:string;name:string;patient_id:string|null;state:'new'|'used'|'expired'};
    const clinic=general?await one<Target>(pool,`select cl.id,cl.name,null::uuid as patient_id,'new' as state from clinic_patient_invite_codes k
      join clinics cl on cl.id=k.clinic_id join sandboxes b on b.id=cl.sandbox_id where k.code=$1 and b.persistent`,[invite])
      :await one<Target>(pool,`select cl.id,cl.name,i.patient_id,case when i.used_at is not null then 'used' when i.expires_at<=now() then 'expired' else 'new' end as state
      from account_invites i join clinics cl on cl.id=i.clinic_id join sandboxes b on b.id=cl.sandbox_id
      join patients p on p.id=i.patient_id and p.clinic_id=i.clinic_id
      where i.token_hash=$1 and b.persistent and not p.archived`,[hashToken(invite)]);
    if(!clinic) throw new AppError('bad_request','This invitation is unavailable. Ask your clinic for a new link.');
    // Someone who opens their own link again sees where their request stands.
    const mine=await one<{status:'pending'|'approved'}>(pool,`select 'approved' as status from patient_clinic_links l
        join patients p on p.id=l.patient_id and p.clinic_id=l.clinic_id
        where l.account_id=$1 and l.clinic_id=$2 and l.revoked_at is null and not p.archived
      union all select 'pending' from patient_clinic_requests r
        where r.account_id=$1 and r.clinic_id=$2 and r.status='pending'
          and ($3::uuid is null or r.patient_id=$3 or $4<>'new') limit 1`,[login.account_id,clinic.id,clinic.patient_id,clinic.state]);
    return c.json({clinicId:clinic.id,clinicName:clinic.name,status:mine?.status??clinic.state,phoneRequired:general,inviteOtpAvailable:!general&&!!provider()});
  });
  app.post('/patient/clinics/:id/open',async c=>{
    const clinicId=idParam(c);
    await readBody(c,z.strictObject({}));
    return c.json(await withTx(pool,async tx=>{
      const login=await patientLogin(tx,c.req.header('authorization'),true);
      const row=await one<{patient_id:string}>(tx,`select l.patient_id from patient_clinic_links l
        join patients p on p.id=l.patient_id and p.clinic_id=l.clinic_id
        where l.account_id=$1 and l.clinic_id=$2 and l.revoked_at is null and not p.archived for update of p`,[login.account_id,clinicId]);
      if(!row) throw notFound('Linked clinic');
      const token=await createSession(tx,{clinicId,patientId:row.patient_id,role:'patient',accountId:login.account_id,expiresAt:login.expires_at});
      return {token};
    }));
  });
  app.post('/patient/invite/otp',async c=>{
    const {invite}=await readBody(c,z.strictObject({invite:tokenSchema}));
    const login=await patientLogin(pool,c.req.header('authorization'));
    const target=await withTx(pool,tx=>patientInvitation(tx,invite));
    if(!provider()) throw new AppError('feature_off','SMS verification is unavailable. Use your registered mobile number instead.');
    await limit('invite-otp-account:'+login.account_id,3,3600);
    await limit('invite-otp-phone:'+hashToken(target.phone),3,3600);
    await limit('verify-global',30,3600);
    const response=await verifyRequest('Verifications',{To:target.phone,Channel:'sms'});
    if(!response.sid||response.status!=='pending') throw new AppError('bad_request','Could not send a verification code.');
    await pool.query(`insert into patient_invite_challenges(account_id,invite_id,phone,provider_id,expires_at)
      values($1,$2,$3,$4,now()+interval '10 minutes')
      on conflict(account_id,invite_id) do update set phone=excluded.phone,provider_id=excluded.provider_id,expires_at=excluded.expires_at`,
      [login.account_id,target.id,target.phone,response.sid]);
    return c.json({sent:true});
  });
  app.post('/patient/clinics/connect',async c=>{
    const b=await readBody(c,z.union([
      z.strictObject({invite:patientCodeSchema,phone:patientPhoneSchema.optional()}),
      z.strictObject({invite:tokenSchema,code:z.string().regex(/^\d{4,10}$/)}),
    ]));
    const login=await patientLogin(pool,c.req.header('authorization'));
    await limit('patient-connect:'+login.account_id,10,3600);
    let verification:{invite_id:string;phone:string;provider_id:string}|null=null;
    if('code' in b){
      verification=await one(pool,`select ch.invite_id,ch.phone,ch.provider_id from patient_invite_challenges ch
        join account_invites i on i.id=ch.invite_id
        where i.token_hash=$1 and ch.account_id=$2 and ch.expires_at>now() and i.used_at is null and i.expires_at>now()`,
        [hashToken(b.invite),login.account_id]);
      if(!verification) throw new AppError('bad_request','Request a new verification code.');
      const result=await verifyRequest('VerificationCheck',{VerificationSid:verification.provider_id,Code:b.code});
      if(result.status!=='approved'||result.to!==verification.phone) throw new AppError('bad_request','Code is incorrect or expired.');
    }
    return c.json(await withTx(pool,async tx=>{
      const active=await patientLogin(tx,c.req.header('authorization'),true);
      // Sending the same private invitation twice (a double tap or a lost reply) repeats the first answer.
      const repeated=await one<{clinic_id:string}>(tx,`select r.clinic_id from account_invites i
        join patient_clinic_requests r on r.clinic_id=i.clinic_id and r.patient_id=i.patient_id
        where i.token_hash=$1 and i.used_at is not null and r.account_id=$2 and r.status='pending'`,[hashToken(b.invite),active.account_id]);
      if(repeated) return {clinicId:repeated.clinic_id,status:'pending' as const};
      const invite=await clinicRequestTarget(tx,b.invite);
      const entered='code' in b?undefined:b.phone;
      if(entered&&invite.phone&&entered!==invite.phone) throw new AppError('bad_request','Use the phone number registered with your clinic.');
      if(verification&&(verification.invite_id!==invite.id||verification.phone!==invite.phone||
        !await one(tx,`delete from patient_invite_challenges where account_id=$1 and invite_id=$2 and provider_id=$3 and expires_at>now() returning invite_id`,
          [active.account_id,invite.id,verification.provider_id]))) throw new AppError('conflict','Request a new verification code for the current clinic number.');
      // A private invitation already identifies the record, so its clinic number is reused. The clinic code has no record.
      const phone=verification?.phone??entered??invite.phone;
      if(!phone) throw new AppError('bad_request','Enter your mobile number so the clinic can find your record.');
      return requestPatientClinic(tx,invite,active.account_id,phone,!!verification);
    }),202);
  });
  app.post('/login',async c=>{
    const b=await readBody(c,z.strictObject({username:user,password:z.string().min(1).max(128),audience:z.literal('patient').optional(),remember:z.boolean().optional()}));
    await limit('identity-login-ip:'+clientIpHash(c,config.secret),25,900);
    const userKey='identity-login-user:'+createHmac('sha256',config.secret).update(b.username).digest('hex');
    await limit(userKey,10,900);
    const a=await one<Account>(pool,'select * from accounts where username=$1',[b.username]);
    const ok=await matches(b.password,a?.password_hash??'00000000000000000000000000000000:'+('0'.repeat(128)));
    if(!ok||!a||a.disabled_at) throw new AppError('unauthorized','Username or password is incorrect.');
    if(b.audience&&a.role!==b.audience) throw new AppError('forbidden','Use your patient account to connect this clinic.');
    return c.json(await withTx(pool,async tx=>{
      const current=await one<Account>(tx,'select * from accounts where id=$1 and disabled_at is null for update',[a.id]);
      if(!current||current.password_hash!==a.password_hash) throw new AppError('unauthorized','Username or password is incorrect.');
      // Only wrong passwords should count towards the wait, so a correct one starts the count again.
      await tx.query('delete from rate_limits where key=$1',[userKey]);
      await identityAudit(tx,current.sandbox_id,current.id,'account.signed_in');
      return loginResult(tx,current,b.remember);
    }));
  });
  app.post('/recover',async c=>{
    const b=await readBody(c,z.strictObject({username:user,recoveryCode:z.union([tokenSchema,resetCodeSchema]),password:newPassword}));
    await limit('identity-recover:'+clientIpHash(c,config.secret),8,3600);
    const hashed=await passwordHash(b.password),recoveryCode=newToken();
    return c.json(await withTx(pool,async tx=>{
      const a=await one<Account>(tx,'select * from accounts where username=$1 and disabled_at is null for update',[b.username]);
      const codeHash=hashToken(b.recoveryCode);
      let valid=!!a&&!!await one(tx,'select id from accounts where id=$1 and recovery_hash=$2',[a.id,codeHash]);
      if(a&&!valid){
        const reset=await one<{clinic_id:string}>(tx,'select clinic_id from account_reset_codes where account_id=$1 and code_hash=$2 and expires_at>now()',[a.id,codeHash]);
        valid=!!reset&&!!await one(tx,`select a.id from accounts a where a.id=$1 and a.role='patient' and ${ONLY_THIS_CLINIC}`,[a.id,reset.clinic_id]);
      }
      if(!a||!valid) throw new AppError('unauthorized','Username or recovery code is incorrect.');
      await tx.query('update accounts set password_hash=$2,recovery_hash=$3 where id=$1',[a.id,hashed,hashToken(recoveryCode)]);
      await tx.query('delete from account_reset_codes where account_id=$1',[a.id]);
      await revoke(tx,a.id);await identityAudit(tx,a.sandbox_id,a.id,'account.password_recovered');
      return {recoveryCode};
    }));
  });
  app.post('/password',async c=>{
    const b=await readBody(c,z.strictObject({currentPassword:z.string().min(1).max(128),password:newPassword,keep:z.array(tokenSchema).max(3).optional()}));
    const a=await accountSession(pool,c.req.header('authorization'));
    await confirmPassword(a,b.currentPassword);
    const hashed=await passwordHash(b.password);
    // One browser can hold a login and a clinic session. Both stay; every other device is signed out.
    const keep=[bearer(c.req.header('authorization'))!,...b.keep??[]].map(hashToken);
    await withTx(pool,async tx=>{
      await lockUnchanged(tx,a);
      await tx.query('update accounts set password_hash=$2 where id=$1',[a.id,hashed]);
      await tx.query('delete from account_reset_codes where account_id=$1',[a.id]);
      await tx.query('update account_sessions set revoked_at=now() where account_id=$1 and revoked_at is null and token_hash<>all($2)',[a.id,keep]);
      await tx.query('update sessions set revoked_at=now() where account_id=$1 and revoked_at is null and token_hash<>all($2)',[a.id,keep]);
      await identityAudit(tx,a.sandbox_id,a.id,'account.password_changed');
    });
    return c.json({ok:true});
  });
  app.post('/recovery-code',async c=>{
    const b=await readBody(c,z.strictObject({currentPassword:z.string().min(1).max(128)}));
    const a=await accountSession(pool,c.req.header('authorization'));
    await confirmPassword(a,b.currentPassword);
    const recoveryCode=newToken();
    await withTx(pool,async tx=>{
      await lockUnchanged(tx,a);
      await tx.query('update accounts set recovery_hash=$2 where id=$1',[a.id,hashToken(recoveryCode)]);
      await identityAudit(tx,a.sandbox_id,a.id,'account.recovery_code_replaced');
    });
    return c.json({recoveryCode});
  });
  app.get('/me',async c=>{
    const a=await accountSession(pool,c.req.header('authorization'));
    return c.json({name:a.name,email:a.email,username:a.username,role:a.role,phone:a.phone,phoneVerified:!!a.phone_verified_at,verificationAvailable:!!provider()});
  });
  app.patch('/me',async c=>{
    const a=await accountSession(pool,c.req.header('authorization'));
    const b=await readBody(c,z.strictObject({name:zTitle,email:z.union([z.email().max(254),z.literal('')])}));
    await withTx(pool,async tx=>{
      await tx.query('update accounts set name=$2,email=$3 where id=$1',[a.id,b.name,b.email]);
      if(a.staff_id) await tx.query('update staff set name=$2 where id=$1',[a.staff_id,b.name]);
      if(a.role==='admin') await tx.query('update staff set name=$2 where id in (select staff_id from admin_clinic_staff where account_id=$1)',[a.id,b.name]);
      await identityAudit(tx,a.sandbox_id,a.id,'account.profile_updated');
    });
    return c.json({ok:true});
  });
  app.post('/logout',async c=>{
    await readBody(c,z.strictObject({}));
    const a=await accountSession(pool,c.req.header('authorization'));
    const token=bearer(c.req.header('authorization'))!;
    await withTx(pool,async tx=>{
      await one(tx,'select id from accounts where id=$1 for update',[a.id]);
      const accountLogout=await one(tx,'update account_sessions set revoked_at=now() where account_id=$1 and token_hash=$2 returning account_id',[a.id,hashToken(token)]);
      if(accountLogout) await tx.query('update sessions set revoked_at=now() where account_id=$1 and revoked_at is null',[a.id]);
      await tx.query('update sessions set revoked_at=now() where account_id=$1 and token_hash=$2',[a.id,hashToken(token)]);
      await identityAudit(tx,a.sandbox_id,a.id,'account.signed_out');
    });
    return c.json({ok:true});
  });
  app.post('/admin/clinic/:id/open',async c=>{
    await readBody(c,z.strictObject({}));
    const w=await adminWorkspace(pool,c.req.header('authorization')),id=idParam(c);
    if(!w.account_id) throw new AppError('forbidden','Sign in with an admin account.');
    return c.json(await withTx(pool,async tx=>{
      const a=await one<Account>(tx,'select * from accounts where id=$1 and disabled_at is null for update',[w.account_id]);
      if(!a||!await one(tx,'select id from clinics where id=$1 and sandbox_id=$2',[id,w.id])) throw notFound('Clinic');
      let membership=await one<{staff_id:string}>(tx,'select staff_id from admin_clinic_staff where clinic_id=$1 and account_id=$2',[id,a.id]);
      if(!membership){
        const staff=await one<{id:string}>(tx,"insert into staff(clinic_id,name,role) values($1,$2,'coordinator') returning id",[id,a.name]);
        membership={staff_id:staff!.id};
        await tx.query('insert into admin_clinic_staff(account_id,clinic_id,staff_id) values($1,$2,$3)',[a.id,id,membership.staff_id]);
      }
      const token=await createSession(tx,{clinicId:id,role:'coordinator',staffId:membership.staff_id,accountId:a.id});
      await identityAudit(tx,w.id,a.id,'admin.clinic_opened');
      return {sandboxId:w.id,expiresAt:new Date(Date.now()+12*3600000).toISOString(),sessions:{doctor:'',coordinator:token},demoPatients:[],role:'coordinator',authenticated:true,persistent:true};
    }));
  });
  app.get('/admin/audit',async c=>{
    const w=await adminWorkspace(pool,c.req.header('authorization'));
    return c.json({events:await many(pool,'select action,at from identity_audit where sandbox_id=$1 order by id desc limit 100',[w.id])});
  });
  app.post('/phone/start',async c=>{
    const b=await readBody(c,z.strictObject({clinicId:zUuid.optional()}));
    const a=await accountSession(pool,c.req.header('authorization'));
    let phone=a.phone;
    if(b.clinicId){
      if(a.role!=='admin') throw new AppError('forbidden','Only admins verify clinic phones.');
      const cl=await one<{phone:string}>(pool,'select phone from clinics where id=$1 and sandbox_id=$2',[b.clinicId,a.sandbox_id]);
      if(!cl) throw notFound('Clinic');
      phone=cl.phone;
    }
    if(!provider()||!phone) throw new AppError('feature_off','SMS verification is unavailable for this number.');
    await limit('verify-account:'+a.id,3,3600);
    await limit('verify-number:'+hashToken(phone),3,3600);
    await limit('verify-global',30,3600);
    const result=await verifyRequest('Verifications',{To:phone,Channel:'sms'});
    if(!result.sid||result.status!=='pending') throw new AppError('bad_request','Could not send a verification code.');
    await pool.query(`insert into phone_challenges(account_id,phone,provider_id,clinic_id,expires_at) values($1,$2,$3,$4,now()+interval '10 minutes')
      on conflict(account_id) do update set phone=excluded.phone,provider_id=excluded.provider_id,clinic_id=excluded.clinic_id,expires_at=excluded.expires_at`,[a.id,phone,result.sid,b.clinicId??null]);
    return c.json({sent:true});
  });
  app.post('/phone/check',async c=>{
    const b=await readBody(c,z.strictObject({code:z.string().regex(/^\d{4,10}$/),clinicId:zUuid.optional()}));
    const a=await accountSession(pool,c.req.header('authorization'));
    await limit('verify-check:'+a.id,8,600);
    const challenge=await one<{phone:string;provider_id:string;clinic_id:string|null}>(pool,'select phone,provider_id,clinic_id from phone_challenges where account_id=$1 and expires_at>now()',[a.id]);
    if(!challenge||challenge.clinic_id!==(b.clinicId??null)) throw new AppError('bad_request','Request a new verification code for this number.');
    const result=await verifyRequest('VerificationCheck',{VerificationSid:challenge.provider_id,Code:b.code});
    if(result.status!=='approved'||result.to!==challenge.phone) throw new AppError('bad_request','Code is incorrect or expired.');
    await withTx(pool,async tx=>{
      if(!await one(tx,'delete from phone_challenges where account_id=$1 and provider_id=$2 and expires_at>now() returning account_id',[a.id,challenge.provider_id])) throw new AppError('conflict','Request a new verification code.');
      if(challenge.clinic_id){if(!await one(tx,'update clinics set phone_verified_at=now() where id=$1 and sandbox_id=$2 and phone=$3 returning id',[challenge.clinic_id,a.sandbox_id,challenge.phone])) throw new AppError('conflict','Phone number changed. Request a new code.');}
      else{
        if(!await one(tx,'update accounts set phone_verified_at=now() where id=$1 and phone=$2 returning id',[a.id,challenge.phone])) throw new AppError('conflict','Phone number changed. Request a new code.');
        if(a.role==='admin') await tx.query('update clinics set phone_verified_at=now() where sandbox_id=$1 and phone=$2',[a.sandbox_id,challenge.phone]);
      }
      await identityAudit(tx,a.sandbox_id,a.id,'phone.verified');
    });
    return c.json({verified:true});
  });
  return app;
}
