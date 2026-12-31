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
  // The open menu floats over the row below it, so the other one is further down.
  await more.last().click();
  await expect(opened).toHaveCount(1);
  const owner = opened.getByRole('button', { name: /^Name an owner/ });
  await owner.click();
  await page.keyboard.press('Escape');
  await expect(owner).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(opened).toHaveCount(0);
  await expect(more.last()).toBeFocused();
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

test('a pressed number stays readable under the pointer, More moves nothing, and by due date the dates go up', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await startDemo(page);
  await page.goto('/clinic');
  const overdue = page.getByRole('button', { name: 'overdue, not done' });
  await overdue.click();
  await overdue.hover();
  const colours = await overdue.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
  expect(colours[0]).toBe('rgb(255, 255, 255)');
  expect(colours[1]).toBe(await page.locator('.clinic-count').evaluateAll((all) => { const probe = document.createElement('i'); probe.style.background = 'var(--color-pen)'; document.body.append(probe); const c = getComputedStyle(probe).backgroundColor; probe.remove(); return all.length ? c : ''; }));
  await overdue.click();

  const rows = page.getByTestId('work-row');
  const tops = () => rows.evaluateAll((all) => all.map((el) => el.getBoundingClientRect().top));
  const before = await tops();
  const more = page.locator('.clinic-more').last();
  await more.locator('summary').scrollIntoViewIfNeeded();
  const scrolled = await tops();
  await more.locator('summary').click();
  expect(await tops()).toEqual(scrolled);
  expect(before).toHaveLength(scrolled.length);
  await more.getByRole('button', { name: 'WhatsApp' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByRole('combobox', { name: 'Sort' }).selectOption('due');
  const days = await page.locator('.clinic-queue-group[data-priority=sorted] .clinic-work-row').evaluateAll((all) => all.map((row) => row.querySelector('.clinic-work-due span')?.textContent ?? ''));
  const dated = days.filter((d) => /^\d+ [A-Z]/.test(d)).map((d) => new Date(`${d} 2000 UTC`).getTime());
  expect(dated.length).toBeGreaterThan(2);
  // The seeded dates lie within weeks, so a drop of more than half a year is only the turn of the year.
  for (let i = 1; i < dated.length; i++) expect(dated[i]! >= dated[i - 1]! || dated[i - 1]! - dated[i]! > 180 * 86_400_000).toBe(true);
});

test('leaving the demo asks first, and an ended demo says so', async ({ page }) => {
  await startDemo(page);
  await page.goto('/clinic');
  await page.getByRole('button', { name: 'Leave demo' }).click();
  await page.getByRole('button', { name: 'Stay here' }).click();
  await expect(page.getByTestId('work-row').first()).toBeVisible();
  await page.getByRole('button', { name: 'Make the menu smaller' }).click();
  await expect(page.getByRole('button', { name: 'Leave demo' })).toBeHidden();

  // The server deleted it while this tab was open.
  await page.route('**/api/me', (route) => route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":{"code":"unauthorized","message":"Expired"}}' }));
  await page.goto('/clinic/patients');
  await expect(page.getByRole('heading', { name: 'Your demo has ended' })).toBeVisible();
  await expect(page.getByText('Demo copies are deleted after 24 hours.')).toBeVisible();
  await page.unroute('**/api/me');
  await page.getByRole('button', { name: 'Start a new demo' }).click();
  await expect(page.getByTestId('work-row').first()).toBeVisible();

  // Or it was over before the page opened.
  await page.addInitScript(() => { const d = JSON.parse(localStorage.getItem('saathi.demo')!); localStorage.setItem('saathi.demo', JSON.stringify({ ...d, expiresAt: '2020-01-01T00:00:00Z' })); });
  await page.goto('/clinic/patients');
  await expect(page.getByRole('heading', { name: 'Your demo has ended' })).toBeVisible();
  await expectNoAxeViolations(page);
});

test('a lost answer makes no second draft and no second approval, and a second plan names the stopped link', async ({ page }) => {
  const demo = await startDemo(page);
  const id = demo.demoPatients.find((p) => p.name.startsWith('Farida'))!.id;
  const headers = auth(demo.sessions.doctor);
  const plans = async () => (await (await page.request.get(`/api/clinic/patients/${id}`, { headers })).json()).plans as { status: string }[];
  const before = (await plans()).length;
  let lose = true;
  /** The server does the work, and the answer never arrives. */
  const lost = async (route: import('@playwright/test').Route) => { if (!lose || route.request().method() !== 'POST') return route.fallback(); lose = false; await route.fetch(); await route.abort(); };
  await page.route(`**/api/clinic/patients/${id}/plan/draft`, lost);
  await page.route('**/api/clinic/plans/*/approve', lost);
  await page.goto(`/clinic/patients/${id}/plan`);
  await page.getByLabel('What was said in the consultation').fill('Foot check in 2 weeks.');
  await page.getByRole('button', { name: 'Draft tasks from this note' }).click();
  await expect(page.getByText('Your draft is already saved.')).toBeVisible();
  expect(await plans()).toHaveLength(before + 1);
  await page.getByRole('button', { name: 'Open the draft' }).click();
  await expect(page.getByTestId('suggestion')).toHaveCount(1);

  lose = true;
  const yes = page.getByRole('button', { name: 'Yes, include' });
  if (await yes.count()) await yes.click();
  const approve = page.getByRole('button', { name: /^Approve 1 task/ });
  await approve.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await approve.click();
  await expect(page.getByRole('heading', { name: 'This plan is already approved' })).toBeVisible();

  await page.getByRole('link', { name: /^Open Farida/ }).click();
  await page.getByRole('link', { name: 'New plan' }).click();
  await page.getByLabel('What was said in the consultation').fill('Eye check in 1 month.');
  await page.getByRole('button', { name: 'Draft tasks from this note' }).click();
  await expect(page.getByTestId('suggestion')).toHaveCount(1);
  if (await yes.count()) await yes.click();
  await approve.click();
  await expect(page.getByText(/^An earlier link for Farida .* has stopped\. Send this one\.$/)).toBeVisible();
});

test('when someone else finished the task first, the dialog says so and the list is read again', async ({ page }) => {
  const demo = await startDemo(page);
  await page.goto('/clinic');
  const row = page.getByTestId('work-row').filter({ hasText: 'Joseph' });
  await row.getByRole('button', { name: 'Close the task' }).click();
  const { items } = await (await page.request.get('/api/clinic/worklist', { headers: auth(demo.sessions.doctor) })).json();
  const task = items.find((i: { patientName: string; nextAction: string }) => i.patientName.startsWith('Joseph') && i.nextAction === 'close');
  expect((await page.request.post(`/api/clinic/tasks/${task.taskId}/transition`, { headers: auth(demo.sessions.coordinator), data: { to: 'confirmed' } })).ok()).toBe(true);
  // The button says the same as the question above it.
  await page.getByRole('dialog').getByRole('button', { name: 'Close the task' }).click();
  await expect(page.getByRole('heading', { name: 'Someone has already updated this task' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await expect(row.getByRole('button', { name: 'Close the task' })).toHaveCount(0);
});

test('the workspace admin sees the clinics first and opens a form only when it is needed', async ({ page }) => {
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Create a demo workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Your clinics' })).toBeVisible();
  await expect(page.getByLabel('Clinic name')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add clinic', exact: true }).click();
  await page.getByLabel('Clinic name').fill('Fictional Lakeside Clinic');
  await page.getByRole('dialog').getByRole('button', { name: 'Add clinic' }).click();
  await page.getByRole('button', { name: 'Invite staff to Fictional Lakeside Clinic' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Fictional Helper');
  await page.getByRole('button', { name: 'Make the code' }).click();
  await expect(page.getByLabel('Staff sign-in code')).toHaveValue(/^[\w-]{20,}$/);
  const code = await page.getByLabel('Staff sign-in code').inputValue();
  for (const width of [320, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    await expectNoOverflow(page);
    await expectNoAxeViolations(page);
  }
  await page.getByRole('link', { name: 'Page where they sign in' }).click();
  await page.getByLabel('Staff access code').fill(code);
  await page.getByRole('button', { name: 'Open the clinic' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
});

test('the account pages name themselves in the tab and in the chosen language', async ({ page }) => {
  await page.goto('/signup');
  await expect(page).toHaveTitle(/^Create account/);
  const box = await page.getByLabel(/I authorize/).locator('..').boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await page.goto('/login');
  await expect(page).toHaveTitle(/^Sign in/);
  await page.getByRole('button', { name: 'ಕನ್ನಡ' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'kn');
  await page.getByRole('link', { name: 'ಮುಖಪುಟ' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});
