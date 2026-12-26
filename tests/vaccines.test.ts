import { afterAll, describe, expect, it } from 'vitest';
import type { PatientVaccines, VaccineDose, VaccineListRow } from '../shared/types.ts';
import { addDays } from '../server/domain/dates.ts';
import { vaccineItem } from '../server/domain/vaccines.ts';
import { startApp } from './helpers.ts';

const { call, demo, stop } = startApp();
afterAll(stop);

const TODAY = '2026-12-26';
const dose = (on: string): VaccineDose => ({ on, from: 'recorded' });

describe('Vaccine rules', () => {
  it('asks about the flu vaccine every year at any adult age', () => {
    expect(vaccineItem('flu_vaccine', 30, [], TODAY)).toMatchObject({ status: 'due', dueOn: null, last: null });
    expect(vaccineItem('flu_vaccine', 30, [dose('2026-06-01')], TODAY)).toBeNull();
    expect(vaccineItem('flu_vaccine', 30, [dose('2026-01-10')], TODAY)).toMatchObject({ status: 'coming_up', dueOn: '2027-01-10' });
    // The newest dose counts, whatever the order.
    expect(vaccineItem('flu_vaccine', 30, [dose('2026-06-01'), dose('2024-06-01')], TODAY)).toBeNull();
  });

  it('starts the other two at 50, and finishes a started course at any age', () => {
    for (const vaccine of ['pneumococcal_vaccine', 'shingles_vaccine'] as const) {
      expect(vaccineItem(vaccine, 49, [], TODAY)).toBeNull();
      expect(vaccineItem(vaccine, 50, [], TODAY)).toMatchObject({ dose: 1, status: 'due' });
    }
    expect(vaccineItem('shingles_vaccine', 45, [dose('2026-10-01')], TODAY)).toMatchObject({ dose: 2, dueOn: '2026-12-01', status: 'due' });
  });

  it('asks for the second shingles dose after 2 months, says when it is late, and stops after it', () => {
    expect(vaccineItem('shingles_vaccine', 70, [dose('2026-11-20')], TODAY)).toMatchObject({ status: 'coming_up', dueOn: '2027-01-20' });
    expect(vaccineItem('shingles_vaccine', 70, [dose('2026-12-10')], TODAY)).toBeNull();
    expect(vaccineItem('shingles_vaccine', 70, [dose('2026-01-10')], TODAY)!.reason).toContain('More than 6 months');
    expect(vaccineItem('shingles_vaccine', 70, [dose('2026-01-10'), dose('2026-04-10')], TODAY)).toBeNull();
    // The same dose entered twice is one dose.
    expect(vaccineItem('shingles_vaccine', 70, [dose('2026-10-01'), dose('2026-10-01')], TODAY)).toMatchObject({ dose: 2 });
  });

  it('asks which pneumonia vaccine was given a year later', () => {
    expect(vaccineItem('pneumococcal_vaccine', 70, [dose('2026-06-01')], TODAY)).toBeNull();
    expect(vaccineItem('pneumococcal_vaccine', 70, [dose('2025-06-01')], TODAY)!.reason).toContain('PCV20');
  });
});

describe('Vaccines to discuss', () => {
  async function open(name: string) {
    const box = await demo();
    const { id, patientToken } = box.patient(name);
    const base = `/api/clinic/patients/${id}/vaccines`;
    return {
      box, id, patientToken, base,
      get: async () => (await call<PatientVaccines>(box.doctor, 'GET', base)).body,
      decide: (body: object, token = box.doctor) => call(token, 'POST', `${base}/decide`, body),
      plan: (vaccine: string, token = box.doctor) => call<{ planId: string }>(token, 'POST', `${base}/plan`, { vaccine }),
      today: (await box.detail(name)).today,
    };
  }
  const names = (v: PatientVaccines) => v.items.map((i) => i.vaccine);

  it('leaves out what is on a plan and what was done', async () => {
    const kamala = await open('Kamala');
    const seen = await kamala.get();
    expect(names(seen)).toEqual(['pneumococcal_vaccine', 'shingles_vaccine']);
    expect(seen.onPlan).toMatchObject([{ vaccine: 'flu_vaccine', draft: false }]);
    expect(seen.items[0]!.source.url).toMatch(/^https:/);
    // Venkatesh had the pneumonia vaccine confirmed last week.
    const venkatesh = (await call<PatientVaccines>(kamala.box.doctor, 'GET', `/api/clinic/patients/${kamala.box.patient('Venkatesh').id}/vaccines`)).body;
    expect(names(venkatesh)).toEqual(['flu_vaccine', 'shingles_vaccine']);
  });

  it('goes on one draft, and the patient sees it only after approval', async () => {
    const p = await open('Kamala');
    const before = await p.box.home(p.patientToken);
    const first = await p.plan('shingles_vaccine');
    expect(first.status).toBe(201);
    expect((await p.plan('shingles_vaccine')).status).toBe(409);
    expect((await p.plan('flu_vaccine')).status).toBe(409);
    expect((await p.plan('pneumococcal_vaccine')).body.planId).toBe(first.body.planId);
    expect(await p.get()).toMatchObject({ items: [], onPlan: expect.arrayContaining([expect.objectContaining({ vaccine: 'shingles_vaccine', draft: true })]) });
    expect(JSON.stringify(await p.box.home(p.patientToken))).toBe(JSON.stringify(before));
    // A draft that is dropped puts them back.
    await call(p.box.doctor, 'POST', `/api/clinic/plans/${first.body.planId}/discard`, {});
    expect(names(await p.get())).toEqual(['pneumococcal_vaccine', 'shingles_vaccine']);
  });

  it('brings the second dose back 2 months after the first was confirmed', async () => {
    const p = await open('Farida');
    const task = await p.box.task('Farida', 'shingles_vaccine');
    expect((await call(p.box.coordinator, 'POST', `/api/clinic/tasks/${task.id}/transition`, { to: 'confirmed' })).status).toBe(200);
    expect(names(await p.get())).not.toContain('shingles_vaccine');
    await call(p.box.doctor, 'POST', '/api/clinic/demo/advance', { days: 40 });
    const item = (await p.get()).items.find((i) => i.vaccine === 'shingles_vaccine')!;
    expect(item).toMatchObject({ dose: 2, status: 'coming_up', last: { from: 'task' } });
    // The planned task keeps the date of the second dose.
    await p.plan('shingles_vaccine');
    const tasks = (await p.box.detail('Farida')).tasks.filter((t) => t.templateKey === 'shingles_vaccine');
    expect(tasks.find((t) => t.state === 'suggested')!.dueOn).toBe(item.dueOn);
  });

  it('records an earlier dose and counts from its date', async () => {
    const p = await open('Joseph');
    const body = { vaccine: 'shingles_vaccine', reason: 'already_given' };
    expect((await p.decide(body)).status).toBe(400);
    expect((await p.decide({ ...body, givenOn: addDays(p.today, 1) })).status).toBe(400);
    expect((await p.decide({ ...body, givenOn: addDays(p.today, -100) })).status).toBe(201);
    expect((await p.get()).items.find((i) => i.vaccine === 'shingles_vaccine')).toMatchObject({ dose: 2, status: 'due', last: { from: 'recorded' } });
  });

  it('takes a vaccine off the list for the time each reason says, and can be undone', async () => {
    const p = await open('Joseph');
    expect((await p.decide({ vaccine: 'flu_vaccine', reason: 'complete' })).status).toBe(400);
    expect((await p.decide({ vaccine: 'flu_vaccine', reason: 'later', givenOn: p.today })).status).toBe(400);
    await p.decide({ vaccine: 'flu_vaccine', reason: 'later', note: 'Has a cold today' });
    await p.decide({ vaccine: 'shingles_vaccine', reason: 'not_suitable' });
    let seen = await p.get();
    expect(names(seen)).toEqual(['pneumococcal_vaccine']);
    expect(seen.decisions).toHaveLength(2);
    await call(p.box.doctor, 'POST', '/api/clinic/demo/advance', { days: 60 });
    await call(p.box.doctor, 'POST', '/api/clinic/demo/advance', { days: 35 });
    seen = await p.get();
    expect(names(seen)).toEqual(['flu_vaccine', 'pneumococcal_vaccine']);
    const [left] = seen.decisions;
    expect((await call(p.box.doctor, 'POST', `/api/clinic/vaccine-decisions/${left!.id}/undo`, {})).status).toBe(200);
    expect((await call(p.box.doctor, 'POST', `/api/clinic/vaccine-decisions/${left!.id}/undo`, {})).status).toBe(404);
    expect(names(await p.get())).toContain('shingles_vaccine');
    // The history holds codes, never the note.
    expect(JSON.stringify((await p.box.detail('Joseph')).audit)).not.toContain('cold');
  });

  it('lets only the doctor decide, and keeps clinics and patients out', async () => {
    const p = await open('Kamala');
    const other = await demo();
    expect((await call(p.box.coordinator, 'GET', p.base)).status).toBe(200);
    expect((await p.plan('shingles_vaccine', p.box.coordinator)).status).toBe(403);
    expect((await p.decide({ vaccine: 'shingles_vaccine', reason: 'later' }, p.box.coordinator)).status).toBe(403);
    expect((await call(p.patientToken, 'GET', p.base)).status).toBe(403);
    expect((await call(other.doctor, 'GET', p.base)).status).toBe(404);
    expect((await p.plan('shingles_vaccine', other.doctor)).status).toBe(404);
    await p.decide({ vaccine: 'shingles_vaccine', reason: 'later' });
    const [made] = (await p.get()).decisions;
    expect((await call(other.doctor, 'POST', `/api/clinic/vaccine-decisions/${made!.id}/undo`, {})).status).toBe(404);
  });

  it('lists started courses first, then the next visit', async () => {
    const p = await open('Shanta');
    await call(p.box.doctor, 'POST', '/api/clinic/operations/appointments', { patientId: p.id, day: addDays(p.today, 3), slot: '10:00', purpose: 'follow_up' });
    const joseph = p.box.patient('Joseph').id;
    await call(p.box.doctor, 'POST', `/api/clinic/patients/${joseph}/vaccines/decide`, { vaccine: 'shingles_vaccine', reason: 'already_given', givenOn: addDays(p.today, -90) });
    const { patients } = (await call<{ patients: VaccineListRow[] }>(p.box.doctor, 'GET', '/api/clinic/vaccines')).body;
    expect(patients.slice(0, 2).map((r) => r.patientName)).toEqual(['Joseph Mathew', 'Shanta Kulkarni']);
    expect(patients[1]!.nextVisitOn).toBe(addDays(p.today, 3));
  });
});
