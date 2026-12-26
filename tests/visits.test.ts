import { afterAll, describe, expect, it } from 'vitest';
import type { Appointment, Worklist } from '../shared/types.ts';
import { addDays } from '../server/domain/dates.ts';
import { startApp, type Sandbox } from './helpers.ts';

const { call, demo, pool, stop } = startApp();
afterAll(stop);
const ops = '/api/clinic/operations', patientOps = '/api/p/operations';

async function booked(box: Sandbox, slot = '15:00', extra = {}) {
  const patient = box.start.demoPatients[0]!;
  const { today } = (await call(box.doctor, 'GET', '/api/me')).body;
  const visit = { patientId: patient.id, day: addDays(today, 5), slot, purpose: 'follow_up', ...extra };
  const made = await call(box.doctor, 'POST', `${ops}/appointments`, visit);
  expect(made.status).toBe(201);
  const read = async (): Promise<Appointment> => (await call(box.doctor, 'GET', `${ops}/appointments`)).body.appointments.find((a: Appointment) => a.id === made.body.id);
  const reply = (token: string, value: string) => call(token, 'POST', `${patientOps}/appointments/${made.body.id}/reply`, { reply: value });
  const callback = async () => (await call<Worklist>(box.doctor, 'GET', '/api/clinic/worklist')).body.items.find((i) => i.patientId === patient.id && i.callback?.reason === 'change_visit');
  return { patient, visit, today, id: made.body.id as string, read, reply, callback };
}

describe('visit length', () => {
  it('keeps overlapping visits apart and lets the next one start when the last ends', async () => {
    const box = await demo();
    const doctorId = (await call(box.doctor, 'GET', `${ops}/doctors`)).body.doctors[0].id;
    const { visit, id, read } = await booked(box, '15:00', { doctorId, minutes: 45 });
    const other = { ...visit, patientId: box.start.demoPatients[1]!.id, minutes: 15 };
    expect(await read()).toMatchObject({ minutes: 45 });
    expect((await call(box.doctor, 'POST', `${ops}/appointments`, { ...other, slot: '15:30' })).status).toBe(409);
    expect((await call(box.doctor, 'POST', `${ops}/appointments`, { ...other, slot: '14:50' })).status).toBe(409);
    expect((await call(box.doctor, 'POST', `${ops}/appointments`, { ...other, slot: '15:45' })).status).toBe(201);
    // A longer visit may not run into the next one, and a time inside a visit cannot be blocked.
    expect((await call(box.doctor, 'PATCH', `${ops}/appointments/${id}`, { day: visit.day, slot: '15:00', purpose: 'follow_up', minutes: 60 })).status).toBe(409);
    expect((await call(box.doctor, 'POST', `${ops}/appointment-blocks`, { day: visit.day, slot: '15:30' })).status).toBe(409);
    expect((await call(box.doctor, 'POST', `${ops}/appointments`, { ...other, slot: '09:00', minutes: 7 })).status).toBe(400);
    // A page opened before lengths existed does not shorten the visit.
    expect((await call(box.doctor, 'PATCH', `${ops}/appointments/${id}`, { day: visit.day, slot: '11:00', purpose: 'follow_up' })).status).toBe(200);
    expect(await read()).toMatchObject({ slot: '11:00', minutes: 45 });
  });
});

describe('clinic hours', () => {
  it('saves hours and closed days for one clinic only, and never blocks a booking', async () => {
    const [box, other] = [await demo(), await demo()];
    const { visit } = await booked(box);
    const schedule = { hours: { days: [1, 2, 3], opens: '10:00', closes: '14:00' }, closedDays: [visit.day] };
    expect((await call(box.coordinator, 'PUT', `${ops}/schedule`, schedule)).status).toBe(200);
    expect((await call(box.doctor, 'GET', `${ops}/schedule`)).body).toEqual(schedule);
    expect((await call(other.doctor, 'GET', `${ops}/schedule`)).body.closedDays).toEqual([]);
    expect((await call(box.doctor, 'POST', `${ops}/appointments`, { ...visit, slot: '18:00' })).status).toBe(201);
    expect((await call(box.doctor, 'PUT', `${ops}/schedule`, { ...schedule, hours: { ...schedule.hours, closes: '09:00' } })).status).toBe(400);
    expect((await call(box.doctor, 'PUT', `${ops}/schedule`, { hours: null, closedDays: [] })).status).toBe(200);
    expect((await call(box.doctor, 'GET', `${ops}/schedule`)).body).toEqual({ hours: null, closedDays: [] });
    expect((await call(box.start.demoPatients[0]!.patientToken, 'PUT', `${ops}/schedule`, schedule)).status).toBeGreaterThanOrEqual(401);
  });
});

describe('the patient answers about a visit', () => {
  it('asks staff to call about a change, and stops asking when they will come', async () => {
    const box = await demo();
    const { patient, read, reply, callback, visit, id } = await booked(box);
    expect(await read()).toMatchObject({ patientReply: null });
    expect((await reply(patient.patientToken, 'change')).status).toBe(200);
    expect(await read()).toMatchObject({ patientReply: 'change', status: 'booked', slot: '15:00' });
    expect(await callback()).toBeDefined();
    expect((await reply(patient.patientToken, 'coming')).status).toBe(200);
    expect(await callback()).toBeUndefined();
    expect(await read()).toMatchObject({ patientReply: 'coming' });
    // An answer is about one time. Moving the visit asks again.
    await call(box.doctor, 'PATCH', `${ops}/appointments/${id}`, { ...visit, patientId: undefined, slot: '16:00' });
    expect(await read()).toMatchObject({ slot: '16:00', patientReply: null });
    const log = await pool.query("select detail from audit_log where patient_id=$1 and action='appointment.reply' order by at", [patient.id]);
    expect(log.rows).toHaveLength(2);
  });

  it('is only for that patient, and for a helper they allowed', async () => {
    const box = await demo();
    const { patient, reply, id } = await booked(box);
    expect((await reply(box.start.demoPatients[1]!.patientToken, 'coming')).status).toBe(404);
    const share = async (canAct: boolean, scheduleAccess: boolean) => (await call(patient.patientToken, 'POST', '/api/p/consent',
      { purpose: 'caregiver_share', granted: true, caregiverName: 'Asha', relation: 'daughter', canAct, scheduleAccess })).body.caregiver.token as string;
    expect((await reply(await share(true, false), 'coming')).status).toBe(403);
    expect((await reply(await share(false, true), 'coming')).status).toBe(403);
    expect((await reply(await share(true, true), 'coming')).status).toBe(200);
    await call(box.doctor, 'PATCH', `${ops}/appointments/${id}`, { status: 'cancelled' });
    expect((await reply(patient.patientToken, 'change')).status).toBe(404);
  });
});
