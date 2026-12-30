import { expect, test, type Page } from '@playwright/test';
import { TEMPLATES } from '../../shared/templates.ts';
import { expectNoAxeViolations, expectNoOverflow, patientDetail, startDemo } from './helpers.ts';

const ANSWERABLE = ['approved', 'understood', 'arranged'];

test('phone call mode records the patient’s answer without a smartphone', async ({ page, request }) => {
  const demo = await startDemo(page);
  for (const p of demo.demoPatients) {
    const task = (await patientDetail(request, demo, p.id)).tasks.find((t) => ANSWERABLE.includes(t.state));
    if (!task) continue;
    await page.goto(`/clinic/patients/${p.id}/call?task=${task.id}`);
    await expect(page.getByRole('heading', { name: 'Say this' })).toBeVisible();
    await page.getByRole('button', { name: 'Needs help' }).first().click();
    await page.getByRole('button', { name: 'Needs someone to come along' }).click();
    await expect(page.locator('#main').getByText('Saved: needs someone to come along.')).toBeVisible();
    const after = (await patientDetail(request, demo, p.id)).tasks.find((t) => t.id === task.id)!;
    expect(after.state).toBe('needs_help');
    expect(after.helpReason).toBe('alone');
    return;
  }
  throw new Error('the sandbox has no open task');
});

test('with AI off the doctor can still make a plan by hand', async ({ page }) => {
  const demo = await startDemo(page);
  await page.goto('/clinic/switches');
  await page.getByRole('switch', { name: 'Plan drafter' }).click();
  await expect(page.getByRole('switch', { name: 'Plan drafter' })).toHaveAttribute('aria-checked', 'false');
  await page.goto(`/clinic/patients/${demo.demoPatients[0]!.id}/plan`);
  await expect(page.getByText('Plan drafting is switched off.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Draft tasks from this note' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add tasks by hand' }).click();
  await page.getByRole('combobox', { name: /^What/ }).selectOption('eye_check');
  await page.getByRole('button', { name: 'Add task', exact: true }).click();
  await expect(page.getByTestId('suggestion')).toContainText(TEMPLATES.eye_check.title.en);
  await page.getByRole('button', { name: 'Approve 1 task' }).click();
  await expect(page.getByRole('heading', { name: /plan is live/ })).toBeVisible();
  await page.goto('/clinic/switches');
  await page.getByRole('switch', { name: 'Plan drafter' }).click();
  await expect(page.getByRole('switch', { name: 'Plan drafter' })).toHaveAttribute('aria-checked', 'true');
});

test('unclear suggestions block approval until the doctor decides', async ({ page }) => {
  const demo = await startDemo(page);
  await page.goto(`/clinic/patients/${demo.demoPatients[0]!.id}/plan`);
  await page.getByLabel('What was said in the consultation').fill('Eye check within 1 month. Consider ECG if any discomfort.');
  await page.getByRole('button', { name: 'Draft tasks from this note' }).click();
  await expect(page.getByTestId('suggestion').first()).toBeVisible();
  const ecg = page.getByTestId('suggestion').filter({ hasText: TEMPLATES.ecg_test.title.en });
  if (await ecg.count()) {
    await expect(page.getByRole('button', { name: /^Approve/ })).toBeDisabled();
    await ecg.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByRole('button', { name: 'Approve 1 task, remove 1' })).toBeEnabled();
  } else {
    await expect(page.getByText(/Only if something happens/)).toBeVisible();
  }
});

test('a report is hidden until the doctor releases it', async ({ page }) => {
  const demo = await startDemo(page);
  const p = demo.demoPatients.find((x) => x.language === 'en') ?? demo.demoPatients[0]!;
  await page.goto('/clinic/switches');
  const sw = page.getByRole('switch', { name: 'Report explainer' });
  if ((await sw.getAttribute('aria-checked')) === 'false') await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await page.goto(`/clinic/patients/${p.id}/report`);
  await page.getByRole('button', { name: 'Kidney function' }).click();
  await page.getByRole('button', { name: 'Read values and draft' }).click();
  await expect(page.getByRole('row', { name: /Urea/ })).toContainText('Above range');
  const count = async () => {
    const res = await page.request.get('/api/p/home', { headers: { Authorization: `Bearer ${p.patientToken}` } });
    return ((await res.json()) as { reports: unknown[] }).reports.length;
  };
  const before = await count();
  const release = page.getByRole('button', { name: 'Release to patient' });
  await expect(release).toBeDisabled();
  await page.getByLabel('I have checked the values and the words against the report.').check();
  await release.click();
  await expect(page.getByText('Released. The patient can read it now.')).toBeVisible();
  expect(await count()).toBe(before + 1);
});

test('moving the demo clock makes tasks late and fills the numbers', async ({ page }) => {
  await startDemo(page);
  await page.goto('/clinic');
  await page.getByRole('button', { name: '+7 days' }).click();
  await expect(page.getByText(/Demo clock is now/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Late \(/ })).toBeVisible();
  await page.getByRole('link', { name: 'Analytics' }).click();
  await expect(page.getByText('Known outcome', { exact: true })).toBeVisible();
});

const UNCLEAR = 'Repeat HbA1c in 3 months. Eye check in 1 month if possible. Foot check in 2 weeks if possible. Flu vaccine this month.';
const undecidedCards = (page: Page) => page.locator('[data-testid=suggestion][data-ask=true]');

test('Next undecided goes to each open card, and the bar counts what is decided', async ({ page }) => {
  const demo = await startDemo(page);
  await page.goto(`/clinic/patients/${demo.demoPatients[0]!.id}/plan`);
  await page.getByLabel('What was said in the consultation').fill(UNCLEAR);
  await page.getByRole('button', { name: 'Draft tasks from this note' }).click();
  const cards = page.getByTestId('suggestion');
  await expect(cards.first()).toBeVisible();
  const total = await cards.count();
  const open = await undecidedCards(page).count();
  expect(open).toBeGreaterThanOrEqual(2);
  const approve = page.getByRole('button', { name: /^Approve/ });
  await expect(page.getByText(`${total - open} of ${total} decided`)).toBeVisible();
  await expect(approve).toBeDisabled();

  const next = page.getByRole('button', { name: 'Next undecided' });
  await next.click();
  await expect(undecidedCards(page).nth(0)).toBeFocused();
  await expect(undecidedCards(page).nth(0)).toBeInViewport();
  await next.click();
  await expect(undecidedCards(page).nth(1)).toBeFocused();
  for (const width of [320, 390, 820, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expectNoOverflow(page);
    await expectNoAxeViolations(page);
  }
  // The keyboard goes on from the card to its answers.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(undecidedCards(page).nth(1).getByRole('button', { name: 'No, remove' })).toBeFocused();
  for (let left = open; left > 0; left--) {
    await next.click();
    await undecidedCards(page).first().getByRole('button', { name: 'No, remove' }).click();
  }
  await expect(next).toHaveCount(0);
  await expect(page.getByText(`${total} of ${total} decided`)).toBeVisible();
  await expect(approve).toBeEnabled();
});

test('the bar names tasks that are already open, and leads to them', async ({ page, request }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.name === 'Kamala Devi')!;
  const isOpen = (await patientDetail(request, demo, patient.id)).tasks.some((t) => t.templateKey === 'eye_check' && ANSWERABLE.concat('needs_help').includes(t.state));
  expect(isOpen).toBe(true);
  await page.goto(`/clinic/patients/${patient.id}/plan`);
  await page.getByLabel('What was said in the consultation').fill('Foot check within 2 weeks. Eye check within 1 month.');
  await page.getByRole('button', { name: 'Draft tasks from this note' }).click();
  const twin = page.getByTestId('suggestion').filter({ hasText: 'Already open' });
  await expect(twin).toHaveCount(1);
  const jump = page.getByRole('button', { name: '1 is already open for this patient' });
  await jump.click();
  await expect(twin).toBeFocused();
  // It is a hint, not a stop: approval stays as it was. Once removed, the hint goes.
  await expect(page.getByRole('button', { name: 'Approve 2 tasks' })).toBeEnabled();
  await twin.getByRole('button', { name: 'Remove' }).click();
  await expect(jump).toHaveCount(0);
});

test('choices on a draft wait while the doctor looks at another page', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.name === 'Joseph Mathew')!;
  await page.goto(`/clinic/patients/${patient.id}/plan`);
  await page.getByLabel('What was said in the consultation').fill(UNCLEAR);
  await page.getByRole('button', { name: 'Draft tasks from this note' }).click();
  const cards = page.getByTestId('suggestion');
  await expect(cards.first()).toBeVisible();
  const open = await undecidedCards(page).count();
  const planned = cards.filter({ hasText: TEMPLATES.flu_vaccine.title.en });
  await planned.getByRole('button', { name: 'Remove' }).click();
  await undecidedCards(page).first().getByRole('button', { name: 'Yes, include' }).click();
  await expect(undecidedCards(page)).toHaveCount(open - 1);
  const bar = page.getByText(/^\d+ of \d+ decided$/);
  const before = await bar.innerText();

  const back = async () => {
    await page.getByRole('navigation', { name: 'Clinic' }).getByRole('link', { name: 'Patients' }).click();
    await page.getByRole('link', { name: patient.name, exact: true }).click();
    await page.getByRole('link', { name: 'Check and approve' }).first().click();
    await expect(cards.first()).toBeVisible();
  };
  await back();
  await expect(planned.getByRole('button', { name: 'Removed' })).toHaveAttribute('aria-pressed', 'true');
  await expect(undecidedCards(page)).toHaveCount(open - 1);
  await expect(bar).toHaveText(before);
  // In memory only, like the note.
  const planId = new URL(page.url()).searchParams.get('draft')!;
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain(planId);

  // What the doctor chose is not the coordinator's, and the other way round.
  await page.getByRole('button', { name: 'Coordinator', exact: true }).click();
  await expect(cards.first()).toBeVisible();
  await expect(undecidedCards(page)).toHaveCount(open);
  await page.getByRole('button', { name: 'Doctor', exact: true }).click();
  await expect(cards.first()).toBeVisible();
  await expect(undecidedCards(page)).toHaveCount(open - 1);

  // A task that someone changed since is asked about again.
  const task = (await patientDetail(page.request, demo, patient.id)).tasks.find((t) => t.planId === planId && t.templateKey === 'flu_vaccine')!;
  expect((await page.request.patch(`/api/clinic/tasks/${task.id}`, { headers: { Authorization: `Bearer ${demo.sessions.doctor}` }, data: { doctorNote: 'Fictional remark' } })).ok()).toBeTruthy();
  await back();
  await expect(planned.getByRole('button', { name: 'Included' })).toHaveAttribute('aria-pressed', 'true');

  // Approval clears them, so the tab closes without a warning.
  const asks = () => page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; });
  expect(await asks()).toBe(true);
  while (await undecidedCards(page).count()) await undecidedCards(page).first().getByRole('button', { name: 'Yes, include' }).click();
  await page.getByRole('button', { name: /^Approve/ }).click();
  await expect(page.getByRole('heading', { name: /plan is live/ })).toBeVisible();
  expect(await asks()).toBe(false);
});

test('the patient’s history reads as sentences, not as raw data', async ({ page }) => {
  const demo = await startDemo(page);
  await page.goto(`/clinic/patients/${demo.demoPatients.find((p) => p.name === 'Kamala Devi')!.id}`);
  await expect(page.getByRole('heading', { name: /^What happened/ })).toBeVisible();
  const all = page.getByRole('button', { name: /^Show all/ });
  if (await all.count()) await all.click();
  const history = page.locator('section').filter({ has: page.getByRole('heading', { name: /^What happened/ }) }).locator('ol');
  await expect(history).toContainText(/\d+ tasks? approved/);
  await expect(history).toContainText('For sharing with family.');
  await expect(history).not.toContainText(/engine:|purpose:|can act:|removed:|approved:|channel:|outcome:/);
});
