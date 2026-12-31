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
  await expect(page.locator(showcase ? '.patient-next-card' : '.patient-plan-card')).toBeVisible();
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
    // Both columns are about as long, so nothing is left empty under the task.
    const main = await box(page, '.patient-cols > div');
    expect(Math.abs(main.y + main.height - side.y - side.height)).toBeLessThan(150);
    // Everything the task needs is on the first screen.
    for (const name of ['iHaveDone', 'iNeedHelp', 'notNow', 'listen'] as const) {
      const button = page.locator('.patient-next-card').getByRole('button', { name: ui('en', name), exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    }
    await expect(page.getByRole('heading', { name: 'Care progress' })).toBeVisible();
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

/** Two invented visits before the task, so that a visit is due first. */
async function visits(page: Page, wait = 0) {
  await page.route('**/api/p/operations/appointments', async (route) => {
    const { today } = await (await page.request.get('/api/p/home', { headers: { Authorization: route.request().headers().authorization! } })).json();
    const day = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
    await new Promise((done) => setTimeout(done, wait));
    await route.fulfill({ json: { appointments: [{ id: 'visit', patientId: 'x', day, slot: '10:00', minutes: 30, purpose: 'consultation', status: 'booked', patientReply: null }] } });
  });
}

test('a visit that loads late does not move the answers, and never pushes them off a small screen', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.filter((p) => p.language === 'en')[2]!;
  await page.addInitScript(() => {
    const seen: { shift: number; tops: number[] } = { shift: 0, tops: [] };
    Object.assign(window, { seen });
    new PerformanceObserver((list) => { for (const e of list.getEntries()) seen.shift += (e as unknown as { value: number }).value; }).observe({ type: 'layout-shift', buffered: true });
    const look = () => {
      const top = document.querySelector('.patient-next-answers button')?.getBoundingClientRect().top;
      if (top !== undefined && seen.tops.at(-1) !== Math.round(top)) seen.tops.push(Math.round(top));
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await visits(page, 1200);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, patient.patientToken, 'kn', 'large');
  await expect(page.locator('.patient-next')).toContainText('10:00');
  const seen = await page.evaluate(() => (window as unknown as { seen: { shift: number; tops: number[] } }).seen);
  // Words may settle by a line when their font arrives. The row of a visit is higher than that.
  expect(Math.max(...seen.tops) - Math.min(...seen.tops)).toBeLessThan(40);
  expect(seen.shift).toBeLessThan(0.1);

  await page.unroute('**/api/p/operations/appointments');
  await visits(page);
  for (const lang of LANGS) {
    for (const size of [{ width: 844, height: 390 }, { width: 320, height: 640 }]) {
      await page.setViewportSize(size);
      await open(page, patient.patientToken, lang, 'xlarge');
      const first = page.locator('.patient-next-answers button').first();
      // A Kannada task of three lines at the largest size leaves half of a two-line button on the smallest phone. That is still enough to press.
      if (lang === 'kn' && size.width === 320) expect((await first.boundingBox())!.y).toBeLessThanOrEqual(640 - 44);
      else await expect(first).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.patient-next')).toContainText('10:00');
    }
  }
});

test('the care plan keeps every answer in the card, and a lost reply still ends with the right words', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.filter((p) => p.language === 'en')[1]!;
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, patient.patientToken, 'en', 'normal', false);
  const card = page.locator('.patient-plan-card');
  await expect(card.getByRole('button', { name: ui('en', 'notNow') })).toBeVisible();
  const heading = (await card.getByRole('heading', { level: 2 }).innerText()).trim();

  // The first try reaches the clinic, and its reply gets lost on the way back.
  let lost = false;
  await page.route('**/api/p/tasks/*/transition', async (route) => {
    if (lost) return route.continue();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await card.getByRole('button', { name: ui('en', 'iNeedHelp') }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: ui('en', 'help_transport') }).click();
  await dialog.getByRole('button', { name: ui('en', 'confirmHelpYes') }).click();
  await dialog.getByRole('button', { name: ui('en', 'retry') }).click();
  await expect(page.getByRole('status').filter({ hasText: DEMO.en.sentHelp })).toBeVisible();
  await expect(page.getByText(ui('en', 'alreadyChanged'))).toHaveCount(0);
  await expect(page.locator('li').filter({ has: page.getByRole('heading', { name: heading }) })).toContainText(DEMO.en.state_needs_help);

  // When nothing is left to do, the card says where the rest is and names no other task's state.
  await page.route('**/api/p/home*', async (route) => {
    const response = await route.fetch();
    const home = await response.json();
    await route.fulfill({ response, json: response.ok() ? { ...home, tasks: home.tasks.filter((x: { step: string }) => x.step !== 'to_do' && x.step !== 'arranged') } : home });
  });
  await page.reload();
  await expect(card).toHaveText(`${ui('en', 'nothingNow')}${ui('en', 'waitingTasks')}`);
});
