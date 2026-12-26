import { afterAll, describe, expect, it } from 'vitest';
import type { ClinicFollowUp, ClinicReview, ClinicWeek, StaffName, TaskState, Worklist, WorklistItem } from '../shared/types.ts';
import { addDays } from '../server/domain/dates.ts';
import { actBy, clearedOn, isDrifting, reviewWeeks, taskExceptions, USUAL_DAYS, type Calendar, type Exception } from '../server/domain/review.ts';
import { startApp, type Sandbox } from './helpers.ts';

const { call, demo, pool, stop } = startApp();
afterAll(stop);

// 26 December 2026 is a Saturday.
const calendar: Calendar = { openDays: USUAL_DAYS, closedDays: new Set(['2026-12-25']) };
const TODAY = '2026-12-26';

describe('Weekly review rules', () => {
  it('counts two working days, without Sundays and closed days', () => {
    expect(actBy('2026-12-21', calendar)).toBe('2026-12-23');
    expect(actBy('2026-12-24', calendar)).toBe('2026-12-28');
    expect(actBy('2026-12-27', calendar)).toBe('2026-12-29');
  });

  const task = (dueOn: string | null, events: Array<[TaskState, string]>, unreachableOn: string | null = null) =>
    taskExceptions({ id: 't', patientId: 'p', dueOn, events: events.map(([to, on]) => ({ to, on })), unreachableOn }, TODAY)
      .map(({ openedOn, settledOn, open }) => ({ openedOn, settledOn, open }));

  it('opens an item for each time a task needed staff', () => {
    expect(task('2026-12-30', [['approved', '2026-12-10']])).toEqual([]);
    expect(task(null, [['approved', '2026-12-10']])).toEqual([]);
    // Saying "clear" or arranging it does not settle a late task.
    expect(task('2026-12-15', [['approved', '2026-12-10'], ['understood', '2026-12-17'], ['arranged', '2026-12-18']])).toEqual([{ openedOn: '2026-12-16', settledOn: null, open: true }]);
    // Late, then help asked, then late again, then done and confirmed.
    expect(task('2026-12-15', [['approved', '2026-12-10'], ['needs_help', '2026-12-18'], ['arranged', '2026-12-19'], ['done_reported', '2026-12-21'], ['confirmed', '2026-12-22']])).toEqual([
      { openedOn: '2026-12-16', settledOn: '2026-12-18', open: false },
      { openedOn: '2026-12-18', settledOn: '2026-12-19', open: false },
      { openedOn: '2026-12-19', settledOn: '2026-12-21', open: false },
      { openedOn: '2026-12-21', settledOn: '2026-12-22', open: false },
    ]);
    // Done on the due date: never late.
    expect(task('2026-12-15', [['approved', '2026-12-10'], ['done_reported', '2026-12-15'], ['confirmed', '2026-12-15']])).toHaveLength(1);
    // Nobody can be reached: the outcome is known, and it still needs someone.
    expect(task('2026-12-15', [['approved', '2026-12-10']], '2026-12-17')).toEqual([{ openedOn: '2026-12-16', settledOn: '2026-12-17', open: true }]);
  });

  it('takes a named step as cleared only while its date still lies ahead of the item', () => {
    const item: Exception = { key: 'task:t', patientId: 'p', openedOn: '2026-12-21', settledOn: '2026-12-24', open: false };
    const step = (on: string, nextOn: string, key = 'task:t') => ({ key, patientId: 'p', on, nextOn });
    expect(clearedOn(item, [])).toBe('2026-12-24');
    expect(clearedOn(item, [step('2026-12-22', '2026-12-28')])).toBe('2026-12-22');
    expect(clearedOn(item, [step('2026-12-15', '2026-12-18')])).toBe('2026-12-24');
    expect(clearedOn(item, [step('2026-12-15', '2026-12-23')])).toBe('2026-12-21');
    expect(clearedOn(item, [step('2026-12-22', '2026-12-28', 'task:other')])).toBe('2026-12-24');
    expect(clearedOn({ ...item, key: 'callback:c' }, [step('2026-12-22', '2026-12-28')])).toBe('2026-12-22');
  });

  it('gives a verdict on finished weeks only', () => {
    const item = (openedOn: string, settledOn: string | null): Exception => ({ key: `task:${openedOn}`, patientId: 'p', openedOn, settledOn, open: !settledOn });
    const weeks = reviewWeeks({
      items: [item('2026-12-15', '2026-12-16'), item('2026-12-07', null), item('2026-12-24', null)],
      steps: [], startedOn: '2026-12-01',
      recommended: [{ patientId: 'p', on: '2026-12-14' }, { patientId: 'p', on: '2026-12-15' }, { patientId: 'p', on: '2026-12-08' }],
    }, calendar, TODAY, 8);
    expect(weeks.map((w) => [w.from, w.result, w.recommended, w.onTime, w.due])).toEqual([
      ['2026-12-21', 'running', 0, 0, 0],
      ['2026-12-14', 'kept', 1, 1, 1],
      ['2026-12-07', 'missed', 1, 0, 1],
    ]);
  });

  it('flags three missed weeks in a row, and skips weeks the clinic was closed', () => {
    const week = (result: ClinicWeek['result']) => ({ result }) as ClinicWeek;
    const run = (...results: ClinicWeek['result'][]) => isDrifting(results.map(week));
    expect(run('running', 'missed', 'missed', 'missed', 'kept')).toBe(true);
    expect(run('running', 'missed', 'closed', 'missed', 'missed')).toBe(true);
    expect(run('running', 'missed', 'missed')).toBe(false);
    expect(run('running', 'missed', 'missed', 'kept', 'missed')).toBe(false);
  });
});

const worklist = async (box: Sandbox) => (await call<Worklist>(box.doctor, 'GET', '/api/clinic/worklist')).body;
const review = async (box: Sandbox) => (await call<ClinicReview>(box.doctor, 'GET', '/api/clinic/review')).body;
const setStep = (token: string, item: WorklistItem | string, ownerId: string, nextOn: string) =>
  call(token, 'POST', '/api/clinic/work/step', { key: typeof item === 'string' ? item : item.key, ownerId, nextOn });

describe('Named owners', () => {
  it('names a person and a day for any item, and shows them everywhere', async () => {
    const box = await demo();
    const { staff } = (await call<{ staff: StaffName[] }>(box.coordinator, 'GET', '/api/clinic/staff')).body;
    const asha = staff.find((s) => s.role === 'doctor')!;
    const { items, today } = await worklist(box);
    for (const type of ['task', 'message', 'plan'] as const) {
      const item = items.find((i) => i.type === type)!;
      expect(item.owner).toBeUndefined();
      expect((await setStep(box.coordinator, item, asha.id, addDays(today, 1))).status, type).toBe(201);
      expect((await worklist(box)).items.find((i) => i.key === item.key)).toMatchObject({ assignee: 'doctor', owner: { id: asha.id, name: asha.name, nextOn: addDays(today, 1) } });
    }
    const task = items.find((i) => i.type === 'task')!;
    const detail = await box.detail(task.patientName);
    expect(detail.tasks.find((t) => t.id === task.taskId)!.owner!.name).toBe(asha.name);
    expect(detail.audit[0]).toMatchObject({ action: 'work.step', detail: { owner: asha.name } });
  });

  it('refuses past days, other clinics, closed items and patients', async () => {
    const box = await demo();
    const other = await demo();
    const { items, today } = await worklist(box);
    const item = items.find((i) => i.type === 'message')!;
    const { staff } = (await call<{ staff: StaffName[] }>(box.doctor, 'GET', '/api/clinic/staff')).body;
    const theirs = (await call<{ staff: StaffName[] }>(other.doctor, 'GET', '/api/clinic/staff')).body.staff[0]!;
    const owner = staff[0]!.id;
    expect((await setStep(box.doctor, item, owner, addDays(today, -1))).status).toBe(400);
    expect((await setStep(box.doctor, item, theirs.id, today)).status).toBe(404);
    expect((await setStep(other.doctor, item, theirs.id, today)).status).toBe(404);
    expect((await setStep(box.doctor, 'task:nope', owner, today)).status).toBe(400);
    expect((await setStep(box.start.demoPatients[0]!.patientToken, item, owner, today)).status).toBe(403);
    await call(box.doctor, 'POST', `/api/clinic/messages/${item.messageId}/resolve`, {});
    expect((await setStep(box.doctor, item, owner, today)).status).toBe(404);
  });
});

describe('Missed visits', () => {
  const ops = '/api/clinic/operations/appointments';
  async function missed(name = 'Joseph') {
    const box = await demo();
    const patientId = box.patient(name).id;
    const { today } = await worklist(box);
    const visit = (await call<{ id: string }>(box.doctor, 'POST', ops, { patientId, day: today, slot: '10:00', purpose: 'follow_up' })).body.id;
    await call(box.doctor, 'POST', '/api/clinic/demo/advance', { days: 1 });
    const markMissed = () => call(box.doctor, 'PATCH', `${ops}/${visit}`, { status: 'no_show' });
    return { box, patientId, today: addDays(today, 1), visit, markMissed, item: async () => (await worklist(box)).items.find((i) => i.key === `visit:${visit}`) };
  }

  it('puts a no-show on the list until the visit is booked again', async () => {
    const m = await missed();
    expect(await m.item()).toBeUndefined();
    expect((await m.markMissed()).status).toBe(200);
    expect(await m.item()).toMatchObject({ type: 'visit', reason: 'visit_missed', nextAction: 'rebook', dueOn: null, missedVisit: { id: m.visit, reason: null } });
    expect((await m.item())!.reasonText).toContain('Ask why');
    expect((await call(m.box.coordinator, 'POST', `${ops}/${m.visit}/missed`, { reason: 'transport' })).status).toBe(200);
    expect((await m.item())!.reasonText).toContain('could not travel');
    await call(m.box.doctor, 'POST', ops, { patientId: m.patientId, day: addDays(m.today, 3), slot: '10:00', purpose: 'follow_up' });
    expect(await m.item()).toBeUndefined();
    expect((await call(m.box.doctor, 'POST', `${ops}/${m.visit}/missed`, { reason: 'other' })).status).toBe(404);
  });

  it('can be closed with a reason, and is not added when another visit is already booked', async () => {
    const first = await missed();
    await first.markMissed();
    expect((await call(first.box.doctor, 'POST', `${ops}/${first.visit}/missed`, {})).status).toBe(400);
    const other = await demo();
    expect((await call(other.doctor, 'POST', `${ops}/${first.visit}/missed`, { reason: 'other' })).status).toBe(404);
    await call(first.box.doctor, 'POST', `${ops}/${first.visit}/missed`, { reason: 'not_wanted', close: true });
    expect(await first.item()).toBeUndefined();

    const second = await missed();
    await call(second.box.doctor, 'POST', ops, { patientId: second.patientId, day: addDays(second.today, 3), slot: '10:00', purpose: 'follow_up' });
    await second.markMissed();
    expect(await second.item()).toBeUndefined();
  });
});

describe('Weekly review', () => {
  it('lists what is stuck and what has no owner, and a named step moves an item off both', async () => {
    const box = await demo();
    const before = await review(box);
    expect(before.weeks[0]).toMatchObject({ result: 'running' });
    // Harbhajan's blood count was due 9 days ago and nobody has called about it.
    const task = await box.task('Harbhajan', 'cbc_test');
    const late = before.stuck.find((i) => i.key === `task:${task.id}`)!;
    expect(late.openedOn).toBe(addDays(before.today, -8));
    expect(before.unowned.some((i) => before.stuck.some((s) => s.key === i.key))).toBe(false);
    const { staff } = (await call<{ staff: StaffName[] }>(box.doctor, 'GET', '/api/clinic/staff')).body;
    await setStep(box.doctor, late.key, staff[0]!.id, addDays(before.today, 1));
    const after = await review(box);
    expect(after.stuck.some((i) => i.key === late.key)).toBe(false);
    expect(after.owners).toEqual([{ name: staff[0]!.name, items: 1 }]);
    expect(after.weeks[0]!.cleared).toBe(before.weeks[0]!.cleared + 1);
    // The planned day passes and nothing happened.
    await call(box.doctor, 'POST', '/api/clinic/demo/advance', { days: 2 });
    expect((await review(box)).stuck.find((i) => i.key === late.key)).toMatchObject({ owner: { name: staff[0]!.name } });
  });

  it('flags a clinic after three missed weeks, for its admin only and without names', async () => {
    const admin = (await call(null, 'POST', '/api/workspace/start', {}, { 'x-forwarded-for': crypto.randomUUID() })).body.token as string;
    const clinic = (await call(admin, 'POST', '/api/workspace/clinics', { name: 'Quiet Clinic' })).body.id as string;
    const code = (await call(admin, 'POST', `/api/workspace/clinics/${clinic}/staff`, { name: 'Dr. Made Up', role: 'doctor' })).body.code as string;
    const doctor = (await call(null, 'POST', '/api/workspace/staff-login', { code })).body.sessions.doctor as string;
    const get = async () => (await call<{ clinics: ClinicFollowUp[] }>(admin, 'GET', '/api/workspace/review')).body.clinics;
    expect(await get()).toMatchObject([{ name: 'Quiet Clinic', drifting: false, open: 0, stuck: 0 }]);
    await call(doctor, 'POST', '/api/clinic/demo/advance', { days: 30 });
    const [quiet] = await get();
    expect(quiet!.drifting).toBe(true);
    expect(quiet!.weeks.filter((w) => w.result === 'missed').length).toBeGreaterThanOrEqual(3);
    expect(Object.keys(quiet!).sort()).toEqual(['drifting', 'id', 'name', 'open', 'stuck', 'weeks']);
    expect((await call(doctor, 'GET', '/api/workspace/review')).status).toBe(401);
    expect((await call(null, 'GET', '/api/workspace/review')).status).toBe(401);
  });

  it('does not bring back visits missed before this release', async () => {
    const box = await demo();
    const patient = box.start.demoPatients[0]!;
    const { today } = await worklist(box);
    const clinicId = (await call(box.doctor, 'GET', '/api/me')).body.clinic.id;
    await pool.query(`insert into appointments (clinic_id, patient_id, day, slot, purpose, status) values ($1, $2, $3, '10:00', 'follow_up', 'no_show')`, [clinicId, patient.id, addDays(today, -20)]);
    expect((await worklist(box)).items.some((i) => i.type === 'visit')).toBe(false);
  });
});
