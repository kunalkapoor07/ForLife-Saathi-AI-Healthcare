import { expect, test, type Page } from '@playwright/test';
import { ui } from '../../shared/i18n.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import { DEMO } from '../src/patient/demoWords.ts';
import { expectNoAxeViolations, expectNoOverflow } from './helpers.ts';

const status = (page: Page) => page.getByRole('status');
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const check = async (page: Page) => { await expectNoOverflow(page); await expectNoAxeViolations(page); };

test('the homepage names the problem and follows one task, in one header row on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Clinic demo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Patient demo' })).toBeVisible();
  await expect(page.getByText(/often goes unfinished, and the clinic cannot tell which/)).toBeVisible();
  for (const name of ['Sign in', 'Create account']) await expect(page.getByRole('link', { name, exact: true })).toHaveCount(1);
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 812 });
    const boxes = await page.locator('header a:visible').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ middle: Math.round(r.top + r.height / 2), h: r.height, w: r.width })));
    expect(new Set(boxes.map((b) => b.middle)).size, 'one row').toBe(1);
    expect(boxes.filter((b) => b.h < 44 || b.w < 44)).toEqual([]);
    await check(page);
  }

  const thread = page.locator('.sm-thread');
  await expect(thread.getByText('Repeat HbA1c after 3 months.')).toBeVisible();
  const language = page.getByRole('group', { name: 'Patient’s language' });
  for (const [lang, name] of [['hi', 'हिन्दी'], ['kn', 'ಕನ್ನಡ'], ['en', 'English']] as const) {
    await language.getByRole('button', { name }).click();
    const card = thread.locator(`div[lang="${lang}"]`);
    await expect(card).toContainText(TEMPLATES.hba1c_test.title[lang]);
    await expect(card).toContainText(ui(lang, 'iNeedHelp'));
  }

  // The visitor answers: help first, then done, then the clinic confirms. Nothing is confirmed before that.
  await expect(thread.getByText('No request yet')).toBeVisible();
  await expect(thread.getByText('Confirmed', { exact: true })).toHaveCount(0);
  await thread.getByRole('button', { name: ui('en', 'iNeedHelp') }).click();
  await expect(thread.getByRole('heading', { name: 'Someone helps' })).toBeFocused();
  await thread.getByRole('button', { name: 'Arrange travel' }).click();
  await expect(thread.getByText(ui('en', 'travel_clinic'))).toBeVisible();
  await check(page);
  await thread.getByRole('button', { name: ui('en', 'iHaveDone') }).click();
  await expect(thread.getByText('Patient says done, not confirmed')).toBeVisible();
  await expect(thread.getByText('Confirmed', { exact: true })).toHaveCount(0);
  await thread.getByRole('button', { name: 'Report is read, confirm' }).click();
  await expect(thread.getByText('Confirmed', { exact: true })).toBeVisible();
  await check(page);
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(thread.getByText('No request yet')).toBeVisible();
});

test('the homepage lets a visitor try language, text size, voice and family sharing', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => { window.speechSynthesis.getVoices = () => []; });
  await page.goto('/');
  const reach = page.locator('.sm-reach');
  const phone = reach.locator('.sm-phone');
  await phone.getByRole('button', { name: 'ಕನ್ನಡ' }).click();
  await phone.getByRole('button', { name: ui('kn', 'textSizeLargest') }).click();
  await expect(phone.getByRole('heading', { name: TEMPLATES.hba1c_test.title.kn })).toBeVisible();
  await check(page);
  // With no Kannada voice on the phone, the page says so instead of staying silent.
  await phone.getByRole('button', { name: ui('kn', 'listen') }).click();
  await expect(phone.getByRole('status')).toHaveText(ui('kn', 'noVoice'));
  await expect(reach.getByText(ui('kn', 'careViewOnly', { name: 'Farida Khan' }))).toBeVisible();
  await reach.getByRole('checkbox').check();
  await expect(reach.getByText(ui('kn', 'careCanAct'))).toBeVisible();
});

test('mobile visitor can play the whole loop, go back and restart', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.getByRole('link', { name: 'Or take the 90-second tour' }).click();
  const next = page.getByRole('button', { name: 'Next step' });

  // Doctor: the medicine line stays out, with the reason. Each task is kept or removed.
  await expect(page.getByText('Medicine or dose. Stays on your prescription only.')).toBeVisible();
  const eye = page.getByRole('group', { name: 'Eye check' });
  await eye.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('button', { name: /^Approve/ })).toBeDisabled();
  await eye.getByRole('button', { name: 'Include' }).click();
  await page.getByRole('group', { name: 'Follow-up visit with your doctor' }).getByRole('button', { name: 'Remove' }).click();
  await check(page);
  await page.getByRole('button', { name: 'Approve 1 task, remove 1' }).click();
  await expect(status(page)).toHaveText('Approved. Farida can now see 1 task.');
  await expect(next).toBeFocused();
  await next.click();

  // Patient: three languages, three text sizes, and a reason for the help.
  await expect(heading(page, 'Farida needs help')).toBeFocused();
  await expect(page.getByText('The doctor approved 1 task. Only now can Farida see it.')).toBeVisible();
  for (const [lang, name] of [['hi', 'हिन्दी'], ['kn', 'ಕನ್ನಡ']] as const) {
    await page.getByRole('button', { name }).click();
    await expect(page.getByRole('heading', { name: TEMPLATES.eye_check.title[lang], exact: true })).toBeVisible();
    await page.getByRole('button', { name: ui(lang, 'textSizeLargest') }).click();
    await check(page);
  }
  await page.getByRole('button', { name: ui('kn', 'q_prepare') }).click();
  await expect(page.getByText(ui('kn', 'askFromPlan'))).toBeVisible();
  await expect(page.locator('.sm-reply')).toContainText(TEMPLATES.eye_check.prepare[0]!.kn);
  await page.getByRole('button', { name: ui('kn', 'iNeedHelp') }).click();
  await expect(page.getByRole('heading', { name: ui('kn', 'helpTitle') })).toBeFocused();
  await check(page);
  await page.getByRole('button', { name: ui('kn', 'help_cost') }).click();
  await expect(status(page)).toContainText('Worried about cost');
  await page.getByRole('button', { name: ui('kn', 'help_transport') }).click();
  await expect(page.getByText(DEMO.kn.state_needs_help)).toBeVisible();
  await expect(status(page)).toHaveText('The clinic has been told that Farida cannot travel there.');
  await next.click();

  // Coordinator: the reason is on the list, and what is arranged reaches the patient in the chosen language.
  await expect(heading(page, 'Arrange the travel')).toBeFocused();
  await expect(status(page)).toHaveText('');
  await expect(page.getByText('Needs help to travel.')).toBeVisible();
  await page.getByRole('button', { name: 'Arrange travel' }).click();
  await expect(page.getByLabel('How will they get there?')).toBeFocused();
  await page.getByLabel('How will they get there?').selectOption('family');
  await check(page);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(status(page)).toHaveText('Travel arranged for 2 February. The patient can see it.');
  await expect(page.getByText(ui('kn', 'travel_family'))).toBeVisible();
  await next.click();

  // Done is a report. The clinic confirms.
  await expect(heading(page, 'Done is not yet confirmed')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Confirm it was done' })).toHaveCount(0);
  await page.getByRole('button', { name: ui('kn', 'iHaveDone') }).click();
  await expect(page.getByText('Patient says done, not confirmed')).toBeVisible();
  await expect(page.getByText(ui('kn', 'state_done_reported'))).toBeVisible();
  await expect(status(page)).toHaveText('Farida says it is done. The clinic still sees “not confirmed”.');
  await expect(page.getByRole('button', { name: 'Confirm it was done' })).toBeFocused();
  await check(page);
  await page.getByRole('button', { name: 'Confirm it was done' }).click();
  await expect(status(page)).toHaveText('Confirmed. The clinic knows the outcome.');
  await expect(page.getByText(ui('kn', 'state_confirmed'))).toBeVisible();
  await next.click();

  await expect(heading(page, 'The clinic knows what happened')).toBeFocused();
  await expect(page.getByText('1 of 1', { exact: true })).toBeVisible();
  await expect(page.getByText('A family member takes them.')).toBeVisible();
  await expect(next).toHaveCount(0);
  await check(page);

  // Going back shows what was done, and a restart clears it.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(heading(page, 'Done is not yet confirmed')).toBeFocused();
  await expect(page.getByText('Checked by the clinic on 2 February.')).toBeVisible();
  await page.getByRole('navigation', { name: 'Demo steps' }).getByRole('button', { name: 'Result' }).click();
  await page.getByRole('button', { name: 'Restart tour' }).click();
  await expect(heading(page, 'Check the draft, then approve')).toBeFocused();
  await expect(page.getByRole('button', { name: 'Approve 2 tasks' })).toBeEnabled();
  await page.getByRole('button', { name: 'Approve 2 tasks' }).click();
  await next.click();
  await expect(page.getByRole('button', { name: 'I need help' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Normal text' })).toHaveAttribute('aria-pressed', 'true');
});

test('looking ahead is a preview: nothing is counted before it really happened, and nothing is sent', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/')) sent.push(r.url()); });
  await page.goto('/demo');
  const steps = page.getByRole('navigation', { name: 'Demo steps' });
  const states = async (...expected: string[]) => {
    for (const [i, state] of expected.entries()) await expect(steps.getByRole('button').nth(i)).toContainText(state);
  };
  await states('In progress', 'Not started', 'Not started', 'Not started', 'Not started');

  // Opening the patient does not approve anything for the doctor.
  await steps.getByRole('button', { name: 'Patient' }).click();
  await states('Previewed', 'Previewed', 'Not started', 'Not started', 'Not started');
  await expect(page.getByText('The doctor has not approved the tasks yet.')).toBeVisible();
  // It can be tried, but it does not count.
  await page.getByRole('button', { name: 'I need help' }).click();
  await page.getByRole('button', { name: 'I cannot travel there' }).click();
  await expect(status(page)).toHaveText(/^Preview only, not counted\./);
  await states('Previewed', 'Previewed');
  await check(page);

  await steps.getByRole('button', { name: 'Confirmation' }).click();
  await expect(page.getByText('Arranged', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'I have done this' }).click();
  await page.getByRole('button', { name: 'Confirm it was done' }).click();
  await states('Previewed', 'Previewed', 'Not started', 'Previewed', 'Not started');

  // The result says what really happened: nothing yet.
  await steps.getByRole('button', { name: 'Result' }).click();
  await expect(steps.getByRole('button', { name: 'Result' })).toHaveAttribute('aria-current', 'step');
  await expect(heading(page, 'The clinic does not know yet')).toBeFocused();
  await expect(page.getByText('Doctor has not approved the eye check.')).toBeVisible();
  await expect(page.getByText('Only previewed').first()).toBeVisible();
  await expect(page.getByText('1 of 1', { exact: true })).toHaveCount(0);
  await expect(page.getByText('0 of 5 completed')).toBeVisible();
  await check(page);

  // The way back leads to the stage that waits, and only the real action completes it.
  await page.getByRole('button', { name: 'Go to Doctor' }).click();
  await states('In progress');
  await page.getByRole('button', { name: 'Approve 2 tasks' }).click();
  await states('Completed', 'Previewed', 'Not started', 'Previewed', 'Previewed');
  await steps.getByRole('button', { name: 'Result' }).click();
  await expect(page.getByText('0 of 1', { exact: true })).toBeVisible();
  await expect(page.getByText(/The follow-up visit is due on 5 April/)).toBeVisible();
  // The help that was only tried in the preview is not there: the patient still has to answer.
  await page.getByRole('button', { name: 'Go to Patient' }).click();
  await states('Completed', 'In progress');
  await expect(page.getByRole('button', { name: 'I need help' })).toBeVisible();
  expect(sent).toEqual([]);
});

test('every step opens at its own start, with the button it asks for on the first screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const size of [{ width: 390, height: 844 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(size);
    await page.goto('/demo');
    const button = (name: string | RegExp) => page.getByRole('button', { name });
    const seen = async (title: string, name: string | RegExp) => {
      await expect(heading(page, title)).toBeFocused();
      await expect(page.locator('.sm-tour-steps')).toBeInViewport({ ratio: 1 });
      await expect(button(name)).toBeInViewport({ ratio: 1 });
      expect(Math.abs((await page.locator('.sm-tour').boundingBox())!.y)).toBeLessThan(12);
    };
    if (size.width > 1000) await expect(button('Approve 2 tasks')).toBeInViewport({ ratio: 1 });
    // A preview, with its notice above the step.
    await button('Preview: Patient').click();
    await seen('Farida needs help', 'I need help');
    await button('Restart tour').click();
    await seen('Check the draft, then approve', 'Approve 2 tasks');
    await button('Approve 2 tasks').click();
    await button('Next step').click();
    await seen('Farida needs help', 'I need help');
    await button('I need help').click();
    await expect(button('I cannot travel there')).toBeInViewport({ ratio: 1 });
    await button('I cannot travel there').click();
    await button('Next step').click();
    await seen('Arrange the travel', 'Arrange travel');
    await button('Arrange travel').click();
    await expect(button('Save')).toBeInViewport({ ratio: 1 });
    await button('Save').click();
    await button('Next step').click();
    await seen('Done is not yet confirmed', 'I have done this');
    await button('I have done this').click();
    await expect(button('Confirm it was done')).toBeInViewport({ ratio: 1 });
  }
});

test('an English homepage and sign-in page do not download the full Hindi and Kannada fonts', async ({ page }) => {
  const fonts: string[] = [];
  page.on('request', (r) => { if (r.resourceType() === 'font') fonts.push(r.url()); });
  for (const path of ['/', '/login']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }
  expect(fonts.some((f) => f.includes('name-hi')) && fonts.some((f) => f.includes('name-kn'))).toBe(true);
  expect(fonts.filter((f) => f.includes('noto-sans'))).toEqual([]);
  // The small fonts draw the two names exactly as the full ones do.
  await page.goto('/login');
  for (const name of ['हिन्दी', 'ಕನ್ನಡ']) {
    const button = page.getByRole('button', { name });
    const width = () => button.evaluate((b) => { const r = document.createRange(); r.selectNodeContents(b); return r.getBoundingClientRect().width; });
    const small = await width();
    await button.evaluate(async (b) => { b.style.fontFamily = 'Saathi'; await document.fonts.load('580 16px Saathi', b.textContent!); });
    expect(await width()).toBeCloseTo(small, 1);
  }
  // Choosing a language brings its font.
  await page.goto('/');
  await page.getByRole('group', { name: 'Patient’s language' }).getByRole('button', { name: 'हिन्दी' }).click();
  await expect.poll(() => fonts.some((f) => f.includes('noto-sans-devanagari'))).toBe(true);
});

test('both demo buttons are full width on a phone, and the public pages fit every window', async ({ page }) => {
  await page.goto('/');
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const boxes = await page.locator('.sm-launchers button').evaluateAll((all) => all.map((b) => b.getBoundingClientRect()).map((r) => [r.left, r.width]));
    expect(boxes[0]).toEqual(boxes[1]);
    expect(boxes[0]![1]).toBe(width - 32);
  }
  for (const path of ['/', '/demo', '/about']) {
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
    for (const [width, height] of [[320, 640], [390, 844], [683, 384], [768, 1024], [844, 390], [911, 512], [1093, 614], [1366, 768], [1920, 1000], [2560, 1270]] as const) {
      await page.setViewportSize({ width, height });
      await expectNoOverflow(page);
    }
  }
});

test('clinic and patient demo buttons launch the seeded sandbox', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Clinic demo' }).click();
  await expect(page).toHaveURL(/\/clinic$/);
  await page.goto('/');
  await page.getByRole('button', { name: 'Patient demo' }).click();
  await expect(page).toHaveURL(/\/p\?showcase=1/);
  await expect(page.getByRole('heading', { name: /^Hello,/ })).toBeVisible();
});

test('the three doors open the sandbox in that role and language', async ({ page }) => {
  const role = () => page.evaluate(() => (JSON.parse(localStorage.getItem('saathi.demo')!) as { role: string }).role);
  await page.goto('/demo');
  await page.getByRole('button', { name: 'Open as coordinator' }).click();
  await expect(page).toHaveURL(/\/clinic$/);
  expect(await role()).toBe('coordinator');
  await expect(page.getByRole('button', { name: 'Coordinator', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/demo');
  await page.getByRole('button', { name: 'Open as doctor' }).click();
  await expect(page).toHaveURL(/\/clinic$/);
  expect(await role()).toBe('doctor');
  await page.goto('/demo');
  await page.getByRole('navigation', { name: 'Demo steps' }).getByRole('button', { name: 'Patient' }).click();
  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await page.getByRole('button', { name: 'Open as patient' }).click();
  await expect(page).toHaveURL(/\/p\?showcase=1/);
  await expect(page.getByRole('heading', { name: /Kamala Devi/ })).toBeVisible();
});
