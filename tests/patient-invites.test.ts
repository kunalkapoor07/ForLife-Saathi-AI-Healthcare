import { afterAll, beforeAll, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { startApp } from './helpers.ts';

const { call, pool, stop } = startApp();
afterAll(stop);
const auth = '/api/accounts', ws = '/api/workspace', ops = '/api/clinic/operations', access = '/api/clinic/access';
const password = 'SaathiDemo1!', phone = '+910000000003';
const headers = () => ({ 'x-forwarded-for': randomUUID() });
const unique = (name: string) => name + '_' + randomUUID().slice(0, 8);

async function newClinic() {
  const admin = (await call(null, 'POST', auth + '/register-clinic', { username: unique('admin'), password }, headers())).body.token;
  const id = (await call(admin, 'GET', ws + '/clinics')).body.clinics[0].id as string;
  const staff = (await call(admin, 'POST', auth + '/admin/clinic/' + id + '/open', {})).body.sessions.coordinator as string;
  const invited = await call(admin, 'POST', ws + '/clinics/' + id + '/staff', { name: 'Fictional doctor', role: 'doctor' });
  const doctor = await call(null, 'POST', auth + '/register-invite', { invite: invited.body.code, audience: 'clinic',
    identity: { username: unique('doctor'), password, name: 'Fictional doctor', email: '', phone: '+910000000006', contactPermission: true } }, headers());
  expect(doctor.status, JSON.stringify(doctor.body)).toBe(201);
  return { id, staff, doctor: doctor.body.token as string };
}
type Clinic = Awaited<ReturnType<typeof newClinic>>;
async function addRecord(clinic: Clinic, name: string, number = phone) {
  const r = await call(clinic.staff, 'POST', ops + '/patients', { name, age: 74, language: 'en', livesWith: 'family', about: 'Synthetic only', textSize: 'large', phone: number, contactPermission: true });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id as string;
}
const invite = async (clinic: Clinic, patientId: string) => (await call(clinic.staff, 'POST', `${ops}/patients/${patientId}/invite`, {})).body.invite as string;
const newLogin = async () => (await call(null, 'POST', auth + '/register-patient', { username: unique('patient'), password }, headers())).body.token as string;
const connect = (login: string, body: object) => call(login, 'POST', auth + '/patient/clinics/connect', body, headers());
const details = async (login: string, token: string) => (await call(login, 'POST', auth + '/patient/invite/details', { invite: token }, headers())).body;
const queue = async (clinic: Clinic) => (await call(clinic.doctor, 'GET', access + '/requests')).body;
const review = (clinic: Clinic, id: string, body: object) => call(clinic.doctor, 'POST', `${access}/requests/${id}/review`, body);
const open = (login: string, clinic: Clinic) => call(login, 'POST', `${auth}/patient/clinics/${clinic.id}/open`, {}, headers());
const directory = async (login: string) => (await call(login, 'GET', auth + '/patient/clinics', undefined, headers())).body;

let clinic: Clinic;
beforeAll(async () => { clinic = await newClinic(); });

it('a private invitation needs no phone, survives a repeat, and stays bound to its record', async () => {
  const mine = await addRecord(clinic, 'Fictional bound record'), other = await addRecord(clinic, 'Fictional same phone');
  const token = await invite(clinic, mine), login = await newLogin();
  expect(await details(login, token)).toMatchObject({ status: 'new', phoneRequired: false });
  expect((await connect(login, { invite: token })).status).toBe(202);
  // A double tap or a lost reply gets the same answer, and there is still one request.
  expect((await connect(login, { invite: token })).body.status).toBe('pending');
  expect(await details(login, token)).toMatchObject({ status: 'pending' });
  const { requests } = await queue(clinic);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ invitedRecordId: mine, phone, phoneVerified: false });

  // Pending shows a status and nothing else.
  expect((await open(login, clinic)).status).toBe(404);
  expect((await directory(login)).clinics).toEqual([]);

  const stranger = await newLogin();
  expect(await details(stranger, token)).toMatchObject({ status: 'used' });
  const reuse = await connect(stranger, { invite: token });
  expect(reuse.status).toBe(401);
  expect(reuse.body.error.message).toContain('already been used');

  expect((await review(clinic, requests[0].id, { decision: 'approve', patientId: other })).status).toBe(400);
  expect((await review(clinic, requests[0].id, { decision: 'approve', patientId: mine })).body.status).toBe('approved');
  expect((await directory(login)).requests).toEqual([{ id: requests[0].id, name: 'My clinic', status: 'approved' }]);
  expect(await details(login, token)).toMatchObject({ status: 'approved', clinicId: clinic.id });
  const scope = (await open(login, clinic)).body.token;
  expect((await call(scope, 'GET', '/api/p/home')).body.patient.name).toBe('Fictional bound record');
  expect((await review(clinic, requests[0].id, { decision: 'decline' })).status).toBeGreaterThanOrEqual(400);
});

it('expired and replaced invitations each say so', async () => {
  const id = await addRecord(clinic, 'Fictional late record'), login = await newLogin();
  const first = await invite(clinic, id), second = await invite(clinic, id);
  expect(await details(login, first)).toMatchObject({ status: 'used' });
  await pool.query("update account_invites set expires_at=now()-interval '1 minute' where patient_id=$1 and used_at is null", [id]);
  expect(await details(login, second)).toMatchObject({ status: 'expired' });
  const late = await connect(login, { invite: second });
  expect(late.status).toBe(401);
  expect(late.body.error.message).toContain('expired');
  expect((await directory(login)).requests).toEqual([]);
});

it('the clinic code needs a phone, matches nothing by itself, and a private invitation then binds the request', async () => {
  const code = (await call(clinic.staff, 'POST', access + '/invite-code', {})).body.code;
  const a = await addRecord(clinic, 'Fictional twin A'), b = await addRecord(clinic, 'Fictional twin B'), far = await addRecord(clinic, 'Fictional other phone', '+910000000055');
  const login = await newLogin();
  expect(await details(login, code)).toMatchObject({ status: 'new', phoneRequired: true });
  expect((await connect(login, { invite: code })).status).toBe(400);
  expect((await connect(login, { invite: code, phone })).status).toBe(202);
  expect((await connect(login, { invite: code, phone })).status).toBe(202);
  let q = await queue(clinic);
  expect(q.requests).toHaveLength(1);
  expect(q.requests[0].invitedRecordId).toBeNull();
  // The doctor sees every open record, not a guess made from the phone number.
  expect(q.records.map((r: { id: string }) => r.id)).toEqual(expect.arrayContaining([a, b, far]));
  expect((await review(clinic, q.requests[0].id, { decision: 'approve', patientId: far })).status).toBe(400);

  expect((await connect(login, { invite: await invite(clinic, a) })).status).toBe(202);
  q = await queue(clinic);
  expect(q.requests).toHaveLength(1);
  expect(q.requests[0].invitedRecordId).toBe(a);
  const second = await invite(clinic, b);
  expect((await connect(login, { invite: second })).status).toBe(409);
  // The refused invitation is not spent.
  expect(await details(await newLogin(), second)).toMatchObject({ status: 'new' });
  expect((await review(clinic, q.requests[0].id, { decision: 'decline' })).body.status).toBe('declined');
  expect((await open(login, clinic)).status).toBe(404);
  // A declined patient can be invited again.
  expect((await connect(login, { invite: second })).status).toBe(202);
});

it('a doctor cannot approve a record from another clinic', async () => {
  const away = await newClinic(), foreign = await addRecord(away, 'Fictional foreign record'), own = await addRecord(clinic, 'Fictional home record');
  const login = await newLogin();
  await connect(login, { invite: await invite(clinic, own) });
  const request = (await queue(clinic)).requests.find((r: { invitedRecordId: string }) => r.invitedRecordId === own);
  expect((await review(clinic, request.id, { decision: 'approve', patientId: foreign })).status).toBeGreaterThanOrEqual(400);
  expect((await review(away, request.id, { decision: 'approve', patientId: own })).status).toBe(404);
  expect((await queue(clinic)).records.some((r: { id: string }) => r.id === foreign)).toBe(false);
  expect((await open(login, clinic)).status).toBe(404);
});

it('simultaneous requests from one account leave one pending request', async () => {
  const code = (await call(clinic.staff, 'POST', access + '/invite-code', {})).body.code, login = await newLogin();
  const replies = await Promise.all(Array.from({ length: 5 }, () => connect(login, { invite: code, phone })));
  expect(replies.map(r => r.status)).toEqual([202, 202, 202, 202, 202]);
  expect((await directory(login)).requests).toHaveLength(1);
});

it('a doctor can undo a wrong approval, and the record can then go to the right account', async () => {
  const home = await newClinic(), away = await newClinic();
  const record = await addRecord(home, 'Fictional mixed up record'), elsewhere = await addRecord(away, 'Fictional second record');
  const approve = async (at: Clinic, login: string, id: string) => {
    expect((await connect(login, { invite: await invite(at, id) })).status).toBe(202);
    const request = (await queue(at)).requests.find((r: { invitedRecordId: string }) => r.invitedRecordId === id);
    expect((await review(at, request.id, { decision: 'approve', patientId: id })).status).toBe(200);
  };
  const share = async (token: string) => {
    const r = await call(token, 'POST', '/api/p/consent', { purpose: 'caregiver_share', granted: true, caregiverName: 'Fictional relative', relation: 'daughter', canAct: true });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return /t=([\w-]{43})/.exec(JSON.stringify(r.body))![1]!;
  };
  const end = (token: string, id: string) => call(token, 'POST', `${access}/patients/${id}/disconnect`, {});
  const sees = async (token: string) => (await call(token, 'GET', '/api/p/home')).status;

  const wrong = await newLogin();
  await approve(home, wrong, record);
  await approve(away, wrong, elsewhere);
  const scope = (await open(wrong, home)).body.token, other = (await open(wrong, away)).body.token;
  const relative = await share(scope), otherRelative = await share(other);
  await pool.query("insert into caregivers(clinic_id,patient_id,name,relation,language,created_at) values($1,$2,'Fictional earlier relative','son','en',now()-interval '1 day')", [home.id, record]);
  expect([await sees(scope), await sees(relative)]).toEqual([200, 200]);

  // Only a doctor of that clinic may do it.
  expect((await end(home.staff, record)).status).toBe(403);
  expect((await end(away.doctor, record)).status).toBe(404);
  expect(await sees(scope)).toBe(200);

  expect((await end(home.doctor, record)).status).toBe(200);
  expect([await sees(scope), await sees(relative)]).toEqual([401, 401]);
  expect((await open(wrong, home)).status).toBe(404);
  expect((await pool.query('select name from caregivers where patient_id=$1 and revoked_at is null', [record])).rows).toEqual([{ name: 'Fictional earlier relative' }]);
  // The same account keeps its other clinic, and no longer lists this one.
  expect([await sees(other), await sees(otherRelative)]).toEqual([200, 200]);
  expect(await directory(wrong)).toMatchObject({ clinics: [{ id: away.id }], requests: [{ status: 'approved' }] });
  expect((await end(home.doctor, record)).status).toBe(404);

  const right = await newLogin();
  await approve(home, right, record);
  expect(await sees((await open(right, home)).body.token)).toBe(200);
  expect((await open(wrong, home)).status).toBe(404);
});
