import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations, expectNoOverflow, rememberLang, startDemo } from './helpers.ts';

const openFromMenu = (page: Page, name: string) => page.getByRole('navigation', { name: 'Clinic' }).getByRole('link', { name }).click();

test('a typed note and report text wait while staff look at another page', async ({ page }) => {
  const demo = await startDemo(page);
  const [one, other] = demo.demoPatients;
  const note = page.getByLabel('What was said in the consultation');
  await page.goto(`/clinic/patients/${one!.id}/plan`);
  await note.fill('Fictional note: repeat HbA1c in 3 months.');
  await openFromMenu(page, 'Patients');
  await expect(page.getByRole('heading', { name: 'Patients', level: 1 })).toBeVisible();
  await page.goBack();
  await expect(note).toHaveValue('Fictional note: repeat HbA1c in 3 months.');
  await expect(page.getByText('It is not saved yet.')).toBeVisible();
  // It lives in memory only, so nothing stays behind on a shared computer.
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain('Fictional note');

  // It belongs to one patient.
  await openFromMenu(page, 'Patients');
  await page.getByRole('link', { name: other!.name, exact: true }).click();
  await page.getByRole('link', { name: 'New plan' }).click();
  await expect(page.getByRole('heading', { name: `New plan for ${other!.name}` })).toBeVisible();
  await expect(note).toHaveValue('');

  await page.getByRole('link', { name: other!.name }).first().click();
  await page.getByRole('link', { name: 'Add a report' }).click();
  const report = page.getByLabel('Text of the report');
  await report.fill('HbA1c 7.2 %');
  await page.getByLabel('Kind of report').selectOption('other');
  await openFromMenu(page, 'Patients');
  await page.goBack();
  await expect(report).toHaveValue('HbA1c 7.2 %');
  await expect(page.getByLabel('Kind of report')).toHaveValue('other');

  // The doctor's words on a saved draft come back too, but the tick has to be given again.
  await page.getByRole('button', { name: 'Write the explanation by hand' }).click();
  const doctorNote = page.getByLabel(/Your own note/);
  await doctorNote.fill('Fictional remark');
  await page.getByLabel(/I have checked the values/).check();
  await openFromMenu(page, 'Patients');
  await page.goBack();
  await expect(report).toHaveValue('');
  await page.getByRole('link', { name: other!.name }).first().click();
  // The page first shows what it had a moment ago. The new draft is there once the fresh answer has come.
  await expect(page.locator('a[href*="report?report="]')).toHaveCount(2);
  await page.locator('a[href*="report?report="]').first().click();
  await expect(doctorNote).toHaveValue('Fictional remark');
  await expect(page.getByLabel(/I have checked the values/)).not.toBeChecked();
});

test('closing the tab warns only while something is unsent, and starting over clears it', async ({ page }) => {
  const demo = await startDemo(page);
  const asks = () => page.evaluate(() => { const event = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(event); return event.defaultPrevented; });
  await page.goto(`/clinic/patients/${demo.demoPatients[0]!.id}/plan`);
  const note = page.getByLabel('What was said in the consultation');
  await expect(note).toBeVisible();
  expect(await asks()).toBe(false);
  await note.fill('Fictional note');
  expect(await asks()).toBe(true);
  await note.fill('');
  expect(await asks()).toBe(false);
  await note.fill('Fictional note');
  await page.getByRole('button', { name: 'Leave demo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Leave demo' }).click();
  await expect(page.getByRole('heading', { name: 'Now try the real product' })).toBeInViewport();
  expect(await asks()).toBe(false);
});

test('a half-typed question waits for the patient', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  await rememberLang(page, patient.patientToken, 'en');
  await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
  await page.getByRole('button', { name: 'Ask Saathi' }).click();
  await page.getByLabel(/^Type (or say )?your question$/).fill('half a question');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Ask Saathi' }).click();
  await expect(page.getByLabel(/^Type (or say )?your question$/)).toHaveValue('half a question');
  await page.getByRole('button', { name: 'What do I have to do?' }).click();
  await expect(page.getByText('“What do I have to do?”').first()).toBeVisible();
  await expect(page.getByLabel(/^Type (or say )?your question$/)).toHaveValue('half a question');
});

test('a visit that is over is no longer the next appointment', async ({ page }) => {
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  await rememberLang(page, patient.patientToken, 'en');
  const headers = { Authorization: `Bearer ${patient.patientToken}` };
  const { today } = await (await page.request.get('/api/p/home', { headers })).json();
  const visit = (id: string, slot: string) => ({ id, patientId: patient.id, day: today, slot, minutes: 30, purpose: 'follow_up', status: 'booked', patientReply: null });
  await page.route('**/api/p/operations/appointments', (route) => route.fulfill({ json: { appointments: [visit('late', '16:00'), visit('early', '10:00')] } }));
  await page.clock.install();
  const next = page.locator('.patient-next');
  for (const [time, shows] of [['10:20', '10:00'], ['10:30', '4:00'], ['16:31', 'No upcoming appointments']] as const) {
    await page.clock.setFixedTime(new Date(`${today}T${time}:00+05:30`));
    await page.goto('about:blank');
    await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
    await expect(next).toContainText(shows);
  }
  await page.getByRole('button', { name: 'My appointments' }).click();
  await expect(page.getByRole('heading', { name: 'Past and cancelled appointments' })).toBeVisible();
  await expect(page.locator('.patient-appointment')).toHaveCount(2);
});

test('Notifications shows how many items wait, and agrees with its page', async ({ page }) => {
  await startDemo(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/clinic/patients');
  const button = page.getByRole('link', { name: /^Notifications/ });
  const count = button.locator('.clinic-count');
  await expect(count).toBeVisible();
  const shown = parseInt(await count.innerText(), 10);
  expect(shown).toBeGreaterThan(0);
  await expectNoOverflow(page);
  await expectNoAxeViolations(page);
  await button.click();
  await expect(page.getByRole('heading', { name: `Needs attention (${shown})` })).toBeVisible();
  await expect(page.getByTestId('alert')).toHaveCount(shown);
});

test('each clinic page has its own title and starts at its heading', async ({ page }) => {
  const demo = await startDemo(page);
  await page.goto('/clinic');
  await expect(page).toHaveTitle(/^Overview \|/);
  for (const name of ['Patients', 'Appointments', 'Reminders', 'Weekly review', 'Analytics', 'Settings', 'Overview']) {
    await openFromMenu(page, name);
    await expect(page).toHaveTitle(new RegExp(`^${name} \\|`));
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeFocused();
  }
  await page.goto(`/clinic/patients/${demo.demoPatients[0]!.id}`);
  await expect(page).toHaveTitle(/^Patient record \|/);
  // A link to one follow-up still puts the focus on that follow-up.
  await page.getByRole('link', { name: /^Notifications/ }).click();
  await page.getByRole('link', { name: /^Open follow-up for/ }).first().click();
  await expect(page.getByTestId('work-row').first()).toBeFocused();
});

test('a wrong address gets a page, and a missing file does not', async ({ page }) => {
  const reply = await page.goto('/clinc');
  expect(reply!.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'This page does not exist' })).toBeVisible();
  await expect(page).toHaveTitle(/^Page not found/);
  await expectNoAxeViolations(page);
  for (const path of ['/assets/old-page.js', '/missing.png', '/api/missing']) {
    expect((await page.request.get(path)).headers()['content-type']).toContain('application/json');
  }
  await page.getByRole('link', { name: 'Go to the homepage' }).click();
  await expect(page).toHaveURL('/');
});
