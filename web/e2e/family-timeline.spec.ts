import { expect, test } from '@playwright/test';
import { ui } from '../../shared/i18n.ts';
import type { Lang } from '../../shared/types.ts';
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
    await expect(page.getByRole('heading', { name: 'Visits attended' })).toBeVisible();
    await page.getByText('How this period is counted').click();
    await expect(page.getByText('Both dates are included, midnight to midnight in India.')).toBeVisible();
    await expectNoOverflow(page);
    await expectNoAxeViolations(page);
  }
  await page.getByLabel('From', { exact: true }).fill(addDays(today, -90));
  await page.getByRole('button', { name: 'Apply dates' }).click();
  await expect(page.getByRole('alert')).toHaveText('Choose up to 90 days ending no later than today.');
  await page.getByRole('button', { name: 'Last 7 days' }).click();
  await expect(page.getByRole('button', { name: 'Last 7 days' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('From', { exact: true })).toHaveValue(addDays(today, -6));
  await expect(page.getByText(/in the period before/).first()).toBeVisible();
});
