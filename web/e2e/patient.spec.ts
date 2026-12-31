import { expect, test } from '@playwright/test';
import { ui, type UiKey } from '../../shared/i18n.ts';
import { addDays } from '../../server/domain/dates.ts';
import { expectNoAxeViolations, expectNoOverflow, rememberLang, startDemo } from './helpers.ts';

const en = (k: UiKey, v?: Record<string, string>) => ui('en', k, v);
test.use({ viewport: { width: 360, height: 740 } });

async function openPatient(page: import('@playwright/test').Page) {
  const demo = await startDemo(page);
  const p = demo.demoPatients.find((x) => x.language === 'en') ?? demo.demoPatients[0]!;
  await rememberLang(page, p.patientToken, 'en');
  await page.goto(`/p#t=${p.patientToken}`);
  await page.locator('.patient-plan-card').waitFor();
  return { demo, patient: p };
}

test('an emergency sign shows 112 first, and the clinic gets an urgent item', async ({ page }) => {
  const { patient } = await openPatient(page);
  await page.getByRole('button', { name: en('askSaathi') }).click();
  await page.locator('#ask-text').fill('I have severe chest pain and cannot breathe');
  await page.getByRole('button', { name: en('askSend'), exact: true }).click();
  const panel = page.getByRole('alertdialog');
  await expect(panel).toBeVisible();
  const calls = panel.getByRole('link');
  await expect(calls.nth(0)).toHaveAttribute('href', 'tel:112');
  await expect(calls.nth(1)).toHaveAttribute('href', 'tel:108');
  await page.goto('/clinic');
  await expect(page.getByTestId('work-row').first()).toContainText(patient.name);
  await expect(page.getByRole('heading', { name: /Urgent \(1\)/ })).toBeVisible();
});

test('a medicine question goes to the clinic and is not answered', async ({ page }) => {
  await openPatient(page);
  await page.getByRole('button', { name: en('askSaathi') }).click();
  await page.locator('#ask-text').fill('Can I stop my sugar tablet?');
  await page.getByRole('button', { name: en('askSend'), exact: true }).click();
  await expect(page.getByText(en('askHandoff'))).toBeVisible();
});

test('without internet nothing typed is lost, and retry works', async ({ page, context }) => {
  await openPatient(page);
  await page.getByRole('button', { name: en('askSaathi') }).click();
  await page.locator('#ask-text').fill('When is my test?');
  await context.setOffline(true);
  await page.getByRole('button', { name: en('askSend'), exact: true }).click();
  await expect(page.getByText(en('offline'))).toBeVisible();
  await expect(page.locator('#ask-text')).toHaveValue('When is my test?');
  await context.setOffline(false);
  await page.getByRole('button', { name: en('retry') }).click();
  await expect(page.getByText(en('offline'))).toHaveCount(0);
});

test('health education shows the source, follows up, and starts a fresh chat on mobile', async ({ page }) => {
  await openPatient(page);
  await page.getByRole('button', { name: en('askSaathi') }).click();
  await page.getByRole('button', { name: 'More questions' }).click();
  await page.getByRole('button', { name: 'What is HbA1c?' }).click();
  await expect(page.getByRole('link', { name: 'Diabetes UK – HbA1c' })).toHaveAttribute('href', 'https://www.diabetes.org.uk/about-diabetes/looking-after-diabetes/hba1c');
  await expect(page.getByText(en('askHandoff'))).toHaveCount(0);
  const detailQuestion = 'How is HbA1c different from a finger-prick test?';
  await page.getByRole('button', { name: detailQuestion }).click();
  await expect(page.getByText(`“${detailQuestion}”`)).toBeVisible();
  await expect(page.getByText(/haemoglobin in red blood cells/)).toBeVisible();
  await page.locator('#ask-text').fill('Tell me more');
  await page.getByRole('button', { name: en('askSend'), exact: true }).click();
  await expect(page.getByText('Open the source for more on this topic, or ask a different question.')).toBeVisible();
  await page.getByText('Earlier in this chat').click();
  await expect(page.getByText('“What is HbA1c?”')).toBeVisible();
  await expectNoOverflow(page);
  await expectNoAxeViolations(page, true);
  await page.getByRole('button', { name: en('back'), exact: true }).click();
  await page.getByRole('button', { name: en('askSaathi') }).click();
  await expect(page.getByText(`“${detailQuestion}”`)).toBeVisible();
  await page.getByRole('button', { name: 'Start a new chat' }).click();
  await expect(page.getByText('Earlier in this chat')).toHaveCount(0);
  await expect(page.locator('#ask-text')).toBeFocused();
});

test('a booked appointment answer opens the authorized appointment page', async ({ page }) => {
  const { demo, patient } = await openPatient(page);
  const home = await page.request.get('/api/p/home', { headers: { Authorization: `Bearer ${patient.patientToken}` } });
  const day = addDays((await home.json()).today, 2);
  const appointment = await page.request.post('/api/clinic/operations/appointments', {
    headers: { Authorization: `Bearer ${demo.sessions.doctor}` },
    data: { patientId: patient.id, day, slot: '16:00', purpose: 'consultation' },
  });
  expect(appointment.ok(), await appointment.text()).toBeTruthy();
  await page.getByRole('button', { name: en('askSaathi') }).click();
  await page.getByRole('button', { name: 'When is my next appointment?', exact: true }).click();
  await page.getByRole('button', { name: /^Booked appointment · / }).click();
  await expect(page.getByRole('heading', { name: 'My appointments', exact: true })).toBeVisible();
  await expect(page.getByText('Consultation · Booked')).toBeVisible();
});

test('a missing voice shows large text instead of failing', async ({ page }) => {
  await page.addInitScript(() => { window.speechSynthesis.getVoices = () => []; });
  await openPatient(page);
  await page.getByRole('button', { name: en('listen'), exact: true }).click();
  await expect(page.getByText(en('noVoice'))).toBeVisible();
});

test('speech is asked about first and read back before it is sent', async ({ page }) => {
  await page.addInitScript(() => {
    class Fake {
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() { setTimeout(() => { this.onresult?.({ results: [[{ transcript: 'what do I have to do' }]] }); this.onend?.(); }, 50); }
      stop() {}
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: Fake, webkitSpeechRecognition: Fake });
  });
  await openPatient(page);
  await page.getByRole('button', { name: en('askSaathi') }).click();
  let asked = 0;
  page.on('request', (r) => { if (r.url().endsWith('/api/p/ask')) asked++; });
  await page.getByRole('button', { name: en('askTapMic') }).click();
  await expect(page.getByText(en('voiceNoticeBody'))).toBeVisible();
  await page.getByRole('button', { name: en('voiceNoticeYes') }).click();
  await expect(page.getByText('“what do I have to do”')).toBeVisible();
  expect(asked).toBe(0);
  await page.getByRole('button', { name: en('askHeardRight') }).click();
  await expect(page.getByText(en('askFromPlan'))).toBeVisible();

  await page.getByRole('button', { name: en('askTapMic') }).click();
  await page.getByRole('button', { name: 'Edit what I said' }).click();
  await expect(page.locator('#ask-text')).toBeFocused();
  await expect(page.locator('#ask-text')).toHaveValue('what do I have to do');
  expect(asked).toBe(1);
});

test('sharing with family takes one form, stopping takes two taps and kills the link', async ({ page, context }) => {
  await openPatient(page);
  await page.getByRole('button', { name: en('familyTitle') }).click();
  const stop = page.getByRole('button', { name: en('familyStop') });
  while (await stop.count()) { // seeded sharing, if any
    await stop.first().click();
    await page.getByRole('button', { name: en('familyStopYes') }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await page.getByLabel(en('familyName')).fill('Test Relative');
  await page.getByRole('radio', { name: en('rel_daughter') }).check();
  await page.getByRole('button', { name: en('familyShare') }).click();
  const href = await page.getByRole('link', { name: en('familyOpen') }).getAttribute('href');
  const family = await context.newPage();
  await rememberLang(family, new URL(href!).hash.slice(3), 'en');
  await family.goto(href!);
  // View only until the patient says otherwise.
  await expect(family.getByText(/You can look, but only/)).toBeVisible();
  await expect(family.getByRole('button', { name: en('iNeedHelp') })).toHaveCount(0);
  await page.getByRole('button', { name: 'Let them help' }).click();
  await expect(page.getByText('Changed. It applies right away.')).toBeVisible();
  await family.reload();
  await expect(family.getByText(en('careCanAct'))).toBeVisible();
  await expect(family.getByRole('button', { name: en('iHaveDone') })).toHaveCount(0);
  await stop.click();
  await page.getByRole('button', { name: en('familyStopYes') }).click();
  await expect(page.getByText(en('familyStopped'))).toBeVisible();
  // The page they already had open closes as soon as they touch it.
  await family.getByRole('button', { name: /’s care timeline$/ }).click();
  await expect(family.getByText(en('linkBadTitle'))).toBeVisible();
});

test('the paper card has tick boxes, the clinic phone and a code made on this device', async ({ page }) => {
  const { patient } = await openPatient(page);
  const outside: string[] = [];
  const own = new URL(page.url()).origin;
  page.on('request', (r) => { if (r.url().startsWith('http') && new URL(r.url()).origin !== own) outside.push(r.url()); });
  await page.goto('about:blank');
  await page.goto(`/p/print#t=${patient.patientToken}`);
  await expect(page.getByRole('img', { name: en('printScan') })).toBeVisible();
  await expect(page.getByText(en('printPhone'))).toBeVisible();
  await expect(page.locator('main li')).not.toHaveCount(0);
  expect(outside).toEqual([]);
});

test('the emergency line is on every patient screen, also with questions switched off', async ({ page }) => {
  const { demo, patient } = await openPatient(page);
  const line = page.locator('nav a[href="tel:112"]');
  const staff = { Authorization: `Bearer ${demo.sessions.doctor}` };
  await page.request.patch('/api/clinic/features', { data: { patient_qa: false }, headers: staff });
  await page.reload();
  await page.locator('.patient-plan-card').waitFor();
  await expect(page.getByRole('button', { name: en('askSaathi') })).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(line).toBeInViewport();
  await page.request.patch('/api/clinic/features', { data: { patient_qa: true }, headers: staff });
  await page.reload();
  await page.getByRole('button', { name: en('askSaathi') }).click();
  await expect(line).toBeInViewport();
  await expect(page.getByText(en('trialNote'))).toBeVisible();
  await page.goto('about:blank');
  await page.goto(`/p/print#t=${patient.patientToken}`);
  await expect(line).toBeInViewport();
  await page.goto('about:blank');
  await page.goto('/p#t=not-a-real-link');
  await expect(page.getByText(en('linkBadTitle'))).toBeVisible();
  await expect(line).toBeInViewport();
});

test('words about self-harm open a calm panel with 14416 and 112', async ({ page }) => {
  await openPatient(page);
  await page.getByRole('button', { name: en('askSaathi') }).click();
  await page.locator('#ask-text').fill('I do not want to live anymore');
  await page.getByRole('button', { name: en('askSend'), exact: true }).click();
  const panel = page.getByRole('dialog', { name: en('careTitle') });
  await expect(panel).toBeVisible();
  await expect(panel.locator('a[href="tel:14416"]')).toBeVisible();
  await expect(panel.locator('a[href="tel:112"]')).toBeVisible();
  await expectNoAxeViolations(page, true);
});

test('in the help sheet the way back is always on screen', async ({ page }) => {
  await openPatient(page);
  for (const [w, h] of [[390, 844], [360, 640]] as const) {
    for (const size of ['textSizeNormal', 'textSizeLargest'] as const) {
      await page.setViewportSize({ width: w, height: h });
      await page.getByRole('button', { name: en(size) }).click();
      await page.getByRole('button', { name: en('iNeedHelp') }).click();
      const dialog = page.getByRole('dialog');
      const back = dialog.getByRole('button', { name: en('goBack') });
      await expect(back).toBeInViewport({ ratio: 1 });
      await dialog.getByRole('button', { name: en('help_other') }).scrollIntoViewIfNeeded();
      await expect(dialog.getByRole('button', { name: en('help_other') })).toBeInViewport({ ratio: 1 });
      await expect(back).toBeInViewport({ ratio: 1 });
      await expectNoOverflow(page);
      await back.click();
    }
  }
});

test('a saved answer says who acts next, and the home shows what the clinic has', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  await rememberLang(page, patient.patientToken, 'en');
  await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
  const panel = page.locator('.patient-next-card');
  await panel.getByRole('button', { name: en('iHaveDone') }).click();
  await page.getByRole('button', { name: en('doneHere') }).click();
  await expect(page.getByRole('status').filter({ hasText: en('sentDone') })).toContainText(en('state_done_reported'));
  await page.getByRole('button', { name: en('back'), exact: true }).click();
  await expect(panel.getByRole('heading', { name: en('nothingNow') })).toBeVisible();
  await expect(panel.locator('.patient-waiting').filter({ hasText: en('state_done_reported') })).toHaveCount(1);
  await expectNoOverflow(page);
  await expectNoAxeViolations(page, true);
});
