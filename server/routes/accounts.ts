import { randomBytes, scrypt, timingSafeEqual, createHmac } from 'node:crypto';
import { Hono } from 'hono';
import * as z from 'zod';
import type { AppEnv, Services } from '../context.ts';
import { createSession, hashToken, newToken } from '../auth.ts';
import { many, one, withTx, type Db } from '../db.ts';
import { AppError, notFound } from '../errors.ts';
import { clientIpHash, takeToken } from '../rateLimit.ts';
import { idParam, readBody, zTitle, zUuid } from '../validate.ts';
import { clinicPasswordRules, usernameHint, usernamePattern } from '../../shared/signup.ts';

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
const pass=z.string().min(12,'Use at least 12 characters.').max(128);
const clinicPassword=clinicPasswordRules.reduce((schema,rule)=>schema.refine(rule.met,rule.label+'.'),z.string());
const tokenSchema=z.string().regex(/^[\w-]{43}$/);
export const phoneSchema=z.string().trim().transform(v=>v.replace(/[\s()-]/g,'')).transform(v=>/^\d{10}$/.test(v)?'+91'+v:v).refine(v=>/^\+[1-9]\d{7,14}$/.test(v),'Use a valid international phone format, e.g. +91 followed by 10 digits.');
export const clinicForm=z.strictObject({name:zTitle,phone:phoneSchema,email:z.union([z.email().max(254),z.literal('')]),address:z.string().trim().max(300),hours:z.string().trim().max(120),registrationNumber:z.string().trim().max(100)});
const identityForm=z.strictObject({username:user,password:pass,name:zTitle,phone:phoneSchema,email:z.union([z.email().max(254),z.literal('')]),contactPermission:z.literal(true)});
const clinicSignup=z.union([
  z.strictObject({username:user,password:clinicPassword}),
  z.strictObject({identity:identityForm.extend({password:clinicPassword}),clinic:clinicForm}),
]);
type Account={id:string;sandbox_id:string;clinic_id:string|null;staff_id:string|null;patient_id:string|null;role:'admin'|'doctor'|'coordinator'|'patient';username:string;password_hash:string;name:string;email:string;phone:string;phone_verified_at:Date|null;disabled_at:Date|null};
const bearer=(authorization:string|undefined)=>/^Bearer ([\w-]{43})$/.exec(authorization??'')?.[1];
export async function identityAudit(db:Db,sandboxId:string,accountId:string|null,action:string){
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
      and (s.patient_id is null or exists(select 1 from patients p where p.id=s.patient_id and not p.archived))))`,[hashToken(token)]);
  if(!row) throw new AppError('unauthorized','Sign in again.');
  return row;
}
export async function issueInvite(db:Db,clinicId:string,staffId:string|null,patientId:string|null){
  const t=newToken();
  await db.query('update account_invites set used_at=now() where clinic_id=$1 and (($2::uuid is not null and staff_id=$2) or ($3::uuid is not null and patient_id=$3)) and used_at is null',[clinicId,staffId,patientId]);
  await db.query("insert into account_invites(token_hash,clinic_id,staff_id,patient_id,expires_at) values($1,$2,$3,$4,now()+interval '7 days')",[hashToken(t),clinicId,staffId,patientId]);
  return t;
}
async function loginResult(db:Db,a:Account){
  const expiresAt=new Date(Date.now()+12*3600000).toISOString();
  if(a.role==='admin'){
    const token=newToken();
    await db.query('insert into account_sessions(token_hash,account_id,expires_at) values($1,$2,$3)',[hashToken(token),a.id,expiresAt]);
    return {role:a.role,token,expiresAt};
  }
  const token=await createSession(db,{clinicId:a.clinic_id!,role:a.role,staffId:a.staff_id??undefined,patientId:a.patient_id??undefined,accountId:a.id});
  return a.role==='patient'?{role:a.role,token,expiresAt}:{role:a.role,token,expiresAt,staffSession:{sandboxId:a.sandbox_id,expiresAt,sessions:{doctor:a.role==='doctor'?token:'',coordinator:a.role==='coordinator'?token:''},demoPatients:[],role:a.role,authenticated:true,persistent:true}};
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
    if(!await takeToken(pool,key,n,seconds)) throw new AppError('rate_limited','Too many attempts. Try again later.');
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
      const i=await one<{id:string;clinic_id:string;staff_id:string|null;patient_id:string|null;sandbox_id:string;staff_role:'doctor'|'coordinator'|null;patient_phone:string|null;archived:boolean|null}>(tx,`select i.*,cl.sandbox_id,s.role as staff_role,p.phone as patient_phone,p.archived
        from account_invites i join clinics cl on cl.id=i.clinic_id join sandboxes b on b.id=cl.sandbox_id left join staff s on s.id=i.staff_id left join patients p on p.id=i.patient_id
        where i.token_hash=$1 and i.used_at is null and i.expires_at>now() and b.persistent for update of i`,[hashToken(b.invite)]);
      if(!i||i.archived) throw new AppError('unauthorized','Invitation is invalid or expired.');
      if(i.patient_id&&i.patient_phone!==b.identity.phone) throw new AppError('bad_request','Use the phone number registered with your clinic.');
      const role=i.patient_id?'patient':i.staff_role;
      if(b.audience&&((b.audience==='patient')!==(role==='patient'))) throw new AppError('bad_request','This invitation belongs to a different account type.');
      const a=await one<Account>(tx,`insert into accounts(sandbox_id,clinic_id,staff_id,patient_id,role,username,password_hash,recovery_hash,name,email,phone)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict do nothing returning *`,[i.sandbox_id,i.clinic_id,i.staff_id,i.patient_id,role,b.identity.username,hashed,hashToken(recoveryCode),b.identity.name,b.identity.email,b.identity.phone]);
      if(!a) throw new AppError('conflict','Username unavailable or invitation already used.');
      await tx.query('update account_invites set used_at=now() where id=$1',[i.id]);
      await identityAudit(tx,i.sandbox_id,a.id,'account.enrolled');
      return {...await loginResult(tx,a),recoveryCode};
    }),201);
  });
  app.post('/login',async c=>{
    const b=await readBody(c,z.strictObject({username:user,password:z.string().min(1).max(128)}));
    await limit('identity-login-ip:'+clientIpHash(c,config.secret),25,900);
    await limit('identity-login-user:'+createHmac('sha256',config.secret).update(b.username).digest('hex'),10,900);
    const a=await one<Account>(pool,'select * from accounts where username=$1',[b.username]);
    const ok=await matches(b.password,a?.password_hash??'00000000000000000000000000000000:'+('0'.repeat(128)));
    if(!ok||!a||a.disabled_at) throw new AppError('unauthorized','Username or password is incorrect.');
    return c.json(await withTx(pool,async tx=>{
      const current=await one<Account>(tx,'select * from accounts where id=$1 and disabled_at is null for update',[a.id]);
      if(!current||current.password_hash!==a.password_hash) throw new AppError('unauthorized','Username or password is incorrect.');
      await identityAudit(tx,current.sandbox_id,current.id,'account.signed_in');
      return loginResult(tx,current);
    }));
  });
  app.post('/recover',async c=>{
    const b=await readBody(c,z.strictObject({username:user,recoveryCode:tokenSchema,password:pass}));
    await limit('identity-recover:'+clientIpHash(c,config.secret),8,3600);
    const hashed=await passwordHash(b.password),recoveryCode=newToken();
    return c.json(await withTx(pool,async tx=>{
      const a=await one<Account>(tx,'select * from accounts where username=$1 and recovery_hash=$2 and disabled_at is null for update',[b.username,hashToken(b.recoveryCode)]);
      if(!a) throw new AppError('unauthorized','Username or recovery code is incorrect.');
      await tx.query('update accounts set password_hash=$2,recovery_hash=$3 where id=$1',[a.id,hashed,hashToken(recoveryCode)]);
      await revoke(tx,a.id);await identityAudit(tx,a.sandbox_id,a.id,'account.password_recovered');
      return {recoveryCode};
    }));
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
      const adminLogout=await one(tx,'update account_sessions set revoked_at=now() where account_id=$1 and token_hash=$2 returning account_id',[a.id,hashToken(token)]);
      if(adminLogout) await tx.query('update sessions set revoked_at=now() where account_id=$1 and revoked_at is null',[a.id]);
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
    if(!provider()) throw new AppError('feature_off','SMS verification is not configured. Your number remains unverified.');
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
        if(a.patient_id) await tx.query('update patients set phone_verified_at=now() where id=$1 and clinic_id=$2 and phone=$3',[a.patient_id,a.clinic_id,challenge.phone]);
        if(a.role==='admin') await tx.query('update clinics set phone_verified_at=now() where sandbox_id=$1 and phone=$2',[a.sandbox_id,challenge.phone]);
      }
      await identityAudit(tx,a.sandbox_id,a.id,'phone.verified');
    });
    return c.json({verified:true});
  });
  return app;
}
