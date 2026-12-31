import { expect, test, type Page } from '@playwright/test';
import { ui } from '../../shared/i18n.ts';
import type { Lang, TextSize } from '../../shared/types.ts';
import { DEMO } from '../src/patient/demoWords.ts';
import { expectNoAxeViolations, expectNoOverflow, rememberLang, startDemo } from './helpers.ts';

const LANGS = ['en', 'hi', 'kn'] as const;
const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

async function open(page: Page, token: string, lang: Lang, textSize: TextSize, showcase = true) {
  await page.request.patch('/api/p/prefs', { data: { textSize }, headers: { Authorization: `Bearer ${token}` } });
  await page.goto('about:blank');
  await page.goto('/about');
  await rememberLang(page, token, lang);
  await page.goto(`/p${showcase ? '?showcase=1' : ''}#t=${token}`);
  await expect(page.locator('html')).toHaveAttribute('data-size', textSize);
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  await expect(page.locator(showcase ? '.patient-next-card' : '.page-leaf')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

test('the next task is on the first screen of a phone on its side and of the smallest phone', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  for (const lang of LANGS) {
    await page.setViewportSize({ width: 844, height: 390 });
    await open(page, patient.patientToken, lang, 'xlarge');
    // The task and both answers, even with the largest words.
    for (const button of await page.locator('.patient-next-answers button').all()) await expect(button).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.patient-next-title')).toBeInViewport({ ratio: 1 });
    await expectNoOverflow(page);

    await page.setViewportSize({ width: 320, height: 640 });
    for (const size of ['normal', 'xlarge'] as const) {
      await open(page, patient.patientToken, lang, size);
      await expect(page.locator('.patient-next-title')).toBeInViewport({ ratio: 1 });
      const [done, help] = await page.locator('.patient-next-answers button').all();
      if (size === 'normal') { await expect(done!).toBeInViewport({ ratio: 1 }); await expect(help!).toBeInViewport({ ratio: 1 }); }
      else expect((await done!.boundingBox())!.y).toBeLessThan(640 - 56);
      await expectNoOverflow(page);
    }
  }
  // The page behind a plain link, which has a bar at the bottom.
  await page.setViewportSize({ width: 844, height: 390 });
  await open(page, patient.patientToken, 'en', 'xlarge', false);
  await expect(page.locator('#leaf-title')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('nav a[href="tel:112"]')).toBeInViewport({ ratio: 1 });
});

test('two columns on a desktop, one on a tablet and a phone, and the task comes first', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  for (const [width, height] of [[1440, 900], [1920, 1080], [1366, 768]] as const) {
    await page.setViewportSize({ width, height });
    await open(page, patient.patientToken, 'en', 'normal');
    const [task, side] = [await box(page, '.patient-next-card'), await box(page, '.patient-side')];
    expect(side.x).toBeGreaterThan(task.x + task.width);
    expect(task.width).toBeGreaterThan(side.width * 1.3);
    expect(side.x + side.width - task.x).toBeGreaterThan(1000);
    // Everything the task needs is on the first screen.
    for (const name of ['iHaveDone', 'iNeedHelp', 'notNow', 'listen'] as const) {
      const button = page.locator('.patient-next-card').getByRole('button', { name: ui('en', name), exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    }
    await expect(page.locator('.patient-side')).toContainText('Care progress');
    await expectNoOverflow(page);
  }
  await expectNoAxeViolations(page, true);
  for (const [width, height] of [[820, 1180], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await open(page, patient.patientToken, 'en', 'normal');
    const [task, side] = [await box(page, '.patient-next-card'), await box(page, '.patient-side')];
    expect(side.y).toBeGreaterThan(task.y + task.height);
    expect(Math.abs(side.x - task.x)).toBeLessThan(2);
  }
});

test('the demo never promises a call, and a clinic with a real number still does', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'kn')!;
  const dialog = page.getByRole('dialog');
  const main = page.getByRole('main');
  for (const lang of LANGS) {
    await open(page, patient.patientToken, lang, 'normal');
    await main.getByRole('button', { name: ui(lang, 'iNeedHelp') }).click();
    await expect(dialog).toContainText(DEMO[lang].helpSub);
    await expect(dialog).not.toContainText(ui(lang, 'helpSub'));
    await expect(dialog.locator('a[href="tel:112"]')).toBeVisible();
    await dialog.getByRole('button', { name: ui(lang, 'goBack') }).click();
  }
  let phone = '+91 80 2345 6789';
  await page.route('**/api/p/home*', async (route) => {
    const response = await route.fetch();
    const home = await response.json();
    await route.fulfill({ response, json: response.ok() ? { ...home, clinic: { ...home.clinic, phone } } : home });
  });
  await open(page, patient.patientToken, 'en', 'normal', false);
  await main.getByRole('button', { name: ui('en', 'iNeedHelp') }).click();
  await expect(dialog).toContainText(ui('en', 'helpSub'));
  await dialog.getByRole('button', { name: ui('en', 'goBack') }).click();
  // Without the showcase address, the number that cannot exist says that this is a demo.
  phone = '+91 00000 00000';
  await open(page, patient.patientToken, 'en', 'normal', false);
  await main.getByRole('button', { name: ui('en', 'iNeedHelp') }).click();
  await expect(dialog).toContainText(DEMO.en.helpSub);
});

test('a chosen reason is shown, can be changed, and is sent only after a yes', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  let sent = 0;
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/api/p/tasks')) sent++; });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, patient.patientToken, 'en', 'normal');
  const help = page.locator('.patient-next-card').getByRole('button', { name: ui('en', 'iNeedHelp') });
  await help.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: ui('en', 'help_transport') }).click();
  await expect(dialog.locator('.patient-chosen')).toContainText(ui('en', 'help_transport'));
  await expect(dialog.getByRole('heading', { name: ui('en', 'confirmHelpTitle') })).toBeFocused();
  await expectNoAxeViolations(page, true);
  await dialog.getByRole('button', { name: 'Choose something else' }).click();
  await expect(dialog.getByRole('heading', { name: ui('en', 'helpTitle') })).toBeFocused();
  await dialog.getByRole('button', { name: ui('en', 'help_cost') }).click();
  await dialog.getByRole('button', { name: ui('en', 'goBack') }).click();
  await expect(dialog).toHaveCount(0);
  await expect(help).toBeFocused();
  expect(sent).toBe(0);
  await help.click();
  await dialog.getByRole('button', { name: ui('en', 'help_cost') }).click();
  await dialog.getByRole('button', { name: ui('en', 'confirmHelpYes') }).click();
  await expect(page.getByRole('status').filter({ hasText: DEMO.en.sentHelp })).toBeFocused();
  expect(sent).toBe(1);
});
