import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Sandbox, startApp } from './helpers.ts';

const { pool, call, demo, stop } = startApp();
let mine: Sandbox;
let other: Sandbox;

beforeAll(async () => {
  [mine, other] = await Promise.all([demo(), demo()]);
});
afterAll(stop);

const EXPLANATION = { en: 'a', hi: 'b', kn: 'c' };
const NOBODY = '00000000-0000-4000-8000-000000000000';

/** Every route with an id, with a valid body, so that only ownership can stop it. */
async function targets(of: Sandbox) {
  const patient = await of.detail('Venkatesh');
  const lakshmi = await of.detail('Lakshmi');
  const draft = (await of.detail('Ramesh')).plans.find((p) => p.status === 'draft')!;
  const task = patient.tasks.find((t) => t.templateKey === 'follow_up_visit')!.id;
  const [p, d] = [patient.patient.id, draft.id];
  const report = patient.reports[0]!.id;
  const message = lakshmi.messages[0]!.id;
  return [
    ['GET', `/api/clinic/patients/${p}`],
    ['POST', `/api/clinic/patients/${p}/plan/draft`, { noteText: 'CBC in 1 week' }],
    ['POST', `/api/clinic/patients/${p}/plans`, {}],
    ['POST', `/api/clinic/patients/${p}/link`, {}],
    ['POST', `/api/clinic/patients/${p}/reports`, { kind: 'cbc', text: 'Hb 12', manual: true }],
    ['POST', `/api/clinic/plans/${d}/tasks`, { templateKey: 'cbc_test' }],
    ['POST', `/api/clinic/plans/${d}/approve`, { taskIds: [NOBODY], removedTaskIds: [] }],
    ['POST', `/api/clinic/plans/${d}/discard`, {}],
    ['PATCH', `/api/clinic/tasks/${task}`, { assignee: 'doctor' }],
    ['POST', `/api/clinic/tasks/${task}/transition`, { to: 'arranged' }],
    ['POST', `/api/clinic/tasks/${task}/contact`, { channel: 'call', outcome: 'reached' }],
    ['POST', `/api/clinic/tasks/${task}/phone-answer`, { answer: 'understood' }],
    ['GET', `/api/clinic/tasks/${task}/message-draft`],
    ['POST', `/api/clinic/reports/${report}/release`, { explanation: EXPLANATION, checked: true, reviewedText: 'x' }],
    ['POST', `/api/clinic/messages/${message}/resolve`, {}],
  ] as Array<[string, string, unknown?]>;
}

describe('sandboxes are separate', () => {
  it('answers 404 on every route for another clinic, and changes nothing', async () => {
    const list = await targets(other);
    const before = JSON.stringify([await other.detail('Venkatesh'), await other.detail('Ramesh'), await other.detail('Lakshmi')]);
    for (const [method, path, body] of list) {
      const reply = await call(mine.doctor, method, path, body);
      expect([method, path, reply.status, reply.body.error?.code]).toEqual([method, path, 404, 'not_found']);
    }
    expect(JSON.stringify([await other.detail('Venkatesh'), await other.detail('Ramesh'), await other.detail('Lakshmi')])).toBe(before);
  });

  it('shows only its own patients in lists and metrics', async () => {
    const ids = new Set(other.start.demoPatients.map((p) => p.id));
    const list = await call(mine.doctor, 'GET', '/api/clinic/patients');
    const work = await call(mine.doctor, 'GET', '/api/clinic/worklist');
    expect(list.body.patients).toHaveLength(8);
    for (const p of list.body.patients) expect(ids.has(p.id)).toBe(false);
    for (const i of work.body.items) expect(ids.has(i.patientId)).toBe(false);
  });

  it('keeps patients of one clinic apart too', async () => {
    const task = await mine.task('Farida', 'thyroid_test');
    const reply = await call(mine.patient('Joseph').patientToken, 'POST', `/api/p/tasks/${task.id}/transition`, { to: 'done_reported' });
    expect(reply.status).toBe(404);
  });

  it('refuses rows that point across clinics, in the database itself', async () => {
    const a = await mine.detail('Farida');
    const clinicB = (await call(other.doctor, 'GET', '/api/me')).body.clinic.id;
    await expect(pool.query(
      `insert into tasks (clinic_id, patient_id, plan_id, template_key, kind, created_at, updated_at) values ($1, $2, $3, 'cbc_test', 'test', now(), now())`,
      [clinicB, a.patient.id, a.plans[0]!.id],
    )).rejects.toMatchObject({ code: '23503' });
  });
});

describe('roles', () => {
  it('needs a valid token everywhere except start and health', async () => {
    for (const token of [null, 'x', 'A'.repeat(43)]) {
      for (const path of ['/api/me', '/api/clinic/worklist', '/api/p/home', '/api/nothing']) {
        expect((await call(token, 'GET', path)).status).toBe(401);
      }
    }
    expect((await call(null, 'GET', '/healthz')).body).toMatchObject({ ok: true, llm: false });
  });

  it('keeps patients out of every clinic route and staff out of patient routes', async () => {
    const token = mine.patient('Kamala').patientToken;
    const routes: Array<[string, string, unknown?]> = [
      ...(await targets(mine)), ['GET', '/api/clinic/worklist'], ['GET', '/api/clinic/metrics'], ['GET', '/api/clinic/patients'],
      ['PATCH', '/api/clinic/features', { patient_qa: false }], ['POST', '/api/clinic/demo/advance', { days: 1 }],
    ];
    for (const [method, path, body] of routes) expect([path, (await call(token, method, path, body)).status]).toEqual([path, 403]);
    for (const [method, path, body] of [
      ['GET', '/api/p/home'], ['PATCH', '/api/p/prefs', { language: 'en' }], ['POST', '/api/p/ask', { text: 'hello', lang: 'en' }],
      ['POST', '/api/p/consent', { purpose: 'voice', granted: true }],
    ] as Array<[string, string, unknown?]>) expect((await call(mine.doctor, method, path, body)).status).toBe(403);
  });

  it('keeps the doctor-only steps with the doctor', async () => {
    const ramesh = await mine.detail('Ramesh');
    const ids = ramesh.tasks.map((t) => t.id);
    const report = (await mine.detail('Venkatesh')).reports[0]!;
    for (const [method, path, body] of [
      ['POST', `/api/clinic/plans/${ramesh.plans[0]!.id}/approve`, { taskIds: ids, removedTaskIds: [] }],
      ['POST', `/api/clinic/reports/${report.id}/release`, { explanation: EXPLANATION, checked: true, reviewedText: 'x' }],
      ['PATCH', '/api/clinic/features', { report_explainer: true }],
      ['PATCH', `/api/clinic/tasks/${ids[0]}`, { title: 'Other title' }],
      ['PATCH', `/api/clinic/tasks/${ids[0]}`, { dueOn: '2027-02-01' }],
    ] as Array<[string, string, unknown]>) expect([path, (await call(mine.coordinator, method, path, body)).status]).toEqual([path, 403]);
    const lipid = await mine.task('Venkatesh', 'lipid_test');
    expect((await call(mine.coordinator, 'POST', `/api/clinic/tasks/${lipid.id}/transition`, { to: 'reviewed' })).status).toBe(409);
    expect((await call(mine.coordinator, 'PATCH', `/api/clinic/tasks/${ids[0]}`, { assignee: 'doctor' })).status).toBe(200);
  });
});

describe('expiry and limits', () => {
  it('stops every token when the sandbox expires, and deletes the data on the next start', async () => {
    const old = await demo();
    await pool.query(`update sandboxes set expires_at = now() - interval '1 minute' where id = $1`, [old.start.sandboxId]);
    expect((await call(old.doctor, 'GET', '/api/me')).status).toBe(401);
    expect((await call(old.patient('Kamala').patientToken, 'GET', '/api/p/home')).status).toBe(401);
    await demo();
    const left = await pool.query('select 1 from patients where id = $1', [old.patient('Kamala').id]);
    expect(left.rowCount).toBe(0);
  });

  it('allows ten sandboxes per address and hour', async () => {
    // The caller can write anything in front. Only the last hop, added by our proxy, counts.
    const from = (i: number) => ({ 'x-forwarded-for': `198.51.100.${i}, 203.0.113.7` });
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) codes.push((await call(null, 'POST', '/api/demo/start', {}, from(i))).status);
    expect(codes).toEqual([...Array(10).fill(201), 429]);
    const stored = await pool.query(`select (select string_agg(ip_hash, ' ') from sandboxes) || (select string_agg(key, ' ') from rate_limits) as text`);
    expect(stored.rows[0].text).not.toContain('203.0.113.7');
  });

  it('allows sixty changes per minute and session, and still allows reading', async () => {
    const box = await demo();
    const token = box.patient('Farida').patientToken;
    let blocked = 0;
    for (let i = 0; i < 62; i++) if ((await call(token, 'PATCH', '/api/p/prefs', { textSize: 'large' })).status === 429) blocked++;
    expect(blocked).toBe(2);
    expect((await call(token, 'GET', '/api/p/home')).status).toBe(200);
    expect((await call(box.doctor, 'PATCH', '/api/clinic/features', {})).status).toBe(200);
  });

  it('allows three hundred reads per minute and session', async () => {
    const box = await demo();
    const codes = [];
    for (let i = 0; i < 301; i++) codes.push((await call(box.coordinator, 'GET', '/api/me')).status);
    expect(codes.filter((c) => c === 429)).toHaveLength(1);
    expect((await call(box.doctor, 'GET', '/api/me')).status).toBe(200);
  });

  it('caps plans, reports and questions per sandbox, but never an emergency', async () => {
    const box = await demo();
    const farida = box.patient('Farida');
    const { plans, patient } = await box.detail('Farida');
    const plan = plans[0]!.id;
    await pool.query(
      `insert into plans (clinic_id, patient_id, engine, created_by, created_at)
       select clinic_id, patient_id, 'manual', created_by, now() from plans, generate_series(1, 100) where id = $1`, [plan]);
    await pool.query(
      `insert into reports (clinic_id, patient_id, kind, raw_text, draft_explanation, created_at)
       select clinic_id, patient_id, 'other', 'x', '{}', now() from plans, generate_series(1, 100) where id = $1`, [plan]);
    await pool.query(
      `insert into messages (clinic_id, patient_id, lang, via, intent, confidence, engine, handoff, urgent, at)
       select clinic_id, patient_id, 'en', 'text', 'task_list', 1, 'rules', false, false, now() from plans, generate_series(1, 299) where id = $1`, [plan]);
    const url = `/api/clinic/patients/${patient.id}`;
    for (const [path, body] of [['plans', {}], ['plan/draft', { noteText: 'CBC' }], ['reports', { kind: 'other', text: 'x', manual: true }]] as const) {
      expect([path, (await call(box.doctor, 'POST', `${url}/${path}`, body)).status]).toEqual([path, 429]);
    }
    const ask = (text: string) => call(farida.patientToken, 'POST', '/api/p/ask', { text, lang: 'en' });
    expect((await ask('hello')).status).toBe(429);
    expect((await ask('I have chest pain')).body).toMatchObject({ urgent: true });
    expect((await call(box.doctor, 'GET', '/api/clinic/worklist')).body.counts.urgent).toBe(1);
    const { rows } = await pool.query('select count(*)::int as n from messages m join plans p on p.clinic_id = m.clinic_id where p.id = $1', [plan]);
    expect(rows[0].n).toBe(300);
  });

  it('answers 400, not 500, to text that Postgres cannot store', async () => {
    const id = mine.patient('Kamala').id;
    const token = mine.patient('Venkatesh').patientToken;
    for (const bad of ['CBC \\u0000 tomorrow', 'CBC \\ud800 tomorrow']) {
      expect((await call(mine.doctor, 'POST', `/api/clinic/patients/${id}/plans`, `{"noteText":"${bad}"}`)).body.error.code).toBe('bad_request');
      expect((await call(token, 'POST', '/api/p/ask', `{"text":"${bad}","lang":"en"}`)).status).toBe(400);
      expect((await call(token, 'POST', '/api/p/consent', `{"purpose":"caregiver_share","granted":true,"caregiverName":"${bad}","relation":"Son"}`)).status).toBe(400);
    }
    expect((await call(mine.doctor, 'POST', `/api/clinic/patients/${id}/plans`, { noteText: 'ಕನ್ನಡ 👍' })).status).toBe(201);
  });

  it('refuses large, broken and unexpected bodies with a clear error', async () => {
    const path = `/api/clinic/patients/${mine.patient('Kamala').id}/plan/draft`;
    expect((await call(mine.doctor, 'POST', path, { noteText: 'x'.repeat(70_000) })).body.error.code).toBe('too_large');
    expect((await call(mine.doctor, 'POST', path, '{oops')).body.error.code).toBe('bad_request');
    const typo = await call(mine.doctor, 'POST', path, { noteText: 'CBC', confidential_unknown_field: 'private' });
    expect(typo.status).toBe(400);
    expect(typo.body.error.message).not.toContain('confidential_unknown_field');
    // Deep but below the 64 KB body limit: reject instead of exhausting the stack.
    const nested = '{"noteText":' + '['.repeat(10_000) + 'null' + ']'.repeat(10_000) + '}';
    expect((await call(mine.doctor, 'POST', path, nested)).body.error.code).toBe('bad_request');
    expect((await call(mine.doctor, 'POST', path, '{"\\u0000":"CBC"}')).body.error.code).toBe('bad_request');
    expect((await call(mine.doctor, 'GET', '/api/clinic/patients/1%27%20or%201=1')).status).toBe(404);
  });

  it('sends security headers and never caches the API', async () => {
    const reply = await call(null, 'GET', '/api/me');
    expect(reply.headers.get('cache-control')).toBe('no-store');
    expect(reply.headers.get('content-security-policy')).toMatch(/default-src 'none'.*script-src 'self'(;|$)/);
    expect(reply.headers.get('content-security-policy')).not.toContain('unsafe');
    expect(reply.headers.get('referrer-policy')).toBe('no-referrer');
  });
});
