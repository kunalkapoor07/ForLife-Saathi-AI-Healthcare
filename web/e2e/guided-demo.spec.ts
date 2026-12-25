import { expect, test } from '@playwright/test';
import { expectNoAxeViolations, expectNoOverflow } from './helpers.ts';

test('mobile visitor can explore and restart the interactive walkthrough', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Clinic demo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Patient demo' })).toBeVisible();
  await expectNoOverflow(page);
  await expectNoAxeViolations(page);
  await page.getByRole('link', { name: 'Guided demo', exact: true }).click();

  const next = page.getByRole('button', { name: 'Next step' });
  await page.getByRole('button', { name: 'Approve sample care plan' }).click();
  await expect(page.getByRole('status')).toHaveText('Example follow-up visit approved for Farida.');
  await next.click();
  await expect(page.getByRole('heading', { name: 'See what the patient sees' })).toBeFocused();

  const language = page.getByRole('group', { name: 'Example language' });
  await language.getByRole('button', { name: 'हिन्दी' }).click();
  await expect(page.getByText('डॉक्टर से दोबारा मुलाक़ात', { exact: true })).toBeVisible();
  await language.getByRole('button', { name: 'ಕನ್ನಡ' }).click();
  await expect(page.getByText('ಡಾಕ್ಟರ್ ಮರುಭೇಟಿ', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ನನಗೆ ಸಹಾಯ ಬೇಕು' }).click();
  await expect(page.getByRole('status')).toHaveText('Sample response recorded for the clinic.');
  await expectNoOverflow(page);
  await expectNoAxeViolations(page);

  await next.click();
  await page.getByRole('button', { name: 'Show example answer' }).click();
  await expect(page.getByRole('status')).toContainText('Source: fictional care plan.');
  await next.click();
  await page.getByRole('button', { name: 'Run sample reminder' }).click();
  await expect(page.getByRole('status')).toHaveText('Simulation complete. No message was sent.');
  await next.click();
  await page.getByRole('button', { name: 'Confirm sample task' }).click();
  await expect(page.getByRole('status')).toHaveText('2 open tasks · 8 confirmed');
  await page.getByRole('button', { name: 'Finish tour' }).click();
  await expect(page.getByRole('heading', { name: 'Tour complete' })).toBeFocused();
  await page.getByRole('button', { name: 'Restart tour' }).click();
  await expect(page.getByRole('heading', { name: 'Review the care plan' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Approve sample care plan' })).toBeEnabled();
});

test('clinic and patient demo buttons launch the seeded sandbox', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Clinic demo' }).click();
  await expect(page).toHaveURL(/\/clinic$/);
  await page.goto('/');
  await page.getByRole('button', { name: 'Patient demo' }).click();
  await expect(page).toHaveURL(/\/p\?showcase=1/);
  await expect(page.getByRole('heading', { name: /^Hello,/ })).toBeVisible();
});
