import { afterAll, describe, expect, it } from 'vitest';
import { hoursProblem, slotProblem } from '../shared/appointments.ts';
import type { Worklist, WorklistItem } from '../shared/types.ts';
import { addDays } from '../server/domain/dates.ts';
import { judgeCallback } from '../server/domain/worklist.ts';
import { startApp, type Sandbox } from './helpers.ts';

const { call, demo, pool, stop } = startApp();
afterAll(stop);
const ops = '/api/clinic/operations', patientOps = '/api/p/operations';

const worklist = async (box: Sandbox) => (await call<Worklist>(box.coordinator, 'GET', '/api/clinic/worklist')).body;
const mine = (list: Worklist, patientId: string) => list.items.filter((i) => i.patientId === patientId);
const withCallback = (items: WorklistItem[]) => items.filter((i) => i.callback);
const CALLS = ['call_now', 'call', 'try_other_time', 'arrange', 'answer'];

describe('booking rule', () => {
  const at = { slot: '10:00', minutes: 30 };
  const free = { blocked: [] as string[], booked: [], doctors: 2 };
  it.each([
    ['free', { patientId: 'p', doctorId: 'a' }, free, null],
    ['blocked', { patientId: 'p', doctorId: 'a' }, { ...free, blocked: ['10:15'] }, 'blocked'],
    ['same patient', { patientId: 'p', doctorId: 'a' }, { ...free, booked: [{ patientId: 'p', doctorId: 'b' }] }, 'patient_busy'],
    ['same doctor', { patientId: 'p', doctorId: 'a' }, { ...free, booked: [{ patientId: 'q', doctorId: 'a' }] }, 'doctor_busy'],
    ['other doctor free', { patientId: 'p', doctorId: 'a' }, { ...free, booked: [{ patientId: 'q', doctorId: 'b' }] }, null],
    ['second unassigned', { patientId: 'p', doctorId: null }, { ...free, booked: [{ patientId: 'q', doctorId: null }] }, 'unassigned_busy'],
    ['no doctor left for an unassigned visit', { patientId: 'p', doctorId: null }, { ...free, doctors: 1, booked: [{ patientId: 'q', doctorId: 'a' }] }, 'clinic_full'],
    ['a clinic without doctors holds one', { patientId: 'p', doctorId: null }, { ...free, doctors: 0 }, null],
  ])('%s', (_name, wanted, day, expected) => expect(slotProblem({ ...wanted, ...at }, { ...day, booked: day.booked.map((b) => ({ ...b, ...at })) })).toBe(expected));

  it('counts how long each visit takes', () => {
    const visit = (slot: string, minutes: number, patientId = 'q', doctorId = 'a') => ({ slot, minutes, patientId, doctorId });
    const wanted = visit('10:00', 30, 'p');
    const with_ = (...booked: ReturnType<typeof visit>[]) => slotProblem(wanted, { blocked: [], doctors: 2, booked });
    expect(with_(visit('09:30', 30), visit('10:30', 30))).toBeNull();
    expect(with_(visit('09:30', 45))).toBe('doctor_busy');
    expect(with_(visit('10:20', 10))).toBe('doctor_busy');
    // One other doctor can see both of these in turn, so a doctor is still free.
    expect(with_(visit('09:45', 30, 'q', 'b'), visit('10:15', 30, 'r', 'b'))).toBeNull();
    expect(slotProblem(wanted, { blocked: ['10:30', '09:45'], doctors: 2, booked: [] })).toBeNull();
  });

  it('warns outside clinic hours and on closed days', () => {
    const schedule = { hours: { days: [1, 2, 3, 4, 5, 6], opens: '09:00', closes: '18:00' }, closedDays: ['2027-01-26'] };
    const on = (day: string, slot: string) => hoursProblem(schedule, { day, slot, minutes: 30 });
    expect(on('2027-01-25', '17:30')).toBeNull();
    expect(on('2027-01-25', '17:45')).toBe('outside_hours');
    expect(on('2027-01-24', '10:00')).toBe('closed_weekday');
    expect(on('2027-01-26', '10:00')).toBe('closed_date');
    expect(hoursProblem({ hours: null, closedDays: [] }, { day: '2027-01-24', slot: '03:00', minutes: 30 })).toBeNull();
  });
});

describe('appointments', () => {
  it('does not book more visits at one time than there are doctors', async () => {
    const box = await demo();
    const [first, second] = box.start.demoPatients;
    const today = (await call(box.doctor, 'GET', '/api/me')).body.today;
    const doctorId = (await call(box.doctor, 'GET', `${ops}/doctors`)).body.doctors[0].id;
    const visit = { day: addDays(today, 5), slot: '15:15', purpose: 'follow_up' };
    expect((await call(box.doctor, 'POST', `${ops}/appointments`, { ...visit, patientId: first!.id, doctorId })).status).toBe(201);
    const full = await call(box.doctor, 'POST', `${ops}/appointments`, { ...visit, patientId: second!.id });
    expect(full.status).toBe(409);
    expect(full.body.error.message).toBe('Every doctor already has an appointment at that time.');
  });

  it('refuses changes from a stale screen and outcomes that cannot be true yet', async () => {
    const box = await demo();
    const patientId = box.start.demoPatients[0]!.id;
    const today = (await call(box.doctor, 'GET', '/api/me')).body.today;
    const visit = { day: addDays(today, 6), slot: '16:15', purpose: 'follow_up' };
    const { id } = (await call(box.doctor, 'POST', `${ops}/appointments`, { ...visit, patientId })).body;
    const path = `${ops}/appointments/${id}`;
    const read = async () => (await call(box.doctor, 'GET', `${ops}/appointments`)).body.appointments.find((a: { id: string }) => a.id === id);
    const { revision } = await read();

    expect((await call(box.doctor, 'PATCH', path, { status: 'completed' })).status).toBe(409);
    expect((await call(box.doctor, 'PATCH', path, { status: 'no_show' })).status).toBe(409);
    expect((await call(box.doctor, 'PATCH', path, { ...visit, slot: '17:15', revision })).status).toBe(200);
    expect((await call(box.coordinator, 'PATCH', path, { ...visit, slot: '12:15', revision })).status).toBe(409);
    expect((await call(box.coordinator, 'PATCH', path, { status: 'cancelled', revision })).status).toBe(409);
    expect(await read()).toMatchObject({ slot: '17:15', status: 'booked', revision: revision + 1 });

    const log = await pool.query("select detail from audit_log where patient_id=$1 and action='appointment.rescheduled'", [patientId]);
    expect(log.rows).toEqual([{ detail: { from: `${visit.day} 16:15`, to: `${visit.day} 17:15` } }]);

    // Time passing never records an outcome by itself.
    await call(box.doctor, 'POST', '/api/clinic/demo/advance', { days: 9 });
    await call(box.doctor, 'GET', `${ops}/reminders`);
    expect((await read()).status).toBe('booked');
    expect((await call(box.doctor, 'PATCH', path, { status: 'no_show', revision: revision + 1 })).status).toBe(200);
  });
});

describe('callbacks in the worklist', () => {
  it('describes a simulated call as simulated', () => {
    for (const reason of ['needs_help', 'no_answer', 'wrong_number'] as const) expect(judgeCallback(reason).reasonText).toMatch(/simulated/i);
    expect(judgeCallback('requested')).toMatchObject({ priority: 2, reason: 'callback_requested' });
    expect(judgeCallback('no_answer')).toMatchObject({ priority: 3, reason: 'reminder_unanswered' });
  });

  it('gives every open callback exactly one work item, on the call staff already have to make', async () => {
    const box = await demo(), other = await demo();
    for (const patient of box.start.demoPatients) {
      const before = mine(await worklist(box), patient.id);
      await call(patient.patientToken, 'POST', `${patientOps}/callback`, {});
      await call(patient.patientToken, 'POST', `${patientOps}/callback`, {});
      const after = mine(await worklist(box), patient.id);
      const hasCall = before.some((i) => CALLS.includes(i.nextAction));
      expect(withCallback(after)).toHaveLength(1);
      expect(withCallback(after)[0]!.type === 'callback').toBe(!hasCall);
      expect(withCallback(after)[0]!.priority).toBeLessThanOrEqual(2);
      expect(after).toHaveLength(before.length + (hasCall ? 0 : 1));
    }
    const list = await worklist(box);
    expect(list.counts.callbacks).toBe(box.start.demoPatients.length);
    expect(list.items.some((i) => i.type === 'callback')).toBe(true);
    expect(list.items.some((i) => i.type !== 'callback' && i.callback)).toBe(true);

    expect((await worklist(other)).counts.callbacks).toBe(0);
    const id = list.items.find((i) => i.callback)!.callback!.id;
    expect((await call(other.doctor, 'POST', `${ops}/callbacks/${id}/resolve`, {})).status).toBe(404);
    expect((await call(box.coordinator, 'POST', `${ops}/callbacks/${id}/resolve`, {})).status).toBe(200);
    expect((await worklist(box)).counts.callbacks).toBe(box.start.demoPatients.length - 1);
  });

  it('closes the callback when staff speak to the patient, and not before', async () => {
    const box = await demo();
    const patient = box.start.demoPatients[0]!;
    const today = (await call(box.doctor, 'GET', '/api/me')).body.today;
    const task = await box.newTask(patient.name, 'cbc_test', today);
    const open = async () => withCallback(mine(await worklist(box), patient.id)).length;
    const contact = (channel: string, outcome: string) => call(box.coordinator, 'POST', `/api/clinic/tasks/${task.id}/contact`, { channel, outcome });

    await call(task.token, 'POST', `${patientOps}/callback`, {});
    expect(await open()).toBe(1);
    expect((await contact('call', 'no_answer')).status).toBe(200);
    expect((await contact('whatsapp', 'reached')).status).toBe(200);
    expect(await open()).toBe(1);
    expect((await contact('call', 'reached')).status).toBe(200);
    expect(await open()).toBe(0);
  });

  it('ends bounded retries in one handoff, and a request from the patient outranks it', async () => {
    const box = await demo();
    const patient = box.start.demoPatients[0]!;
    const today = (await call(box.doctor, 'GET', '/api/me')).body.today;
    const task = await box.newTask(patient.name, 'cbc_test', today);
    await call(task.token, 'PUT', `${patientOps}/preferences`, { consent: true, window: 'morning' });
    const job = async () => (await call(box.doctor, 'GET', `${ops}/reminders`)).body.jobs.find((j: { task_id: string }) => j.task_id === task.id);
    const { id } = await job();
    for (const expected of ['queued', 'queued', 'handoff']) {
      expect((await call(box.doctor, 'POST', `${ops}/reminders/${id}/simulate`, { outcome: 'no_answer' })).body.status).toBe(expected);
      await call(box.doctor, 'POST', '/api/clinic/demo/advance', { days: 1 });
    }
    expect((await call(box.doctor, 'POST', `${ops}/reminders/${id}/simulate`, { outcome: 'no_answer' })).status).toBe(409);
    expect(withCallback(mine(await worklist(box), patient.id)).map((i) => i.callback!.reason)).toEqual(['no_answer']);
    await call(task.token, 'POST', `${patientOps}/callback`, {});
    expect(withCallback(mine(await worklist(box), patient.id)).map((i) => i.callback!.reason)).toEqual(['requested']);
    // No simulated outcome may change the care task itself.
    expect((await box.task(patient.name, 'cbc_test')).state).toBe('approved');
  });

  it('stops reminders on request and reports the visit apart from its reminder', async () => {
    const box = await demo();
    const patient = box.start.demoPatients[0]!;
    const today = (await call(box.doctor, 'GET', '/api/me')).body.today;
    await call(patient.patientToken, 'PUT', `${patientOps}/preferences`, { consent: true, window: 'morning' });
    const booked = await call(box.doctor, 'POST', `${ops}/appointments`, { patientId: patient.id, day: addDays(today, 1), slot: '18:45', purpose: 'follow_up' });
    const job = async () => (await call(patient.patientToken, 'GET', `${patientOps}/reminders`)).body.jobs.find((j: { appointment_id: string }) => j.appointment_id === booked.body.id);
    expect(await job()).toMatchObject({ appointment_status: 'booked' });
    await call(box.doctor, 'POST', '/api/clinic/demo/advance', { days: 1 });
    const now = await job();
    if (now.status === 'ready') await call(box.doctor, 'POST', `${ops}/reminders/${now.id}/simulate`, { outcome: 'stop' });
    else await call(patient.patientToken, 'PUT', `${patientOps}/preferences`, { consent: false, window: 'morning' });
    expect(await job()).toMatchObject({ status: 'cancelled', appointment_status: 'booked' });
    expect((await call(patient.patientToken, 'GET', `${patientOps}/preferences`)).body.consent).toBe(false);
  });
});
