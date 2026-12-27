import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { LANG_NAME, ui } from '../../shared/i18n.ts';
import { createDoctor, expectNoAxeViolations, expectNoOverflow } from './helpers.ts';

const password = 'SaathiDemo1!', phone = '+910000000013';
const auth = (token: string) => ({ Authorization: 'Bearer ' + token });
const unique = (name: string) => name + randomUUID().slice(0, 8);
type Clinic = { id: string; name: string; staff: { Authorization: string }; doctor: { Authorization: string }; doctorLogin: { username: string; password: string } };

async function post(request: APIRequestContext, path: string, headers: Record<string, string>, data: object, status?: number) {
  const r = await request.post(path, { headers, data });
  if (status) expect(r.status(), await r.text()).toBe(status); else expect(r.ok(), await r.text()).toBeTruthy();
  return r.json();
}
let admin = '';
async function newClinic(request: APIRequestContext, name: string): Promise<Clinic> {
  if (!admin) admin = (await post(request, '/api/accounts/register-clinic', {}, { username: unique('admin'), password }, 201)).token;
  const id = (await post(request, '/api/workspace/clinics', auth(admin), { name, phone, email: '', address: '', hours: '', registrationNumber: '' }, 201)).id;
  const opened = await post(request, '/api/accounts/admin/clinic/' + id + '/open', auth(admin), {});
  const doctor = await createDoctor(request, admin, id);
  return { id, name, staff: auth(opened.sessions.coordinator), doctor: doctor.headers, doctorLogin: doctor };
}
async function addRecord(request: APIRequestContext, clinic: Clinic, name: string, language = 'en') {
  return (await post(request, '/api/clinic/operations/patients', clinic.staff,
    { name, age: 70, language, livesWith: 'family', textSize: 'normal', about: '', phone, contactPermission: true }, 201)).id as string;
}
const inviteFor = async (request: APIRequestContext, clinic: Clinic, id: string) =>
  (await post(request, `/api/clinic/operations/patients/${id}/invite`, clinic.staff, {})).invite as string;
async function newPatient(request: APIRequestContext) {
  const username = unique('patient');
  return { username, login: auth((await post(request, '/api/accounts/register-patient', {}, { username, password }, 201)).token) };
}
async function join(request: APIRequestContext, login: { Authorization: string }, clinic: Clinic, id: string, decision: 'approve' | 'decline' | null) {
  await post(request, '/api/accounts/patient/clinics/connect', login, { invite: await inviteFor(request, clinic, id) }, 202);
  if (!decision) return;
  const { requests } = await (await request.get('/api/clinic/access/requests', { headers: clinic.doctor })).json();
  const mine = requests.find((r: { invitedRecordId: string }) => r.invitedRecordId === id);
  await post(request, `/api/clinic/access/requests/${mine.id}/review`, clinic.doctor, decision === 'approve' ? { decision, patientId: id } : { decision });
}
async function signIn(page: Page, username: string) {
  await page.goto('/login');
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/p$/);
}

let hill: Clinic, lake: Clinic;
test.beforeAll(async ({ request }) => { hill = await newClinic(request, 'Hill clinic'); lake = await newClinic(request, 'Lake clinic'); });

test('switching clinics clears the chat, reports, appointments and open page of the last clinic', async ({ page, request }) => {
  const { username, login } = await newPatient(request);
  const atHill = await addRecord(request, hill, 'Fictional Hill patient'), atLake = await addRecord(request, lake, 'Fictional Lake patient');
  await join(request, login, hill, atHill, 'approve');
  await request.patch('/api/clinic/features', { headers: hill.doctor, data: { patient_qa: true } });
  const report = await post(request, `/api/clinic/patients/${atHill}/reports`, hill.doctor, { kind: 'other', text: 'Fictional laboratory report.', manual: true }, 201);
  await post(request, `/api/clinic/reports/${report.reportId}/release`, hill.doctor, { checked: true, reviewedText: 'Fictional laboratory report.', explanation: { en: 'Hill only explanation.', hi: 'केवल हिल।', kn: 'ಹಿಲ್ ಮಾತ್ರ.' } });
  const { today } = await (await request.get('/api/me', { headers: hill.staff })).json();
  const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
  await post(request, '/api/clinic/operations/appointments', hill.staff, { patientId: atHill, day: tomorrow, slot: '10:00', purpose: 'consultation' }, 201);

  await signIn(page, username);
  await expect(page.getByRole('heading', { name: 'Hello, Fictional Hill patient' })).toBeVisible();
  // One approved clinic: its name, and no switcher.
  await expect(page.getByRole('main').getByText('Hill clinic', { exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'My clinics' })).toHaveCount(0);

  await join(request, login, lake, atLake, null);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Clinic join requests' })).toContainText('Lake clinic · Waiting for clinic doctor approval');
  await expect(page.getByRole('combobox', { name: 'My clinics' })).toHaveCount(0);
  await expect(page.getByText('Fictional Lake patient')).toHaveCount(0);
  const { requests } = await (await request.get('/api/clinic/access/requests', { headers: lake.doctor })).json();
  await post(request, `/api/clinic/access/requests/${requests[0].id}/review`, lake.doctor, { decision: 'approve', patientId: atLake });
  await page.getByRole('button', { name: 'Refresh requests' }).click();
  const clinics = page.getByRole('combobox', { name: 'My clinics' });
  await expect(clinics.getByRole('option')).toHaveCount(2);
  await clinics.selectOption({ label: 'Hill clinic' });
  await expect(page.getByRole('heading', { name: 'Hello, Fictional Hill patient' })).toBeVisible();
  await expect(page.locator('.patient-next')).toContainText('Consultation');

  await page.getByRole('button', { name: ui('en', 'askSaathi') }).click();
  await page.locator('#ask-text').fill('Read my latest report');
  await page.getByRole('button', { name: ui('en', 'askSend'), exact: true }).click();
  await expect(page.getByText('Hill only explanation.')).toBeVisible();

  // Every request made after the switch must carry the new clinic's session.
  const before = new Set<string>(), after = new Set<string>();
  let switched = false;
  page.on('request', r => { const a = r.headers()['authorization']; if (a && r.url().includes('/api/p/')) (switched ? after : before).add(a); });
  await page.getByRole('button', { name: ui('en', 'back'), exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Hello, Fictional Hill patient' })).toBeVisible();
  await page.getByRole('button', { name: 'Your reports', exact: true }).click();
  await expect(page.getByText('Hill only explanation.')).toBeVisible();
  switched = true;
  await clinics.selectOption({ label: 'Lake clinic' });
  await expect(page.getByRole('heading', { name: 'Hello, Fictional Lake patient' })).toBeVisible();
  await expect(page.getByText('Hill only explanation.')).toHaveCount(0);
  await expect(page.locator('.patient-next')).not.toContainText('Consultation');
  await page.getByRole('button', { name: 'Your reports', exact: true }).click();
  await expect(page.getByText(ui('en', 'reportNone'))).toBeVisible();
  expect(before.size).toBeGreaterThan(0);
  expect(after.size).toBe(1);
  for (const token of after) expect(before.has(token)).toBe(false);

  // A refresh stays in the chosen clinic; going back to the first one starts a fresh conversation.
  await page.reload();
  await expect(clinics.locator('option:checked')).toHaveText('Lake clinic');
  await clinics.selectOption({ label: 'Hill clinic' });
  await expect(page.getByRole('heading', { name: 'Hello, Fictional Hill patient' })).toBeVisible();
  await page.getByRole('button', { name: ui('en', 'askSaathi') }).click();
  await expect(page.locator('#ask-text')).toHaveValue('');
  await expect(page.getByText('Hill only explanation.')).toHaveCount(0);
});

test('pending, declined and used invitations are explained without showing a record', async ({ page, request }) => {
  const { username, login } = await newPatient(request);
  const id = await addRecord(request, hill, 'Fictional hidden patient'), token = await inviteFor(request, hill, id);
  await signIn(page, username);
  await page.getByLabel('Clinic invitation code').fill(token);
  await page.getByRole('button', { name: 'Continue with invitation' }).click();
  await expect(page.getByRole('heading', { name: 'Hill clinic' })).toBeVisible();
  await page.getByRole('button', { name: 'Send join request' }).click();
  await expect(page.getByText('Waiting for clinic doctor approval')).toBeVisible();
  await expect(page.getByText('Fictional hidden patient')).toHaveCount(0);

  const { requests } = await (await request.get('/api/clinic/access/requests', { headers: hill.doctor })).json();
  const mine = requests.find((r: { invitedRecordId: string }) => r.invitedRecordId === id);
  await post(request, `/api/clinic/access/requests/${mine.id}/review`, hill.doctor, { decision: 'decline' });
  await page.getByRole('button', { name: 'Refresh requests' }).click();
  await expect(page.getByText('Request declined. Contact the clinic for help.')).toBeVisible();
  await page.getByLabel('Clinic invitation code').fill(token);
  await page.getByRole('button', { name: 'Continue with invitation' }).click();
  await expect(page.getByRole('status')).toHaveText('This invitation has already been used or replaced. Ask your clinic for a new link.');
  await expect(page.getByRole('button', { name: 'Send join request' })).toHaveCount(0);
  await request.post('/api/accounts/logout', { headers: login, data: {} });
});

test('a doctor ends access given to the wrong account and can invite again', async ({ page, request }) => {
  const { login } = await newPatient(request);
  const name = 'Fictional ' + unique('mistake'), id = await addRecord(request, hill, name);
  await join(request, login, hill, id, 'approve');
  await page.goto('/login');
  await page.getByLabel('Username', { exact: true }).fill(hill.doctorLogin.username);
  await page.getByLabel('Password', { exact: true }).fill(hill.doctorLogin.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/clinic$/);
  await page.goto('/clinic/patients');
  const row = page.getByRole('listitem').filter({ hasText: name });
  await expect(row.getByText('Connected', { exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Manage' }).click();
  page.once('dialog', (dialog) => void dialog.accept());
  await row.getByRole('button', { name: 'End portal access' }).click();
  await expect(row.getByText('Record only', { exact: true })).toBeVisible();
  await expect(row.getByRole('button', { name: 'End portal access' })).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Invite patient' })).toBeVisible();
  await post(request, `/api/accounts/patient/clinics/${hill.id}/open`, login, {}, 404);
});

test('the join pages fit and read well in three languages at three widths', async ({ page, request }) => {
  const { username, login } = await newPatient(request);
  const id = await addRecord(request, hill, 'Fictional language patient');
  const invite = await inviteFor(request, hill, id);
  await signIn(page, username);
  const check = async () => {
    for (const lang of ['en', 'hi', 'kn'] as const) {
      await page.getByRole('button', { name: LANG_NAME[lang], exact: true }).click();
      await expect(page.locator('main')).toHaveAttribute('lang', lang);
      for (const width of [320, 390, 1280]) { await page.setViewportSize({ width, height: 844 }); await expectNoOverflow(page); }
      await expectNoAxeViolations(page);
    }
  };
  await check();
  await page.goto('/p#invite=' + invite);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Hill clinic' })).toBeVisible();
  await check();
  await page.goto('/p');
  await join(request, login, hill, id, 'approve');
  await join(request, login, lake, await addRecord(request, lake, 'Fictional language patient'), 'approve');
  await page.reload();
  for (const lang of ['hi', 'kn'] as const) {
    await page.getByRole('button', { name: new RegExp(ui('en', 'changeLanguage') + '|' + ui('hi', 'changeLanguage')) }).click();
    await page.getByRole('button', { name: LANG_NAME[lang] }).click();
    await expect(page.getByRole('combobox', { name: { hi: 'मेरे क्लिनिक', kn: 'ನನ್ನ ಕ್ಲಿನಿಕ್‌ಗಳು' }[lang] })).toBeVisible();
    for (const width of [320, 390, 1280]) { await page.setViewportSize({ width, height: 844 }); await expectNoOverflow(page); }
  }
});
