import { expect, test } from '@playwright/test';
import { addDays } from '../src/lib/dates.ts';
import { expectNoAxeViolations, expectNoOverflow, startDemo } from './helpers.ts';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

test('each number of the summary filters, shows that it is on, and resets', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 });
  await startDemo(page);
  await page.goto('/clinic');
  const summary = page.getByRole('group', { name: 'Today in numbers' });
  const status = page.getByText(/^\d+ of \d+ follow-ups$/);
  const all = await status.innerText();
  const overdue = summary.getByRole('button', { name: 'overdue' });
  await overdue.click();
  await expect(overdue).toHaveAttribute('aria-pressed', 'true');
  await expect(status).not.toHaveText(all);
  // Only one number is on at a time.
  const help = summary.getByRole('button', { name: 'need help' });
  await help.click();
  await expect(overdue).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(help).toHaveAttribute('aria-pressed', 'false');
  await expect(status).toHaveText(all);

  await summary.getByRole('link', { name: /visits? today/ }).click();
  await expect(page.getByRole('heading', { name: 'Appointments', level: 1 })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Show' })).toHaveValue('today');
});

test('the follow-ups line up in columns, stack on small screens and can be sorted', async ({ page }) => {
  await startDemo(page);
  await page.goto('/clinic');
  const lefts = (part: string) => page.locator(part).evaluateAll((all) => [...new Set(all.map((el) => Math.round(el.getBoundingClientRect().left)))]);
  for (const width of [1366, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator('.clinic-queue-columns')).toBeVisible();
    for (const part of ['.clinic-work-due', '.clinic-work-reason', '.clinic-work-owner', '.clinic-work-actions']) expect(await lefts(part), part).toHaveLength(1);
  }
  for (const width of [320, 390, 768, 820, 1024, 1280, 1536, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoOverflow(page);
  }
  await expect(page.locator('.clinic-work-owner').first()).toContainText(/list$/);

  await page.setViewportSize({ width: 1366, height: 900 });
  await page.getByRole('combobox', { name: 'Sort' }).selectOption('name');
  const names = await page.getByTestId('work-row').locator('.clinic-work-person a').allInnerTexts();
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  await expectNoAxeViolations(page);
});

test('the menu can be made smaller, keeps its words and stays that way on this device', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await startDemo(page);
  await page.goto('/clinic');
  const side = page.locator('.clinic-sidebar-inner');
  const wide = (await side.boundingBox())!.width;
  // The name of the clinic is not cut off here.
  expect(await page.locator('.clinic-identity strong').evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  await page.getByRole('button', { name: 'Make the menu smaller' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Show the full menu' })).toBeFocused();
  expect((await side.boundingBox())!.width).toBeLessThan(wide / 2);
  await expect(page.getByRole('navigation', { name: 'Clinic' }).getByText('Weekly review')).toBeVisible();
  await expectNoOverflow(page);
  await expectNoAxeViolations(page);
  await page.reload();
  await page.getByRole('button', { name: 'Show the full menu' }).click();
  await expect(page.getByRole('button', { name: '+1 day' })).toBeVisible();
});

test('a double click books once, and leaving a changed form asks first', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 });
  const demo = await startDemo(page);
  const patient = demo.demoPatients[0]!;
  const { today } = await (await page.request.get('/api/me', { headers: auth(demo.sessions.doctor) })).json();
  let sent = 0;
  await page.route('**/api/clinic/operations/appointments', async (route) => {
    if (route.request().method() === 'POST') { sent++; await new Promise((resolve) => setTimeout(resolve, 400)); }
    await route.continue();
  });
  await page.goto('/clinic/appointments');
  await page.getByRole('button', { name: 'Next week' }).click();
  // The day stops the Tab key once, and the arrow keys go on from there.
  const monday = page.locator('.clinic-visit-day').first();
  await monday.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.clinic-visit-day').nth(1)).toBeFocused();
  await expect(page.locator('.clinic-visit-day[tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await page.getByRole('group', { name: 'Free times' }).getByRole('button', { name: 'Book at 09:30' }).click();

  const booking = page.getByRole('dialog', { name: 'Book appointment' });
  await expect(booking.getByLabel('Time (IST)')).toHaveValue('09:30');
  await expect.poll(() => booking.getByLabel('Date').inputValue()).toBe(addDays(today, ((8 - new Date(`${today}T00:00:00Z`).getUTCDay()) % 7 || 7) + 1));
  await booking.getByRole('combobox', { name: 'Patient' }).selectOption(patient.id);
  await page.keyboard.press('Escape');
  await expect(booking.getByText('Not saved yet. Close without saving?')).toBeVisible();
  await expectNoAxeViolations(page);
  await booking.getByRole('button', { name: 'Keep editing' }).click();
  await expect(booking.getByRole('combobox', { name: 'Patient' })).toHaveValue(patient.id);
  await booking.getByRole('button', { name: 'Confirm booking' }).dblclick();
  await expect(page.getByText(/^Appointment booked\./)).toBeVisible();
  expect(sent).toBe(1);
  await expect(page.getByRole('button', { name: `Reschedule: ${patient.name}, 09:30` })).toHaveCount(1);
});

test('a new patient that was not saved is still there, and a failed save keeps what was typed', async ({ page }) => {
  await startDemo(page);
  await page.goto('/clinic/patients?add=1');
  await page.getByLabel('Name', { exact: true }).fill('Fictional Person');
  await page.getByRole('button', { name: 'Close registration' }).click();
  await page.getByRole('button', { name: 'Add patient' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Fictional Person');
  await expect(page.getByText('It is not saved yet.')).toBeVisible();
  let sent = 0;
  await page.route('**/api/clinic/operations/patients', async (route) => { sent++; if (sent === 1) await route.abort(); else await route.continue(); });
  await page.getByRole('button', { name: 'Register patient' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'What you typed is still here.' })).toBeVisible();
  await page.getByRole('button', { name: 'Register patient' }).dblclick();
  await expect(page.getByText('Fictional Person is registered.')).toBeVisible();
  expect(sent).toBe(2);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('');
});

test('analytics tells a lost connection from a fault in Saathi, and tries again', async ({ page }) => {
  await startDemo(page);
  let answer: 'offline' | 'fault' | 'real' = 'offline';
  await page.route('**/api/clinic/metrics*', (route) => (answer === 'offline' ? route.abort('internetdisconnected')
    : answer === 'fault' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"internal","message":"x"}}' }) : route.continue()));
  await page.goto('/clinic/numbers');
  const notice = page.getByRole('alert');
  await expect(notice).toContainText('No connection to Saathi');
  await expect(page.getByRole('heading', { name: 'Analytics' })).toBeVisible();
  answer = 'fault';
  await notice.getByRole('button', { name: 'Try again' }).click();
  await expect(notice).toContainText('Your internet works. The problem is in Saathi.');
  await expect(notice).not.toContainText('No connection');
  await expectNoAxeViolations(page);
  answer = 'real';
  await notice.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Do we know what happened?' })).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test('More closes with Escape and when another one opens, and gives the focus back after a dialog', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await startDemo(page);
  await page.goto('/clinic');
  const opened = page.locator('.clinic-more[open]');
  const more = page.locator('.clinic-more > summary');
  await more.nth(0).click();
  await more.nth(1).click();
  await expect(opened).toHaveCount(1);
  const owner = opened.getByRole('button', { name: /^Name an owner/ });
  await owner.click();
  await page.keyboard.press('Escape');
  await expect(owner).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(opened).toHaveCount(0);
  await expect(more.nth(1)).toBeFocused();
});

test('when the answer to a new patient is lost, trying again does not add the patient twice', async ({ page }) => {
  const demo = await startDemo(page);
  await page.goto('/clinic/patients?add=1');
  let lost = false;
  await page.route('**/api/clinic/operations/patients', async (route) => { if (lost) return route.continue(); lost = true; await route.fetch(); await route.abort(); });
  await page.getByLabel('Name', { exact: true }).fill('Fictional Twin');
  const save = page.getByRole('button', { name: 'Register patient' });
  await save.click();
  await expect(page.getByText('What you typed is still here.')).toBeVisible();
  await save.click();
  await expect(page.getByText(/^Fictional Twin, 70 years, is already on the list/)).toBeVisible();
  const list: Array<{ name: string }> = await (await page.request.get('/api/clinic/patients', { headers: auth(demo.sessions.doctor) })).json().then((r) => r.patients ?? r);
  expect(list.filter((p) => p.name === 'Fictional Twin')).toHaveLength(1);
});

test('the plan bar does not call untouched tasks decided, and names a task without a date', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await startDemo(page);
  await page.goto('/clinic');
  await page.getByRole('button', { name: 'Check and approve plan' }).click();
  await expect(page.getByText(/^\d+ tasks included as drafted$/)).toBeVisible();
  await page.getByRole('button', { name: /has no date\. Set it$/ }).click();
  await expect(page.getByRole('dialog', { name: 'Change this task' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Remove', exact: true }).first().click();
  await expect(page.getByText(/^\d+ of \d+ decided$/)).toBeVisible();
  await expectNoOverflow(page);
});
