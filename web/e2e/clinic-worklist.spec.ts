import { expect, test } from '@playwright/test';
import { addDays } from '../src/lib/dates.ts';
import { expectNoAxeViolations, expectNoOverflow, rememberLang, startDemo } from './helpers.ts';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

test('a callback is one work item, opened from its notification and handled once', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  expect((await page.request.post('/api/p/operations/callback', { headers: auth(patient.patientToken), data: {} })).ok()).toBeTruthy();

  await page.goto('/clinic/notifications');
  const alert = page.getByTestId('alert').filter({ hasText: patient.name }).filter({ hasText: 'asked the clinic to call' });
  await expect(alert).toHaveCount(1);
  await expectNoAxeViolations(page);
  await alert.getByRole('link', { name: /^Open follow-up for/ }).click();

  const row = page.getByTestId('work-row');
  await expect(row).toHaveCount(1);
  await expect(row).toBeFocused();
  await expect(row).toContainText(patient.name);
  const link = page.url();
  await row.getByRole('button', { name: /^(Callback only|Call back)$/ }).click();
  const sheet = page.getByRole('dialog', { name: `Call back ${patient.name}` });
  await expectNoAxeViolations(page);
  await sheet.getByRole('button', { name: 'Mark handled' }).click();
  await expect(page.getByText('Callback marked handled.')).toBeVisible();

  await page.goto('/clinic/reminders');
  await expect(page.getByText('0 waiting.')).toBeVisible();
  await expectNoOverflow(page);
  await page.getByRole('link', { name: 'Open callbacks' }).click();
  await expect(page.getByRole('combobox', { name: 'Filter' })).toHaveValue('callbacks');
  await expect(page.getByRole('heading', { name: 'No matching follow-ups' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByTestId('work-row').first()).toBeVisible();

  // An old notification says so, instead of showing someone else's work.
  await page.goto(`${new URL(link).origin}/clinic?item=callback:gone`);
  await expect(page.getByRole('heading', { name: 'This follow-up is closed' })).toBeVisible();
});

test('the phone opens on an agenda with free times, and a stale screen cannot move a visit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const demo = await startDemo(page);
  const patient = demo.demoPatients[0]!;
  const { today } = await (await page.request.get('/api/me', { headers: auth(demo.sessions.doctor) })).json();
  const day = addDays(today, 12);

  await page.goto(`/clinic/appointments?book=1&patient=${patient.id}`);
  await expect(page.getByRole('button', { name: 'Agenda', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const booking = page.getByRole('dialog', { name: 'Book appointment' });
  await booking.getByLabel('Date').fill(day);
  await booking.getByRole('group', { name: /^Free times on/ }).getByRole('button', { name: '09:30' }).click();
  await expect(booking.getByRole('status')).toHaveText('This time is free.');
  await expectNoAxeViolations(page);
  await expectNoOverflow(page);
  await booking.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByText(/^Appointment booked\./)).toBeVisible();
  await expect(page.getByText(`Showing visits for ${patient.name}.`)).toBeVisible();

  const row = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: `Reschedule: ${patient.name}, 09:30` }) });
  await expect(row.getByRole('button', { name: /^Complete/ })).toHaveCount(0);
  await expect(row.getByRole('button', { name: /^No-show/ })).toHaveCount(0);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expectNoOverflow(page);
    await expectNoAxeViolations(page);
  }

  await row.getByRole('button', { name: /^Reschedule/ }).click();
  const { appointments } = await (await page.request.get('/api/clinic/operations/appointments', { headers: auth(demo.sessions.doctor) })).json();
  const visit = appointments.find((a: { patientId: string; day: string }) => a.patientId === patient.id && a.day === day);
  expect((await page.request.patch(`/api/clinic/operations/appointments/${visit.id}`, { headers: auth(demo.sessions.coordinator), data: { day, slot: '11:30', purpose: visit.purpose } })).ok()).toBeTruthy();
  const moving = page.getByRole('dialog', { name: 'Reschedule appointment' });
  await moving.getByLabel('Time (IST)').fill('16:00');
  await moving.getByRole('button', { name: 'Save changes' }).click();
  await expect(moving.getByText(/Someone else moved this appointment/)).toBeVisible();
  // The new time is not saved, so leaving asks first.
  await page.keyboard.press('Escape');
  await moving.getByRole('button', { name: 'Discard' }).click();
  await expect(page.getByRole('button', { name: `Reschedule: ${patient.name}, 11:30` })).toBeVisible();
});

for (const [lang, size] of [['en', 320], ['hi', 390], ['kn', 1280]] as const) {
  test(`patient reminders keep the visit apart from its reminder (${lang}, ${size}px)`, async ({ page }) => {
    await page.setViewportSize({ width: size, height: 844 });
    const demo = await startDemo(page);
    const patient = demo.demoPatients.find((p) => p.language === lang)!;
    const { today } = await (await page.request.get('/api/me', { headers: auth(demo.sessions.doctor) })).json();
    const slot = { en: '12:10', hi: '13:10', kn: '14:10' }[lang];
    await page.request.put('/api/p/operations/preferences', { headers: auth(patient.patientToken), data: { consent: true, window: 'morning' } });
    expect((await page.request.post('/api/clinic/operations/appointments', { headers: auth(demo.sessions.doctor), data: { patientId: patient.id, day: addDays(today, 8), slot, purpose: 'follow_up' } })).status()).toBe(201);
    await page.request.put('/api/p/operations/preferences', { headers: auth(patient.patientToken), data: { consent: false, window: 'morning' } });

    await rememberLang(page, patient.patientToken, lang);
    await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
    await page.locator('.patient-link').first().click();
    // Hindi and Kannada say the part of the day and use the twelve hour clock.
    const item = page.getByRole('listitem').filter({ hasText: { en: '12:10', hi: 'दोपहर 1:10', kn: 'ಮಧ್ಯಾಹ್ನ 2:10' }[lang] });
    await expect(item).toContainText({ en: 'Visit: Booked', hi: 'अपॉइंटमेंट: बुक की गई', kn: 'ಭೇಟಿ: ಕಾಯ್ದಿರಿಸಲಾಗಿದೆ' }[lang]);
    await expect(item).toContainText({ en: 'Reminder cancelled', hi: 'रिमाइंडर रद्द', kn: 'ಜ್ಞಾಪನೆ ರದ್ದಾಗಿದೆ' }[lang]);
    await expectNoOverflow(page);
    await expectNoAxeViolations(page, true);
  });
}

test('a patient asks to change a visit on the phone and staff see it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const demo = await startDemo(page);
  const patient = demo.demoPatients.find((p) => p.language === 'en')!;
  const { today } = await (await page.request.get('/api/me', { headers: auth(demo.sessions.doctor) })).json();
  const day = addDays(today, 9);
  expect((await page.request.post('/api/clinic/operations/appointments', { headers: auth(demo.sessions.doctor), data: { patientId: patient.id, day, slot: '12:15', minutes: 45, purpose: 'follow_up' } })).status()).toBe(201);

  await rememberLang(page, patient.patientToken, 'en');
  await page.goto(`/p?showcase=1#t=${patient.patientToken}`);
  await page.getByRole('button', { name: 'My appointments' }).click();
  const visit = page.getByRole('listitem').filter({ hasText: '12:15' });
  await visit.getByRole('button', { name: /^Ask to change/ }).click();
  await expect(visit.getByRole('status')).toContainText('It stays booked until then.');
  await expectNoOverflow(page);
  await expectNoAxeViolations(page, true);

  await page.goto('/clinic/appointments');
  await page.getByRole('combobox', { name: 'Show' }).selectOption('change');
  const row = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: `Reschedule: ${patient.name}, 12:15` }) });
  await expect(row).toContainText('Asked to change');
  await expect(row).toContainText('45 min');

  // A closed day warns, and a second visit on the same day does too. Neither stops the booking.
  await page.getByRole('button', { name: 'Clinic hours' }).click();
  const hours = page.getByRole('dialog', { name: 'Clinic hours and closed days' });
  await hours.getByLabel('Add a closed day').fill(day);
  await hours.getByRole('button', { name: 'Add day' }).click();
  await expectNoAxeViolations(page);
  await hours.getByRole('button', { name: 'Save hours' }).click();
  await expect(hours).toHaveCount(0);
  await page.getByRole('button', { name: 'Book appointment' }).click();
  const booking = page.getByRole('dialog', { name: 'Book appointment' });
  await booking.getByRole('combobox', { name: 'Patient' }).selectOption(patient.id);
  await booking.getByLabel('Date').fill(day);
  await expect(booking.getByText('The clinic is marked closed on this date.')).toBeVisible();
  await expect(booking.getByText('This patient already has a visit on this day at 12:15.')).toBeVisible();
  await expectNoAxeViolations(page);
  await booking.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByText(/^Appointment booked\./)).toBeVisible();

  await page.getByRole('button', { name: 'Month', exact: true }).click();
  await expect(page.getByText('Mon', { exact: true })).toBeVisible();
  await expectNoOverflow(page);
  await expectNoAxeViolations(page);
});

test('the summary row filters the list to exactly the items it counts', async ({ page }) => {
  const demo = await startDemo(page);
  const headers = auth(demo.sessions.doctor);
  await page.request.post('/api/clinic/demo/advance', { headers, data: { days: 1 } });
  // A number that has not arrived is a dash, never a zero.
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/clinic/worklist', async (route) => { await held; await route.continue(); });
  await page.goto('/clinic');
  const summary = page.getByRole('group', { name: 'Today in numbers' });
  await expect(summary.getByRole('button', { name: 'overdue' })).toHaveText('– overdue, not done');
  await expect(summary.getByRole('button', { name: 'callbacks' })).toHaveText('– callbacks');
  await expect(page.getByRole('status').filter({ hasText: 'Loading today’s list…' })).toBeVisible();
  release();

  const { counts, items } = await (await page.request.get('/api/clinic/worklist', { headers })).json();
  expect(counts.overdue).toBeGreaterThan(0);
  const status = page.getByText(/^\d+ of \d+ follow-ups$/);
  for (const [words, filter] of [['overdue', 'overdue'], ['need help', 'assistance'], ['for the doctor', 'doctor']] as const) {
    const figure = summary.getByRole('button', { name: words });
    await expect(figure).not.toContainText('–');
    const n = parseInt(await figure.innerText(), 10);
    if (words === 'overdue') expect(n).toBe(counts.overdue);
    await figure.click();
    await expect(figure).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('combobox', { name: 'Filter' })).toHaveValue(filter);
    await expect(status).toHaveText(`${n} of ${items.length} follow-ups`);
    await expect(page.locator('.clinic-work-item')).toHaveCount(n);
    await figure.click();
    await expect(status).toHaveText(`${items.length} of ${items.length} follow-ups`);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/clinic');
  await expect(page.getByTestId('work-row').first()).toBeInViewport();
  for (const width of [320, 390, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoOverflow(page);
    await expectNoAxeViolations(page);
  }
});
