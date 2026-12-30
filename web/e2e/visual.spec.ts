import { expect, test, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { DemoStart } from '../../shared/types.ts';
import { startDemo } from './helpers.ts';

/**
 * Pictures of the main screens, compared with the approved ones in `visual/`.
 *
 * Dates and names must not move between runs, so the pages read recorded answers of the demo clinic and the clock stands
 * still. The server only serves the built web app. Letters are drawn differently on each system, so the pictures belong to
 * one platform and the comparison is skipped where none are stored.
 *
 *   VISUAL=record npm run e2e -- visual                       record the demo answers again (after an API change)
 *   npm run e2e -- visual --update-snapshots                  approve the new look
 */
const RECORDING = process.env.VISUAL === 'record';
const FILE = new URL('./visual/answers.json', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
interface Recorded { now: string; demo: DemoStart; answers: Record<string, unknown> }
const recorded: Recorded = !RECORDING && existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as Recorded) : { now: new Date().toISOString(), demo: {} as DemoStart, answers: {} };

const PHONE = { width: 390, height: 844 };
const DESK = { width: 1440, height: 900 };
type Screen = [name: string, size: typeof PHONE, open: (page: Page, demo: DemoStart) => Promise<unknown>];
const patient = (lang: string) => (page: Page, demo: DemoStart) => page.goto(`/p?showcase=1#t=${demo.demoPatients.find((p) => p.language === lang)!.patientToken}`);
const SCREENS: Screen[] = [
  ['home-phone', PHONE, (page) => page.goto('/')],
  ['home-desktop', DESK, (page) => page.goto('/')],
  ['guided-demo-phone', PHONE, (page) => page.goto('/demo')],
  ['patient-home-english', PHONE, patient('en')],
  ['patient-home-hindi', PHONE, patient('hi')],
  ['patient-home-kannada', PHONE, patient('kn')],
  ['clinic-overview-phone', PHONE, (page) => page.goto('/clinic')],
  ['clinic-overview-desktop', DESK, (page) => page.goto('/clinic')],
  ['clinic-patient-desktop', DESK, (page, demo) => page.goto(`/clinic/patients/${demo.demoPatients[0]!.id}`)],
  ['clinic-analytics-desktop', DESK, (page) => page.goto('/clinic/numbers')],
  ['clinic-weekly-review-desktop', DESK, (page) => page.goto('/clinic/review')],
];

/** The same request always has the same key. The session tells doctor, coordinator and each patient apart. */
const keyOf = (method: string, url: string, token: string) => `${method} ${new URL(url).pathname}${new URL(url).search} ${token.slice(0, 12)}`;

test.beforeEach(() => {
  const picture = test.info().snapshotPath('home-phone.png');
  test.skip(!RECORDING && test.info().config.updateSnapshots !== 'all' && test.info().config.updateSnapshots !== 'changed' && !existsSync(picture), 'No approved pictures for this platform.');
});

for (const [name, size, open] of SCREENS) {
  test(`${name} looks as approved`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const missing: string[] = [];
    if (RECORDING) {
      recorded.demo = await startDemo(page);
      page.on('response', async (res) => {
        const req = res.request();
        if (new URL(req.url()).pathname.startsWith('/api/') && res.ok()) recorded.answers[keyOf(req.method(), req.url(), (req.headers().authorization ?? '').replace('Bearer ', ''))] = await res.json().catch(() => null);
      });
    } else {
      await page.clock.setFixedTime(new Date(recorded.now));
      await page.addInitScript((d) => localStorage.setItem('saathi.demo', JSON.stringify({ ...d, role: 'doctor' })), recorded.demo);
      await page.route('**/api/**', (route) => {
        const req = route.request();
        const key = keyOf(req.method(), req.url(), (req.headers().authorization ?? '').replace('Bearer ', ''));
        if (key in recorded.answers) return route.fulfill({ json: recorded.answers[key] });
        missing.push(key);
        return route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'Not recorded' } } });
      });
    }
    await open(page, recorded.demo);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.bone')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    if (RECORDING) return;
    expect(missing, 'record the answers again').toEqual([]);
    await expect(page).toHaveScreenshot(`${name}.png`, { maxDiffPixelRatio: 0.01 });
  });
}

test.afterAll(() => {
  if (!RECORDING) return;
  // The sandbox belongs to a local database. Its keys are still replaced, so that nothing in the file looks like a real one.
  let text = JSON.stringify({ ...recorded, now: new Date().toISOString() }, null, 1);
  const keys = [recorded.demo.sessions.doctor, recorded.demo.sessions.coordinator, ...recorded.demo.demoPatients.map((p) => p.patientToken)];
  keys.forEach((key, i) => {
    const plain = `key-${String(i).padStart(2, '0')}-for-pictures`;
    text = text.replaceAll(key, plain).replaceAll(` ${key.slice(0, 12)}"`, ` ${plain.slice(0, 12)}"`);
  });
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE, text);
});
