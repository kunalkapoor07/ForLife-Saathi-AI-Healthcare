import { expect, test, type Page } from '@playwright/test';
import { ui, type UiKey } from '../../shared/i18n.ts';
import { rememberLang, startDemo } from './helpers.ts';
const en = (key: UiKey) => ui('en', key);

async function openAsk(page: Page) {
  // No real microphone access: count mocked browser recognition starts/stops.
  await page.addInitScript(() => {
    const counters = { starts: 0, aborts: 0 };
    class FakeRecognition {
      start() { counters.starts++; }
      stop() {}
      abort() { counters.aborts++; }
    }
    Object.assign(window, { SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition, voiceCounters: counters });
  });
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  const headers = { Authorization: `Bearer ${patient.patientToken}` };
  expect((await page.request.post('/api/p/consent', { headers, data: { purpose: 'voice', granted: false } })).ok()).toBeTruthy();
  await rememberLang(page, patient.patientToken, 'en');
  await page.goto(`/p#t=${patient.patientToken}`);
  await page.getByRole('button', { name: en('askSaathi') }).click();
  return headers;
}
const counters = (page: Page) => page.evaluate(() => (window as unknown as { voiceCounters: { starts: number; aborts: number } }).voiceCounters);

test('a delayed consent response cannot start recording after leaving Ask Saathi', async ({ page }) => {
  await openAsk(page);
  let release!: () => void, sent!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  const requested = new Promise<void>((resolve) => { sent = resolve; });
  await page.route('**/api/p/consent', async (route) => {
    const response = await route.fetch();
    sent();
    await hold;
    await route.fulfill({ response });
  });
  await page.getByRole('button', { name: en('askTapMic') }).click();
  await page.getByRole('button', { name: en('voiceNoticeYes') }).click();
  const response = page.waitForResponse((response) => response.url().endsWith('/api/p/consent'));
  try {
    await requested;
    await page.getByRole('button', { name: en('back'), exact: true }).click();
    await expect(page.locator('.page-leaf')).toBeVisible();
  } finally { release(); }
  // Let the pending response and event loop finish before inspecting the mock.
  await response;
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  expect((await counters(page)).starts).toBe(0);
});

test('withdrawal immediately stops recognition even if saving fails, and can be retried', async ({ page }) => {
  const headers = await openAsk(page);
  await page.getByRole('button', { name: en('askTapMic') }).click();
  await page.getByRole('button', { name: en('voiceNoticeYes') }).click();
  await expect(page.getByRole('button', { name: en('askListening') })).toBeVisible();
  expect((await counters(page)).starts).toBe(1);
  await page.route('**/api/p/consent', (route) => route.abort());
  await page.getByRole('button', { name: en('voiceRevoke') }).click();
  await expect(page.getByText(en('voiceRevokeFailed'))).toBeVisible();
  expect((await counters(page)).aborts).toBe(1);
  await expect(page.getByRole('button', { name: en('askTapMic') })).toBeDisabled();
  await page.unroute('**/api/p/consent');
  await page.getByRole('button', { name: en('voiceRetryRevoke') }).click();
  await expect(page.getByText(en('voiceRevoked'))).toBeVisible();
  const home = await page.request.get('/api/p/home', { headers });
  expect((await home.json()).consents.voice).toBe(false);
  await page.getByRole('button', { name: en('askTapMic') }).click();
  await expect(page.getByText(en('voiceNoticeBody'))).toBeVisible();
  expect((await counters(page)).starts).toBe(1);
});
