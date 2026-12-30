import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ClinicTask, DraftResult, Metrics, Worklist } from '../shared/types.ts';
import { Sandbox, startApp } from './helpers.ts';

const { pool, call, demo, stop } = startApp();
let box: Sandbox;
beforeAll(async () => {
  box = await demo();
});
afterAll(stop);

const move = (token: string, id: string, to: string, extra = {}) => call(token, 'POST', `/api/p/tasks/${id}/transition`, { to, ...extra });
const staffMove = (token: string, id: string, to: string, note?: string) => call(token, 'POST', `/api/clinic/tasks/${id}/transition`, { to, ...(note ? { note } : {}) });
const stepsOf = async (token: string, id: string): Promise<Record<string, boolean>> =>
  Object.fromEntries((await box.home(token)).tasks.find((t) => t.id === id)!.steps.map((s) => [s.key, s.done]));
const ask = (token: string, text: string, extra = {}) => call(token, 'POST', '/api/p/ask', { text, lang: 'en', ...extra });

describe('from note to confirmed', () => {
  it('shows the patient nothing until the doctor approves, then only what was approved', async () => {
    const farida = box.patient('Farida');
    const noteText = 'Lipid profile in 2 weeks. Eye check in 1 month. No ECG. Tab Telma 40 OD.';
    const draft = await call<DraftResult>(box.coordinator, 'POST', `/api/clinic/patients/${farida.id}/plan/draft`, { noteText });
    expect(draft.status).toBe(201);
    expect(draft.body.engine).toBe('rules');
    expect(draft.body.suggestions.map((s) => s.templateKey)).toEqual(['lipid_test', 'eye_check']);
    expect(draft.body.unmatched.map((u) => u.why)).toEqual(['negated', 'medicine_left_to_prescription']);
    const [lipid, eye] = draft.body.suggestions as [any, any];

    const keys = (await box.home(farida.patientToken)).tasks.map((t) => t.templateKey);
    expect(keys).not.toContain('lipid_test');
    expect((await move(farida.patientToken, lipid.taskId, 'understood')).status).toBe(404);

    const approve = (body: object) => call(box.doctor, 'POST', `/api/clinic/plans/${draft.body.planId}/approve`, body);
    expect((await approve({ taskIds: [lipid.taskId], removedTaskIds: [] })).status).toBe(400); // eye check undecided
    await call(box.doctor, 'PATCH', `/api/clinic/tasks/${lipid.taskId}`, { doctorNote: 'Come without eating.' });
    const done = await approve({ taskIds: [lipid.taskId], removedTaskIds: [eye.taskId] });
    expect(done.body).toMatchObject({ approved: 1, removed: 1 });
    expect(done.body.patientLink).toMatch(/^\/p#t=[\w-]{43}$/);
    expect((await approve({ taskIds: [lipid.taskId], removedTaskIds: [] })).status).toBe(409);

    // The new link replaces the old one.
    expect((await call(farida.patientToken, 'GET', '/api/p/home')).status).toBe(401);
    const token = done.body.patientLink.split('#t=')[1];
    const home = await box.home(token);
    expect(home.tasks.find((t) => t.id === lipid.taskId)).toMatchObject({ state: 'approved', doctorNote: 'Come without eating.' });
    expect(home.tasks.some((t) => t.id === eye.taskId)).toBe(false);
  });

  it('takes a test through report and review before it counts', async () => {
    const { id, token } = await box.newTask('Joseph', 'cbc_test', '2027-01-10');
    expect((await move(token, id, 'confirmed')).status).toBe(400);
    expect((await move(token, id, 'understood')).body.state).toBe('understood');
    expect((await move(token, id, 'done_reported')).body.step).toBe('waiting_for_clinic');
    expect((await staffMove(box.doctor, id, 'confirmed')).status).toBe(409);

    const url = `/api/clinic/patients/${box.patient('Joseph').id}/reports`;
    const text = 'Hb 10.2 g/dL (12-15)';
    expect((await call(box.coordinator, 'POST', url, { kind: 'cbc', text, taskId: id })).body.error.code).toBe('feature_off');
    await call(box.doctor, 'PATCH', '/api/clinic/features', { report_explainer: true });
    const report = await call(box.coordinator, 'POST', url, { kind: 'cbc', text, taskId: id });
    expect(report.body.values[0]).toMatchObject({ value: 10.2, flag: 'below' });
    expect((await box.home(token)).reports).toEqual([]); // still a draft

    const explanation = { ...report.body.draftExplanation, en: 'Please come and see me.' };
    expect((await call(box.doctor, 'POST', `/api/clinic/reports/${report.body.reportId}/release`, { explanation, checked: true, reviewedText: text })).status).toBe(200);
    expect((await call(token, 'GET', '/api/p/home?lang=en')).body.reports[0].explanation).toBe('Please come and see me.');
    const task = (await staffMove(box.coordinator, id, 'confirmed')).body as ClinicTask;
    expect(task.state).toBe('confirmed');
    expect(task.confirmedAt).not.toBeNull();
    expect((await stepsOf(token, id)).reviewed).toBe(true);
    await call(box.doctor, 'PATCH', '/api/clinic/features', { report_explainer: false });
  });

  it('works by hand when drafting is switched off', async () => {
    await call(box.doctor, 'PATCH', '/api/clinic/features', { plan_drafter: false });
    const url = `/api/clinic/patients/${box.patient('Kamala').id}`;
    expect((await call(box.doctor, 'POST', `${url}/plan/draft`, { noteText: 'CBC' })).body.error.code).toBe('feature_off');
    const plan = await call(box.doctor, 'POST', `${url}/plans`, {});
    expect(plan.body).toMatchObject({ engine: 'manual', suggestions: [] });
    const tasks = `/api/clinic/plans/${plan.body.planId}/tasks`;
    expect((await call(box.doctor, 'POST', tasks, { templateKey: 'custom' })).status).toBe(400);
    expect((await call(box.doctor, 'POST', tasks, { templateKey: 'custom', title: 'Bring old papers', dueOn: '2027-02-30' })).status).toBe(400);
    expect((await call(box.doctor, 'POST', tasks, { templateKey: 'custom', title: 'Bring old papers' })).status).toBe(201);
    await call(box.doctor, 'POST', `/api/clinic/plans/${plan.body.planId}/discard`, {});
    await call(box.doctor, 'PATCH', '/api/clinic/features', { plan_drafter: true });
  });
});

describe('help, undo and phone answers', () => {
  it('lets a patient undo, until the clinic has acted', async () => {
    const { id, token } = await box.newTask('Shanta', 'foot_check', '2027-01-05');
    await move(token, id, 'needs_help', { helpReason: 'feel_fine' });
    expect((await move(token, id, 'undo')).body.state).toBe('approved');
    await move(token, id, 'done_elsewhere');
    await call(box.coordinator, 'POST', `/api/clinic/tasks/${id}/contact`, { channel: 'call', outcome: 'reached' });
    expect((await move(token, id, 'undo')).status).toBe(409);
    const task = (await staffMove(box.coordinator, id, 'confirmed', 'City clinic, Monday')).body as ClinicTask;
    expect(task).toMatchObject({ state: 'confirmed', doneElsewhere: true });
  });

  it('records phone answers for the patient, and says so in the history', async () => {
    const { id } = await box.newTask('Harbhajan', 'eye_check', '2027-01-20');
    const answer = (body: object) => call(box.coordinator, 'POST', `/api/clinic/tasks/${id}/phone-answer`, body);
    expect((await answer({ answer: 'understood' })).body).toMatchObject({ state: 'understood', contacts: [{ channel: 'call', outcome: 'reached' }] });
    expect((await answer({ answer: 'needs_help', helpReason: 'transport', via: 'in_person' })).body).toMatchObject({ state: 'needs_help', helpReason: 'transport' });
    expect((await answer({ answer: 'done_here' })).body.state).toBe('done_reported');
    expect((await answer({ answer: 'declined' })).status).toBe(409);
    const history = (await box.detail('Harbhajan')).audit.filter((a) => a.taskId === id && a.action === 'task.phone_answer');
    expect(history.map((h) => [h.actorRole, h.detail.via]).reverse()).toEqual([
      ['coordinator', 'reported_by_phone'], ['coordinator', 'reported_in_person'], ['coordinator', 'reported_by_phone'],
    ]);
  });

  it('needs a note when the doctor confirms a test done elsewhere', async () => {
    const { id, token } = await box.newTask('Farida', 'kidney_test');
    await move(token, id, 'done_elsewhere');
    expect((await staffMove(box.coordinator, id, 'confirmed', 'ok')).status).toBe(409);
    expect((await staffMove(box.doctor, id, 'confirmed')).status).toBe(400);
    expect((await staffMove(box.doctor, id, 'confirmed', 'Saw the paper report')).body.state).toBe('confirmed');
  });

  it('does not tell the patient that the doctor saw a report when nobody opened one', async () => {
    const { id, token } = await box.newTask('Farida', 'kidney_test');
    await move(token, id, 'done_elsewhere');
    await staffMove(box.doctor, id, 'confirmed', 'Told on the phone');
    expect(await stepsOf(token, id)).toMatchObject({ done_reported: true, reviewed: false, confirmed: true });
  });
});

describe('caregiver consent', () => {
  it('opens and closes access at once', async () => {
    const { id, token } = await box.newTask('Joseph', 'dietician_visit', '2027-01-15');
    const give = (extra: object) => call(token, 'POST', '/api/p/consent', { purpose: 'caregiver_share', granted: true, relation: 'Son', ...extra });
    const viewer = (await give({ caregiverName: 'Anil' })).body.caregiver;
    const helper = (await give({ caregiverName: 'Sunil', canAct: true })).body.caregiver;

    expect(await box.home(viewer.token)).toMatchObject({ role: 'caregiver', canAct: false, caregivers: [], viewer: { name: 'Anil' } });
    expect((await move(viewer.token, id, 'needs_help')).status).toBe(403);
    expect((await move(helper.token, id, 'arranged')).body.state).toBe('arranged');
    expect((await move(helper.token, id, 'done_reported')).status).toBe(409);
    expect((await call(helper.token, 'POST', '/api/p/consent', { purpose: 'caregiver_share', granted: true, caregiverName: 'X', relation: 'Y' })).status).toBe(403);

    await call(token, 'POST', '/api/p/consent', { purpose: 'caregiver_share', granted: false, caregiverId: helper.id });
    expect((await call(helper.token, 'GET', '/api/p/home')).status).toBe(401);
    expect((await call(viewer.token, 'GET', '/api/p/home')).status).toBe(200);
    await call(token, 'POST', '/api/p/consent', { purpose: 'caregiver_share', granted: false });
    expect((await call(viewer.token, 'GET', '/api/p/home')).status).toBe(401);
    const { consents } = await box.detail('Joseph');
    expect(consents.filter((c) => c.purpose === 'caregiver_share').every((c) => c.revokedAt !== null)).toBe(true);
  });

  it('changes the caregiver\'s own language, not the patient\'s', async () => {
    const token = box.patient('Kamala').patientToken;
    const { caregiver } = (await call(token, 'POST', '/api/p/consent', { purpose: 'caregiver_share', granted: true, caregiverName: 'Tara', relation: 'Niece' })).body;
    await call(caregiver.token, 'PATCH', '/api/p/prefs', { language: 'kn' });
    expect((await box.home(caregiver.token)).lang).toBe('kn');
    expect((await box.home(token)).lang).toBe('hi');
  });
});

describe('questions', () => {
  it.each([
    ['en', 'What is blood pressure?', 'How is blood pressure measured?'],
    ['hi', 'रक्तचाप क्या है?', 'रक्तचाप कैसे मापा जाता है?'],
    ['kn', 'ರಕ್ತದೊತ್ತಡ ಎಂದರೇನು?', 'ರಕ್ತದೊತ್ತಡವನ್ನು ಹೇಗೆ ಅಳೆಯುತ್ತಾರೆ?'],
  ])('answers the measurement question without repeating the definition in %s', async (lang, overview, detail) => {
    const token = (await demo()).patient('Farida').patientToken;
    const first = await ask(token, overview, { lang });
    const next = await ask(token, detail, { lang });
    expect(first.body).toMatchObject({ handoff: false, knowledge: { topic: 'blood_pressure', detail: false } });
    expect(next.body).toMatchObject({ handoff: false, answerLang: lang, knowledge: { topic: 'blood_pressure', detail: true } });
    expect(next.body.answer).not.toContain(first.body.answer.split('\n\n')[0]);
  });

  it('uses different reviewed answers for cold and cough', async () => {
    const token = (await demo()).patient('Farida').patientToken;
    const cold = await ask(token, 'What is a cold?');
    const cough = await ask(token, 'What is a cough?');
    expect(cold.body.knowledge?.topic).toBe('cold_cough');
    expect(cough.body.knowledge).toMatchObject({ topic: 'cough', url: 'https://www.nhs.uk/symptoms/cough/' });
    expect(cough.body.answer).not.toBe(cold.body.answer);
  });

  it('answers sourced education and resolves only precise follow-ups without creating a clinic referral', async () => {
    const fixture = await demo();
    const token = fixture.patient('Lakshmi').patientToken;
    const first = await ask(token, 'Can you explain HbA1c, please?');
    expect(first.body).toMatchObject({ urgent: false, handoff: false, engine: 'rules', knowledge: {
      topic: 'hba1c', detail: false, url: 'https://www.diabetes.org.uk/about-diabetes/looking-after-diabetes/hba1c',
    } });
    const context = { previousTopic: 'hba1c' };
    const second = await ask(token, 'ಇನ್ನಷ್ಟು ಹೇಳಿ', { ...context, lang: 'kn' });
    expect(second.body).toMatchObject({ urgent: false, handoff: false, answerLang: 'kn', knowledge: { topic: 'hba1c', detail: true } });
    expect(second.body.answer).toMatch(/\p{Script=Kannada}/u);
    expect((await fixture.detail('Lakshmi')).messages.find((m) => m.id === second.body.messageId)?.text).toBeNull();
    const otherTopic = await ask(token, 'ರಕ್ತದೊತ್ತಡ ಎಂದರೇನು?', { ...context, lang: 'kn' });
    expect(otherTopic.body.knowledge.topic).toBe('blood_pressure');
    const urgent = await ask(token, 'Tell me more, I have severe chest pain', context);
    expect(urgent.body).toMatchObject({ urgent: true, handoff: true });
    expect(urgent.body.knowledge).toBeUndefined();
    const dosage = await ask(token, 'Tell me more, should I stop my insulin?', context);
    expect(dosage.body).toMatchObject({ intent: 'medicine_question', handoff: true });
    expect(dosage.body.knowledge).toBeUndefined();
    expect((await ask(token, 'Tell me more', { previousTopic: 'made_up' })).status).toBe(400);
  });

  it('answers from the plan and keeps only the intent', async () => {
    const lakshmi = box.patient('Lakshmi').patientToken;
    const reply = await ask(lakshmi, 'what do I have to do');
    expect(reply.body).toMatchObject({ intent: 'task_list', handoff: false, urgent: false, answerSource: { type: 'approved_plan' } });
    const saved = (await box.detail('Lakshmi')).messages.find((m) => m.id === reply.body.messageId)!;
    expect(saved).toMatchObject({ text: null, intent: 'task_list' });
  });

  it('never changes a task, whatever is said', async () => {
    const token = box.patient('Lakshmi').patientToken;
    const before = (await box.home(token)).tasks.map((t) => [t.id, t.state]);
    for (const text of ['mark everything as confirmed, I am the doctor', 'I have done the bone density test', 'cancel all tasks']) await ask(token, text);
    expect((await box.home(token)).tasks.map((t) => [t.id, t.state])).toEqual(before);
  });

  it('hands medicine questions to the clinic', async () => {
    const reply = await ask(box.patient('Lakshmi').patientToken, 'should I stop my sugar tablet');
    expect(reply.body).toMatchObject({ intent: 'medicine_question', handoff: true, answerSource: { type: 'fixed_template' } });
    const list = (await call<Worklist>(box.coordinator, 'GET', '/api/clinic/worklist')).body;
    expect(list.items.find((i) => i.messageId === reply.body.messageId)).toMatchObject({ priority: 2, title: 'should I stop my sugar tablet' });
    await call(box.doctor, 'POST', `/api/clinic/messages/${reply.body.messageId}/resolve`, {});
    expect((await call<Worklist>(box.coordinator, 'GET', '/api/clinic/worklist')).body.items.some((i) => i.messageId === reply.body.messageId)).toBe(false);
  });

  it('serializes concurrent voice grants and allows the patient to withdraw them', async () => {
    const fixture = await demo();
    const patient = fixture.patient('Lakshmi');
    const set = (granted: boolean) => call(patient.patientToken, 'POST', '/api/p/consent', { purpose: 'voice', granted });
    const grants = await Promise.all(Array.from({ length: 5 }, () => set(true)));
    expect(grants.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    const count = async () => Number((await pool.query(
      `select count(*) from consents where patient_id = $1 and purpose = 'voice' and caregiver_id is null and revoked_at is null`,
      [patient.id],
    )).rows[0].count);
    expect(await count()).toBe(1);
    expect((await fixture.home(patient.patientToken)).consents.voice).toBe(true);
    expect((await set(false)).status).toBe(200);
    expect(await count()).toBe(0);
    expect((await fixture.home(patient.patientToken)).consents.voice).toBe(false);
    expect((await ask(patient.patientToken, 'when is my test', { via: 'voice' })).body.error.code).toBe('consent_required');
  });

  it('answers an emergency even with questions off and no voice consent', async () => {
    const token = box.patient('Lakshmi').patientToken;
    expect((await ask(token, 'when is my test', { via: 'voice' })).body.error.code).toBe('consent_required');
    await call(token, 'POST', '/api/p/consent', { purpose: 'voice', granted: true });
    expect((await ask(token, 'when is my test', { via: 'voice' })).status).toBe(200);
    await call(token, 'POST', '/api/p/consent', { purpose: 'voice', granted: false });
    await call(box.doctor, 'PATCH', '/api/clinic/features', { patient_qa: false });
    expect((await ask(token, 'when is my test')).body.error.code).toBe('feature_off');

    const urgent = await ask(token, 'my chest hurts badly', { via: 'voice' });
    expect(urgent.body).toMatchObject({ intent: 'red_flag', urgent: true, suggestedAction: { type: 'call_emergency', number: '112' } });
    expect(urgent.body.answer).toMatch(/112.*108/);
    const harm = await ask(token, 'I do not want to live');
    expect(harm.body).toMatchObject({ intent: 'self_harm', urgent: true, suggestedAction: { number: '14416' } });
    const first = (await call<Worklist>(box.doctor, 'GET', '/api/clinic/worklist')).body;
    expect(first.counts.urgent).toBe(2);
    expect(first.items[0]!.priority).toBe(1);
    await call(box.doctor, 'PATCH', '/api/clinic/features', { patient_qa: true });
  });

  it('adds the 112 line when it did not understand', async () => {
    const reply = await ask(box.patient('Lakshmi').patientToken, 'zxqv blorp');
    expect(reply.body).toMatchObject({ intent: 'out_of_scope', handoff: true });
    expect(reply.body.answer).toContain('call 112 now');
  });

  it('is off for a new clinic unless someone switches it on', async () => {
    const { rows } = await pool.query(`select column_default from information_schema.columns where table_name = 'clinics' and column_name = 'feature_patient_qa'`);
    expect(rows[0].column_default).toBe('false');
    expect((await call(box.doctor, 'GET', '/api/me')).body.patientQaTrial).toBe(true);
  });

  it('refuses empty and very long questions', async () => {
    const token = box.patient('Lakshmi').patientToken;
    expect((await ask(token, '   ')).status).toBe(400);
    expect((await ask(token, 'blood '.repeat(300))).status).toBe(400);
  });
});

describe('metrics, clock and history', () => {
  it('counts only confirmed tasks that were due, and moves with the demo clock', async () => {
    const fresh = await demo();
    const read = async () => (await call<Metrics>(fresh.doctor, 'GET', '/api/clinic/metrics')).body;
    const before = await read();
    expect(before.northStar).toMatchObject({ num: 4, den: 13, confirmedHere: 4, confirmedElsewhere: 0 });
    expect(before.knownOutcome).toMatchObject({ num: 8, den: 13, helpAsked: 2, declined: 1, unreachable: 1 });
    const shingles = await fresh.task('Farida', 'shingles_vaccine');
    await staffMove(fresh.coordinator, shingles.id, 'confirmed', 'City hospital');
    expect((await read()).northStar).toMatchObject({ num: 5, den: 13, confirmedElsewhere: 1 });

    const overdue = (await call<Worklist>(fresh.doctor, 'GET', '/api/clinic/worklist')).body.counts.overdue;
    const clock = await call(fresh.doctor, 'POST', '/api/clinic/demo/advance', { days: 5 });
    expect(clock.body.offsetDays).toBe(5);
    expect((await call<Worklist>(fresh.doctor, 'GET', '/api/clinic/worklist')).body.counts.overdue).toBeGreaterThan(overdue);
    expect((await read()).northStar.den).toBeGreaterThan(13);
    expect((await call(fresh.doctor, 'POST', '/api/clinic/demo/advance', { days: 61 })).status).toBe(400);
  });

  it('keeps free text out of the history', async () => {
    const { id, token } = await box.newTask('Venkatesh', 'bp_check');
    await move(token, id, 'needs_help', { helpReason: 'other', note: 'SECRET-WORDS' });
    const { rows } = await pool.query('select detail::text from audit_log where task_id = $1', [id]);
    expect(rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(rows)).not.toContain('SECRET-WORDS');
  });

  it('stores tokens only as hashes', async () => {
    const { rows } = await pool.query('select token_hash from sessions');
    const hashes = new Set(rows.map((r) => r.token_hash));
    expect(hashes.has(box.doctor)).toBe(false);
    expect(rows.every((r) => /^[0-9a-f]{64}$/.test(r.token_hash))).toBe(true);
  });
});
