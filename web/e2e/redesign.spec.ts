import { expect,test,type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { startDemo,expectNoOverflow } from './helpers.ts';

async function createDoctor(request:APIRequestContext,admin:string,clinicId:string){
 const username='doctor'+randomUUID().slice(0,8),password='SaathiDoctor1!';
 const staff=await request.post('/api/workspace/clinics/'+clinicId+'/staff',{headers:{Authorization:'Bearer '+admin},data:{name:'Fictional doctor',role:'doctor'}});
 expect(staff.status()).toBe(201);
 const added=await request.post('/api/accounts/register-invite',{data:{invite:(await staff.json()).code,audience:'clinic',
  identity:{username,password,name:'Fictional doctor',phone:'+910000000006',email:'',contactPermission:true}}});
 expect(added.status()).toBe(201);
 return {username,password,headers:{Authorization:'Bearer '+(await added.json()).token}};
}

async function approveRequest(request:APIRequestContext,headers:{Authorization:string},patientId:string){
 const listing=await request.get('/api/clinic/access/requests',{headers});
 expect(listing.ok()).toBeTruthy();
 const pending=(await listing.json()).requests[0];
 const approval=await request.post('/api/clinic/access/requests/'+pending.id+'/review',{headers,data:{decision:'approve',patientId}});
 expect(approval.ok()).toBeTruthy();
}
test('homepage only presents the two account actions and signup offers two experiences',async({page})=>{
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Care that stays with you.'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Sign in',exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Create account',exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Open the clinic view'})).toHaveCount(0);
 await page.getByRole('link',{name:'Create account',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Create account'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Clinic / Doctor'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Patient',exact:true})).toBeVisible();
 await page.setViewportSize({width:375,height:812});
 await expectNoOverflow(page);
});
for(const viewport of [{width:375,height:812},{width:1280,height:900}]){
 test(`clinic signup and login work at ${viewport.width}px`,async({page})=>{
  await page.setViewportSize(viewport);
  await page.goto('/signup');
  await expect(page.locator('form input:not([type=checkbox])')).toHaveCount(2);
  await expect(page.getByLabel('Mobile number')).toHaveCount(0);
  await expectNoOverflow(page);
  const username='clinic'+randomUUID().slice(0,8);
  const password='SaathiDemo1!';
  await page.getByLabel('Username',{exact:true}).fill(username);
  await page.getByLabel('Password',{exact:true}).fill('SaathiDemo12');
  await page.getByRole('button',{name:'Create account',exact:true}).click();
  await expect(page.getByRole('alert')).toHaveText('Your password must meet all four requirements.');
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByLabel('Show password').check();
  await expect(page.getByLabel('Password',{exact:true})).toHaveAttribute('type','text');
  await page.getByRole('button',{name:'Create account',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Save your recovery code'})).toBeVisible();
  await page.getByRole('button',{name:'I have saved my code'}).click();
  await expect(page).toHaveURL(/\/clinic$/);
  await page.goto('/login');
  await page.getByLabel('Username',{exact:true}).fill(username.toUpperCase());
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(/\/clinic$/);
 });
}
test('clinic can book appointment and see it from a patient session',async({page})=>{
 const demo=await startDemo(page);
 await page.goto('/clinic/appointments');
 await expect(page.getByRole('heading',{name:'Appointments',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Book appointment'}).click();
 await page.getByLabel('Patient',{exact:true}).selectOption(demo.demoPatients[0]!.id);
 await page.getByRole('button',{name:'Confirm booking'}).click();
 await expect(page.getByText('Appointment booked.')).toBeVisible();
 const r=await page.request.get('/api/p/operations/appointments',{headers:{Authorization:'Bearer '+demo.demoPatients[0]!.patientToken}});
 expect(r.ok()).toBeTruthy();expect((await r.json()).appointments.length).toBe(1);
});

test.describe('mobile patient enrollment',()=>{
 test.use({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3});

 test('staff copies a patient signup link and the patient enrolls and signs in',async({page,request})=>{
  const suffix=randomUUID().slice(0,8),password='SaathiDemo1!';
  const clinicUsername='clinic'+suffix, patientUsername='patient'+suffix;
  const name='Fictional invite patient',phone='+910000000013';
  const clinic=await request.post('/api/accounts/register-clinic',{data:{username:clinicUsername,password}});
  expect(clinic.status()).toBe(201);
  const primaryAdmin=(await clinic.json()).token;
  const primaryDirectory=await request.get('/api/workspace/clinics',{headers:{Authorization:'Bearer '+primaryAdmin}});
  const primaryId=(await primaryDirectory.json()).clinics[0].id;
  const doctor=createDoctor(request,primaryAdmin,primaryId);

  // Verify what is copied without writing to the computer's clipboard.
  await page.addInitScript(()=>{
   Object.defineProperty(navigator,'clipboard',{value:{
    writeText:async (value:string)=>sessionStorage.setItem('testCopiedSignupLink',value),
   }});
  });
  await page.goto('/login');
  await page.getByLabel('Username',{exact:true}).fill(clinicUsername);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Sign in',exact:true}).tap();
  await expect(page).toHaveURL(/\/clinic$/);
  await page.goto('/clinic/patients');
  await page.getByRole('button',{name:'Add patient'}).tap();
  await page.getByLabel('Name',{exact:true}).fill(name);
  const clinicPhone=page.getByLabel('Patient phone number');
  await expect(clinicPhone).toHaveValue('+91');
  await clinicPhone.press('End');
  await clinicPhone.pressSequentially(phone.slice(3, -1));
  expect(await clinicPhone.evaluate(input=>(input as HTMLInputElement).validity.patternMismatch)).toBe(true);
  await page.getByRole('combobox',{name:'Language',exact:true}).selectOption('en');
  await page.getByLabel('Patient has authorized storage').check();
  await page.getByRole('button',{name:'Register patient'}).tap();
  await expect(page.getByLabel('Private patient signup link')).toHaveCount(0);
  await clinicPhone.press('End');
  await clinicPhone.pressSequentially(phone.slice(-1));
  await expect(clinicPhone).toHaveValue(phone);
  await page.getByRole('button',{name:'Register patient'}).tap();
  const row=page.getByRole('listitem').filter({has:page.getByRole('link',{name,exact:true})});
  await expect(row.getByText('Record only')).toBeVisible();
  await row.getByRole('button',{name:'Invite patient',exact:true}).tap();
  const privateLink=row.getByLabel('Private patient signup link');
  await expect(privateLink).toHaveValue(/#invite=[\w-]{43}$/);
  await expect(row.getByText('Invite ready')).toBeVisible();
  await row.getByRole('button',{name:'Copy signup link'}).tap();
  await expect(row.getByRole('status')).toHaveText('Signup link copied.');
  const copied=await page.evaluate(()=>sessionStorage.getItem('testCopiedSignupLink'));
  expect(copied).toBe(await privateLink.inputValue());
  expect(copied).toMatch(/\/signup\?role=patient#invite=[\w-]{43}$/);
  await page.getByRole('button',{name:'Clinic invitation code',exact:true}).tap();
  const code=page.getByLabel('Shareable clinic code');
  await expect(code).toHaveValue(/^[0-9A-F]{12}$/);
  const shareCode=await code.inputValue();
  const shareLink=await page.getByLabel('Clinic invitation link').inputValue();
  expect(shareLink).toContain('#invite='+shareCode);
  await expectNoOverflow(page);

  const patient=await page.context().newPage();
  try{
   await patient.goto(shareLink);
   await expect(patient.getByLabel('Clinic invitation code',{exact:true})).toHaveValue(shareCode);
   await patient.getByRole('link',{name:'Sign in to request clinic access'}).tap();
   await expect(patient.getByLabel('Clinic invitation code',{exact:true})).toHaveValue(shareCode);
   await patient.goto(copied!);
   await expect(patient.getByRole('heading',{name:'Create patient account'})).toBeVisible();
   await expect(patient.getByLabel('Clinic invitation code',{exact:true})).toHaveValue(new URL(copied!).hash.slice('#invite='.length));
   await expectNoOverflow(patient);
   await expect(patient.getByLabel('Full name')).toHaveCount(0);
   await expect(patient.getByLabel('Mobile number',{exact:true})).toHaveCount(0);
   await patient.getByLabel('Username',{exact:true}).fill(patientUsername);
   await patient.getByLabel('Password',{exact:true}).fill(password);
   await patient.getByRole('button',{name:'Create account',exact:true}).tap();
   await expect(patient.getByRole('heading',{name:'Save your recovery code'})).toBeVisible();
   await patient.getByRole('button',{name:'I have saved my code'}).tap();
   const mobile=patient.getByLabel('Registered mobile number');
   await expect(mobile).toHaveValue('+91');
   await mobile.fill('+910000000014');
   await patient.getByRole('button',{name:'Send join request',exact:true}).tap();
   await expect(patient.getByRole('alert')).toContainText('Use the phone number registered with your clinic.');
   await mobile.fill(phone.slice(3));
   await patient.getByRole('button',{name:'Send join request',exact:true}).tap();
   await expect(patient.getByText('Waiting for clinic doctor approval',{exact:false})).toBeVisible();
   await expect(patient.getByRole('heading',{name:'Hello, '+name})).toHaveCount(0);
   const firstDoctor=await doctor;
   const doctorPage=await page.context().newPage();
   try{
    await doctorPage.goto('/login');
    await doctorPage.getByLabel('Username',{exact:true}).fill(firstDoctor.username);
    await doctorPage.getByLabel('Password',{exact:true}).fill(firstDoctor.password);
    await doctorPage.getByRole('button',{name:'Sign in',exact:true}).tap();
    await expect(doctorPage).toHaveURL(/\/clinic$/);
    await doctorPage.goto('/clinic/patients');
    const review=doctorPage.getByRole('region',{name:'Patient join requests'});
    await expect(review.getByRole('heading',{name:patientUsername})).toBeVisible();
    await review.getByRole('button',{name:'Approve access'}).tap();
    await expect(review.getByText('No pending join requests.')).toBeVisible();
   }finally{await doctorPage.close();}
   await patient.getByRole('button',{name:'Refresh requests'}).tap();
   await expect(patient.getByRole('heading',{name:'Hello, '+name})).toBeVisible();
   expect(new URL(patient.url()).hash).toBe('');
   await expect(patient.getByRole('combobox',{name:'My clinics'})).toHaveCount(0);
   await patient.getByRole('button',{name:'Settings and reports',exact:true}).tap();
   await patient.getByRole('button',{name:'Sign out',exact:true}).tap();
   await expect(patient).toHaveURL(/\/login$/);

   const river=await request.post('/api/accounts/register-clinic',{data:{
    identity:{username:'river'+suffix,password,name:'Fictional admin',phone,email:'',contactPermission:true},
    clinic:{name:'River clinic',phone,email:'',address:'',hours:'',registrationNumber:''},
   }});
   expect(river.status()).toBe(201);
   const admin=(await river.json()).token;
   const riverClinics=await request.get('/api/workspace/clinics',{headers:{Authorization:'Bearer '+admin}});
   const riverId=(await riverClinics.json()).clinics[0].id;
   const riverOpened=await request.post('/api/accounts/admin/clinic/'+riverId+'/open',{headers:{Authorization:'Bearer '+admin},data:{}});
   const staff=(await riverOpened.json()).sessions.coordinator;
   const staffHeaders={Authorization:'Bearer '+staff};
   const riverName='Fictional patient at River';
   const riverRecord=await request.post('/api/clinic/operations/patients',{headers:staffHeaders,data:{name:riverName,age:70,language:'en',livesWith:'family',textSize:'large',about:'',phone,contactPermission:true}});
   expect(riverRecord.status()).toBe(201);
   const riverPatient=(await riverRecord.json()).id;
   const riverDoctor=await createDoctor(request,admin,riverId);
   const riverInvite=await request.post('/api/clinic/access/invite-code',{headers:staffHeaders,data:{}});
   expect(riverInvite.ok()).toBeTruthy();
   const riverCode=(await riverInvite.json()).code;
   await patient.getByLabel('Clinic invitation code (optional)',{exact:true}).fill(riverCode);
   await patient.getByLabel('Username',{exact:true}).fill(patientUsername);
   await patient.getByLabel('Password',{exact:true}).fill(password);
   await patient.getByRole('button',{name:'Sign in',exact:true}).tap();
   await expect(patient.getByRole('heading',{name:'River clinic'})).toBeVisible();
   await patient.getByLabel('Registered mobile number').fill(phone);
   await patient.getByRole('button',{name:'Send join request',exact:true}).tap();
   await expect(patient).toHaveURL(/\/p$/);
   await expect(patient.getByText('Waiting for clinic doctor approval',{exact:false})).toBeVisible();
   await expect(patient.getByRole('combobox',{name:'My clinics'})).toHaveCount(0);
   await approveRequest(request,riverDoctor.headers,riverPatient);
   await patient.getByRole('button',{name:'Refresh requests'}).tap();
   const clinics=patient.getByRole('combobox',{name:'My clinics'});
   await expect(clinics.getByRole('option')).toHaveCount(2);
   await clinics.selectOption({label:'River clinic'});
   await expect(patient.getByRole('heading',{name:'Hello, '+riverName})).toBeVisible();
   await clinics.selectOption({label:'My clinic'});
   await expect(patient.getByRole('heading',{name:'Hello, '+name})).toBeVisible();
   const garden=await request.post('/api/workspace/clinics',{headers:{Authorization:'Bearer '+admin},data:{name:'Garden clinic',phone,email:'',address:'',hours:'',registrationNumber:''}});
   expect(garden.status()).toBe(201);
   const gardenId=(await garden.json()).id;
   const gardenOpened=await request.post('/api/accounts/admin/clinic/'+gardenId+'/open',{headers:{Authorization:'Bearer '+admin},data:{}});
   const gardenStaff={Authorization:'Bearer '+(await gardenOpened.json()).sessions.coordinator};
   const gardenName='Fictional patient at Garden';
   const gardenRecord=await request.post('/api/clinic/operations/patients',{headers:gardenStaff,data:{name:gardenName,age:70,language:'en',livesWith:'family',textSize:'large',about:'',phone,contactPermission:true}});
   expect(gardenRecord.status()).toBe(201);
   const gardenPatient=(await gardenRecord.json()).id;
   const gardenDoctor=await createDoctor(request,admin,gardenId);
   const gardenInvite=await request.post('/api/clinic/operations/patients/'+gardenPatient+'/invite',{headers:gardenStaff,data:{}});
   expect(gardenInvite.ok()).toBeTruthy();
   await patient.goto('/signup?role=patient#invite='+(await gardenInvite.json()).invite);
   await expect(patient.getByRole('heading',{name:'Garden clinic'})).toBeVisible();
   await patient.getByLabel('Registered mobile number').fill(phone);
   await patient.getByRole('button',{name:'Send join request',exact:true}).tap();
   await expect(patient.getByText('Waiting for clinic doctor approval',{exact:false})).toBeVisible();
   await approveRequest(request,gardenDoctor.headers,gardenPatient);
   await patient.getByRole('button',{name:'Refresh requests'}).tap();
   await expect(clinics.getByRole('option')).toHaveCount(3);
   await clinics.selectOption({label:'Garden clinic'});
   await expect(patient.getByRole('heading',{name:'Hello, '+gardenName})).toBeVisible();
   await expectNoOverflow(patient);
  }finally{
   await patient.close();
  }
 });
});

test('signed-in patient sees only their personal appointment and care actions',async({page,request})=>{
 const suffix=Date.now().toString(36),password='Synthetic QA password 42!';
 const identity={username:'clinic_'+suffix,password,name:'Fictional QA admin',phone:'+910000000001',email:'',contactPermission:true};
 const created=await request.post('/api/accounts/register-clinic',{data:{identity,clinic:{name:'Fictional QA clinic',phone:'+910000000002',email:'qa@example.invalid',address:'',hours:'',registrationNumber:''}}});
 expect(created.status()).toBe(201);
 const admin=(await created.json()).token,auth=(token:string)=>({Authorization:'Bearer '+token});
 const directory=await request.get('/api/workspace/clinics',{headers:auth(admin)});
 const clinic=(await directory.json()).clinics[0];
 const opened=await request.post('/api/accounts/admin/clinic/'+clinic.id+'/open',{headers:auth(admin),data:{}});
 const staff=(await opened.json()).sessions.coordinator;
 const patient=await request.post('/api/clinic/operations/patients',{headers:auth(staff),data:{name:'Fictional senior',age:75,language:'en',textSize:'large',livesWith:'family',about:'Synthetic only',phone:'+910000000003',contactPermission:true}});
 expect(patient.status()).toBe(201);
 const registered=await patient.json(),username='patient_'+suffix;
 const invitation=await request.post('/api/clinic/operations/patients/'+registered.id+'/invite',{headers:auth(staff),data:{}});
 expect(invitation.ok()).toBeTruthy();
 const enrollment=await request.post('/api/accounts/register-invite',{data:{identity:{...identity,username,name:'Fictional senior',phone:'+910000000003'},invite:(await invitation.json()).invite,audience:'patient'}});
 expect(enrollment.status()).toBe(201);
 const doctor=await createDoctor(request,admin,clinic.id);
 await approveRequest(request,doctor.headers,registered.id);
 const me=await request.get('/api/me',{headers:auth(staff)});
 const day=(await me.json()).today;
 const booking=await request.post('/api/clinic/operations/appointments',{headers:auth(staff),data:{patientId:registered.id,day,slot:'10:00',purpose:'consultation'}});
 expect(booking.status()).toBe(201);
 await page.goto('/login');await page.getByLabel('Username',{exact:true}).fill(username);await page.getByLabel('Password',{exact:true}).fill(password);
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page).toHaveURL(/\/p$/);
 await expect(page.getByRole('heading',{name:'Hello, Fictional senior'})).toBeVisible();
 await expect(page.getByRole('button',{name:'My care plan'})).toBeVisible();
 await expect(page.getByRole('button',{name:'My appointments'})).toBeVisible();
 await page.getByRole('button',{name:'My appointments'}).click();
 await expect(page.getByText('Consultation · Booked')).toBeVisible();
 await page.setViewportSize({width:375,height:812});await expectNoOverflow(page);
});
