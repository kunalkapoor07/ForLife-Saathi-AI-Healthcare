import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { expectNoAxeViolations, expectNoOverflow, fillSignupDetails } from './helpers.ts';

const password = 'SaathiDemo1!';

test('sign-up, staying signed in and signing out work in Kannada on a phone', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const username = 'kn_' + randomUUID().slice(0, 8);
  await page.goto('/signup?role=patient');
  await page.getByRole('button', { name: 'ಕನ್ನಡ' }).click();
  await expect(page.getByRole('heading', { name: 'ಖಾತೆ ತೆರೆಯಿರಿ' })).toBeVisible();
  await expectNoOverflow(page);
  await expectNoAxeViolations(page);
  // The invitation is optional, so it waits behind its own button.
  await expect(page.getByLabel('ಕ್ಲಿನಿಕ್ ಆಹ್ವಾನ ಕೋಡ್ (ಕಡ್ಡಾಯವಲ್ಲ)')).toHaveCount(0);
  await page.getByLabel('ಪೂರ್ಣ ಹೆಸರು').fill('Fictional person');
  await page.getByLabel('ಮೊಬೈಲ್ ಸಂಖ್ಯೆ', { exact: true }).fill('+910000000008');
  await page.getByLabel(/ಸಂಪರ್ಕ ವಿವರಗಳನ್ನು ಉಳಿಸಲು/).check();
  await page.getByLabel('ಬಳಕೆದಾರ ಹೆಸರು', { exact: true }).fill(username);
  await page.getByLabel('ಪಾಸ್‌ವರ್ಡ್', { exact: true }).fill(password);
  await page.getByLabel('ಈ ಫೋನ್‌ನಲ್ಲಿ ನನ್ನನ್ನು ಸೈನ್ ಇನ್ ಆಗಿಯೇ ಇಡಿ').check();
  await page.getByRole('button', { name: 'ಖಾತೆ ತೆರೆಯಿರಿ', exact: true }).click();
  await expect(page.getByRole('button', { name: 'ಕೋಡ್ ನಕಲಿಸಿ' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'ಕೋಡ್ ಮುದ್ರಿಸಿ' })).toBeVisible();
  await page.getByRole('button', { name: /ಕೋಡ್ ಉಳಿಸಿದ್ದೇನೆ/ }).click();
  await expect(page.getByRole('heading', { name: 'ನನ್ನ ಕ್ಲಿನಿಕ್‌ಗಳು' })).toBeVisible();

  // A new tab has no tab storage of its own, like a phone that was closed and opened again.
  const later = await context.newPage();
  await later.goto('/p');
  await expect(later.getByRole('heading', { name: 'ನನ್ನ ಕ್ಲಿನಿಕ್‌ಗಳು' })).toBeVisible();
  await later.getByRole('button', { name: 'ಸೈನ್ ಔಟ್' }).click();
  await expect(later).toHaveURL(/\/login$/);
  expect(await later.evaluate(() => localStorage.getItem('saathi.patient.login'))).toBeNull();

  await later.getByLabel('ಬಳಕೆದಾರ ಹೆಸರು', { exact: true }).fill(username);
  await later.getByLabel('ಪಾಸ್‌ವರ್ಡ್', { exact: true }).fill('wrong password');
  await later.getByRole('button', { name: 'ಸೈನ್ ಇನ್', exact: true }).click();
  await expect(later.getByRole('alert')).toContainText('ಸರಿಯಾಗಿಲ್ಲ');
});

test('password, recovery code and an ended session work for a clinic', async ({ page, context }) => {
  const username = 'desk_' + randomUUID().slice(0, 8), changed = 'SaathiDemo2!', recovered = 'SaathiDemo3!';
  const signIn = async (secret: string) => {
    await page.getByLabel('Username', { exact: true }).fill(username);
    await page.getByLabel('Password', { exact: true }).fill(secret);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  };
  await page.goto('/signup');
  await expect(page.getByText('Starts a new clinic, with you as its admin.')).toBeVisible();
  await page.getByRole('button', { name: 'Join an existing clinic' }).click();
  await expect(page.getByLabel('Clinic invitation code')).toBeVisible();
  await page.getByRole('button', { name: 'Start a new clinic instead' }).click();
  await fillSignupDetails(page, 'Fictional clinic');
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByRole('button', { name: 'I have saved my code' }).click();
  await expect(page).toHaveURL(/\/clinic$/);

  // A taken username keeps what was typed and leads to sign-in.
  const other = await context.newPage();
  await other.goto('/signup');
  await fillSignupDetails(other, 'Another fictional clinic');
  await other.getByLabel('Username', { exact: true }).fill(username);
  await other.getByLabel('Password', { exact: true }).fill(password);
  await other.getByRole('button', { name: 'Create account', exact: true }).click();
  await other.getByRole('link', { name: 'Sign in with this username' }).click();
  await expect(other.getByLabel('Username', { exact: true })).toHaveValue(username);
  await other.close();

  await page.goto('/login');
  await page.getByRole('link', { name: 'Open my clinic' }).click();
  await expect(page).toHaveURL(/\/clinic$/);

  await page.goto('/clinic/settings');
  await page.getByText('Password and recovery code').click();
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Change password' }) });
  await form.getByLabel('Current password').fill('wrong password');
  await form.getByLabel('New password').fill(changed);
  await form.getByRole('button', { name: 'Change password' }).click();
  await expect(form.getByRole('alert')).toContainText('Your current password is not correct.');
  await form.getByLabel('Current password').fill(password);
  await form.getByRole('button', { name: 'Change password' }).click();
  await expect(form.getByRole('status')).toContainText('Password changed.');
  const codeForm = page.locator('form').filter({ hasText: 'Lost your recovery code?' });
  await codeForm.getByLabel('Current password').fill(changed);
  await codeForm.getByRole('button', { name: 'Make a new code' }).click();
  const code = await codeForm.getByLabel('Recovery code').inputValue();
  expect(code).toMatch(/^[\w-]{43}$/);
  await expectNoAxeViolations(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

  // The session ends on the server while the page is open.
  const token = await page.evaluate(() => JSON.parse(sessionStorage.getItem('saathi.demo')!).sessions.coordinator as string);
  await page.request.post('/api/accounts/logout', { headers: { Authorization: 'Bearer ' + token }, data: {} });
  await page.goto('/clinic/appointments');
  await expect(page).toHaveURL(/\/login\?ended=1/);
  await expect(page.getByText('You were signed out to keep records safe.')).toBeVisible();
  await expectNoAxeViolations(page);
  await signIn(changed);
  await expect(page).toHaveURL(/\/clinic\/appointments$/);

  // After recovery the new password is used at once.
  await page.goto('/recover');
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Saved recovery code').fill(code);
  await page.getByLabel('New password', { exact: true }).fill(recovered);
  await page.getByLabel('Confirm password').fill(recovered);
  await page.getByRole('button', { name: 'Reset password' }).click();
  await page.getByRole('button', { name: 'I have saved my code' }).click();
  await expect(page).toHaveURL(/\/clinic$/);

  // A link cannot use sign-in to send someone to another site.
  await page.goto('/login?ended=1&next=' + encodeURIComponent('//example.com/clinic'));
  await signIn(recovered);
  await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/clinic$|localhost:\d+\/clinic$/);
});

test('sign-up opens in English even where another language was used before', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await page.goto('/signup');
  await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();
  // The browser refuses the form until the details are there.
  await page.getByLabel('Username', { exact: true }).fill('nobody');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByLabel('Full name')).toBeFocused();
  // A language picked during this visit is kept from page to page.
  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await page.getByRole('link', { name: 'साइन इन', exact: true }).click();
  await page.getByRole('link', { name: 'खाता बनाएँ' }).click();
  await expect(page.getByRole('heading', { name: 'खाता बनाएँ' })).toBeVisible();
  await expectNoOverflow(page);
  await expectNoAxeViolations(page);
});

test('a doctor joins with the clinic’s code and signs in under Doctor / Staff', async ({ page, request }) => {
  const post = async (path: string, token: string, data: object) =>
    (await request.post(path, { headers: token ? { Authorization: 'Bearer ' + token } : {}, data })).json();
  const admin = (await post('/api/accounts/register-clinic', '', { username: 'admin_' + randomUUID().slice(0, 8), password })).token as string;
  const clinics = await (await request.get('/api/workspace/clinics', { headers: { Authorization: 'Bearer ' + admin } })).json();
  const { code } = await post(`/api/workspace/clinics/${clinics.clinics[0].id}/staff`, admin, { name: 'Fictional doctor', role: 'doctor' });
  const username = 'doctor_' + randomUUID().slice(0, 8);

  await page.goto('/signup');
  await page.getByRole('button', { name: 'Join an existing clinic' }).click();
  await page.getByLabel('Clinic invitation code').fill(code);
  await fillSignupDetails(page);
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByRole('button', { name: 'I have saved my code' }).click();
  await expect(page).toHaveURL(/\/clinic$/);

  await page.goto('/login');
  await page.getByRole('button', { name: 'Doctor / Staff' }).click();
  await expect(page.getByText('For doctors, clinic staff and admins.')).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/clinic$/);
  await page.goto('/clinic/settings');
  await expect(page.getByText(/· Doctor$/)).toBeVisible();
});
