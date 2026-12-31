/**
 * Takes the product pictures on the homepage again, from the running app.
 *
 *   npm run build && DATABASE_URL=... PORT=8787 npm start     (a local database that may be thrown away)
 *   node scripts/screens.mjs http://localhost:8787
 *
 * It starts one demo clinic with invented patients, opens the screens and writes
 *   web/public/images/clinic-overview.webp         1200 x 860, coordinator
 *   web/public/images/clinic-overview-phone.webp    780 x 1200, the list on the same page, on a phone
 *   web/public/images/patient-home.webp             780 x 1200, patient in English
 * The width and height in web/src/Landing.tsx have to match. Playwright's Chromium also writes the WebP, so nothing else is needed.
 */
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:8787';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Only a local server: this starts a demo clinic.');
const out = new URL('../web/public/images/', import.meta.url);

const browser = await chromium.launch({ executablePath: process.env.E2E_CHROME || undefined });
try {
  const setup = await browser.newContext();
  const started = await setup.request.post(`${base}/api/demo/start`, { data: {} });
  if (!started.ok()) throw new Error(`The demo did not start: ${started.status()}`);
  const demo = await started.json();
  const token = demo.demoPatients.find((p) => p.language === 'en').patientToken;

  async function take(name, viewport, scale, path, top) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: scale, reducedMotion: 'reduce' });
    await context.addInitScript(([session, key]) => {
      localStorage.setItem('saathi.demo', JSON.stringify({ ...session, role: 'coordinator' }));
      localStorage.setItem(`saathi.lang.${key.slice(0, 10)}`, 'en');
    }, [demo, token]);
    const page = await context.newPage();
    await page.goto(base + path);
    await page.waitForLoadState('networkidle');
    await page.locator('.bone').waitFor({ state: 'detached' }).catch(() => {});
    await page.evaluate(() => document.fonts.ready);
    if (top) await page.getByRole('heading', { name: top }).evaluate((h) => window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - 16));
    const png = (await page.screenshot()).toString('base64');
    const canvas = await setup.newPage();
    const webp = await canvas.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const c = document.createElement('canvas');
      c.width = image.width;
      c.height = image.height;
      c.getContext('2d').drawImage(image, 0, 0);
      return c.toDataURL('image/webp', 0.8).split(',')[1];
    }, png);
    const bytes = Buffer.from(webp, 'base64');
    writeFileSync(new URL(name, out), bytes);
    console.log(`${name}: ${Math.round(bytes.length / 1024)} KB`);
    await context.close();
  }

  await take('clinic-overview.webp', { width: 1200, height: 860 }, 1, '/clinic');
  await take('clinic-overview-phone.webp', { width: 390, height: 600 }, 2, '/clinic', 'Follow-ups');
  await take('patient-home.webp', { width: 390, height: 600 }, 2, `/p?showcase=1#t=${encodeURIComponent(token)}`);
} finally {
  await browser.close();
}
