import { afterAll, describe, expect, it } from 'vitest';
import type { Metrics } from '../shared/types.ts';
import { metricsCsv, SMALL_DAY } from '../shared/metricsCsv.ts';
import { addDays } from '../server/domain/dates.ts';
import { startApp } from './helpers.ts';

const { call, demo, pool, stop } = startApp();
afterAll(stop);

async function clinic() {
  const box = await demo();
  const { today, clinic: { id } } = (await call(box.doctor, 'GET', '/api/me')).body as { today: string; clinic: { id: string } };
  const metrics = async (from: string, to: string) => (await call<Metrics>(box.doctor, 'GET', `/api/clinic/metrics?from=${from}&to=${to}`)).body;
  return { box, today, id, metrics };
}

describe('clinic metrics', () => {
  it('counts attendance over visits with an outcome, and says how many have none', async () => {
    const { box, today, id, metrics } = await clinic();
    const visit = (day: string, status: string, slot = '10:00') => pool.query(
      "insert into appointments(clinic_id,patient_id,day,slot,purpose,status) values($1,$2,$3,$4,'other',$5)", [id, box.patient('Farida').id, day, slot, status]);
    const day = addDays(today, -3);
    await visit(day, 'completed', '09:00');
    await visit(day, 'completed', '10:00');
    await visit(day, 'no_show', '11:00');
    await visit(day, 'cancelled', '12:00');
    await visit(day, 'booked', '13:00');
    await visit(addDays(day, -1), 'no_show'); // the day before the period
    await visit(addDays(day, 1), 'completed'); // the day after it
    const { appointments } = (await metrics(day, day)).operations;
    expect(appointments).toMatchObject({ completed: 2, noShow: 1, cancelled: 1, unrecorded: 1, attendance: { num: 2, den: 3 } });
  });

  it('uses whole days in India for reminders and engagement, and counts only patients on the list', async () => {
    const { box, today, id, metrics } = await clinic();
    const day = addDays(today, -40); // before anything the demo is seeded with
    const [farida, lakshmi] = [box.patient('Farida').id, box.patient('Lakshmi').id];
    const task = (await box.detail('Farida')).tasks[0]!.id;
    const job = await pool.query('insert into reminder_jobs(clinic_id,patient_id,task_id,scheduled_on) values($1,$2,$3,$4) returning id', [id, farida, task, day]);
    const attempt = (n: number, at: string, outcome: string) => pool.query(
      "insert into reminder_attempts(job_id,attempt,at,outcome,classification,status) values($1,$2,$3,$4,'uncertain','queued')", [job.rows[0].id, n, at, outcome]);
    await attempt(1, `${day}T00:00:00+05:30`, 'no_answer');
    await attempt(2, `${day}T23:59:59+05:30`, 'understood');
    await attempt(3, `${addDays(day, 1)}T00:00:00+05:30`, 'stop');
    const question = (patient: string, at: string) => pool.query(
      `insert into messages(clinic_id,patient_id,lang,via,intent,confidence,engine,handoff,urgent,at) values($1,$2,'en','text','task_list',1,'rules',false,false,$3)`, [id, patient, at]);
    await question(farida, `${day}T00:30:00+05:30`);
    await question(farida, `${day}T12:00:00+05:30`);
    await question(lakshmi, `${day}T12:00:00+05:30`);
    await question(lakshmi, `${addDays(day, -1)}T23:59:00+05:30`);

    const all = box.start.demoPatients.length;
    let { reminders, engagement } = (await metrics(day, day)).operations;
    expect(reminders).toMatchObject({ attempts: 2, response: { num: 1, den: 2 }, outcomes: { understood: 1, noAnswer: 1, stop: 0 } });
    expect(engagement).toMatchObject({ patients: 2, actions: 3, caregiverActions: 0, engaged: { num: 2 } });
    expect(engagement.engaged.den).toBeGreaterThanOrEqual(all);

    await call(box.doctor, 'POST', `/api/clinic/operations/patients/${lakshmi}/archive`, {});
    const before = engagement.engaged.den;
    ({ engagement } = (await metrics(day, day)).operations);
    expect(engagement).toMatchObject({ patients: 1, actions: 2, engaged: { num: 1, den: before - 1 } });
  });

  it('exports totals with their definitions and nothing about a patient', async () => {
    const { box, today, metrics } = await clinic();
    const m = await metrics(addDays(today, -28), today);
    const csv = metricsCsv(m);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe('metric,value,out_of,definition');
    expect(lines).toContain(`window_from,${m.window.from},,"First day counted, from midnight India time"`);
    expect(lines.some((line) => line.startsWith(`confirmed_tasks,${m.northStar.num},${m.northStar.den},`))).toBe(true);
    const patients = (await call(box.doctor, 'GET', '/api/clinic/patients')).body.patients as Array<{ id: string; name: string }>;
    for (const { id, name } of patients) {
      expect(csv).not.toContain(id);
      for (const part of name.split(' ')) expect(csv).not.toContain(part);
    }
    expect(csv).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
  });

  it('adds small days together and still accounts for every task', async () => {
    const { today, metrics } = await clinic();
    const m = await metrics(today, today);
    const day = (n: number) => addDays('2026-01-01', n);
    m.operations.completion = [{ date: day(0), due: 1, confirmed: 1 }, { date: day(1), due: SMALL_DAY, confirmed: 2 }, { date: day(2), due: 3, confirmed: 0 }];
    const rows = metricsCsv(m).split('\n').filter((line) => line.startsWith('confirmed_due_')).map((line) => line.split(',').slice(0, 3).join(','));
    expect(rows).toEqual([`confirmed_due_${day(1)},2,${SMALL_DAY}`, 'confirmed_due_other_days,1,4']);
  });
});
