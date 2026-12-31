import { expect, test, type Page } from '@playwright/test';
import { ui } from '../../shared/i18n.ts';
import { TEMPLATES } from '../../shared/templates.ts';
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
  await expect(thread.getByText('Patient says done, not confirmed')).toBeVisible();
  await expect(thread.getByText('Confirmed', { exact: true })).toBeVisible();
  const language = page.getByRole('group', { name: 'Patient’s language' });
  for (const [lang, name] of [['hi', 'हिन्दी'], ['kn', 'ಕನ್ನಡ'], ['en', 'English']] as const) {
    await language.getByRole('button', { name }).click();
    const card = thread.locator(`div[lang="${lang}"]`);
    await expect(card).toContainText(TEMPLATES.hba1c_test.title[lang]);
    await expect(card).toContainText(ui(lang, 'iNeedHelp'));
  }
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
  await expect(page.getByText(ui('kn', 'state_needs_help'))).toBeVisible();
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

test('a visitor who skips ahead still sees one consistent story, and nothing is sent', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/')) sent.push(r.url()); });
  await page.goto('/demo');
  const steps = page.getByRole('navigation', { name: 'Demo steps' });
  await steps.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('Arranged', { exact: true })).toBeVisible();
  await steps.getByRole('button', { name: 'Result' }).click();
  await expect(steps.getByRole('button', { name: 'Result' })).toHaveAttribute('aria-current', 'step');
  await expect(page.getByText('The clinic arranges a vehicle.')).toBeVisible();
  await expect(page.getByText(/The follow-up visit is due on 5 April/)).toBeVisible();
  expect(sent).toEqual([]);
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
