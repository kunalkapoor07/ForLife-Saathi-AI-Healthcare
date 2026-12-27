import { afterAll, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { startApp } from './helpers.ts';
const {call,pool,stop}=startApp();
afterAll(stop);
const auth='/api/accounts',ws='/api/workspace',ops='/api/clinic/operations';
const access='/api/clinic/access';
const master='A strong unique test password 42!';
const profile=(name:string,phone='+910000000001')=>({username:name,password:master,name:'Fictional test user',email:'',phone,contactPermission:true});
const clinic={name:'Fictional persistent clinic',phone:'+910000000002',email:'',address:'Test address',hours:'9–5',registrationNumber:'TEST'};
const patient={name:'Fictional patient',age:74,language:'hi',livesWith:'family',about:'Synthetic only',textSize:'large',phone:'+910000000003',contactPermission:true};
const headers=()=>({'x-forwarded-for':randomUUID()});
it('creates a clinic with just a username and a compliant password, then signs in',async()=>{
 const username='clinic'+randomUUID().slice(0,8);
 const password='SaathiDemo1!';
 for(const rejected of ['Saathi1!','12345678901!','SaathiDemo!!','SaathiDemo12','SaathiDemo1 ']){
   const invalid=await call(null,'POST',auth+'/register-clinic',{username,password:rejected},headers());
   expect(invalid.status,JSON.stringify(invalid.body)).toBe(400);
 }
 const registration=await call(null,'POST',auth+'/register-clinic',{username:' '+username.toUpperCase()+' ',password},headers());
 expect(registration.status,JSON.stringify(registration.body)).toBe(201);
 expect(registration.body).toMatchObject({role:'admin',recoveryCode:expect.any(String)});
 const duplicate=await call(null,'POST',auth+'/register-clinic',{username,password},headers());
 expect(duplicate.status).toBe(409);
 const signIn=await call(null,'POST',auth+'/login',{username,password},headers());
 expect(signIn.status).toBe(200);
 expect((await call(signIn.body.token,'GET',auth+'/me')).body).toMatchObject({username,phone:''});
 const directory=await call(signIn.body.token,'GET',ws+'/clinics');
 expect(directory.body.clinics).toMatchObject([{name:'My clinic',phone:''}]);
});
it('supports persistent admin, role-bound staff and patient signup, recovery, contact permission and isolation',async()=>{
 const username='admin_'+randomUUID().slice(0,8);
 const register=await call(null,'POST',auth+'/register-clinic',{identity:profile(username),clinic},headers());
 expect(register.status,JSON.stringify(register.body)).toBe(201);
 const admin=register.body.token,recovery=register.body.recoveryCode;
 expect(recovery).toMatch(/^[\w-]{43}$/);
 const stored=await pool.query('select a.password_hash,a.recovery_hash,b.persistent from accounts a join sandboxes b on b.id=a.sandbox_id where a.username=$1',[username]);
 expect(stored.rows[0].persistent).toBe(true);
 expect(stored.rows[0].password_hash).not.toContain(master);
 expect(stored.rows[0].recovery_hash).not.toBe(recovery);
 expect((await call(null,'POST',auth+'/login',{username,password:'wrong'},headers())).status).toBe(401);
 const signIn=await call(null,'POST',auth+'/login',{username:username.toUpperCase(),password:master},headers());
 expect(signIn.status).toBe(200);
 expect((await call(admin,'GET',auth+'/me')).body.phoneVerified).toBe(false);
 expect((await call(admin,'PATCH',auth+'/me',{name:'Fictional clinic owner',email:'owner@example.invalid'})).status).toBe(200);
 expect((await call(admin,'GET',auth+'/me')).body.email).toBe('owner@example.invalid');
 const directory=await call(admin,'GET',ws+'/clinics');
 expect(directory.body.persistent).toBe(true);
 expect(directory.body.clinics[0].phone).toBe(clinic.phone);
 const id=directory.body.clinics[0].id;
 const other=await call(null,'POST',auth+'/register-clinic',{identity:profile('other_'+randomUUID().slice(0,8)),clinic},headers());
 expect(other.status).toBe(201);
 expect((await call(other.body.token,'POST',auth+'/admin/clinic/'+id+'/open',{})).status).toBe(404);
 const cl=await call(admin,'POST',auth+'/admin/clinic/'+id+'/open',{});
 expect(cl.status).toBe(200);
 const coordinator=cl.body.sessions.coordinator;
 expect(cl.body.sessions.doctor).toBe('');
 expect((await call(coordinator,'POST','/api/clinic/demo/advance',{days:1})).status).toBe(400);
 expect((await call(coordinator,'POST',ops+'/patients',{...patient,contactPermission:false})).status).toBe(403);
 expect((await call(coordinator,'POST',ops+'/patients',{...patient,phone:'invalid'})).status).toBe(400);
 for(const phone of ['+91000000001','+9100000000001']){
   const invalid=await call(coordinator,'POST',ops+'/patients',{...patient,phone});
   expect(invalid.status).toBe(400);
   expect(invalid.body.error.message).toContain('Enter 10 digits after +91.');
 }
 const p=await call(coordinator,'POST',ops+'/patients',{...patient,phone:patient.phone.slice(3),birthDate:'1952-01-01',gender:'female',address:'Fictional address',emergencyName:'Fictional caregiver',emergencyPhone:'+910000000004'});
 expect(p.status,JSON.stringify(p.body)).toBe(201);
 expect(p.body.patientLink).toBeUndefined();
 expect(p.body.invite).toBeUndefined();
 const invite=(await call(coordinator,'POST',ops+'/patients/'+p.body.id+'/invite',{})).body.invite;
 const patientName='patient_'+randomUUID().slice(0,8);
 expect((await call(null,'POST',auth+'/register-invite',{invite,identity:profile(patientName,'+910000000099')},headers())).status).toBe(400);
 expect((await call(null,'POST',auth+'/register-invite',{invite,identity:profile(patientName,patient.phone),audience:'clinic'},headers())).status).toBe(400);
 expect((await call(null,'POST',auth+'/register-invite',{invite,identity:profile(patientName,'+91000000001'),audience:'patient'},headers())).status).toBe(400);
 const enrol=await call(null,'POST',auth+'/register-invite',{invite,identity:profile(patientName,patient.phone.slice(3)),audience:'patient'},headers());
 expect(enrol.status,JSON.stringify(enrol.body)).toBe(201);
 expect(enrol.body.role).toBe('patient');
 expect((await call(enrol.body.token,'GET',auth+'/me')).body.phone).toBe(patient.phone);
 expect((await call(null,'POST',auth+'/register-invite',{invite,identity:profile('unused_'+randomUUID().slice(0,8),patient.phone)},headers())).status).toBe(401);
 expect((await call(enrol.body.token,'GET','/api/p/home')).status).toBe(401);
 expect((await call(enrol.body.token,'GET',ws+'/clinics')).status).toBe(401);
 expect((await call(enrol.body.token,'GET','/api/clinic/patients')).status).toBe(401);
 const returned=(await call(coordinator,'GET','/api/clinic/patients')).body.patients[0];
 expect(returned.phone).toBe(patient.phone);expect(returned.birthDate).toBe('1952-01-01');expect(returned.emergencyName).toBe('Fictional caregiver');
 expect((await call(enrol.body.token,'POST',auth+'/phone/start',{})).status).toBe(403);
 expect((await call(enrol.body.token,'GET',auth+'/me')).body.phoneVerified).toBe(false);
 const staff=await call(admin,'POST',ws+'/clinics/'+id+'/staff',{name:'Fictional doctor',role:'doctor'});
 const doctorName='doctor_'+randomUUID().slice(0,8);
 expect((await call(null,'POST',auth+'/register-invite',{invite:staff.body.code,identity:profile(doctorName),audience:'patient'},headers())).status).toBe(400);
 const doc=await call(null,'POST',auth+'/register-invite',{invite:staff.body.code,identity:profile(doctorName),audience:'clinic'},headers());
 expect(doc.status,JSON.stringify(doc.body)).toBe(201);
 expect(doc.body.staffSession.sessions.coordinator).toBe('');
 expect((await call(doc.body.token,'GET','/api/me')).body.role).toBe('doctor');
 const queue=(await call(doc.body.token,'GET',access+'/requests')).body,pending=queue.requests[0];
 expect(pending.invitedRecordId).toBe(p.body.id);
 expect(queue.records).toMatchObject([{id:p.body.id,name:patient.name,phone:patient.phone}]);
 expect((await call(coordinator,'GET',access+'/requests')).status).toBe(403);
 expect((await call(coordinator,'POST',access+'/requests/'+pending.id+'/review',{decision:'approve',patientId:p.body.id})).status).toBe(403);
 expect((await call(doc.body.token,'POST',access+'/requests/'+pending.id+'/review',{decision:'approve',patientId:p.body.id})).body.status).toBe('approved');
 const patientScope=(await call(enrol.body.token,'POST',auth+'/patient/clinics/'+id+'/open',{})).body.token;
 expect((await call(patientScope,'GET','/api/p/home')).status).toBe(200);
 expect((await call(patientScope,'GET','/api/clinic/patients')).status).toBe(403);
 expect((await call(coordinator,'GET',ops+'/doctors')).body.doctors[0].id).toBe(staff.body.id);
 expect((await call(coordinator,'PUT',ops+'/patients/'+p.body.id,{...patient,assignedDoctorId:staff.body.id})).status).toBe(200);
 expect((await call(coordinator,'PUT',ops+'/patients/'+p.body.id,{...patient,assignedDoctorId:randomUUID()})).status).toBe(404);
 expect((await call(admin,'POST',ws+'/staff/'+staff.body.id+'/revoke',{})).status).toBe(200);
 expect((await call(doc.body.token,'GET','/api/me')).status).toBe(401);
 expect((await call(null,'POST',auth+'/login',{username:doctorName,password:master},headers())).status).toBe(401);
 const audit=await call(admin,'GET',auth+'/admin/audit');
 expect(audit.body.events.some((e:any)=>e.action==='staff.revoked')).toBe(true);
 const reset=await call(null,'POST',auth+'/recover',{username,recoveryCode:recovery,password:'New long recovery password 123!'},headers());
 expect(reset.status).toBe(200);
 expect(reset.body.recoveryCode).not.toBe(recovery);
 expect((await call(admin,'GET',ws+'/clinics')).status).toBe(401);
 expect((await call(coordinator,'GET','/api/me')).status).toBe(401);
 expect((await call(null,'POST',auth+'/recover',{username,recoveryCode:recovery,password:master},headers())).status).toBe(401);
 expect((await call(null,'POST',auth+'/login',{username,password:master},headers())).status).toBe(401);
 const again=await call(null,'POST',auth+'/login',{username,password:'New long recovery password 123!'},headers());
 expect(again.status).toBe(200);
 const clinicSession=await call(again.body.token,'POST',auth+'/admin/clinic/'+id+'/open',{});
 expect((await call(clinicSession.body.sessions.coordinator,'GET','/api/clinic/patients')).body.patients).toHaveLength(1);
 expect((await call(clinicSession.body.sessions.coordinator,'POST',ops+'/patients/'+p.body.id+'/archive',{})).status).toBe(200);
 expect((await call(patientScope,'GET','/api/p/home')).status).toBe(401);
 const archivedPatient=await call(null,'POST',auth+'/login',{username:patientName,password:master},headers());
 expect(archivedPatient.status).toBe(200);
 expect((await call(archivedPatient.body.token,'GET',auth+'/patient/clinics')).body.clinics).toEqual([]);
});

it('links an independent login to multiple clinic records and revokes only the archived clinic',async()=>{
 const username='multi_'+randomUUID().slice(0,8);
 const created=await call(null,'POST',auth+'/register-patient',{username,password:master},headers());
 expect(created.status,JSON.stringify(created.body)).toBe(201);
 const login=created.body.token;
 const linked=()=>call(login,'GET',auth+'/patient/clinics');
 expect((await linked()).body.clinics).toEqual([]);
 expect((await call(login,'GET','/api/p/home')).status).toBe(401);
 const locations=[];
 for(const name of ['Sunrise clinic','River clinic','Garden clinic']){
   const registered=await call(null,'POST',auth+'/register-clinic',{
     identity:profile('admin_'+randomUUID().slice(0,8)),clinic:{...clinic,name},
   },headers());
   expect(registered.status).toBe(201);
   const listing=await call(registered.body.token,'GET',ws+'/clinics');
   const id=listing.body.clinics[0].id;
   const opened=await call(registered.body.token,'POST',auth+'/admin/clinic/'+id+'/open',{});
   const staff=opened.body.sessions.coordinator;
   const invitedDoctor=await call(registered.body.token,'POST',ws+'/clinics/'+id+'/staff',{name:'Fictional doctor',role:'doctor'});
   const doctor=await call(null,'POST',auth+'/register-invite',{invite:invitedDoctor.body.code,identity:profile('doctor_'+randomUUID().slice(0,8)),audience:'clinic'},headers());
   expect(doctor.status).toBe(201);
   const code=(await call(staff,'POST',access+'/invite-code',{})).body.code;
   expect(code).toMatch(/^[0-9A-F]{12}$/);
   expect((await call(staff,'POST',access+'/invite-code',{})).body.code).toBe(code);
   const record=await call(staff,'POST',ops+'/patients',{...patient,name:'Patient at '+name});
   expect(record.status).toBe(201);
   expect(record.body.invite).toBeUndefined();
   expect((await call(staff,'GET','/api/clinic/patients')).body.patients[0].portalStatus).toBe('record_only');
   const issued=await call(staff,'POST',ops+'/patients/'+record.body.id+'/invite',{});
   expect((await call(staff,'GET','/api/clinic/patients')).body.patients[0].portalStatus).toBe('invite_ready');
   locations.push({id,name,staff,doctor:doctor.body.token,code,patientId:record.body.id,invite:issued.body.invite});
 }
 const open=(id:string)=>call(login,'POST',auth+'/patient/clinics/'+id+'/open',{});
 const connect=(invite:string,phone:string)=>call(login,'POST',auth+'/patient/clinics/connect',{invite,phone});
 const [first,second,third]=locations;
 expect((await open(second!.id)).status).toBe(404);
 expect((await connect(first!.invite,'+910000000099')).status).toBe(400);
 const submitted=await connect(first!.invite,patient.phone.slice(3));
 expect(submitted.status,JSON.stringify(submitted.body)).toBe(202);
 expect((await open(first!.id)).status).toBe(404);
 expect((await call(first!.staff,'GET','/api/clinic/patients')).body.patients[0].portalStatus).toBe('approval_pending');
 expect((await connect(second!.code.toLowerCase(),patient.phone.slice(3))).status).toBe(202);
 expect((await call(login,'POST',auth+'/patient/invite/details',{invite:second!.code})).body.clinicName).toBe(second!.name);
 expect((await linked()).body.clinics).toEqual([]);
 const secondRequest=(await call(second!.doctor,'GET',access+'/requests')).body.requests[0];
 expect((await call(first!.doctor,'POST',access+'/requests/'+secondRequest.id+'/review',{decision:'approve',patientId:second!.patientId})).status).toBe(404);
 expect((await connect(third!.code,patient.phone)).status).toBe(202);
 const declined=(await call(third!.doctor,'GET',access+'/requests')).body.requests[0];
 expect((await call(third!.doctor,'POST',access+'/requests/'+declined.id+'/review',{decision:'decline'})).body.status).toBe('declined');
 expect((await linked()).body.requests).toContainEqual({id:declined.id,name:third!.name,status:'declined'});
 vi.stubEnv('TWILIO_ACCOUNT_SID','ACtest');vi.stubEnv('TWILIO_AUTH_TOKEN','test');vi.stubEnv('TWILIO_VERIFY_SERVICE_SID','VAtest');
 const sms=vi.spyOn(globalThis,'fetch').mockImplementation(async (url,init)=>{
   const params=new URLSearchParams(String(init?.body));
   if(String(url).endsWith('/Verifications')){
     expect(params.get('To')).toBe(patient.phone);
     return Response.json({sid:'VEinvite',status:'pending'});
   }
   expect(params.get('VerificationSid')).toBe('VEinvite');
   return Response.json({status:params.get('Code')==='123456'?'approved':'pending',to:patient.phone});
 });
 try{
   expect((await call(login,'POST',auth+'/patient/invite/otp',{invite:third!.invite})).status).toBe(200);
   expect((await call(login,'POST',auth+'/patient/clinics/connect',{invite:third!.invite,code:'111111'})).status).toBe(400);
   expect((await call(login,'POST',auth+'/patient/clinics/connect',{invite:third!.invite,code:'123456'})).status).toBe(202);
   expect((await open(third!.id)).status).toBe(404);
 }finally{sms.mockRestore();vi.unstubAllEnvs();}
 for(const location of locations){
   const queue=(await call(location.doctor,'GET',access+'/requests')).body,review=queue.requests[0];
   expect(queue.records.map((entry:{id:string;name:string})=>[entry.id,entry.name])).toEqual([[location.patientId,'Patient at '+location.name]]);
   expect((await call(location.doctor,'POST',access+'/requests/'+review.id+'/review',{decision:'approve',patientId:location.patientId})).body.status).toBe('approved');
   expect((await call(location.staff,'GET','/api/clinic/patients')).body.patients[0].portalStatus).toBe('connected');
 }
 expect((await call(third!.staff,'GET','/api/clinic/patients')).body.patients[0].phoneVerified).toBe(true);
 expect((await linked()).body.clinics.map((entry:{id:string})=>entry.id)).toEqual(locations.map(entry=>entry.id));
 expect((await connect(first!.invite,patient.phone)).status).toBe(401);
 const a=await open(first!.id),b=await open(second!.id);
 expect(a.status).toBe(200);
 expect(b.status).toBe(200);
 expect((await call(a.body.token,'GET','/api/p/home')).body).toMatchObject({patient:{name:'Patient at '+first!.name},clinic:{name:first!.name}});
 expect((await call(b.body.token,'GET','/api/p/home')).body).toMatchObject({patient:{name:'Patient at '+second!.name},clinic:{name:second!.name}});
 expect((await call(first!.staff,'GET','/api/clinic/patients/'+second!.patientId)).status).toBe(404);
 expect((await call(a.body.token,'POST',auth+'/patient/clinics/'+third!.id+'/open',{})).status).toBe(401);
 expect((await call(first!.staff,'POST',ops+'/patients/'+first!.patientId+'/archive',{})).status).toBe(200);
 expect((await call(a.body.token,'GET','/api/p/home')).status).toBe(401);
 expect((await call(b.body.token,'GET','/api/p/home')).status).toBe(200);
 expect((await linked()).body.clinics.map((entry:{id:string})=>entry.id)).toEqual([second!.id,third!.id]);
 expect((await call(login,'POST',auth+'/logout',{})).status).toBe(200);
 expect((await linked()).status).toBe(401);
 expect((await call(b.body.token,'GET','/api/p/home')).status).toBe(401);
});
it('marks a number verified only after an approved provider check (mock provider)',async()=>{
 const v=await call(null,'POST',auth+'/register-clinic',{identity:profile('verify_'+randomUUID().slice(0,8)),clinic},headers());
 expect(v.status).toBe(201);
 const token=v.body.token;
 vi.stubEnv('TWILIO_ACCOUNT_SID','ACtest');vi.stubEnv('TWILIO_AUTH_TOKEN','test');vi.stubEnv('TWILIO_VERIFY_SERVICE_SID','VAtest');
 const mock=vi.spyOn(globalThis,'fetch').mockImplementation(async (url,init)=>{
   expect(String(url)).toContain('https://verify.twilio.com/v2/Services/VAtest/');
   const params=new URLSearchParams(String(init?.body));
   if(String(url).endsWith('/Verifications')) return Response.json({sid:'VEtest',status:'pending',to:params.get('To')});
   return Response.json({status:params.get('Code')==='123456'?'approved':'pending',to:'+910000000001'});
 });
 try {
   expect((await call(token,'POST',auth+'/phone/start',{})).status).toBe(200);
   expect((await call(token,'POST',auth+'/phone/check',{code:'111111'})).status).toBe(400);
   expect((await call(token,'GET',auth+'/me')).body.phoneVerified).toBe(false);
   expect((await call(token,'POST',auth+'/phone/check',{code:'123456'})).status).toBe(200);
   expect((await call(token,'GET',auth+'/me')).body.phoneVerified).toBe(true);
   expect((await call(token,'POST',auth+'/phone/check',{code:'123456'})).status).toBe(400);
 }finally{mock.mockRestore();vi.unstubAllEnvs();}
});
