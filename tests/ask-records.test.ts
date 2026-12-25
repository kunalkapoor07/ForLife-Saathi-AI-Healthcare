import { afterAll, describe, expect, it } from 'vitest';
import type { AskResult, ConsentResult } from '../shared/types.ts';
import { addDays } from '../server/domain/dates.ts';
import { startApp } from './helpers.ts';

const { call, demo, stop } = startApp();
afterAll(stop);

const ask = (token: string, text: string, options: Record<string, unknown> = {}) =>
  call<AskResult>(token, 'POST', '/api/p/ask', { text, lang: 'en', ...options });

async function enabledDemo() {
  const box = await demo();
  const features = await call(box.doctor, 'PATCH', '/api/clinic/features', { patient_qa: true });
  expect(features.status).toBe(200);
  return box;
}

describe('Ask Saathi evidence', () => {
  it('cites independently retrieved sources and keeps mixed personal questions on the safety route', async () => {
    const box = await enabledDemo();
    const { patientToken } = box.patient('Lakshmi');
    const comparison = await ask(patientToken, 'What is the difference between HbA1c and blood pressure?');
    expect(comparison.body).toMatchObject({ urgent: false, handoff: false, evidence: [
      { kind: 'health_reference', url: 'https://www.diabetes.org.uk/about-diabetes/looking-after-diabetes/hba1c' },
      { kind: 'health_reference', url: 'https://www.nhs.uk/tests-and-treatments/blood-pressure-test/' },
    ] });
    const explain = await ask(patientToken, 'What does the HbA1c test measure?');
    expect(explain.body.knowledge).toMatchObject({ topic: 'hba1c', detail: true });
    const mixed = await ask(patientToken, 'What is the difference between HbA1c and blood pressure and should I stop insulin?');
    expect(mixed.body).toMatchObject({ intent: 'medicine_question', handoff: true });
    expect(mixed.body.evidence).toBeUndefined();
  });

  it('quotes doctor-released explanations only for the patient who owns them', async () => {
    const box = await enabledDemo();
    const { id, patientToken } = box.patient('Lakshmi');
    const draft = await call(box.doctor, 'POST', `/api/clinic/patients/${id}/reports`, { kind: 'other', text: 'Fictional laboratory report.', manual: true });
    expect(draft.status).toBe(201);
    const reportId = draft.body.reportId;
    expect((await ask(patientToken, 'Read my latest report')).body.evidence).toBeUndefined();
    const release = await call(box.doctor, 'POST', `/api/clinic/reports/${reportId}/release`, {
      checked: true, reviewedText: 'Fictional laboratory report.', explanation: { en: 'A private synthetic doctor explanation.', hi: 'डॉक्टर की समीक्षा।', kn: 'ವೈದ್ಯರ ವಿವರಣೆ.' },
    });
    expect(release.status).toBe(200);
    const own = await ask(patientToken, 'Read my latest report');
    expect(own.body.answer).toContain('A private synthetic doctor explanation.');
    expect(own.body.evidence).toMatchObject([{ kind: 'reports', recordId: reportId }]);
    const foreign = await ask(box.patient('Kamala').patientToken, 'Read my latest report', { previousMessageId: own.body.messageId });
    expect(foreign.body.answer).not.toContain('A private synthetic doctor explanation.');
    expect(foreign.body.evidence?.some(({ kind }) => kind === 'reports')).toBeFalsy();

    const share = await call<ConsentResult>(patientToken, 'POST', '/api/p/consent', {
      purpose: 'caregiver_share', granted: true, caregiverName: 'Fictional relative', relation: 'Family', canAct: false, scheduleAccess: true,
    });
    expect(share.status).toBe(201);
    const caregiver = await ask(share.body.caregiver!.token, 'Read my latest report');
    expect(caregiver.body).toMatchObject({ answer: 'You do not have permission to view this information.', handoff: false });
    expect(caregiver.body.evidence).toBeUndefined();
  });

  it('retrieves the booked appointment only for authorized portal sessions', async () => {
    const box = await enabledDemo();
    const { id, patientToken } = box.patient('Lakshmi');
    const { today } = await box.home(patientToken);
    const day = addDays(today, 2);
    const booked = await call(box.doctor, 'POST', '/api/clinic/operations/appointments', { patientId: id, day, slot: '16:00', purpose: 'follow_up' });
    expect(booked.status).toBe(201);
    const own = await ask(patientToken, 'When is my next appointment?');
    expect(own.body.evidence).toMatchObject([{ kind: 'appointments', recordId: booked.body.id, date: day }]);
    for (const scheduleAccess of [false, true]) {
      const share = await call<ConsentResult>(patientToken, 'POST', '/api/p/consent', {
        purpose: 'caregiver_share', granted: true, caregiverName: `Fictional relative ${scheduleAccess}`, relation: 'Family', canAct: false, scheduleAccess,
      });
      expect(share.status).toBe(201);
      const relative = await ask(share.body.caregiver!.token, 'When is my next appointment?');
      expect(relative.body.evidence?.some((source) => source.kind === 'appointments' && source.recordId === booked.body.id) ?? false).toBe(scheduleAccess);
      if (!scheduleAccess) {
        expect((await ask(share.body.caregiver!.token, 'Can I stop my insulin?')).body).toMatchObject({ handoff: false, urgent: false });
        expect((await ask(share.body.caregiver!.token, 'I have severe chest pain and cannot breathe')).body).toMatchObject({ handoff: true, urgent: true });
      }
    }
  });

  it('follows up on an approved task without trusting a different session’s message', async () => {
    const box = await enabledDemo();
    const { patientToken } = box.patient('Lakshmi');
    const home = await box.home(patientToken);
    const chosen = home.tasks.at(-1)!;
    const previous = await ask(patientToken, 'When is it due?', { taskId: chosen.id });
    expect(previous.body.answerSource.taskId).toBe(chosen.id);
    const followup = await ask(patientToken, 'When is it due?', { previousMessageId: previous.body.messageId });
    expect(followup.body.evidence).toMatchObject([{ kind: 'care', recordId: chosen.id }]);
    const unrelated = await ask(box.patient('Kamala').patientToken, 'When is it due?', { previousMessageId: previous.body.messageId });
    expect(unrelated.body.answerSource.taskId).not.toBe(chosen.id);
  });

  it('never answers a health question with an unrelated care task', async () => {
    const box = await enabledDemo();
    const { patientToken } = box.patient('Lakshmi');
    const [task] = (await box.home(patientToken)).tasks;
    expect(task!.templateKey).toBe('bone_density_test');
    const cases = [
      ['en', 'What is asthma?'], ['en', 'What is cholesterol?'], ['en', 'What is anaemia?'], ['en', 'What is creatinine?'],
      ['en', 'What is thyroid?'], ['en', 'What is bone cancer?'], ['en', 'What is an MRI test?'], ['en', 'Tell me about asthma'],
      ['hi', 'अस्थमा क्या है?'], ['en', 'asthma kya hai'], ['kn', 'ಅಸ್ತಮಾ ಎಂದರೇನು?'],
    ] as const;
    for (const [lang, question] of cases) {
      // The card on screen must not capture the question either.
      for (const options of [{ lang }, { lang, taskId: task!.id }]) {
        const { body } = await ask(patientToken, question, options);
        expect(body, question).toMatchObject({ handoff: true, urgent: false });
        expect(body.evidence, question).toBeUndefined();
        expect(body.answer, question).not.toContain(task!.title);
      }
    }
    for (const question of ['What is a bone scan?', 'What is this test for?', 'What is DEXA?', 'What is the last date?']) {
      expect((await ask(patientToken, question)).body.evidence, question).toMatchObject([{ kind: 'care', recordId: task!.id }]);
    }
    expect((await ask(patientToken, 'Is HbA1c a blood test?')).body.knowledge).toMatchObject({ topic: 'hba1c' });
  });

  it('understands everyday ways to ask for a report or appointment, but not for its meaning', async () => {
    const box = await enabledDemo();
    const { id, patientToken } = box.patient('Lakshmi');
    const draft = await call(box.doctor, 'POST', `/api/clinic/patients/${id}/reports`, { kind: 'other', text: 'Fictional laboratory report.', manual: true });
    const explanation = { en: 'Synthetic explanation.', hi: 'काल्पनिक जानकारी।', kn: 'ಕಾಲ್ಪನಿಕ ವಿವರಣೆ.' };
    expect((await call(box.doctor, 'POST', `/api/clinic/reports/${draft.body.reportId}/release`, { explanation, checked: true, reviewedText: 'Fictional laboratory report.' })).status).toBe(200);
    for (const [lang, question] of [['en', 'What did my report say?'], ['en', 'What’s in my latest report?'], ['hi', 'मेरी रिपोर्ट में क्या है?'], ['hi', 'meri report mein kya likha hai'], ['kn', 'ನನ್ನ ವರದಿಯಲ್ಲಿ ಏನಿದೆ?']] as const) {
      const { body } = await ask(patientToken, question, { lang });
      expect(body.answer, question).toContain(explanation[lang]);
      expect(body.evidence, question).toMatchObject([{ kind: 'reports', recordId: draft.body.reportId }]);
    }
    expect((await ask(patientToken, 'What does my report mean?')).body.handoff).toBe(true);

    const { today } = await box.home(patientToken);
    const booked = await call(box.doctor, 'POST', '/api/clinic/operations/appointments', { patientId: id, day: addDays(today, 2), slot: '16:00', purpose: 'follow_up' });
    for (const [lang, question] of [['en', 'When do I see the doctor next?'], ['en', 'my appointment date'], ['hi', 'डॉक्टर से कब मिलना है?'], ['kn', 'ಡಾಕ್ಟರನ್ನು ಯಾವಾಗ ಭೇಟಿ ಮಾಡಬೇಕು?']] as const) {
      expect((await ask(patientToken, question, { lang })).body.evidence, question).toMatchObject([{ kind: 'appointments', recordId: booked.body.id }]);
    }
  });

  it('names the planned follow-up visit when nothing is booked', async () => {
    const box = await enabledDemo();
    for (const patient of box.start.demoPatients) {
      const visit = (await box.home(patient.patientToken)).tasks.find((task) => task.templateKey === 'follow_up_visit' && (task.step === 'to_do' || task.step === 'arranged'));
      const { body } = await ask(patient.patientToken, 'When do I see the doctor next?');
      expect(body.handoff).toBe(false);
      if (visit) expect(body.evidence).toMatchObject([{ kind: 'care', recordId: visit.id }]);
      else expect(body.answer).toBe('There is no upcoming booked appointment in your clinic record.');
    }
  });
});
