import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { expectNoAxeViolations, expectNoOverflow } from './helpers.ts';

const password = 'SaathiDemo1!';

test('sign-up, staying signed in and signing out work in Kannada on a phone', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const username = 'kn_' + randomUUID().slice(0, 8);
  await page.goto('/signup?role=patient');
  await page.getByRole('button', { name: 'ಕನ್ನಡ' }).click();
  await expect(page.getByRole('heading', { name: 'ಖಾತೆ ತೆರೆಯಿರಿ' })).toBeVisible();
  await expectNoOverflow(page);
  await expectNoAxeViolations(page);
  // The invitation is optional, so it waits behind its own button.
  await expect(page.getByLabel('ಕ್ಲಿನಿಕ್ ಆಹ್ವಾನ ಕೋಡ್ (ಕಡ್ಡಾಯವಲ್ಲ)')).toHaveCount(0);
  await page.getByLabel('ಬಳಕೆದಾರ ಹೆಸರು', { exact: true }).fill(username);
  await page.getByLabel('ಪಾಸ್‌ವರ್ಡ್', { exact: true }).fill(password);
  await page.getByLabel('ಈ ಫೋನ್‌ನಲ್ಲಿ ನನ್ನನ್ನು ಸೈನ್ ಇನ್ ಆಗಿಯೇ ಇಡಿ').check();
  await page.getByRole('button', { name: 'ಖಾತೆ ತೆರೆಯಿರಿ', exact: true }).click();
  await expect(page.getByRole('button', { name: 'ಕೋಡ್ ನಕಲಿಸಿ' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'ಕೋಡ್ ಮುದ್ರಿಸಿ' })).toBeVisible();
  await page.getByRole('button', { name: /ಕೋಡ್ ಉಳಿಸಿದ್ದೇನೆ/ }).click();
  await expect(page.getByRole('heading', { name: 'ನನ್ನ ಕ್ಲಿನಿಕ್‌ಗಳು' })).toBeVisible();

  // A new tab has no tab storage of its own, like a phone that was closed and opened again.
  const later = await context.newPage();
  await later.goto('/p');
  await expect(later.getByRole('heading', { name: 'ನನ್ನ ಕ್ಲಿನಿಕ್‌ಗಳು' })).toBeVisible();
  await later.getByRole('button', { name: 'ಸೈನ್ ಔಟ್' }).click();
  await expect(later).toHaveURL(/\/login$/);
  expect(await later.evaluate(() => localStorage.getItem('saathi.patient.login'))).toBeNull();

  await later.getByLabel('ಬಳಕೆದಾರ ಹೆಸರು', { exact: true }).fill(username);
  await later.getByLabel('ಪಾಸ್‌ವರ್ಡ್', { exact: true }).fill('wrong password');
  await later.getByRole('button', { name: 'ಸೈನ್ ಇನ್', exact: true }).click();
  await expect(later.getByRole('alert')).toContainText('ಸರಿಯಾಗಿಲ್ಲ');
});
