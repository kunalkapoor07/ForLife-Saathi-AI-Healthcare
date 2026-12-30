import { expect, test } from '@playwright/test';
import { addDays } from '../src/lib/dates.ts';
import { expectNoOverflow, rememberLang, startDemo } from './helpers.ts';

test('shares a booked visit with a caregiver and shows it in the mobile timeline', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find(item => item.language === 'en')!;
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const me = await page.request.get('/api/me', { headers: auth(demo.sessions.doctor) });
  const { today } = await me.json();
  const appointment = await page.request.post('/api/clinic/operations/appointments', {
    headers: auth(demo.sessions.doctor), data: { patientId: patient.id, day: addDays(today, 1), slot: '10:00', purpose: 'follow_up' },
  });
  expect(appointment.status()).toBe(201);

  const consent = await page.request.post('/api/p/consent', {
    headers: auth(patient.patientToken), data: { purpose: 'caregiver_share', granted: true, caregiverName: 'Family Viewer', relation: 'daughter', scheduleAccess: true },
  });
  expect(consent.status()).toBe(201);
  const { caregiver } = await consent.json();
  await rememberLang(page, caregiver.token, 'en');
  await page.goto(caregiver.link);
  await page.getByRole('button', { name: /’s care timeline$/ }).click();
  await expect(page.getByRole('heading', { name: /’s care timeline$/ })).toBeVisible();
  await page.getByRole('button', { name: /Clinic appointment/ }).click();
  await expect(page.getByText('Follow-up · Booked')).toBeVisible();
  await expectNoOverflow(page);

  await page.goto('/clinic/numbers');
  await expect(page.getByRole('heading', { name: 'What does the clinic do?' })).toBeVisible();
  await page.getByRole('button', { name: 'Choose dates' }).click();
  await page.getByLabel('From', { exact: true }).fill(addDays(today, -3));
  await page.getByLabel('Through', { exact: true }).fill(addDays(today, -1));
  const rangeResponse = page.waitForResponse(response => response.url().includes('/api/clinic/metrics?'));
  await page.getByRole('button', { name: 'Apply dates' }).click();
  expect((await rangeResponse).ok()).toBeTruthy();
  await expect(page.getByLabel('Through', { exact: true })).toHaveValue(addDays(today, -1));
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export aggregate CSV' }).click();
  expect((await download).suggestedFilename()).toContain('metrics.csv');
  await expectNoOverflow(page);

  // The patient picks how long a new link works. The old one stops at once.
  await rememberLang(page, patient.patientToken, 'en');
  await page.goto(`/p#t=${patient.patientToken}`);
  await page.getByRole('button', { name: 'Share with family' }).click();
  await page.getByRole('radio', { name: '30 days' }).check();
  await page.getByRole('button', { name: 'Make a new link' }).click();
  await expect(page.getByRole('button', { name: 'Copy' })).toBeVisible();
  await expect(page.getByText(/^http.+#t=/)).not.toHaveText(new RegExp(caregiver.token));
  expect((await page.request.get('/api/p/home', { headers: { Authorization: `Bearer ${caregiver.token}` } })).status()).toBe(401);
});
