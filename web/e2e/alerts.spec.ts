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

const staff = (token: string) => ({ authorization: `Bearer ${token}` });

async function closeClinicToday(page: Page, token: string) {
  const headers = { authorization: `Bearer ${token}` };
  const { today } = await (await page.request.get('/api/me', { headers })).json();
  expect((await page.request.put('/api/clinic/operations/schedule', { headers, data: { hours: null, closedDays: [today] } })).ok()).toBe(true);
}

test('staff turn alerts on, choose who is rung, and an urgent message stays on every page until someone accepts it', async ({ page, context }) => {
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
  await card.getByLabel('If nobody accepts it, ring').selectOption({ index: 2 });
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
  const bar = page.getByRole('alert').filter({ hasText: 'Nobody is handling an urgent message' });
  await expect(bar).toBeVisible();
  await expect(bar).not.toContainText(/Farida|chest/);
  await shot(page, 'alerts-bar');
  await bar.getByRole('link', { name: 'Open it' }).click();
  await expect(page.getByText('I have chest pain right now')).toBeVisible();

  // Looking at it and leaving changes nothing: the bar stays, and says who looked.
  await page.getByRole('button', { name: 'Call now' }).click();
  await expect(page.getByRole('dialog').getByText('Nobody is handling this yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Not yet' }).click();
  await page.goto('/clinic/numbers');
  await expect(bar).toContainText('looked at it');
  await bar.getByRole('link', { name: 'Open it' }).click();

  // A colleague is faster. This tab still shows the old button and gets a clear answer.
  const claim = page.getByRole('button', { name: /^I’ll handle this/ });
  await expect(claim).toBeVisible();
  const { alerts } = await (await page.request.get('/api/clinic/alerts', { headers: staff(demo.sessions.doctor) })).json();
  const accept = (token: string) => page.request.post(`/api/clinic/alerts/${alerts[0].messageId}/accept`, { headers: staff(token), data: {} });
  expect((await accept(demo.sessions.coordinator)).ok()).toBe(true);
  await claim.click();
  await expect(page.getByRole('alert').filter({ hasText: 'is already handling this' })).toBeVisible();
  await expect(claim).toHaveCount(0);
  await expect(bar).toHaveCount(0);
  await expect(page.getByTestId('work-row').getByText(/ is handling this, since/)).toBeVisible();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoOverflow(page);
    await shot(page, `alerts-taken-${width}`);
  }
  await expectNoAxeViolations(page);
});

test('accepting, handing over and closing an urgent message with the keyboard', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.name.startsWith('Lakshmi'))!;
  await page.request.post('/api/p/ask', { headers: staff(patient.patientToken), data: { text: 'I have chest pain right now', lang: 'en' } });
  await page.goto('/clinic?followup=urgent');
  const row = page.getByTestId('work-row').filter({ hasText: patient.name });
  const claim = row.getByRole('button', { name: /^I’ll handle this/ });
  await expect(claim).toBeVisible();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoOverflow(page);
    await shot(page, `alerts-claim-${width}`);
  }
  await expectNoAxeViolations(page);
  await claim.focus();
  await page.keyboard.press('Enter');
  const state = row.getByText(/You are handling this, since/);
  await expect(state).toBeVisible();
  await expect(row.locator('.clinic-responsible > p').first()).toBeFocused();
  await expect(claim).toHaveCount(0);

  await row.getByText('More', { exact: true }).click();
  await row.getByRole('button', { name: /^Hand over/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('You stay responsible until your colleague presses');
  const colleague = await sheet.getByLabel('Ask').locator('option', { hasText: 'coordinator' }).getAttribute('value');
  await sheet.getByLabel('Ask').selectOption(colleague);
  await sheet.getByRole('button', { name: 'Ask to take over' }).click();
  await expect(row.getByText(/^Waiting for .* to take over\.$/)).toBeVisible();
  await expect(state).toBeVisible();

  // The colleague sees the request on every page and takes over.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('button', { name: 'Coordinator', exact: true }).click();
  await page.goto('/clinic/patients');
  const offer = page.getByRole('status').filter({ hasText: 'asks you to take over an urgent message' });
  await expect(offer).toBeVisible();
  await expect(offer).not.toContainText(/Lakshmi|chest/);
  await offer.getByRole('link', { name: 'Open it' }).click();
  await claim.click();
  await expect(state).toBeVisible();
  await expect(offer).toHaveCount(0);
  await row.getByRole('button', { name: 'Call now' }).click();
  await page.getByRole('button', { name: 'I spoke to them, close it' }).click();
  await expect(page.getByRole('heading', { name: 'This follow-up is closed' })).toBeVisible();
});

test('the overview warns while no browser can be rung', async ({ page }) => {
  await startDemo(page);
  await page.route('**/api/clinic/alerts', (route) => route.fulfill({ json: { alerts: [], offers: [], receivers: 0 } }));
  await page.goto('/clinic');
  const warning = page.locator('section').filter({ has: page.locator('#no-receivers') });
  await expect(warning).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Follow-ups' })).toBeVisible();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expectNoOverflow(page);
    await shot(page, `alerts-none-${width}`);
  }
  await expectNoAxeViolations(page);
  await warning.getByRole('link', { name: 'Set up alerts' }).click();
  await expect(page.getByRole('heading', { name: 'Alerts for urgent messages' })).toBeFocused();
  await page.unroute('**/api/clinic/alerts');
  await page.route('**/api/clinic/alerts', (route) => route.fulfill({ json: { alerts: [], offers: [], receivers: 1 } }));
  await page.goto('/clinic');
  await expect(page.getByRole('heading', { name: 'Follow-ups' })).toBeVisible();
  await expect(warning).toHaveCount(0);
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
