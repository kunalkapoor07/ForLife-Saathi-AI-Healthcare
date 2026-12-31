import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { expectNoAxeViolations, expectNoOverflow, patientDetail, rememberLang, startDemo } from './helpers.ts';

const PHONE = { width: 390, height: 844 };

test('any patient opens from any page, with the keyboard alone', async ({ page }) => {
  const demo = await startDemo(page);
  const [first, second] = demo.demoPatients;
  await page.goto(`/clinic/patients/${first!.id}`);
  await expect(page.getByRole('heading', { level: 1, name: first!.name })).toBeVisible();
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Find a patient' });
  const box = dialog.getByRole('searchbox', { name: 'Name, phone or ID' });
  await expect(box).toBeFocused();
  await expect(dialog.getByRole('listitem')).toHaveCount(8);
  await expectNoAxeViolations(page);
  await box.fill('nobody at all');
  await expect(dialog.getByRole('status')).toContainText('No patient matches');
  // Words in any order, and Enter opens the first one.
  await box.fill(second!.name.toUpperCase().split(' ').reverse().join(' '));
  await expect(dialog.getByRole('status')).toContainText(`Enter opens ${second!.name}`);
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(second!.id));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(second!.name);
});

test('on a phone the daily pages and the menu stay at the bottom, and never cover a page where people write', async ({ page }) => {
  const demo = await startDemo(page);
  await page.setViewportSize(PHONE);
  await page.goto('/clinic');
  await expect(page.getByTestId('work-row').first()).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const bar = page.getByRole('navigation', { name: 'Main pages' });
  await expect(bar.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
  await expect(bar).toBeInViewport({ ratio: 1 });
  // The last line of the page ends above the bar.
  const last = (await page.locator('.clinic-also').boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual((await bar.boundingBox())!.y);
  const menu = bar.getByRole('button', { name: 'Menu', exact: true });
  await menu.click();
  await expect(page.getByRole('link', { name: 'Settings', exact: true })).toBeInViewport();
  await expectNoAxeViolations(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('link', { name: 'Settings', exact: true })).toBeHidden();
  await bar.getByRole('link', { name: 'Patients' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Patients' })).toBeFocused();
  await expectNoOverflow(page);

  await page.goto(`/clinic/patients/${demo.demoPatients[0]!.id}/plan`);
  await expect(page.getByLabel('What was said in the consultation')).toBeVisible();
  await expect(bar).toHaveCount(0);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('navigation', { name: 'Clinic' }).getByRole('link', { name: 'Overview' }).click();
  await expect(bar).toBeVisible();
});

test('one follow-up per patient stands in full, the others are named and open with one press', async ({ page }) => {
  await startDemo(page);
  await page.goto('/clinic');
  const folded = page.getByRole('button', { name: /^\d+ more: .+ for .+\. Show$/ });
  const [, waiting, name] = /^(\d+) more: .+ for (.+)\. Show$/.exec((await folded.first().textContent())!)!;
  const more = folded.filter({ hasText: name! });
  const card = page.getByTestId('work-row').filter({ hasText: name! });
  const before = await card.locator('.clinic-work-item').count();
  await more.click();
  await expect(card.locator('.clinic-work-item')).toHaveCount(before + Number(waiting));
  // A search or a filter shows everything it finds.
  await page.getByLabel('Search follow-ups').fill('a');
  await expect(folded).toHaveCount(0);
});

test('back from a patient, the Overview is as it was left; the menu opens it fresh', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients[0]!;
  await page.goto('/clinic');
  await page.getByLabel('Search follow-ups').fill(patient.name);
  await page.getByTestId('work-row').getByRole('link', { name: patient.name }).click();
  await expect(page.getByRole('heading', { level: 1, name: patient.name })).toBeVisible();
  // The list from before shows at once, also while the server is slow.
  let answer = () => {};
  const slow = new Promise<void>((resolve) => { answer = resolve; });
  await page.route('**/api/clinic/worklist', async (route) => { await slow; await route.continue(); });
  await page.getByRole('button', { name: 'Overview' }).click();
  await expect(page.getByTestId('work-row')).toHaveCount(1);
  await expect(page.getByLabel('Search follow-ups')).toHaveValue(patient.name);
  answer();
  await page.getByRole('navigation', { name: 'Clinic' }).getByRole('link', { name: 'Patients' }).click();
  await page.getByRole('navigation', { name: 'Clinic' }).getByRole('link', { name: 'Overview' }).click();
  await expect(page.getByLabel('Search follow-ups')).toHaveValue('');

  // Another role never sees what this one loaded.
  await page.route('**/api/clinic/worklist', () => undefined);
  await page.getByRole('button', { name: 'Coordinator', exact: true }).click();
  await expect(page.getByText('Loading today’s list…')).toBeVisible();
  await expect(page.getByTestId('work-row')).toHaveCount(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('a finished check is planned again as a draft that only the doctor can approve', async ({ page }) => {
  const demo = await startDemo(page);
  const headers = { Authorization: `Bearer ${demo.sessions.doctor}` };
  const details = await Promise.all(demo.demoPatients.map((p) => patientDetail(page.request, demo, p.id)));
  const isDone = (d: (typeof details)[number]) => d.tasks.find((t) => t.state === 'confirmed' && t.kind !== 'vaccine' && !d.tasks.some((o) => o !== t && o.templateKey === t.templateKey && o.state !== 'confirmed'));
  const detail = details.find(isDone)!;
  const task = isDone(detail)!;
  const drafts = async () => (await patientDetail(page.request, demo, detail.patient.id)).plans.filter((p) => p.status === 'draft').length;
  const before = await drafts();
  await page.goto(`/clinic/patients/${detail.patient.id}`);
  await page.getByRole('button', { name: 'Coordinator', exact: true }).click();
  await page.getByRole('button', { name: `Plan the next one: ${task.title}` }).click();
  const dialog = page.getByRole('dialog');
  // No interval is suggested: the clinic has to choose.
  await expect(dialog.getByRole('button', { name: 'Make the draft' })).toBeDisabled();
  await expect(dialog.locator('[aria-pressed=true]')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'In 6 months' }).click();
  await expectNoAxeViolations(page);
  const dueOn = await dialog.getByLabel('Due by').inputValue();

  // If the task cannot be added, no empty draft stays behind.
  await page.route('**/api/clinic/plans/*/tasks', (route) => route.fulfill({ status: 500, json: { error: { code: 'internal', message: 'Broken for this test.' } } }));
  await dialog.getByRole('button', { name: 'Make the draft' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Broken for this test.');
  expect(await drafts()).toBe(before);
  await page.unroute('**/api/clinic/plans/*/tasks');

  await dialog.getByRole('button', { name: 'Make the draft' }).click();
  await expect(page.getByTestId('suggestion')).toContainText(task.title);
  await expect(page.getByText('Only the doctor can approve.')).toBeVisible();
  const after = await patientDetail(page.request, demo, detail.patient.id);
  expect(after.tasks.filter((t) => t.state === 'suggested')).toMatchObject([{ templateKey: task.templateKey, dueOn }]);
  const home = await (await page.request.get('/api/p/home', { headers: { Authorization: `Bearer ${demo.demoPatients.find((p) => p.id === detail.patient.id)!.patientToken}` } })).json();
  expect(JSON.stringify(home)).not.toContain(dueOn);
  await page.goto(`/clinic/patients/${detail.patient.id}`);
  await expect(page.getByText('Next one is planned')).toBeVisible();
  const plan = after.plans.find((p) => p.status === 'draft' && after.tasks.some((t) => t.planId === p.id))!;
  expect((await page.request.post(`/api/clinic/plans/${plan.id}/discard`, { headers, data: {} })).ok()).toBeTruthy();
});

test('a spreadsheet of patients is checked row by row before anyone is added, and never twice', async ({ page }) => {
  const demo = await startDemo(page);
  await page.goto('/clinic/patients');
  await page.getByRole('button', { name: 'Import a list' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download an example' }).click()]);
  expect(await readFile((await download.path())!, 'utf8')).toMatch(/^name,age,language,lives with,notes\r\n/);
  const file = page.getByLabel(/Choose (a CSV|another) file/);
  await file.setInputFiles({ name: 'list.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK') });
  await expect(page.getByRole('alert')).toContainText('save it as CSV');

  const known = await patientDetail(page.request, demo, demo.demoPatients[0]!.id);
  const buffer = Buffer.from(`name,age,language,lives with\n${known.patient.name},${known.patient.age},,\nImported One,71,English,alone\nImported Two,12,,\n"Imported, Three",80,Kannada,wife\n`);
  const list = { name: 'list.csv', mimeType: 'text/csv', buffer };
  await file.setInputFiles(list);
  const rows = page.getByTestId('import-row');
  await expect(rows).toHaveText([/Already here$/, /Ready$/, /18 to 120$/, /Imported, Three.*spouse.*Ready$/]);
  await expect(page.getByText('8 registered')).toBeVisible();
  await expectNoAxeViolations(page);
  await expectNoOverflow(page);

  // The server says "too many" once in the middle: the import waits and goes on.
  await page.clock.install();
  let posts = 0;
  await page.route('**/api/clinic/operations/patients', async (route) => {
    if (route.request().method() === 'POST' && ++posts === 2) await route.fulfill({ status: 429, json: { error: { code: 'rate_limited', message: 'Too many requests in one minute.' } } });
    else await route.continue();
  });
  await page.getByRole('button', { name: 'Add 2 patients' }).click();
  await expect(page.getByText('waiting a few seconds')).toBeVisible();
  await page.clock.runFor(16_000);
  await expect(page.getByText('2 patients added.')).toBeVisible();
  await expect(page.getByText('10 registered')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Imported, Three', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Import a list' }).click();
  await file.setInputFiles(list);
  await expect(rows.filter({ hasText: 'Already here' })).toHaveCount(3);
  await expect(page.getByRole('button', { name: /^Add \d+ patient/ })).toHaveCount(0);
});

test('a patient saves a visit in their own calendar, at the clinic’s time and without health details', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  const headers = { Authorization: `Bearer ${demo.sessions.doctor}` };
  const day = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
  expect((await page.request.post('/api/clinic/operations/appointments', { headers, data: { patientId: patient.id, day, slot: '10:30', purpose: 'report_review' } })).ok()).toBeTruthy();
  await rememberLang(page, patient.patientToken, 'en');
  await page.setViewportSize(PHONE);
  await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
  await page.locator('.patient-action').nth(1).click();
  const card = page.locator('.patient-appointment').filter({ hasText: 'Report review' });
  const [download] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: /^Add to my calendar/ }).click()]);
  const file = await readFile((await download.path())!, 'utf8');
  expect(download.suggestedFilename()).toBe('saathi-visit.ics');
  expect(file).toContain(`DTSTART:${day.replaceAll('-', '')}T050000Z`);
  expect(file).toContain('SUMMARY:Clinic visit');
  expect(file).not.toContain('Report');
  expect(file).not.toContain(patient.name);
  await expect(card.getByRole('status')).toContainText('add it again');
  await expectNoOverflow(page);
  await expectNoAxeViolations(page, true);
});
