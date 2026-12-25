import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { createPool } from '../server/db.ts';
import { extractPlan } from '../server/ai/extract.ts';
import { parseReport } from '../server/ai/report.ts';
import { startApp, TEST_DATABASE_URL, type Sandbox } from './helpers.ts';

const { pool, call, demo, stop } = startApp();
let mine: Sandbox, other: Sandbox;
beforeAll(async () => { mine = await demo(); other = await demo(); });
afterAll(stop);

describe('a stuck database', () => {
  it('ends the request in time, leaves nothing behind and works again at once', async () => {
    const impatient = createPool(TEST_DATABASE_URL, 400);
    const app = createApp({ pool: impatient, config: { databaseUrl: TEST_DATABASE_URL, secret: 'test', llm: null } });
    const book = () => app.fetch(new Request('http://test/api/clinic/operations/appointments', {
      method: 'POST',
      headers: { authorization: `Bearer ${mine.doctor}`, 'content-type': 'application/json' },
      body: JSON.stringify({ patientId: mine.patient('Kamala').id, day: '2027-03-01', slot: '10:00', purpose: 'follow_up' }),
    }));
    const saved = async () => (await pool.query(`select 1 from appointments where patient_id = $1 and day = '2027-03-01'`, [mine.patient('Kamala').id])).rowCount;
    const blocker = await pool.connect();
    try {
      await app.fetch(new Request('http://test/healthz'));
      await blocker.query('begin');
      await blocker.query('lock table appointments in access exclusive mode');
      const started = performance.now();
      const reply = await book();
      expect(reply.status).toBe(500);
      expect(((await reply.json()) as { error: { message: string } }).error.message).toContain('Please try again');
      expect(performance.now() - started).toBeLessThan(5000);
      await blocker.query('rollback');
      expect(await saved()).toBe(0);
      expect((await book()).status).toBe(201);
      expect(await saved()).toBe(1);
    } finally {
      await blocker.query('rollback');
      blocker.release();
      await impatient.end();
    }
  });
});

describe('appointments, reminders, records and join requests', () => {
  async function routes(box: Sandbox): Promise<Array<[string, string, unknown?]>> {
    const patient = box.patient('Kamala').id;
    const visit = (await call(box.doctor, 'POST', '/api/clinic/operations/appointments', { patientId: patient, day: '2027-04-01', slot: '10:00', purpose: 'follow_up' })).body.id;
    const block = (await call(box.doctor, 'POST', '/api/clinic/operations/appointment-blocks', { day: '2027-04-02', slot: '11:00' })).body.id;
    expect(visit && block).toBeTruthy();
    const form = { name: 'Changed name', age: 70, language: 'en', livesWith: 'family', textSize: 'normal', about: '' };
    return [
      ['POST', '/api/clinic/operations/appointments', { patientId: patient, day: '2027-04-05', slot: '10:00', purpose: 'follow_up' }],
      ['PATCH', `/api/clinic/operations/appointments/${visit}`, { status: 'cancelled' }],
      ['DELETE', `/api/clinic/operations/appointment-blocks/${block}`],
      ['PUT', `/api/clinic/operations/patients/${patient}`, form],
      ['POST', `/api/clinic/operations/patients/${patient}/archive`, {}],
      ['POST', `/api/clinic/operations/patients/${patient}/invite`, {}],
      ['POST', `/api/clinic/operations/callbacks/${visit}/resolve`, {}],
      ['POST', `/api/clinic/operations/reminders/${visit}/simulate`, { outcome: 'understood' }],
      ['POST', `/api/clinic/access/requests/${visit}/review`, { decision: 'approve', patientId: patient }],
    ];
  }

  it('answer 404 to another clinic and 403 to a patient, and change nothing', async () => {
    const list = await routes(other);
    const stored = async () => JSON.stringify((await pool.query(
      `select to_jsonb(p) as p, (select jsonb_agg(to_jsonb(a) order by a.id) from appointments a where a.patient_id = p.id) as a from patients p where p.id = $1`, [other.patient('Kamala').id])).rows);
    const before = await stored();
    const patientToken = other.patient('Kamala').patientToken;
    for (const [method, path, body] of list) {
      expect([method, path, (await call(mine.doctor, method, path, body)).status]).toEqual([method, path, 404]);
      expect([method, path, (await call(patientToken, method, path, body)).status]).toEqual([method, path, 403]);
      expect([method, path, (await call(null, method, path, body)).status]).toEqual([method, path, 401]);
    }
    for (const path of ['appointments', 'appointment-blocks', 'reminders', 'doctors']) {
      expect((await call(patientToken, 'GET', `/api/clinic/operations/${path}`)).status).toBe(403);
      expect(JSON.stringify((await call(mine.doctor, 'GET', `/api/clinic/operations/${path}`)).body)).not.toContain(other.patient('Kamala').id);
    }
    expect(await stored()).toBe(before);
  });
});

describe('names that text recognition gets wrong', () => {
  it.each(['HbAlc', 'HbAIc', 'HbA1lc', 'HbA lc', 'HbA 1c', 'Hb Alc', 'Hb AIc', 'HBALC', 'HbAle', 'Haemoglobin Alc'])('reads "%s" as HbA1c, never as haemoglobin', (name) => {
    const { values } = parseReport(`${name} 7.2 % Reference range 4.0 - 5.6`);
    expect(values).toMatchObject([{ key: 'hba1c', value: 7.2, flag: 'above' }]);
    expect(values[0]!.sourceQuote).toContain(name);
  });

  it('asks the doctor to check a misread name, and leaves the other names alone', () => {
    expect(parseReport('HbAlc 7.2 % (4.0 - 5.6)').warnings).toContain('value_looks_wrong');
    expect(parseReport('HbA1c 7.2 % (4.0 - 5.6)').warnings).toEqual([]);
    expect(parseReport('Haemoglobin (Hb) 11.4 g/dL (12 - 15)').values).toMatchObject([{ key: 'hemoglobin', value: 11.4 }]);
    expect(parseReport('Hb 11.4 g/dL (12 - 15) Albumin 4').values).toMatchObject([{ key: 'hemoglobin', value: 11.4 }]);
    // Haemoglobin A2 is another test.
    expect(parseReport('Hb A2 2.5 % (1.5 - 3.5)').values).toEqual([]);
  });
});

it('keeps a medicine out of the words quoted for a test, also when a later one is named', () => {
  const note = 'Metformin 500 mg HbA1c in 3 months, he should also go on taking tab amlodipine 5 mg';
  const first = extractPlan(note, '2026-12-24');
  expect(first.tasks[0]!.quote).toBe('HbA1c in 3 months');
  expect(extractPlan(note, '2026-12-24')).toEqual(first);
});
