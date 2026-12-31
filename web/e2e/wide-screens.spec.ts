import { expect, test, type Page } from '@playwright/test';
import { ui } from '../../shared/i18n.ts';
import { expectNoOverflow, rememberLang, startDemo } from './helpers.ts';

// A large monitor, the same one at 50% zoom, and the ordinary laptop that must stay as it is.
const LAPTOP = { width: 1440, height: 900 };
const WIDE = [{ width: 1920, height: 1000 }, { width: 2560, height: 1270 }, { width: 5120, height: 2540 }];
const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;

test('the homepage stays balanced on every desktop window', async ({ page }) => {
  for (const size of [{ width: 1366, height: 768 }, LAPTOP, ...WIDE]) {
    await page.setViewportSize(size);
    await page.goto('/');
    const [hero, title, photo] = [await box(page, '.sm-hero'), await box(page, '.sm-hero h1'), await box(page, '.sm-hero img')];
    // The page fills more than half the window, with the same margin on both sides.
    expect(hero.width).toBeGreaterThan(size.width * 0.5);
    expect(Math.abs(title.x - (size.width - photo.x - photo.width))).toBeLessThan(20);
    expect(photo.width / photo.height).toBeLessThan(1.5);
    // The same composition as on a laptop: the photo is a rounded sheet inside the page column.
    await expect(page.locator('.sm-hero img')).toHaveCSS('border-radius', '16px');
    // Both demo buttons share a line.
    const tops = await page.locator('.sm-hero-copy').getByRole('button').evaluateAll((all) => all.slice(0, 2).map((b) => Math.round(b.getBoundingClientRect().top)));
    expect(tops).toHaveLength(2);
    expect(tops[0]).toBe(tops[1]);
    await expectNoOverflow(page);
  }
});

test('clinic and sign-in pages grow with a very wide window and still fit its height', async ({ page }) => {
  await startDemo(page);
  for (const [path, part] of [['/clinic', '.clinic-layout'], ['/login', 'main']] as const) {
    await page.setViewportSize(LAPTOP);
    await page.goto(path);
    await expect(page.locator(part)).toBeVisible();
    const before = await box(page, 'h1');
    for (const size of WIDE.slice(1)) {
      await page.setViewportSize(size);
      expect((await box(page, 'h1')).height).toBeGreaterThan(before.height * 1.1);
      await expectNoOverflow(page);
    }
  }
  await page.goto('/clinic');
  await expect(page.locator('.clinic-sidebar-inner')).toBeVisible();
  const side = await box(page, '.clinic-sidebar-inner');
  expect(side.y + side.height).toBeLessThanOrEqual(WIDE[2]!.height + 1);
});

test('the emergency screen covers a very wide window exactly', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  await rememberLang(page, patient.patientToken, 'en');
  for (const size of WIDE.slice(1)) {
    await page.setViewportSize(size);
    await page.goto('/about');
    await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
    await page.getByRole('button', { name: ui('en', 'askSaathi') }).click();
    await page.locator('#ask-text').fill('I have severe chest pain and cannot breathe');
    await page.getByRole('button', { name: ui('en', 'askSend'), exact: true }).click();
    const panel = page.getByRole('alertdialog');
    await expect(panel.locator('a[href="tel:112"]')).toBeInViewport();
    const b = (await panel.boundingBox())!;
    expect(Math.abs(b.width - size.width)).toBeLessThan(2);
    expect(Math.abs(b.height - size.height)).toBeLessThan(2);
  }
});
