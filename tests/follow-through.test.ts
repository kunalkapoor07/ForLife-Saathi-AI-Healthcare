import { afterAll, describe, expect, it } from 'vitest';
import type { ClinicTask, PatientHome, Worklist } from '../shared/types.ts';
import { addDays } from '../server/domain/dates.ts';
import { startApp } from './helpers.ts';

const { call, demo, pool, stop } = startApp();
afterAll(stop);

const today = async (token: string) => (await call(token, 'GET', '/api/me')).body.today as string;
const staffId = async (token: string, role: string) => (await call(token, 'GET', '/api/clinic/staff')).body.staff.find((s: { role: string }) => s.role === role).id as string;
const list = async (token: string) => (await call<Worklist>(token, 'GET', '/api/clinic/worklist')).body;

describe('travel help', () => {
  it('is taken up, arranged and shown to the patient, and a new request starts again', async () => {
    const box = await demo();
    const day = await today(box.doctor);
    const ownerId = await staffId(box.doctor, 'coordinator');
    const { id, token } = await box.newTask('Farida', 'eye_check', addDays(day, 10));
    const url = `/api/clinic/tasks/${id}/travel`;
    const arranging = { status: 'arranging', ownerId, nextOn: addDays(day, 2) };

    expect((await call(token, 'POST', `/api/p/tasks/${id}/transition`, { to: 'needs_help', helpReason: 'transport' })).status).toBeLessThan(300);

    const taken = await call<ClinicTask>(box.coordinator, 'POST', url, arranging);
    expect(taken.status).toBe(200);
    expect(taken.body.travel).toMatchObject({ status: 'arranging' });
    const seen = async () => (await call<PatientHome>(token, 'GET', '/api/p/home')).body.tasks.find((t) => t.id === id)!;
    expect((await seen()).travel).toMatchObject({ status: 'arranging' });
    expect((await list(box.coordinator)).items.find((i) => i.taskId === id)).toMatchObject({ travel: { status: 'arranging' }, owner: { id: ownerId, nextOn: addDays(day, 2) } });

    expect((await call(box.coordinator, 'POST', url, { status: 'arranged', ownerId, how: 'rocket', on: addDays(day, 10) })).status).toBe(400);
    expect((await call(box.coordinator, 'POST', url, { status: 'arranged', ownerId, how: 'taxi', on: addDays(day, -1) })).status).toBe(400);
    const arranged = await call<ClinicTask>(box.coordinator, 'POST', url, { status: 'arranged', ownerId, how: 'taxi', on: addDays(day, 10) });
    expect(arranged.body).toMatchObject({ state: 'arranged', travel: { status: 'arranged', how: 'taxi', on: addDays(day, 10) } });
    expect((await seen()).travel).toEqual({ status: 'arranged', how: 'taxi', on: addDays(day, 10) });

    await call(token, 'POST', `/api/p/tasks/${id}/transition`, { to: 'needs_help', helpReason: 'transport' });
    expect((await seen()).travel).toBeUndefined();
  });

  it('stays inside one clinic', async () => {
    const [box, other] = [await demo(), await demo()];
    const { id } = await box.newTask('Farida', 'eye_check');
    const ownerId = await staffId(other.doctor, 'coordinator');
    const nextOn = await today(other.doctor);
    expect((await call(other.doctor, 'POST', `/api/clinic/tasks/${id}/travel`, { status: 'arranging', ownerId, nextOn })).status).toBe(404);
    expect((await call(other.doctor, 'POST', `/api/clinic/tasks/${id}/teach-back`, { result: 'clear' })).status).toBe(404);
  });
});

describe('cancelled tasks', () => {
  it('tells the doctor who cancelled and why, until the doctor has seen it', async () => {
    const box = await demo();
    const { id } = await box.newTask('Farida', 'eye_check');
    const note = 'Done at the camp last month';
    expect((await call(box.coordinator, 'POST', `/api/clinic/tasks/${id}/transition`, { to: 'cancelled', note })).status).toBeLessThan(300);

    const [notice] = (await list(box.doctor)).cancelled.filter((c) => c.taskId === id);
    expect(notice).toMatchObject({ note });
    expect((await list(box.coordinator)).cancelled).toEqual([]);

    const seen = `/api/clinic/cancellations/${notice!.id}/seen`;
    expect((await call(box.coordinator, 'POST', seen, {})).status).toBe(403);
    await call((await demo()).doctor, 'POST', seen, {});
    expect((await list(box.doctor)).cancelled.some((c) => c.taskId === id)).toBe(true);
    expect((await call(box.doctor, 'POST', seen, {})).status).toBe(200);
    expect((await list(box.doctor)).cancelled.some((c) => c.taskId === id)).toBe(false);
    // The reason is for the doctor. The audit trail holds codes only.
    const { rows } = await pool.query('select detail::text as detail from audit_log where detail::text like $1', [`%${note}%`]);
    expect(rows).toEqual([]);
  });
});

describe('teach-back', () => {
  it('keeps the last answer on the task', async () => {
    const box = await demo();
    const { id } = await box.newTask('Farida', 'eye_check');
    const say = (result: string) => call<ClinicTask>(box.coordinator, 'POST', `/api/clinic/tasks/${id}/teach-back`, { result });
    expect((await say('not_clear')).body.teachBack).toMatchObject({ result: 'not_clear' });
    expect((await say('clear')).body.teachBack).toMatchObject({ result: 'clear' });
    expect((await say('perhaps')).status).toBe(400);
  });
});

describe('family phone number', () => {
  it('reaches staff only when given, and is erased when removed or when sharing stops', async () => {
    const box = await demo();
    const token = box.patient('Farida').patientToken;
    const share = await call(token, 'POST', '/api/p/consent', { purpose: 'caregiver_share', granted: true, caregiverName: 'Test Relative', relation: 'daughter', canAct: false, scheduleAccess: false, linkDays: 7, phone: '+91 98450 00000' });
    expect(share.status).toBeLessThan(300);
    const url = `/api/p/caregivers/${share.body.caregiver.id}`;
    const phone = async () => (await box.detail('Farida')).caregivers.find((c) => c.id === share.body.caregiver.id)?.phone;
    expect(await phone()).toMatch(/98450/);
    await call(token, 'PATCH', url, { phone: null });
    expect(await phone()).toBeNull();
    await call(token, 'PATCH', url, { phone: '+91 98450 00001' });
    expect(await phone()).toMatch(/00001/);
    expect((await call(token, 'POST', '/api/p/consent', { purpose: 'caregiver_share', granted: false, caregiverId: share.body.caregiver.id })).status).toBeLessThan(300);
    expect(await phone()).toBeNull();
    const { rows } = await pool.query("select detail::text as detail from audit_log where detail::text like '%98450%'");
    expect(rows).toEqual([]);
  });
});
