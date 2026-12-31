import { expect, test, type Page } from '@playwright/test';
import { LANG_NAME, ui } from '../../shared/i18n.ts';
import { DEMO } from '../src/patient/demoWords.ts';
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
  // A new language shows a loading page until all of it can change together.
  await expect(page.locator('.patient-action')).toHaveCount(4);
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
  await expect(page.locator('.patient-link')).toHaveText(['My reminders', 'My care timeline', 'My reports', 'Share with family', 'Settings']);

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

const CALLBACK = { en: 'Ask the clinic to call me', hi: 'क्लिनिक से मुझे फ़ोन करने को कहें', kn: 'ನನಗೆ ಕರೆ ಮಾಡಲು ಕ್ಲಿನಿಕ್‌ಗೆ ಕೇಳಿ' };
// The demo clinic gets the request, and nobody can call back.
const SENT = { en: DEMO.en.callbackSent, hi: DEMO.hi.callbackSent, kn: DEMO.kn.callbackSent };

test('with questions switched off, the patient gets a callback button and one way to call', async ({ page }) => {
  const demo = await startDemo(page);
  const staff = { Authorization: `Bearer ${demo.sessions.doctor}` };
  const questions = (on: boolean) => page.request.patch('/api/clinic/features', { data: { patient_qa: on }, headers: staff });
  const patient = demo.demoPatients.find((entry) => entry.language === 'en')!;
  const main = page.getByRole('main');
  const callClinic = (lang: 'en' | 'hi' | 'kn') => page.getByRole('link', { name: ui(lang, 'callClinic'), exact: true });
  await questions(false);
  try {
    for (const lang of ['en', 'hi', 'kn'] as const) {
      await page.request.patch('/api/p/prefs', { data: { textSize: 'large' }, headers: { Authorization: `Bearer ${patient.patientToken}` } });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('about:blank');
      await page.goto('/');
      await rememberLang(page, patient.patientToken, lang);
      await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
      const tiles = page.locator('.patient-tiles');
      await expect(tiles.locator('.patient-action')).toHaveCount(4);
      await expect(page.getByRole('button', { name: ui(lang, 'askSaathi') })).toHaveCount(0);
      await expect(callClinic(lang)).toHaveCount(1);
      await expectTwoColumns(page);
      await tiles.getByRole('button', { name: CALLBACK[lang] }).click();
      await expect(tiles.getByRole('status')).toHaveText(SENT[lang]);
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        // The tile that was just pressed lifts a little while the mouse is on it.
        await page.mouse.move(0, 0);
        await expect(() => expectTwoColumns(page)).toPass({ timeout: 5000 });
        if (process.env.SHOTS) await tiles.screenshot({ path: `${process.env.SHOTS}/ask-off-${lang}-${width}.png` });
      }
      await expectNoAxeViolations(page, true);
    }
    // Pressing it three times still is one request.
    const { items } = await (await page.request.get('/api/clinic/worklist', { headers: staff })).json();
    expect(items.filter((i: { patientId: string; callback?: unknown }) => i.patientId === patient.id && i.callback)).toHaveLength(1);

    // An address left over from before the change.
    await page.evaluate(() => { history.replaceState({ view: 'ask' }, ''); });
    await page.reload();
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(ui('kn', 'askTitle'));
    await expect(main.getByRole('button', { name: CALLBACK.kn })).toBeVisible();
    await expect(callClinic('kn')).toHaveCount(1);
    await expect(page.locator('#ask-text')).toHaveCount(0);
    await page.evaluate(() => { history.replaceState({ view: 'appointments' }, ''); });
    await page.reload();
    await expect(main.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(callClinic('kn')).toHaveCount(1);
  } finally { await questions(true); }
});

test('questions switched off while the page is open lead to the callback, not to an error', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((entry) => entry.language === 'en')!;
  const questions = (on: boolean) => page.request.patch('/api/clinic/features', { data: { patient_qa: on }, headers: { Authorization: `Bearer ${demo.sessions.doctor}` } });
  await page.goto('/');
  await rememberLang(page, patient.patientToken, 'en');
  await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
  await page.getByRole('button', { name: 'Ask Saathi' }).click();
  await page.locator('#ask-text').fill('When is my next test?');
  await questions(false);
  try {
    await page.getByRole('button', { name: ui('en', 'askSend'), exact: true }).click();
    await expect(page.getByText('Saathi is not enabled by your clinic yet.')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('button', { name: CALLBACK.en })).toBeVisible();
  } finally { await questions(true); }
});

test('without a clinic number, and for a view-only family member, nothing is offered that cannot work', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((entry) => entry.language === 'en')!;
  // The demo clinic always has a number, so this answer is changed on its way to the page.
  let change = (home: Record<string, unknown>): Record<string, unknown> => ({ ...home, qaEnabled: false, clinic: { ...(home.clinic as object), phone: '' } });
  await page.route('**/api/p/home*', async (route) => {
    // The page asks again on its own, so an answer can still be on its way when the test moves to the next page.
    // That answer has nobody left to read it. A real failure leaves the page empty, and the checks below catch it.
    try {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({ response, json: response.ok() ? change(body) : body });
    } catch { await route.abort().catch(() => {}); }
  });
  await page.goto('/');
  await rememberLang(page, patient.patientToken, 'en');
  await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
  await expect(page.getByText('Clinic phone number unavailable')).toHaveCount(1);
  await expect(page.locator('a[href="tel:"]')).toHaveCount(0);
  await expect(page.locator('.patient-tiles').getByRole('button', { name: CALLBACK.en })).toBeVisible();

  const shared = await (await page.request.post('/api/p/consent', {
    headers: { Authorization: `Bearer ${patient.patientToken}` },
    data: { purpose: 'caregiver_share', granted: true, caregiverName: 'Fictional relative', relation: 'Niece', canAct: false, scheduleAccess: false },
  })).json();
  change = (home) => ({ ...home, qaEnabled: false });
  await page.goto('about:blank');
  await page.goto('/');
  await rememberLang(page, shared.caregiver.token, 'en');
  await page.goto(`/p#t=${shared.caregiver.token}`);
  await expect(page.locator('.patient-plan-card')).toBeVisible();
  for (const view of ['ask', 'appointments', 'family', 'reports']) {
    await page.evaluate((v) => { history.replaceState({ view: v }, ''); }, view);
    await page.reload();
    if (view === 'ask') await expect(page.getByText('Saathi is not enabled by your clinic yet.')).toBeVisible();
    else await expect(page.locator('.patient-plan-card')).toBeVisible();
    await expect(page.getByRole('button', { name: CALLBACK.en })).toHaveCount(0);
    await expect(page.getByRole('link', { name: ui('en', 'callClinic'), exact: true })).toHaveCount(1);
  }
});

/** The two big answers on the home panel, as they sit on the screen. */
const answers = (page: Page) => page.locator('.patient-next-answers button').evaluateAll((els) => els.map((e) => {
  const { top, bottom, height } = e.getBoundingClientRect();
  return { top, bottom, height };
}));

async function openHome(page: Page, token: string, lang: 'en' | 'hi' | 'kn', size: 'large' | 'xlarge') {
  await page.request.patch('/api/p/prefs', { data: { textSize: size }, headers: { Authorization: `Bearer ${token}` } });
  await page.goto('about:blank');
  await page.goto('/');
  await rememberLang(page, token, lang);
  await page.goto(`/p?showcase=1#t=${token}`);
  await expect(page.locator('html')).toHaveAttribute('lang', lang);
  await expect(page.locator('.patient-next')).toContainText(/10/);
  await page.evaluate(() => document.fonts.ready);
}

test('both answers are on the first screen of a phone, in all three languages', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((entry) => entry.language === 'en')!;
  const staff = { Authorization: `Bearer ${demo.sessions.doctor}` };
  const { today } = await (await page.request.get('/api/me', { headers: staff })).json();
  // A visit before the task puts the reminder above it, which is the tightest case.
  const day = new Date(Date.parse(today) + 5 * 86_400_000).toISOString().slice(0, 10);
  const booked = await page.request.post('/api/clinic/operations/appointments', { headers: staff, data: { patientId: patient.id, day, slot: '10:00', purpose: 'consultation' } });
  expect(booked.ok(), await booked.text()).toBeTruthy();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const lang of ['en', 'hi', 'kn'] as const) {
    await openHome(page, patient.patientToken, lang, 'large');
    await expect(page.locator('.patient-visit-first')).toBeVisible();
    await expect(page.locator('.patient-next')).toHaveCount(1);
    const boxes = await answers(page);
    expect(boxes).toHaveLength(2);
    for (const box of boxes) {
      expect(box.bottom).toBeLessThanOrEqual(844);
      expect(box.height).toBeGreaterThanOrEqual(56);
    }
    expect(boxes[0]!.bottom).toBeLessThan(boxes[1]!.top);
    await expectNoOverflow(page);
    await expectNoAxeViolations(page, true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/home-${lang}-390.png` });
  }
});

test('at 320 px and the largest text the home scrolls down only, and a focused answer is clear of the emergency line', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((entry) => entry.language === 'en')!;
  await page.setViewportSize({ width: 320, height: 640 });
  for (const lang of ['en', 'hi', 'kn'] as const) {
    await openHome(page, patient.patientToken, lang, 'xlarge');
    await expectNoOverflow(page);
    const language = page.locator('.patient-access-controls > button');
    expect(await language.evaluate((e) => (e.querySelector('svg')!.getBoundingClientRect().left >= e.getBoundingClientRect().left))).toBe(true);
    // The sticky bar stays where it is for this one.
    const bar = page.getByRole('link', { name: ui(lang, 'emergencyBar') });
    for (const button of await page.locator('.patient-next-answers button').all()) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await button.focus();
      const [focused, emergency] = [await button.boundingBox(), await bar.boundingBox()];
      expect(focused!.y).toBeGreaterThanOrEqual(emergency!.y + emergency!.height);
      expect(focused!.y + focused!.height).toBeLessThanOrEqual(640);
    }
    await expectNoAxeViolations(page, true);
  }
});

test('the demo link sits in a menu, and family sharing is one press away', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((entry) => entry.language === 'en')!;
  await openHome(page, patient.patientToken, 'en', 'large').catch(() => {});
  const link = page.getByRole('link', { name: 'Clinic demo' });
  await expect(link).toBeHidden();
  await page.locator('.patient-demo-menu > summary').click();
  await expect(link).toHaveAttribute('href', '/clinic');
  await page.getByRole('button', { name: ui('en', 'familyTitle') }).click();
  await expect(page.getByRole('heading', { level: 1, name: ui('en', 'familyTitle') })).toBeVisible();
  await expect(page.getByRole('main')).toBeFocused();
});

test('the home card has a third answer, and only where the clinic can take it', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((entry) => entry.language === 'en')!;
  let allowed: string[] | null = ['done_reported'];
  await page.route('**/api/p/home*', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: response.ok() && allowed ? { ...body, tasks: body.tasks.map((task: object) => ({ ...task, allowed })) } : body });
  });
  await page.goto('/');
  await rememberLang(page, patient.patientToken, 'en');
  await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
  const card = page.locator('.patient-next-card');
  const third = card.getByRole('button', { name: ui('en', 'notNow'), exact: true });
  await expect(card.getByRole('button', { name: ui('en', 'iHaveDone') })).toBeVisible();
  await expect(third).toHaveCount(0);

  allowed = null;
  await page.reload();
  await expect(third).toBeVisible();
  // It comes after the two main answers, and the date is on a calendar leaf.
  const last = await page.locator('.patient-next-answers button').last().boundingBox();
  const box = await third.boundingBox();
  expect(box!.y).toBeGreaterThan(last!.y + last!.height);
  expect(box!.height).toBeGreaterThanOrEqual(56);
  await expect(card.locator('.patient-leaf')).toBeVisible();
  const title = (await card.locator('.patient-next-title').innerText()).trim();
  await third.click();
  await page.getByRole('button', { name: ui('en', 'help_feel_fine') }).click();
  await page.getByRole('button', { name: ui('en', 'confirmTellYes') }).click();
  await expect(page.getByRole('status').filter({ hasText: DEMO.en.sentFine })).toBeVisible();
  // Nothing is claimed as done: the clinic has a question to answer, so there are no steps to tick.
  const row = page.getByRole('main').locator('li').filter({ has: page.getByRole('heading', { name: title }) });
  await expect(row).toContainText(DEMO.en.state_needs_help);
  await expect(row.locator('.patient-steps')).toHaveCount(0);
});

test('a task the patient reported shows what the clinic still has to do, and a confirmed one has every step', async ({ page }) => {
  const demo = await startDemo(page);
  // This patient has a kidney test reported as done, and a vaccine that the clinic confirmed.
  const patient = demo.demoPatients.find((entry) => entry.language === 'kn')!;
  await page.goto('/');
  await rememberLang(page, patient.patientToken, 'en');
  await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
  await page.getByRole('button', { name: 'My care plan', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'My care plan' })).toBeVisible();
  const steps = (state: 'state_done_reported' | 'state_confirmed') => page.locator('li')
    .filter({ hasText: ui('en', state) }).first().getByRole('list', { name: ui('en', 'whereStands') }).getByRole('listitem');

  const reported = steps('state_done_reported');
  await expect(reported).toHaveText(['Doctor asked', 'You said it is done', /^Doctor saw the report.*Not yet$/, /^Clinic confirmed.*Not yet$/]);
  await expect(reported.locator('svg')).toHaveCount(2);
  // A finished task keeps its steps folded until someone looks back.
  await page.locator('li').filter({ hasText: ui('en', 'state_confirmed') }).first().getByText(ui('en', 'whereStands'), { exact: true }).click();
  const confirmed = steps('state_confirmed');
  await expect(confirmed).toHaveText(['Doctor asked', 'Arranged', 'You said it is done', 'Clinic confirmed']);
  await expect(confirmed.locator('svg')).toHaveCount(4);

  // The open task says the same about itself, and leaves out a step that did not happen.
  const open = page.locator('.patient-plan-card').getByRole('list', { name: ui('en', 'whereStands') });
  await expect(open).toContainText('Doctor asked');
  await expect(open).not.toContainText('Arranged');
  await expectNoOverflow(page);
  await expectNoAxeViolations(page, true);
});

test('a line at the top says when there is no internet, and goes away again', async ({ page, context }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((entry) => entry.language === 'en')!;
  await page.setViewportSize({ width: 320, height: 640 });
  for (const lang of ['en', 'hi', 'kn'] as const) {
    await page.goto('about:blank');
    await page.goto('/');
    await rememberLang(page, patient.patientToken, lang);
    await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
    await expect(page.locator('.patient-tiles')).toBeVisible();
    const line = page.getByRole('status').filter({ hasText: ui(lang, 'offline') });
    await expect(line).toHaveCount(0);
    await context.setOffline(true);
    await expect(line).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(line).toBeInViewport();
    await expect(page.locator('nav a[href="tel:112"]')).toBeInViewport();
    await expectNoOverflow(page);
    await expectNoAxeViolations(page, true);
    await context.setOffline(false);
    await expect(line).toHaveCount(0);
  }
});
