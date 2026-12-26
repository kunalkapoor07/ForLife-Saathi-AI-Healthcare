import { expect, test } from '@playwright/test';
import type { Lang } from '../../shared/types.ts';
import { expectNoAxeViolations, expectNoOverflow, rememberLang, startDemo } from './helpers.ts';

const UNCLEAR = 'My knee hurts when I climb the stairs';

async function ask(page: import('@playwright/test').Page, name: string, lang: Lang) {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.name.startsWith(name))!;
  await rememberLang(page, patient.patientToken, lang);
  await page.goto(`/p#t=${patient.patientToken}`);
  await page.locator('a, button').filter({ hasText: { en: 'Ask Saathi', hi: 'साथी से पूछें', kn: 'ಸಾಥಿಯನ್ನು ಕೇಳಿ' }[lang] }).last().click();
  await page.locator('#ask-text').fill(UNCLEAR);
  await page.locator('form button').click();
  await expect(page.locator('#safety-title')).toBeVisible();
  return demo;
}

test('an unclear message gets a second emergency check in every language', async ({ page }) => {
  for (const lang of ['en', 'hi', 'kn'] as const) {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('about:blank');
      await ask(page, 'Lakshmi', lang);
      await expectNoOverflow(page);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/check-${lang}-${width}.png`, fullPage: true });
    }
    await expectNoAxeViolations(page, true);
  }
});

test('a tapped sign opens the emergency screen and reaches the clinic', async ({ page }) => {
  await ask(page, 'Lakshmi', 'en');
  await page.getByRole('button', { name: 'Chest pain or pressure' }).click();
  const panel = page.getByRole('alertdialog');
  await expect(panel.getByRole('link', { name: /Call 112/ })).toBeVisible();
  await expect(panel.getByText('We have also marked this for your clinic')).toBeVisible();
  await panel.getByRole('button').last().click();
  await expect(page.locator('#safety-title')).toHaveCount(0);
  await page.goto('/clinic');
  await expect(page.getByText(/They tapped "chest pain or pressure"/).first()).toBeVisible();
});

test('without a connection the number still shows, and Saathi does not say the clinic knows', async ({ page }) => {
  await ask(page, 'Kamala', 'en');
  await page.route('**/api/p/ask/*/check', (route) => route.abort());
  await page.getByRole('button', { name: 'Trouble breathing, or swelling of the face or throat' }).click();
  const panel = page.getByRole('alertdialog');
  await expect(panel.getByRole('link', { name: /Call 112/ })).toBeVisible();
  await expect(panel.getByText('We have also marked this for your clinic')).toHaveCount(0);
  await panel.getByRole('button').last().click();
  await page.unroute('**/api/p/ask/*/check');
  await page.getByRole('alert').getByRole('button').click();
  await expect(panel.getByText('We have also marked this for your clinic')).toBeVisible();
});

test('thoughts of self-harm open the calm screen, and "none" returns to the answer', async ({ page }) => {
  await ask(page, 'Farida', 'en');
  await page.getByRole('button', { name: 'Thoughts of hurting myself or ending my life' }).click();
  await expect(page.getByRole('link', { name: /14416/ })).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button').last().click();
  await page.locator('#ask-text').fill(UNCLEAR);
  await page.locator('form button').click();
  await page.getByRole('button', { name: 'None of these' }).click();
  await expect(page.locator('#safety-title')).toHaveCount(0);
  await expect(page.getByText(`“${UNCLEAR}”`).last()).toBeVisible();
});
