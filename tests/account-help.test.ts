import { afterAll, beforeAll, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { startApp } from './helpers.ts';

const { call, pool, stop } = startApp();
afterAll(stop);
const auth = '/api/accounts', ws = '/api/workspace', ops = '/api/clinic/operations', access = '/api/clinic/access';
const password = 'SaathiDemo1!', newPassword = 'SaathiDemo2!', phone = '+910000000003';
const headers = () => ({ 'x-forwarded-for': randomUUID() });
const unique = (name: string) => name + '_' + randomUUID().slice(0, 8);

async function newClinic() {
  const admin = (await call(null, 'POST', auth + '/register-clinic', { username: unique('admin'), password }, headers())).body.token;
  const id = (await call(admin, 'GET', ws + '/clinics')).body.clinics[0].id as string;
  const staff = (await call(admin, 'POST', auth + '/admin/clinic/' + id + '/open', {})).body.sessions.coordinator as string;
  const invited = await call(admin, 'POST', ws + '/clinics/' + id + '/staff', { name: 'Fictional doctor', role: 'doctor' });
  const username = unique('doctor');
  const doctor = await call(null, 'POST', auth + '/register-invite', { invite: invited.body.code, audience: 'clinic',
    identity: { username, password, name: 'Fictional doctor', email: '', phone: '+910000000006', contactPermission: true } }, headers());
  return { id, staff, doctor: doctor.body.token as string, doctorName: username };
}
type Clinic = Awaited<ReturnType<typeof newClinic>>;
const pending = async (token: string) => (await call(token, 'GET', access + '/requests/count')).body.pending;
const signIn = (username: string, pass: string, extra = {}) => call(null, 'POST', auth + '/login', { username, password: pass, ...extra }, headers());
const recover = (username: string, code: string) => call(null, 'POST', auth + '/recover', { username, recoveryCode: code, password: newPassword }, headers());
const daysLeft = (r: { body: { expiresAt: string } }) => (new Date(r.body.expiresAt).getTime() - Date.now()) / 86400000;

/** A record at the clinic and a login that has asked for it. */
async function askToJoin(clinic: Clinic, login: string) {
  const record = await call(clinic.staff, 'POST', ops + '/patients', { name: 'Fictional patient', age: 74, language: 'en', livesWith: 'family', about: 'Synthetic only', textSize: 'large', phone, contactPermission: true });
  const { invite } = (await call(clinic.staff, 'POST', `${ops}/patients/${record.body.id}/invite`, {})).body;
  expect((await call(login, 'POST', auth + '/patient/clinics/connect', { invite }, headers())).status).toBe(202);
  return record.body.id as string;
}
async function approve(clinic: Clinic, patientId: string) {
  const { requests } = (await call(clinic.doctor, 'GET', access + '/requests')).body;
  expect((await call(clinic.doctor, 'POST', `${access}/requests/${requests[0].id}/review`, { decision: 'approve', patientId })).status).toBe(200);
}

let clinic: Clinic, username: string, login: string, patientId: string;
beforeAll(async () => {
  clinic = await newClinic();
  username = unique('patient');
  login = (await call(null, 'POST', auth + '/register-patient', { username, password }, headers())).body.token;
});

it('tells every staff member how many people wait to join, and a doctor who they are', async () => {
  expect(await pending(clinic.staff)).toBe(0);
  patientId = await askToJoin(clinic, login);
  expect(await pending(clinic.staff)).toBe(1);
  expect(await pending(clinic.doctor)).toBe(1);
  expect((await call(clinic.staff, 'GET', access + '/requests')).status).toBe(403);
  // Before the approval there is no connected account to help.
  expect((await call(clinic.doctor, 'POST', `${access}/patients/${patientId}/reset-code`, {})).status).toBe(404);
  await approve(clinic, patientId);
  expect(await pending(clinic.staff)).toBe(0);
});

it('keeps only patients signed in for 30 days, and only when they ask', async () => {
  expect(daysLeft(await signIn(username, password))).toBeLessThan(0.6);
  expect(daysLeft(await signIn(username, password, { remember: true }))).toBeGreaterThan(29);
  expect(daysLeft(await signIn(clinic.doctorName, password, { remember: true }))).toBeLessThan(0.6);
});

it('a doctor can give a one-time code that sets a new password once', async () => {
  const path = `${access}/patients/${patientId}/reset-code`;
  expect((await call(clinic.staff, 'POST', path, {})).status).toBe(403);
  expect((await call((await newClinic()).doctor, 'POST', path, {})).status).toBe(404);
  const first = (await call(clinic.doctor, 'POST', path, {})).body;
  const second = (await call(clinic.doctor, 'POST', path, {})).body;
  expect(second.username).toBe(username);
  expect((await recover(username, first.code)).status).toBe(401);
  // Read out over the phone, so spaces and small letters are fine.
  expect((await recover(username, second.code.toLowerCase().replace('-', ' '))).status).toBe(200);
  expect((await recover(username, second.code)).status).toBe(401);
  expect((await signIn(username, password)).status).toBe(401);
  expect((await signIn(username, newPassword)).status).toBe(200);
  // The old sessions ended with the old password.
  expect((await call(login, 'GET', auth + '/patient/clinics', undefined, headers())).status).toBe(401);
});

it('an expired code does not work', async () => {
  const { code } = (await call(clinic.doctor, 'POST', `${access}/patients/${patientId}/reset-code`, {})).body;
  await pool.query("update account_reset_codes set expires_at=now()-interval '1 minute'");
  expect((await recover(username, code)).status).toBe(401);
});

it('one clinic cannot reset an account that another clinic also uses', async () => {
  const { code } = (await call(clinic.doctor, 'POST', `${access}/patients/${patientId}/reset-code`, {})).body;
  const other = await newClinic();
  const again = (await signIn(username, newPassword)).body.token;
  const elsewhere = await askToJoin(other, again);
  // A waiting request already counts, and a code given before it stops working.
  expect((await recover(username, code)).status).toBe(401);
  await approve(other, elsewhere);
  const refused = await call(clinic.doctor, 'POST', `${access}/patients/${patientId}/reset-code`, {});
  expect(refused.status).toBe(409);
  expect(refused.body.error.message).toContain('another clinic');
});

it('a signed-in person changes the password and stays signed in only here', async () => {
  const name = unique('change');
  const made = (await call(null, 'POST', auth + '/register-clinic', { username: name, password }, headers())).body;
  const here = made.token as string, clinicId = (await call(here, 'GET', ws + '/clinics')).body.clinics[0].id;
  const open = async (token: string) => (await call(token, 'POST', `${auth}/admin/clinic/${clinicId}/open`, {})).body.sessions.coordinator as string;
  const clinicHere = await open(here), elsewhere = (await signIn(name, password)).body.token as string, clinicElsewhere = await open(elsewhere);
  const change = (body: object, token: string | null = clinicHere) => call(token, 'POST', auth + '/password', body, headers());
  const works = async (token: string) => (await call(token, 'GET', auth + '/me', undefined, headers())).status;

  expect((await change({ currentPassword: password, password: newPassword }, null)).status).toBe(401);
  expect((await change({ currentPassword: 'not the password', password: newPassword })).status).toBe(400);
  expect((await change({ currentPassword: password, password: 'only letters here' })).status).toBe(400);
  expect((await signIn(name, password)).status).toBe(200);
  // Another person's token in the list of logins to keep changes nothing.
  expect((await change({ currentPassword: password, password: newPassword, keep: [here, clinic.staff] })).status).toBe(200);
  expect(await works(clinicHere)).toBe(200);
  expect(await works(here)).toBe(200);
  expect(await works(clinic.staff)).toBe(200);
  expect(await works(elsewhere)).toBe(401);
  expect(await works(clinicElsewhere)).toBe(401);
  expect((await signIn(name, password)).status).toBe(401);
  expect((await signIn(name, newPassword)).status).toBe(200);
});

it('a lost recovery code can be replaced with the password, and the old one stops working', async () => {
  const name = unique('code');
  const made = (await call(null, 'POST', auth + '/register-patient', { username: name, password }, headers())).body;
  const replace = (currentPassword: string) => call(made.token, 'POST', auth + '/recovery-code', { currentPassword }, headers());
  expect((await replace('not the password')).status).toBe(400);
  const { recoveryCode } = (await replace(password)).body;
  expect((await recover(name, made.recoveryCode)).status).toBe(401);
  expect((await recover(name, recoveryCode)).status).toBe(200);
});

it('wrong guesses are limited, and a correct password starts the count again', async () => {
  const name = unique('guess');
  const { token } = (await call(null, 'POST', auth + '/register-patient', { username: name, password }, headers())).body;
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < 9; i++) expect((await signIn(name, 'wrong')).status).toBe(401);
    expect((await signIn(name, password)).status).toBe(200);
  }
  for (let i = 0; i < 10; i++) expect((await signIn(name, 'wrong')).status).toBe(401);
  const blocked = await signIn(name, password);
  expect(blocked.status).toBe(429);
  expect(blocked.body.error.message).toBe('Too many attempts. Try again in about 15 minutes.');
  // Settings has its own count, so nobody can guess the password from an open phone either.
  const guess = (currentPassword: string) => call(token, 'POST', auth + '/recovery-code', { currentPassword }, headers());
  for (let i = 0; i < 10; i++) expect((await guess('wrong')).status).toBe(400);
  expect((await guess(password)).status).toBe(429);
});

it('recovery asks for the same strong password as sign-up', async () => {
  const name = unique('strong');
  const made = (await call(null, 'POST', auth + '/register-patient', { username: name, password }, headers())).body;
  const weak = await call(null, 'POST', auth + '/recover', { username: name, recoveryCode: made.recoveryCode, password: 'onlylettershere' }, headers());
  expect(weak.status).toBe(400);
  expect((await recover(name, made.recoveryCode)).status).toBe(200);
});

it('sign-up keeps the name and number, and a clinic may leave its own phone for later', async () => {
  const contact = { name: 'Fictional person', phone: '0000000008', email: '', contactPermission: true };
  const details = { phone: '', email: '', address: '', hours: '', registrationNumber: '' };
  const admin = await call(null, 'POST', auth + '/register-clinic', { identity: { username: unique('named'), password, ...contact }, clinic: { ...details, name: 'Fictional clinic' } }, headers());
  expect(admin.status).toBe(201);
  expect((await call(admin.body.token, 'GET', auth + '/me')).body).toMatchObject({ name: 'Fictional person', phone: '+910000000008', phoneVerified: false });
  expect((await call(admin.body.token, 'GET', ws + '/clinics')).body.clinics[0]).toMatchObject({ name: 'Fictional clinic', phone: '' });

  const name = unique('patient');
  const sign = (profile: object) => call(null, 'POST', auth + '/register-patient', { username: name, password, profile }, headers());
  expect((await sign({ ...contact, phone: '12345' })).status).toBe(400);
  expect((await sign({ ...contact, contactPermission: false })).status).toBe(400);
  const patient = (await sign(contact)).body.token;
  expect((await call(patient, 'GET', auth + '/patient/clinics', undefined, headers())).body.phone).toBe('+910000000008');
  const joined = await newClinic();
  const { code } = (await call(joined.staff, 'POST', access + '/invite-code', {})).body;
  expect((await call(patient, 'POST', auth + '/patient/clinics/connect', { invite: code, phone: contact.phone }, headers())).status).toBe(202);
  expect((await call(joined.doctor, 'GET', access + '/requests')).body.requests[0]).toMatchObject({ username: name, name: 'Fictional person' });
});
