import { expect, test } from '@playwright/test';
import { expectNoOverflow, startDemo } from './helpers.ts';

test.use({ viewport: { width: 375, height: 812 } });

test('clinic staff can take an urgent alert to the mobile worklist and filter it', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((item) => item.language === 'en')!;
  const question = await page.request.post('/api/p/ask', {
    headers: { Authorization: `Bearer ${patient.patientToken}` },
    data: { text: 'I have severe chest pain and cannot breathe', lang: 'en' },
  });
  expect(question.ok()).toBeTruthy();
  const callback = await page.request.post('/api/p/operations/callback', {
    headers: { Authorization: `Bearer ${patient.patientToken}` }, data: {},
  });
  expect(callback.ok()).toBeTruthy();

  await page.goto('/clinic');
  await page.getByRole('link', { name: 'Follow-up alerts' }).click();
  await expect(page.getByRole('combobox', { name: 'Filter' })).toHaveValue('attention');
  await page.getByRole('button', { name: 'View urgent' }).click();
  await expect(page.getByRole('combobox', { name: 'Filter' })).toHaveValue('urgent');
  await expect(page.getByTestId('work-row')).toHaveCount(1);
  await expect(page.getByTestId('work-row')).toContainText(patient.name);
  const search = page.getByRole('searchbox', { name: 'Search follow-ups' });
  await search.fill('No corresponding patient');
  await expect(page.getByRole('heading', { name: 'No matching follow-ups' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(search).toHaveValue('');
  await expect(page.getByTestId('work-row').first()).toContainText(patient.name);
  await page.getByRole('combobox', { name: 'Filter' }).selectOption('callbacks');
  await expect(page.getByRole('heading', { name: 'Callbacks (1)' })).toBeVisible();
  await page.getByRole('button', { name: 'Mark handled' }).click();
  await expect(page.getByRole('heading', { name: 'Callbacks (1)' })).toHaveCount(0);
  await expectNoOverflow(page);

  await page.getByRole('link', { name: 'Calendar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Agenda', exact: true })).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button', { name: 'Book appointment', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Book appointment' })).toBeVisible();
  await expectNoOverflow(page);
  await page.keyboard.press('Escape');
  const homepage = page.getByRole('link', { name: 'ForLife Saathi', exact: true });
  await expect(homepage).toHaveAttribute('href', '/');
  await homepage.press('Enter');
  await expect(page.getByRole('heading', { name: 'Care that stays with you.' })).toBeVisible();
});

test('clinic staff can block and reopen an appointment time from the mobile calendar', async ({ page }) => {
  const demo = await startDemo(page);
  await page.goto('/clinic/appointments');
  await page.getByRole('button', { name:'Month', exact:true }).click();
  await expect(page.getByRole('button', { name:'Next month' })).toBeVisible();
  await expectNoOverflow(page);
  await page.getByRole('button', { name:'Week', exact:true }).click();
  await page.locator('[data-today=true]').click();
  await page.getByRole('button', { name:'Block a time', exact:true }).click();
  const block = page.getByRole('dialog', { name:'Block a clinic appointment time' });
  await block.getByLabel(/Time on/).fill('17:45');
  await block.getByRole('button', { name:'Block time', exact:true }).click();
  await expect(page.getByRole('button', { name:'Unblock 17:45', exact:true })).toBeVisible();

  await page.getByRole('button', { name:'Book this date', exact:true }).click();
  const booking = page.getByRole('dialog', { name:'Book appointment' });
  await booking.getByLabel('Patient', { exact:true }).selectOption(demo.demoPatients[0]!.id);
  await booking.getByLabel('Time (IST)').fill('17:45');
  await expect(booking.getByRole('status')).toContainText('Clinic blocked');
  await booking.getByRole('button', { name:'Confirm booking', exact:true }).click();
  await expect(booking.getByText('This time is blocked by the clinic.')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name:'Unblock 17:45', exact:true }).click();
  await expect(page.getByRole('button', { name:'Unblock 17:45', exact:true })).toHaveCount(0);
});
