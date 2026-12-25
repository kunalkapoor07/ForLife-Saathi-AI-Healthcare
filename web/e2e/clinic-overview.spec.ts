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

  await page.goto('/clinic/notifications');
  await page.getByRole('link', { name: 'Open urgent queue' }).click();
  await expect(page.getByRole('combobox', { name: 'Filter' })).toHaveValue('urgent');
  await expect(page.getByTestId('work-row')).toHaveCount(1);
  await expect(page.getByTestId('work-row')).toContainText(patient.name);
  const search = page.getByRole('searchbox', { name: 'Search follow-ups' });
  await search.fill('No corresponding patient');
  await expect(page.getByRole('heading', { name: 'No matching follow-ups' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(search).toHaveValue('');
  await expect(page.getByTestId('work-row').first()).toContainText(patient.name);
  await expectNoOverflow(page);

  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('link', { name: 'Appointments', exact: true }).click();
  await page.getByRole('button', { name: 'Book appointment', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Book appointment' })).toBeVisible();
  await expectNoOverflow(page);
  await page.keyboard.press('Escape');
  const homepage = page.getByRole('link', { name: 'ForLife Saathi', exact: true });
  await expect(homepage).toHaveAttribute('href', '/');
  await homepage.press('Enter');
  await expect(page.getByRole('heading', { name: 'Care that stays with you.' })).toBeVisible();
});
