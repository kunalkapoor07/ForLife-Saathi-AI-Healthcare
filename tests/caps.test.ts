import { afterAll, describe, expect, it } from 'vitest';
import { DAILY_CAPS, DEMO_CAPS } from '../server/rateLimit.ts';
import { startApp } from './helpers.ts';

const { pool, call, demo, stop } = startApp();
afterAll(stop);

const CHEST = 'I have chest pain right now';
const QUESTION = 'My knee hurts when I climb the stairs';

async function setup(permanent: boolean) {
  const box = await demo();
  if (permanent) await pool.query("update sandboxes set persistent = true, expires_at = now() + interval '1 year' where id = $1", [box.start.sandboxId]);
  const clinicId = (await pool.query('select id from clinics where sandbox_id = $1', [box.start.sandboxId])).rows[0].id as string;
  const farida = box.patient('Farida');
  const count = async (table: string) => (await pool.query(`select count(*)::int as n from ${table} where clinic_id = $1`, [clinicId])).rows[0].n as number;
  /** Messages the clinic has not answered yet, `daysAgo` days old. */
  const fill = (patientId: string, n: number, daysAgo: number) => pool.query(
    `insert into messages (clinic_id, patient_id, body, lang, via, intent, confidence, engine, handoff, urgent, at)
     select $1, $2, 'An older question', 'en', 'text', 'other', 1, 'rules', true, false, now() - make_interval(days => $4) from generate_series(1, $3)`,
    [clinicId, patientId, n, daysAgo]);
  const ask = (token: string, text: string) => call(token, 'POST', '/api/p/ask', { text, lang: 'en', via: 'text' });
  const addPlan = () => call(box.doctor, 'POST', `/api/clinic/patients/${farida.id}/plans`, {});
  const fillPlans = (n: number, daysAgo: number) => pool.query(
    `insert into plans (clinic_id, patient_id, engine, note_text, created_by, created_at)
     select p.clinic_id, p.patient_id, p.engine, p.note_text, p.created_by, now() - make_interval(days => $3)
     from (select * from plans where clinic_id = $1 limit 1) p, generate_series(1, $2)`, [clinicId, n, daysAgo]);
  return { box, farida, count, fill, ask, addPlan, fillPlans };
}

describe('a permanent clinic', () => {
  it('keeps taking questions long after the demo limit, and an emergency deletes nothing', async () => {
    const { farida, count, fill, ask } = await setup(true);
    await fill(farida.id, DEMO_CAPS.messages + 50, 2);
    const before = await count('messages');
    expect((await ask(farida.patientToken, QUESTION)).status).toBe(200);
    for (let i = 0; i < 3; i++) expect((await ask(farida.patientToken, CHEST)).body.urgent).toBe(true);
    expect(await count('messages')).toBe(before + 4);
  });

  it('limits one patient for a day, without touching other patients or emergencies', async () => {
    const { box, farida, count, fill, ask } = await setup(true);
    await fill(farida.id, DAILY_CAPS.messages, 0);
    const full = await ask(farida.patientToken, QUESTION);
    expect(full.status).toBe(429);
    expect(full.body.error.message).toMatch(/phone the clinic.*112/);
    expect((await ask(box.patient('Lakshmi').patientToken, QUESTION)).status).toBe(200);
    const before = await count('messages');
    expect((await ask(farida.patientToken, CHEST)).body.urgent).toBe(true);
    expect(await count('messages')).toBe(before + 1);
  });

  it('takes more than 100 plans in total, and stops at the daily limit', async () => {
    const { addPlan, fillPlans } = await setup(true);
    await fillPlans(DAILY_CAPS.plans + 1, 2);
    expect((await addPlan()).status).toBe(201);
    await fillPlans(DAILY_CAPS.plans, 0);
    const full = await addPlan();
    expect(full.status).toBe(429);
    expect(full.body.error.message).not.toMatch(/demo/i);
  });
});

describe('a demo', () => {
  it('stays small, and still takes an emergency', async () => {
    const { farida, count, fill, ask, addPlan, fillPlans } = await setup(false);
    await fill(farida.id, DEMO_CAPS.messages, 2);
    expect((await ask(farida.patientToken, QUESTION)).body.error.message).toMatch(/start a new demo/);
    const before = await count('messages');
    expect((await ask(farida.patientToken, CHEST)).body.urgent).toBe(true);
    expect(await count('messages')).toBe(before);
    await fillPlans(DEMO_CAPS.plans, 0);
    expect((await addPlan()).status).toBe(429);
  });
});
