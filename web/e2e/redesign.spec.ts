import { expect,test } from '@playwright/test';
import { startDemo,expectNoOverflow } from './helpers.ts';
test('homepage only presents the two account actions and signup offers two experiences',async({page})=>{
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Care that stays with you.'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Sign in',exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Create account',exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Open the clinic view'})).toHaveCount(0);
 await page.getByRole('link',{name:'Create account',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Create account'})).toBeVisible();
 await expect(page.getByText('Clinic & doctor',{exact:true})).toBeVisible();
 await expect(page.getByText('Patient',{exact:true})).toBeVisible();
 await page.setViewportSize({width:375,height:812});
 await expectNoOverflow(page);
});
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
