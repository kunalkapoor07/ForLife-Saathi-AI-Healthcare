import { expect, test } from '@playwright/test';
import { ui } from '../../shared/i18n.ts';
import type { Lang, Metrics } from '../../shared/types.ts';
import { addDays } from '../src/lib/dates.ts';
import { expectNoAxeViolations, expectNoOverflow, rememberLang, startDemo } from './helpers.ts';

const WORDS: Record<Lang, { timeline: (name: string) => string; next: string; visit: string; noVisits: RegExp; viewOnly: string; stopVisits: string; report: string; denied: string }> = {
  en: { timeline: (name) => `${name}’s care timeline`, next: 'Now and coming up', visit: 'Clinic appointment', noVisits: /has not shared appointments/, viewOnly: 'View only', stopVisits: 'Stop sharing appointments and reminders', report: 'Read my latest report', denied: 'You do not have permission to view this information.' },
  hi: { timeline: (name) => `${name} की देखभाल की समयरेखा`, next: 'अभी और आगे', visit: 'क्लिनिक अपॉइंटमेंट', noVisits: /साझा नहीं की हैं/, viewOnly: 'केवल देख सकते हैं', stopVisits: 'अपॉइंटमेंट और रिमाइंडर साझा करना बंद करें', report: 'मेरी रिपोर्ट पढ़िए', denied: 'आपको यह जानकारी देखने की अनुमति नहीं है।' },
  kn: { timeline: (name) => `${name} ಅವರ ಆರೈಕೆ ಸಮಯರೇಖೆ`, next: 'ಈಗ ಮತ್ತು ಮುಂದೆ', visit: 'ಕ್ಲಿನಿಕ್ ಭೇಟಿ', noVisits: /ಹಂಚಿಕೊಂಡಿಲ್ಲ/, viewOnly: 'ನೋಡಬಹುದು ಮಾತ್ರ', stopVisits: 'ಭೇಟಿಗಳು ಮತ್ತು ಜ್ಞಾಪನೆಗಳ ಹಂಚಿಕೆ ನಿಲ್ಲಿಸಿ', report: 'ನನ್ನ ವರದಿಯನ್ನು ಓದಿ', denied: 'ಈ ಮಾಹಿತಿಯನ್ನು ನೋಡಲು ನಿಮಗೆ ಅನುಮತಿ ಇಲ್ಲ.' },
};

for (const lang of ['en', 'hi', 'kn'] as const) {
  test(`family sees visits, asks and stays out of reports, until the patient stops it (${lang})`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const w = WORDS[lang];
    const demo = await startDemo(page);
    const patient = demo.demoPatients.find((p) => p.language === 'en')!;
    const headers = (token: string) => ({ Authorization: `Bearer ${token}` });
    const { today } = await (await page.request.get('/api/me', { headers: headers(demo.sessions.doctor) })).json();
    const slot = { en: '10:00', hi: '11:00', kn: '12:00' }[lang];
    expect((await page.request.post('/api/clinic/operations/appointments', {
      headers: headers(demo.sessions.doctor), data: { patientId: patient.id, day: addDays(today, 1), slot, purpose: 'follow_up' },
    })).status()).toBe(201);
    const shared = await page.request.post('/api/p/consent', {
      headers: headers(patient.patientToken), data: { purpose: 'caregiver_share', granted: true, caregiverName: `Relative ${lang}`, relation: 'son', scheduleAccess: true },
    });
    const { caregiver } = await shared.json();

    const family = await context.newPage();
    await rememberLang(family, caregiver.token, lang);
    await family.goto(caregiver.link);
    for (const width of [320, 390, 1280]) {
      await family.setViewportSize({ width, height: 844 });
      await family.getByRole('button', { name: w.timeline(patient.name), exact: true }).click();
      await expect(family.getByRole('heading', { name: w.next })).toBeVisible();
      const visit = family.getByRole('button', { name: new RegExp(w.visit) }).first();
      await expect(visit).toBeVisible();
      await expectNoOverflow(family);
      await expectNoAxeViolations(family, true);
      await visit.click();
      await expect(family.locator('.patient-appointment').first()).toBeFocused();
      await expectNoOverflow(family);
      await family.getByRole('button', { name: ui(lang, 'back'), exact: true }).click();
    }
    await family.setViewportSize({ width: 320, height: 844 });
    await family.getByRole('button', { name: ui(lang, 'askSaathi') }).click();
    await family.locator('#ask-text').fill(w.report);
    await family.getByRole('button', { name: ui(lang, 'askSend'), exact: true }).click();
    await expect(family.getByText(w.denied)).toBeVisible();
    await expectNoOverflow(family);

    // The patient's side: what each right means, then taking one back.
    await rememberLang(page, patient.patientToken, lang);
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto(`/p#t=${patient.patientToken}`);
    await page.getByRole('button', { name: ui(lang, 'familyTitle') }).click();
    const card = page.locator('section', { has: page.getByRole('heading', { name: new RegExp(`Relative ${lang}`) }) });
    await expect(card.getByText(w.viewOnly, { exact: true })).toBeVisible();
    await expectNoOverflow(page);
    await expectNoAxeViolations(page, true);
    await card.getByRole('button', { name: w.stopVisits }).click();
    await expect(card.getByRole('button', { name: w.stopVisits })).toHaveCount(0);
    await family.getByRole('button', { name: ui(lang, 'back'), exact: true }).click();
    await family.getByRole('button', { name: w.timeline(patient.name), exact: true }).click();
    await expect(family.getByText(w.noVisits)).toBeVisible();
    await expect(family.getByRole('button', { name: new RegExp(w.visit) })).toHaveCount(0);

    // Stopping it closes the page they have open, without a reload.
    await card.getByRole('button', { name: ui(lang, 'familyStop') }).click();
    await page.getByRole('button', { name: ui(lang, 'familyStopYes') }).click();
    await expect(page.getByText(ui(lang, 'familyStopped'))).toBeVisible();
    await expect(family.getByText(ui(lang, 'linkBadTitle'))).toBeVisible({ timeout: 40_000 });
    await expect(family.getByText(w.denied)).toHaveCount(0);
  });
}

test('the numbers page says what each number is out of, and refuses a period over 90 days', async ({ page }) => {
  const demo = await startDemo(page);
  const { today } = await (await page.request.get('/api/me', { headers: { Authorization: `Bearer ${demo.sessions.doctor}` } })).json();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/clinic/numbers');
    await page.getByRole('heading', { name: 'What does the clinic do?' }).click();
    await expect(page.getByRole('heading', { name: 'Visits attended' })).toBeVisible();
    await page.getByText('How these are counted').click();
    await expect(page.getByText('Staff minutes saved', { exact: true })).toBeVisible();
    await expect(page.getByText('Both dates are included, midnight to midnight in India.')).toBeVisible();
    await expectNoOverflow(page);
    await expectNoAxeViolations(page);
  }
  await page.getByRole('button', { name: 'Choose dates' }).click();
  await page.getByLabel('From', { exact: true }).fill(addDays(today, -90));
  await page.getByRole('button', { name: 'Apply dates' }).click();
  await expect(page.getByRole('alert')).toHaveText('Choose up to 90 days ending no later than today.');
  await page.getByRole('button', { name: 'Last 7 days' }).click();
  await expect(page.getByRole('button', { name: 'Last 7 days' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('From', { exact: true })).toHaveValue(addDays(today, -6));
  await expect(page.getByText(/in the period before/).first()).toBeVisible();
});

test('Analytics answers six questions in order, and every chart is also written out', async ({ page }) => {
  await startDemo(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/clinic/numbers');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Do we know what happened?', 'What got in the way?', 'Is it getting better?', 'Are the words working?', 'What does the clinic do?', 'What did Ask Saathi do?',
  ]);
  const section = (name: string) => page.getByRole('region', { name });
  await expect(section('Do we know what happened?').getByRole('listitem')).toHaveText([/^Confirmed: \d+/, /^Not done, reason known: \d+/, /^Clinic does not know yet: \d+/]);
  await expect(section('What got in the way?').getByRole('listitem')).toHaveText([/^Asked for help(None|\d+)$/, /^Said no(None|\d+)$/, /^Cannot be reached(None|\d+)$/, /^Not known yet(None|\d+)$/]);
  await section('Is it getting better?').getByText('Show each day').click();
  await expect(section('Is it getting better?').getByRole('columnheader', { name: 'Tasks due' })).toBeVisible();
  await expect(section('Are the words working?').getByRole('listitem').filter({ hasText: /^(English|Hindi|Kannada)/ })).toHaveCount(3);
  // Read now and then, so these two stay folded until someone opens them.
  await expect(section('What does the clinic do?').getByText('Show actions each day')).toBeHidden();
  await section('What does the clinic do?').getByRole('heading', { name: 'What does the clinic do?' }).click();
  await section('What does the clinic do?').getByText('Show actions each day').click();
  await expect(section('What does the clinic do?').getByRole('row')).toHaveCount(15);
  await page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'Ask Saathi' }).click();
  await expect(section('What did Ask Saathi do?')).toBeInViewport();
  await expect(section('What did Ask Saathi do?').getByText('do not add these together')).toBeVisible();
  await expect(section('What did Ask Saathi do?').getByText('Not measured.')).toBeVisible();
  await expectNoAxeViolations(page);
});

test('Analytics tells nothing due from zero, and shows no percentage below 20', async ({ page }) => {
  const demo = await startDemo(page);
  const headers = { Authorization: `Bearer ${demo.sessions.doctor}` };
  const { today } = await (await page.request.get('/api/me', { headers })).json();
  const ago = (n: number) => addDays(today, -n);
  let outOf = 19;
  await page.route('**/api/clinic/metrics*', async (route) => {
    const res = await route.fetch();
    const m = (await res.json()) as Metrics;
    const some = <T extends { num: number; den: number; rate: number | null }>(r: T): T => ({ ...r, num: 5, den: outOf, rate: 5 / outOf });
    m.window = { from: ago(89), to: today };
    m.operations.completion = [{ date: ago(30), due: outOf, confirmed: 0 }];
    m.operations.appointments.attendance = some(m.operations.appointments.attendance);
    m.operations.reminders.response = some(m.operations.reminders.response);
    m.operations.engagement.engaged = some(m.operations.engagement.engaged);
    m.northStar = some(m.northStar);
    m.knownOutcome = some(m.knownOutcome);
    m.onTime = some(m.onTime);
    m.understood = some(m.understood);
    m.helpResolved = some(m.helpResolved);
    m.byLanguage = [{ language: 'en', num: 5, den: outOf, rate: 5 / outOf }, { language: 'hi', num: 0, den: 0, rate: null }];
    m.questions = { ...m.questions, total: outOf, handedOff: 5, urgent: 1 };
    await route.fulfill({ response: res, json: m });
  });
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/clinic/numbers');
    const weeks = page.getByRole('region', { name: 'Is it getting better?' }).getByRole('listitem');
    await expect(weeks.filter({ hasText: '0 of 19' })).toHaveCount(1); // due, and none confirmed
    await expect(weeks.filter({ hasText: /None due$/ }).first()).toBeVisible();
    await expect(weeks.last()).toContainText('Still running');
    await expect(weeks.last()).toContainText('None due yet');
    await expect(page.getByRole('listitem').filter({ hasText: /^Hindi/ })).toHaveText('HindiNone due yet');
    await expect(page.locator('main')).not.toContainText(/\b0 of 0\b/);
    await expect(page.locator('main')).not.toContainText('%');
    await expectNoOverflow(page);
    await expectNoAxeViolations(page);
  }
  outOf = 20;
  await page.reload();
  await page.getByRole('heading', { name: 'What did Ask Saathi do?' }).click();
  await expect(page.getByText('Known outcome', { exact: true }).locator('..')).toContainText('5 of 20 (25%)');
  await expect(page.getByRole('listitem').filter({ hasText: /^Passed to the clinic/ })).toContainText('5 of 20 (25%)');
});
