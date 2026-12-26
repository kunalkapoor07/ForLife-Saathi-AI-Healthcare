import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations, expectNoOverflow, rememberLang, startDemo } from './helpers.ts';

/** The browser's own push service is not reachable in tests, so only its address is made up. */
const fakePush = (page: Page) => page.addInitScript(() => {
  let current: unknown = null;
  PushManager.prototype.getSubscription = async () => current as PushSubscription | null;
  PushManager.prototype.subscribe = async (options) => {
    current = { endpoint: `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`, options, unsubscribe: async () => { current = null; return true; } };
    return current as PushSubscription;
  };
});
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

async function closeClinicToday(page: Page, token: string) {
  const headers = { authorization: `Bearer ${token}` };
  const { today } = await (await page.request.get('/api/me', { headers })).json();
  expect((await page.request.put('/api/clinic/operations/schedule', { headers, data: { hours: null, closedDays: [today] } })).ok()).toBe(true);
}

test('staff turn alerts on, choose who is rung, and an urgent message stays on every page until opened', async ({ page, context }) => {
  await context.grantPermissions(['notifications']);
  await fakePush(page);
  const demo = await startDemo(page);
  await page.goto('/clinic/settings');
  const card = page.locator('section').filter({ has: page.locator('#alerts-title') });
  await expect(card.getByText('No one gets alerts yet.')).toBeVisible();
  await card.getByRole('button', { name: 'Turn on alerts here' }).click();
  await expect(card.getByText(/Alerts are on for .* in this browser/)).toBeVisible();
  await expect(card.getByText('No one gets alerts yet.')).toHaveCount(0);
  await card.getByLabel('After clinic hours, ring').selectOption({ index: 1 });
  await card.getByLabel('If nobody opens it, ring').selectOption({ index: 2 });
  await card.getByLabel('Wait before that').selectOption('5');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Alert settings saved.')).toBeVisible();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoOverflow(page);
    await card.scrollIntoViewIfNeeded();
    await shot(page, `alerts-settings-${width}`);
  }
  await expectNoAxeViolations(page, true);

  const patient = demo.demoPatients.find((p) => p.name.startsWith('Farida'))!;
  await page.request.post('/api/p/ask', { headers: { authorization: `Bearer ${patient.patientToken}` }, data: { text: 'I have chest pain right now', lang: 'en' } });
  await page.goto('/clinic/numbers');
  const bar = page.getByRole('alert').filter({ hasText: 'Nobody has opened an urgent message' });
  await expect(bar).toBeVisible();
  await expect(bar).not.toContainText(/Farida|chest/);
  await shot(page, 'alerts-bar');
  await bar.getByRole('link', { name: 'Open it' }).click();
  await expect(page.getByText('I have chest pain right now')).toBeVisible();
  await expect(bar).toHaveCount(0);
});

test('the browser alert has fixed words, and a closed clinic says so', async ({ page, context }) => {
  await context.grantPermissions(['notifications']);
  await fakePush(page);
  const demo = await startDemo(page);
  await closeClinicToday(page, demo.sessions.doctor);
  const patient = demo.demoPatients.find((p) => p.name.startsWith('Lakshmi'))!;
  for (const [lang, words] of [['en', /Your clinic is closed now.*Call 112/], ['hi', /क्लिनिक अभी बंद है/], ['kn', /ಕ್ಲಿನಿಕ್ ಈಗ ಮುಚ್ಚಿದೆ/]] as const) {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('about:blank');
    await page.goto('/');
    await rememberLang(page, patient.patientToken, lang);
    await page.goto(`/p#t=${patient.patientToken}`);
    await page.locator('a, button').filter({ hasText: { en: 'Ask Saathi', hi: 'साथी से पूछें', kn: 'ಸಾಥಿಯನ್ನು ಕೇಳಿ' }[lang] }).last().click();
    await page.locator('#ask-text').fill('I have chest pain right now');
    await page.locator('form button').click();
    await expect(page.getByRole('alertdialog').getByText(words)).toBeVisible();
    await expectNoOverflow(page);
    await shot(page, `closed-${lang}`);
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/clinic/settings');
  await page.getByRole('button', { name: 'Turn on alerts here' }).click();
  await expect(page.getByText(/Alerts are on for/)).toBeVisible();
  // An empty push, as the server sends it.
  const cdp = await context.newCDPSession(page);
  let registrationId = '';
  cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => { registrationId = registrations[0]?.registrationId ?? registrationId; });
  await cdp.send('ServiceWorker.enable');
  await expect.poll(() => registrationId).not.toBe('');
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(page.url()).origin, registrationId, data: '' });
  const shown = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => `${n.title}. ${n.body}`));
  await expect.poll(shown).toEqual(['Urgent item in Saathi. Open Saathi to see it.']);
});
