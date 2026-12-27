import { expect, test, type Page } from '@playwright/test';
import { LANG_NAME, ui } from '../../shared/i18n.ts';
import { expectNoAxeViolations, expectNoOverflow, rememberLang, startDemo } from './helpers.ts';

async function expectTwoColumns(page: Page) {
  const cards = page.locator('.patient-action');
  await expect(cards).toHaveCount(4);
  await page.evaluate(() => document.fonts.ready);
  const positions = await cards.evaluateAll(elements => elements.map(element => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return { left, right, top, bottom, fits: element.scrollWidth <= element.clientWidth };
  }));
  for (let i = 0; i < positions.length; i += 2) {
    const left = positions[i]!;
    const right = positions[i + 1]!;
    expect(left.top).toBe(right.top);
    expect(left.bottom).toBe(right.bottom);
    expect(left.right).toBeLessThan(right.left);
    expect(left.fits && right.fits).toBe(true);
    if (i > 0) expect(left.top).toBeGreaterThan(positions[i - 2]!.bottom);
  }
  await expectNoOverflow(page);
}

async function expectOneColumn(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const cards = await page.locator('.patient-action').evaluateAll(elements => elements.map(element => {
    const { left, top, bottom } = element.getBoundingClientRect();
    return { left, top, bottom, fits: element.scrollWidth <= element.clientWidth };
  }));
  expect(cards).toHaveLength(4);
  cards.forEach((card, i) => {
    expect(card.fits).toBe(true);
    expect(card.left).toBe(cards[0]!.left);
    if (i > 0) expect(card.top).toBeGreaterThan(cards[i - 1]!.bottom);
  });
  await expectNoOverflow(page);
}

test('the patient dashboard keeps the desktop card grid on phones', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find(entry => entry.language === 'en') ?? demo.demoPatients[0]!;
  await page.request.patch('/api/p/prefs', { data: { textSize: 'normal' }, headers: { Authorization: `Bearer ${patient.patientToken}` } });
  await rememberLang(page, patient.patientToken, 'en');
  await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
  await expect(page.locator('.patient-action')).toHaveText([
    'My care plan', 'My appointments', 'Ask Saathi', 'Call clinic',
  ]);
  await expect(page.locator('.patient-link')).toHaveText(['My reminders', 'My care timeline', 'Your reports', 'Settings']);

  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expectTwoColumns(page);
  }

  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  const dashboardUrl = page.url();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page).toHaveURL(dashboardUrl);

  // Large text is the default for new patients, so it keeps two tiles side by side on phones too.
  await page.getByRole('button', { name: `A+ ${ui('en', 'textSizeLarge')}` }).click();
  await expect(page.locator('html')).toHaveAttribute('data-size', 'large');
  for (const width of [390, 360, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await expectTwoColumns(page);
  }

  await page.getByRole('button', { name: 'My appointments', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My appointments' })).toBeVisible();
  await expect(page.getByRole('main')).toBeFocused();
  await page.getByRole('button', { name: ui('en', 'back'), exact: true }).click();
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.locator('.patient-action')).toHaveCount(4);

  await page.getByRole('button', { name: `A++ ${ui('en', 'textSizeLargest')}` }).click();
  await expect(page.locator('html')).toHaveAttribute('data-size', 'xlarge');
  await expectOneColumn(page);
  await expectNoAxeViolations(page, true);

  let current: 'en' | 'hi' | 'kn' = 'en';
  for (const language of ['hi', 'kn'] as const) {
    await page.getByRole('button', { name: new RegExp(LANG_NAME[current]) }).click();
    await page.getByRole('button', { name: LANG_NAME[language], exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expect(page.locator('html')).toHaveAttribute('data-size', 'xlarge');
    await expectOneColumn(page);
    await page.getByRole('button', { name: `A+ ${ui(language, 'textSizeLarge')}` }).click();
    await expectTwoColumns(page);
    await page.getByRole('button', { name: `A++ ${ui(language, 'textSizeLargest')}` }).click();
    current = language;
  }
  // Where there is room for two, larger text keeps two.
  await page.setViewportSize({ width: 1280, height: 900 });
  await expectTwoColumns(page);
  expect(pageErrors).toEqual([]);
});
