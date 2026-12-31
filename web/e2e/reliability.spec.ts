import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { ui } from '../../shared/i18n.ts';
import type { Lang } from '../../shared/types.ts';
import { approveRequest, createDoctor, expectNoAxeViolations, expectNoOverflow, rememberLang, startDemo } from './helpers.ts';

const PAGES = 9;

/** Opens every tile of the patient dashboard, one after the other. "Call clinic" is a phone link. */
async function openEveryPage(page: Page, lang: Lang, check: (name: string) => Promise<void>) {
  const dashboard = page.locator('.patient-dashboard');
  const tiles = dashboard.locator('.patient-action, .patient-link');
  await expect(tiles).toHaveCount(PAGES);
  await check('dashboard');
  for (let i = 0; i < PAGES; i++) {
    const tile = tiles.nth(i);
    if (await tile.evaluate((el) => el.tagName) !== 'BUTTON') continue;
    const name = (await tile.innerText()).trim();
    await tile.click();
    await expect(dashboard).toHaveCount(0);
    await expect(page.locator('main h1, main h2').first()).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: `${ui(lang, 'loading')}…` })).toHaveCount(0);
    await check(name);
    await page.getByRole('button', { name: ui(lang, 'back'), exact: true }).click();
    await expect(tiles).toHaveCount(PAGES);
  }
}

for (const lang of ['en', 'hi', 'kn'] as const) {
  test(`every patient page fits 320, 390 and desktop widths at regular and largest text (${lang})`, async ({ page }) => {
    test.setTimeout(180_000);
    const demo = await startDemo(page);
    const patient = demo.demoPatients.find((p) => p.language === lang) ?? demo.demoPatients[0]!;
    const headers = { Authorization: `Bearer ${patient.patientToken}` };
    await rememberLang(page, patient.patientToken, lang);
    for (const textSize of ['normal', 'xlarge'] as const) {
      expect((await page.request.patch('/api/p/prefs', { headers, data: { textSize } })).ok()).toBeTruthy();
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto('about:blank');
        await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
        await expect(page.locator('html')).toHaveAttribute('data-size', textSize);
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        await openEveryPage(page, lang, (name) => test.step(`${name}, ${textSize} text at ${width}`, async () => {
          await expectNoOverflow(page);
          if (width === 320) await expectNoAxeViolations(page, true);
        }));
      }
    }
  });
}

test('clinic pages fit 320, 390 and desktop widths', async ({ page }) => {
  test.setTimeout(120_000);
  const demo = await startDemo(page);
  const patient = `/clinic/patients/${demo.demoPatients[0]!.id}`;
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of ['/clinic', '/clinic/patients', patient, `${patient}/plan`, `${patient}/report`, `${patient}/call`, '/clinic/appointments', '/clinic/reminders', '/clinic/numbers', '/clinic/switches', '/login', '/signup', '/']) {
      await test.step(`${path} at ${width}`, async () => {
        await page.goto(path);
        await expect(page.locator('main h1, main h2').first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expectNoOverflow(page);
      });
    }
  }
});

test('a server that never answers ends in a message, and trying again works', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  await rememberLang(page, patient.patientToken, 'en');
  await page.clock.install();
  let stuck = true;
  await page.route(/\/api\/p\/home/, (route) => stuck ? undefined : route.continue());
  await page.goto(`/p#t=${patient.patientToken}`);
  await expect(page.getByRole('status').filter({ hasText: ui('en', 'loading') })).toBeVisible();
  await page.clock.fastForward(21_000);
  await expect(page.getByRole('alert')).toBeVisible();
  stuck = false;
  await page.getByRole('button', { name: ui('en', 'retry') }).click();
  await expect(page.locator('.patient-plan-card')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the clinic list recovers from a server that never answers', async ({ page }) => {
  await startDemo(page);
  await page.clock.install();
  let stuck = true;
  await page.route(/\/api\/clinic\/worklist/, (route) => stuck ? undefined : route.continue());
  await page.goto('/clinic');
  await page.waitForRequest(/\/api\/clinic\/worklist/).catch(() => {});
  await page.clock.fastForward(21_000);
  await expect(page.getByRole('button', { name: 'Try again' }).first()).toBeVisible();
  stuck = false;
  await page.getByRole('button', { name: 'Try again' }).first().click();
  await expect(page.getByTestId('work-row').first()).toBeVisible();
});

test('a patient tells the clinic about a task with the keyboard alone', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  await rememberLang(page, patient.patientToken, 'en');
  await page.goto(`/p#t=${patient.patientToken}`);
  await page.locator('.patient-plan-card').waitFor();
  /** Tabs to a control, and expects to see where the focus is on every stop. */
  const tabTo = async (name: string) => {
    const target = page.getByRole('button', { name, exact: true }).first();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      const visible = await page.evaluate(() => {
        const s = getComputedStyle(document.activeElement!);
        return document.activeElement === document.body || (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || s.boxShadow !== 'none';
      });
      expect(visible).toBe(true);
      if (await target.evaluate((el) => el === document.activeElement)) return;
    }
    throw new Error(`Tab never reached "${name}"`);
  };
  await tabTo(ui('en', 'iNeedHelp'));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await tabTo(ui('en', 'help_transport'));
  await page.keyboard.press('Enter');
  const home = async () => (await (await page.request.get('/api/p/home', { headers: { Authorization: `Bearer ${patient.patientToken}` } })).json()).tasks as Array<{ step: string }>;
  await tabTo(ui('en', 'confirmHelpYes'));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await home()).some((task) => task.step === 'help_coming')).toBe(true);
});

test('what a signed-in patient sees is still there after a refresh and a new sign-in', async ({ page, request }) => {
  const password = 'SaathiDemo1!', phone = '+910000000014';
  const post = async (path: string, token: string, data: object) => {
    const r = await request.post(path, { headers: token ? { Authorization: `Bearer ${token}` } : {}, data });
    expect(r.ok(), await r.text()).toBeTruthy();
    return r.json();
  };
  const admin = (await post('/api/accounts/register-clinic', '', { username: 'admin' + randomUUID().slice(0, 8), password })).token;
  const clinicId = (await post('/api/workspace/clinics', admin, { name: 'Fictional clinic', phone, email: '', address: '', hours: '', registrationNumber: '' })).id;
  const staff = (await post(`/api/accounts/admin/clinic/${clinicId}/open`, admin, {})).sessions.coordinator;
  const doctor = await createDoctor(request, admin, clinicId);
  const patientId = (await post('/api/clinic/operations/patients', staff,
    { name: 'Fictional Returning patient', age: 70, language: 'en', livesWith: 'family', textSize: 'normal', about: '', phone, contactPermission: true })).id;
  const { invite } = await post(`/api/clinic/operations/patients/${patientId}/invite`, staff, {});
  const username = 'patient' + randomUUID().slice(0, 8);
  const login = (await post('/api/accounts/register-patient', '', { username, password })).token;
  await post('/api/accounts/patient/clinics/connect', login, { invite });
  await approveRequest(request, doctor.headers, patientId);
  const { today } = await (await request.get('/api/me', { headers: doctor.headers })).json();
  const day = new Date(Date.parse(today) + 2 * 86_400_000).toISOString().slice(0, 10);
  await post('/api/clinic/operations/appointments', staff, { patientId, day, slot: '10:00', purpose: 'consultation' });

  const signIn = async () => {
    await page.goto('/login');
    await page.getByLabel('Username', { exact: true }).fill(username);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/p$/);
  };
  const expectSaved = async () => {
    await expect(page.getByRole('heading', { name: 'Hello, Fictional Returning patient' })).toBeVisible();
    await expect(page.locator('.patient-next')).toContainText('Consultation');
    await expect(page.locator('html')).toHaveAttribute('data-size', 'xlarge');
  };
  await signIn();
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/p/prefs') && r.ok());
  await page.getByRole('button', { name: `A++ ${ui('en', 'textSizeLargest')}` }).click();
  await saved;
  await expectSaved();
  await page.reload();
  await expectSaved();
  await page.evaluate(() => { sessionStorage.clear(); localStorage.clear(); });
  await signIn();
  await expectSaved();
});

test('the home panel copes with a long name, a task without a date and an empty plan', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  const name = 'Venkatasubramanian Lakshminarasimhamurthy-Chandrasekharan';
  let tasks: (all: Array<Record<string, unknown>>) => Array<Record<string, unknown>> =
    (all) => all.filter((x) => x.step === 'to_do').map((x) => ({ ...x, dueOn: null, dueText: '', overdue: false }));
  await page.route('**/api/p/home*', async (route) => {
    const response = await route.fetch();
    const home = await response.json();
    await route.fulfill({ response, json: response.ok() ? { ...home, patient: { ...home.patient, name }, tasks: tasks(home.tasks) } : home });
  });
  await page.setViewportSize({ width: 320, height: 640 });
  await rememberLang(page, patient.patientToken, 'en');
  await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
  await expect(page.getByRole('heading', { level: 1, name: `Hello, ${name}` })).toBeVisible();
  await expect(page.locator('.patient-next-card .patient-next-title')).toBeVisible();
  await expectNoOverflow(page);
  tasks = () => [];
  await page.reload();
  await expect(page.locator('.patient-next-card')).toContainText(ui('en', 'nothingNowSub'));
  await expect(page.locator('.patient-next-answers')).toHaveCount(0);
  await expectNoOverflow(page);
});
