import { expect, test } from '@playwright/test';
import { addDays } from '../src/lib/dates.ts';
import { expectNoAxeViolations, expectNoOverflow, startDemo } from './helpers.ts';

test('the doctor sees vaccines before a visit, records a dose and adds one to the plan', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const demo = await startDemo(page);
  const headers = { Authorization: `Bearer ${demo.sessions.doctor}` };
  const joseph = demo.demoPatients.find((p) => p.name === 'Joseph Mathew')!;
  const { today } = await (await page.request.get('/api/me', { headers })).json();
  expect((await page.request.post('/api/clinic/operations/appointments', { headers, data: { patientId: joseph.id, day: addDays(today, 2), slot: '10:00', purpose: 'follow_up' } })).ok()).toBeTruthy();

  await page.goto('/clinic/patients');
  await page.getByRole('link', { name: 'Vaccines to discuss' }).click();
  await expect(page.getByTestId('vaccine-row').first()).toContainText('Joseph Mathew');
  await expectNoAxeViolations(page);
  await expectNoOverflow(page);

  await page.goto('/clinic/appointments');
  await page.getByRole('link', { name: '3 vaccines to discuss with Joseph Mathew' }).click();
  await expect(page.getByRole('heading', { name: 'Vaccines to discuss (3)' })).toBeVisible();
  await expectNoAxeViolations(page);
  await expectNoOverflow(page);

  // An earlier dose from another place moves the course on to its second dose.
  await page.getByRole('button', { name: 'Not now: Shingles vaccine' }).click();
  const sheet = page.getByRole('dialog', { name: 'Shingles vaccine: why not now?' });
  await sheet.getByLabel('Already had it').check();
  await sheet.getByLabel('Date of the dose').fill(addDays(today, -80));
  await expectNoAxeViolations(page);
  await expectNoOverflow(page);
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved: already had it.')).toBeVisible();
  await expect(page.getByTestId('vaccine').filter({ hasText: 'Shingles' })).toContainText('Second dose');

  await page.getByRole('button', { name: 'Not now: Flu vaccine' }).click();
  await page.getByLabel('Discuss another time').check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Vaccines to discuss (2)' })).toBeVisible();
  await page.getByText('Doses and decisions recorded (2)').click();
  await page.getByRole('button', { name: 'Undo: Flu vaccine, discuss another time' }).click();
  await expect(page.getByRole('heading', { name: 'Vaccines to discuss (3)' })).toBeVisible();

  await page.getByRole('button', { name: 'Add to plan: Shingles vaccine' }).click();
  await expect(page.getByRole('heading', { name: 'Check the plan for Joseph Mathew' })).toBeVisible();
  await expect(page.getByTestId('suggestion')).toContainText('Shingles vaccine');
});

test('the coordinator can read the list and leaves the decision to the doctor', async ({ page }) => {
  const demo = await startDemo(page);
  await page.addInitScript((d) => localStorage.setItem('saathi.demo', JSON.stringify({ ...d, role: 'coordinator' })), demo);
  await page.goto(`/clinic/patients/${demo.demoPatients.find((p) => p.name === 'Kamala Devi')!.id}`);
  await expect(page.getByText('The doctor decides on these.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Add to plan/ })).toHaveCount(0);
});
