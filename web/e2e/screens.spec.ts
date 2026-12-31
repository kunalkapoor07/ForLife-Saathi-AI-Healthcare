import { expect, test } from '@playwright/test';
import { ui } from '../../shared/i18n.ts';
import type { Lang } from '../../shared/types.ts';
import { expectNoAxeViolations, expectNoOverflow, rememberLang, startDemo } from './helpers.ts';

const WIDTHS = [[360, 740], [768, 1024], [1440, 900]] as const;

test('clinic and public pages: axe clean, nothing sticks out', async ({ page }) => {
  test.setTimeout(180_000);
  const demo = await startDemo(page);
  const id = demo.demoPatients[0]!.id;
  const pages: Array<[string, string]> = [
    ['/', 'Care that stays with you.'], ['/about', 'What Saathi does'], ['/clinic', 'Follow-ups'], ['/clinic/patients', 'Patients'],
    [`/clinic/patients/${id}`, 'What happened'], [`/clinic/patients/${id}/call`, 'Phone call mode'], [`/clinic/patients/${id}/plan`, 'New plan for'],
    [`/clinic/patients/${id}/report`, 'Add a report for'], ['/clinic/switches', 'Plan drafter'], ['/clinic/numbers', 'Do we know what happened'],
  ];
  for (const [w, h] of WIDTHS) {
    await page.setViewportSize({ width: w, height: h });
    for (const [url, text] of pages) {
      await test.step(`${url} at ${w}`, async () => {
        await page.goto(url);
        await expect(page.locator('main').getByText(text).first()).toBeVisible();
        await expectNoOverflow(page);
        await expectNoAxeViolations(page);
      });
    }
  }
});

for (const lang of ['en', 'hi', 'kn'] as Lang[]) {
  test(`patient pages in ${lang}: axe clean with 7:1 contrast, nothing sticks out, targets are big`, async ({ page }) => {
    test.setTimeout(180_000);
    const demo = await startDemo(page);
    const p = demo.demoPatients.find((x) => x.language === lang) ?? demo.demoPatients[0]!;
    await page.goto(`/p#t=${p.patientToken}`);
    await expect(page.getByRole('button', { name: 'ಕನ್ನಡ' })).toBeVisible();
    await expectNoAxeViolations(page, true);
    await rememberLang(page, p.patientToken, lang);
    const t = (k: Parameters<typeof ui>[1]) => ui(lang, k);
    for (const [w, h] of WIDTHS) {
      await page.setViewportSize({ width: w, height: h });
      for (const size of ['textSizeNormal', 'textSizeLargest'] as const) {
        await page.goto('about:blank');
        await page.goto(`/p#t=${p.patientToken}`);
        await page.locator('.patient-plan-card').waitFor();
        await page.getByRole('button', { name: t(size) }).click();
        await test.step(`home ${size} at ${w}`, async () => {
          await expectNoOverflow(page);
          await expectNoAxeViolations(page, true);
          const small = await page.locator('main button:visible, main a:visible').evaluateAll((els) => els.map((e) => ({ h: e.getBoundingClientRect().height, t: e.textContent })).filter((x) => x.h < 56));
          expect(small).toEqual([]);
        });
        await page.getByRole('button', { name: t('askSaathi') }).click();
        await expectNoOverflow(page);
        await expectNoAxeViolations(page, true);
      }
    }
    await page.goto('about:blank');
    await page.goto(`/p/print#t=${p.patientToken}`);
    await page.locator('main h1').waitFor();
    await expectNoOverflow(page);
    await expectNoAxeViolations(page, true);
  });
}

test('open panels, drafts and the family view: axe clean, nothing sticks out', async ({ page, context }) => {
  test.setTimeout(120_000);
  const demo = await startDemo(page);
  const id = demo.demoPatients[0]!.id;
  const t = (k: Parameters<typeof ui>[1]) => ui('en', k);
  const check = async (strict: boolean) => { await expectNoOverflow(page); await expectNoAxeViolations(page, strict); };
  await page.setViewportSize({ width: 360, height: 740 });

  await page.goto(`/clinic/patients/${id}/plan`);
  await page.getByRole('button', { name: /Hindi and English mixed/ }).click();
  await page.getByRole('button', { name: 'Draft tasks from this note' }).click();
  await page.getByTestId('suggestion').first().waitFor();
  await check(false);
  await page.getByTestId('suggestion').first().getByRole('button', { name: 'Edit' }).click();
  await check(false);

  await page.goto('/clinic/switches');
  const sw = page.getByRole('switch', { name: 'Report explainer' });
  await sw.waitFor();
  if ((await sw.getAttribute('aria-checked')) === 'false') await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await page.goto(`/clinic/patients/${id}/report`);
  await page.getByRole('button', { name: /Blood count/ }).click();
  await page.getByRole('button', { name: 'Read values and draft' }).click();
  await page.getByRole('button', { name: 'Edit report text' }).waitFor();
  await check(false);

  await page.goto('/clinic');
  const card = page.getByTestId('work-row').filter({ has: page.locator('button', { hasText: 'WhatsApp' }) }).first();
  await card.getByText('More', { exact: true }).first().click();
  await card.getByRole('button', { name: 'WhatsApp' }).first().click();
  await expect(page.getByRole('textbox', { name: 'Message' })).not.toHaveValue('');
  await check(false);

  const p = demo.demoPatients.find((x) => x.language === 'en')!;
  await rememberLang(page, p.patientToken, 'en');
  await page.goto(`/p#t=${p.patientToken}`);
  for (const [open, inside] of [['iHaveDone', 'doneElsewhere'], ['iNeedHelp', 'help_transport'], ['notNow', 'help_feel_fine']] as const) {
    await page.getByRole('button', { name: t(open) }).click();
    await expect(page.getByRole('button', { name: t(inside) })).toBeVisible();
    await check(true);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: t(open) })).toBeFocused();
  }
  await page.getByRole('button', { name: t('familyTitle') }).click();
  await check(true);
  await page.getByLabel(t('familyName')).fill('Test Relative');
  await page.getByRole('radio', { name: t('rel_daughter') }).check();
  await page.getByRole('button', { name: t('familyShare') }).click();
  const href = await page.getByRole('link', { name: t('familyOpen') }).getAttribute('href');
  await check(true);
  const family = await context.newPage();
  await rememberLang(family, new URL(href!).hash.slice(3), 'en');
  await family.setViewportSize({ width: 360, height: 740 });
  await family.goto(href!);
  await family.getByText(/You can look, but only/).waitFor();
  await expectNoOverflow(family);
  await expectNoAxeViolations(family, true);

  await page.getByRole('button', { name: t('askSaathi') }).click();
  await page.locator('#ask-text').fill('I have severe chest pain');
  await page.getByRole('button', { name: t('askSend'), exact: true }).click();
  await page.getByRole('alertdialog').waitFor();
  await check(true);
});

test('on a plan link, both answers are on the first screen of a phone', async ({ page }) => {
  const demo = await startDemo(page);
  const p = demo.demoPatients.find((x) => x.language === 'en')!;
  // Earlier tests here leave the largest text saved. This is about the usual size for a new patient.
  await page.request.patch('/api/p/prefs', { data: { textSize: 'large' }, headers: { Authorization: `Bearer ${p.patientToken}` } });
  await page.setViewportSize({ width: 390, height: 844 });
  await rememberLang(page, p.patientToken, 'en');
  await page.goto(`/p#t=${p.patientToken}`);
  await page.locator('.patient-plan-card').waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const name of [ui('en', 'iHaveDone'), ui('en', 'iNeedHelp')]) {
    const box = await page.locator('.patient-plan-card').getByRole('button', { name }).boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);
  }
});
