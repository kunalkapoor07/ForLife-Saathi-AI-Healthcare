import { expect,test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { startDemo,expectNoOverflow } from './helpers.ts';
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
 await expect(page.getByText(/Appointment booked for/)).toBeVisible();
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
  const initialLink=page.getByLabel('Private patient signup link');
  await expect(initialLink).toHaveValue(/#invite=[\w-]{43}$/);
  const firstInvite=await initialLink.inputValue();

  await page.getByRole('button',{name:'Close registration'}).tap();
  const row=page.getByRole('listitem').filter({has:page.getByRole('link',{name,exact:true})});
  await row.getByRole('link',{name:'Patient access',exact:true}).tap();
  await page.getByRole('button',{name:'Invite patient',exact:true}).tap();
  const privateLink=page.getByLabel('Private patient signup link');
  await expect(privateLink).not.toHaveValue(firstInvite);
  await page.getByRole('button',{name:'Copy signup link'}).tap();
  await expect(page.getByText('Signup link copied.',{exact:true})).toBeVisible();
  const copied=await page.evaluate(()=>sessionStorage.getItem('testCopiedSignupLink'));
  expect(copied).toBe(await privateLink.inputValue());
  expect(copied).toMatch(/\/signup\?role=patient#invite=[\w-]{43}$/);
  await expectNoOverflow(page);

  const patient=await page.context().newPage();
  try{
   await patient.goto(copied!);
   await expect(patient.getByRole('button',{name:'Patient',exact:true})).toHaveAttribute('aria-pressed','true');
   await expect(patient.getByLabel('Clinic invitation code')).toHaveCount(0);
   await expectNoOverflow(patient);
   await patient.getByLabel('Full name').fill(name);
   const mobile=patient.getByLabel('Mobile number');
   await expect(mobile).toHaveValue('+91');
   await mobile.press('End');
   await mobile.pressSequentially('0000000014');
   await patient.getByLabel('Username',{exact:true}).fill(patientUsername);
   await patient.getByLabel('Password',{exact:true}).fill(password);
   await patient.getByLabel('I authorize storing these contact details').check();
   await patient.getByRole('button',{name:'Create account',exact:true}).tap();
   await expect(patient.getByRole('alert')).toContainText('Use the phone number registered with your clinic.');
   await mobile.fill(phone.slice(3));
   await patient.getByRole('button',{name:'Create account',exact:true}).tap();
   await expect(patient.getByRole('heading',{name:'Save your recovery code'})).toBeVisible();
   expect(new URL(patient.url()).hash).toBe('');
   await patient.getByRole('button',{name:'I have saved my code'}).tap();
   await expect(patient.getByRole('heading',{name:'Hello, '+name})).toBeVisible();
   await patient.getByRole('button',{name:'More',exact:true}).tap();
   await patient.getByRole('button',{name:'Sign out',exact:true}).tap();
   await expect(patient).toHaveURL(/\/login$/);
   await patient.getByLabel('Username',{exact:true}).fill(patientUsername);
   await patient.getByLabel('Password',{exact:true}).fill(password);
   await patient.getByRole('button',{name:'Sign in',exact:true}).tap();
   await expect(patient).toHaveURL(/\/p$/);
   await expect(patient.getByRole('heading',{name:'Hello, '+name})).toBeVisible();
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
 const enrollment=await request.post('/api/accounts/register-invite',{data:{identity:{...identity,username,name:'Fictional senior',phone:'+910000000003'},invite:registered.invite,audience:'patient'}});
 expect(enrollment.status()).toBe(201);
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
