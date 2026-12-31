import { expect, test } from '@playwright/test';
import { addDays } from '../src/lib/dates.ts';
import { expectNoAxeViolations, expectNoOverflow, startDemo } from './helpers.ts';

test('the weekly review names an owner for a stuck item, and the overview shows them', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startDemo(page);
  await page.goto('/clinic/review');
  await expect(page.getByRole('heading', { name: /^Stuck \([1-9]/ })).toBeVisible();
  await expectNoAxeViolations(page);
  await expectNoOverflow(page);
  const row = page.getByTestId('review-item').filter({ hasText: 'Harbhajan Singh' }).first();
  await row.getByRole('button', { name: /^Name an owner/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Who takes the next step?' });
  await sheet.getByLabel('Owner').selectOption({ label: 'Ravi Kumar (coordinator)' });
  await expectNoAxeViolations(page);
  await expectNoOverflow(page);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/^Ravi Kumar takes the next step on/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Who has what' })).toBeVisible();

  await page.goto('/clinic');
  // On a phone the two lists wait behind one button.
  await expect(page.getByLabel('Show')).toBeHidden();
  await page.getByRole('button', { name: 'Filters' }).click();
  await page.getByLabel('Show').selectOption({ label: 'Ravi Kumar' });
  await expect(page.getByTestId('work-row')).toHaveCount(1);
  await expect(page.getByTestId('work-row')).toContainText('Next step: Ravi Kumar');
  await expectNoAxeViolations(page);
  await expectNoOverflow(page);
});

test('a no-show asks for the reason and leads back to booking', async ({ page }) => {
  const demo = await startDemo(page);
  const headers = { Authorization: `Bearer ${demo.sessions.doctor}` };
  const patient = demo.demoPatients.find((p) => p.name === 'Joseph Mathew')!;
  const { today } = await (await page.request.get('/api/me', { headers })).json();
  const visit = await (await page.request.post('/api/clinic/operations/appointments', { headers, data: { patientId: patient.id, day: today, slot: '10:00', purpose: 'follow_up' } })).json();
  await page.request.post('/api/clinic/demo/advance', { headers, data: { days: 1 } });
  expect((await page.request.patch(`/api/clinic/operations/appointments/${visit.id}`, { headers, data: { status: 'no_show' } })).ok()).toBeTruthy();

  await page.goto(`/clinic?item=visit:${visit.id}`);
  const row = page.getByTestId('work-row');
  await expect(row).toContainText('Missed follow-up visit');
  await row.getByRole('button', { name: 'Ask why and book again' }).click();
  const sheet = page.getByRole('dialog', { name: 'Book Joseph Mathew again' });
  await expect(sheet.getByRole('button', { name: 'Save and book again' })).toBeDisabled();
  await sheet.getByLabel('Could not travel').check();
  await expectNoAxeViolations(page);
  await sheet.getByRole('button', { name: 'Save and book again' }).click();
  const booking = page.getByRole('dialog', { name: 'Book appointment' });
  await booking.getByLabel('Date').fill(addDays(today, 4));
  await booking.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByText(/^Appointment booked\./)).toBeVisible();
  await page.goto(`/clinic?item=visit:${visit.id}`);
  await expect(page.getByRole('heading', { name: 'This follow-up is closed' })).toBeVisible();
});

test('the workspace admin sees which clinic needs a visit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { token } = await (await page.request.post('/api/workspace/start', { data: {} })).json();
  const headers = { Authorization: `Bearer ${token}` };
  const clinic = await (await page.request.post('/api/workspace/clinics', { headers, data: { name: 'Quiet Clinic' } })).json();
  const { code } = await (await page.request.post(`/api/workspace/clinics/${clinic.id}/staff`, { headers, data: { name: 'Dr. Made Up', role: 'doctor' } })).json();
  const login = await (await page.request.post('/api/workspace/staff-login', { data: { code } })).json();
  await page.request.post('/api/clinic/demo/advance', { headers: { Authorization: `Bearer ${login.sessions.doctor}` }, data: { days: 30 } });
  await page.addInitScript((t) => sessionStorage.setItem('saathi.workspace', t), token);
  await page.goto('/admin');
  const section = page.getByRole('region', { name: 'How clinics keep up' });
  await expect(section.getByText('Visit this clinic')).toBeVisible();
  await expect(section.getByText('Below target').first()).toBeVisible();
  await expectNoOverflow(page);
});

test('a clear week says so, and the weeks stay a readable table on a small phone', async ({ page }) => {
  await startDemo(page);
  await page.route('**/api/clinic/review', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), stuck: [], unowned: [] } });
  });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/clinic/review');
  await expect(page.getByRole('heading', { name: 'Nothing is stuck' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Every newer item has an owner' })).toBeVisible();
  const weeks = page.getByRole('table', { name: 'Weeks for this clinic' });
  await expect(weeks.getByRole('columnheader')).toHaveCount(4);
  await expect(weeks.getByRole('row').nth(1)).toContainText('Still running');
  await expectNoOverflow(page);
  await expectNoAxeViolations(page);
});
