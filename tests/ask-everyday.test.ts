import { afterAll, describe, expect, it } from 'vitest';
import { checkRedFlags } from '../server/ai/redflags.ts';
import { classifyIntent } from '../server/ai/intent.ts';
import { EDUCATION_QUESTIONS, HEALTH_SOURCES, retrieveEvidence, TOPIC_TASKS } from '../server/ai/knowledge.ts';
import { clinicQuestion } from '../server/services/askRecords.ts';
import { TEMPLATES } from '../shared/templates.ts';
import type { AskKnowledgeTopic, Lang } from '../shared/types.ts';
import { startApp } from './helpers.ts';

const { call, pool, demo, stop } = startApp();
afterAll(stop);
const ask = (token: string, text: string, lang: Lang = 'en') => call(token, 'POST', '/api/p/ask', { text, lang, via: 'text' });

describe('tests on the task list', () => {
  const topics = Object.keys(TOPIC_TASKS) as AskKnowledgeTopic[];
  it('every test a doctor can ask for has a sourced card', () => {
    const covered = new Set<string>([...Object.values(TOPIC_TASKS), 'hba1c_test', 'bp_check', 'home_sample']);
    expect(Object.values(TEMPLATES).filter((t) => t.kind === 'test' && !covered.has(t.key)).map((t) => t.key)).toEqual([]);
  });

  it('answers what a test is, and its follow-up question, with the page it came from', async () => {
    const box = await demo();
    const { patientToken } = box.patient('Lakshmi');
    // Lakshmi has the bone scan herself, so that one is answered from the plan.
    for (const [question, topic] of [['What is a cholesterol test?', 'cholesterol'], ['What is creatinine?', 'kidney_test'], ['What is a CBC?', 'cbc'],
      ['What is a thyroid test?', 'thyroid_test'], ['What is an ECG?', 'ecg']] as const) {
      const { body } = await ask(patientToken, question);
      expect(body, question).toMatchObject({ handoff: false, urgent: false, knowledge: { topic } });
      expect(body.evidence, question).toMatchObject([{ kind: 'health_reference', url: HEALTH_SOURCES[topic].url }]);
    }
    for (const topic of topics) for (const lang of ['en', 'hi', 'kn'] as const) {
      const question = EDUCATION_QUESTIONS[topic][lang];
      expect(retrieveEvidence(question), question).toEqual({ topics: [topic], detail: true });
      const { body } = await ask(patientToken, question, lang);
      expect(body, question).toMatchObject({ handoff: false, urgent: false, knowledge: { topic, detail: true } });
    }
  });

  it('never explains a personal result or a medicine', async () => {
    const { patientToken } = (await demo()).patient('Lakshmi');
    for (const question of ['Is my cholesterol high?', 'My creatinine is 2.1, is it bad?', 'What is a thyroid test and should I stop thyronorm?']) {
      const { body } = await ask(patientToken, question);
      expect(body.handoff, question).toBe(true);
      expect(body.knowledge, question).toBeUndefined();
    }
  });
});

describe('questions about the clinic', () => {
  it('reads out the saved hours and address, and says so when there are none', async () => {
    const box = await demo();
    const { patientToken } = box.patient('Lakshmi');
    for (const [lang, question] of [['en', 'When is the clinic open?'], ['en', 'Are you open on Sunday?'], ['hi', 'क्लिनिक कब खुलता है?'], ['hi', 'clinic ka time kya hai'], ['kn', 'ಕ್ಲಿನಿಕ್ ಸಮಯ ಏನು?']] as const) {
      const { body } = await ask(patientToken, question, lang);
      expect(body.answer, question).toContain('Monday to Saturday, 9:00 am to 6:00 pm');
      expect(body.handoff).toBe(false);
    }
    expect((await ask(patientToken, 'Where is the clinic?')).body.answer).toContain('1 Example Road');
    await pool.query("update clinics set hours='', address='' where sandbox_id=$1", [box.start.sandboxId]);
    expect((await ask(patientToken, 'Where is the clinic?')).body).toMatchObject({ handoff: false, suggestedAction: { type: 'call_clinic' } });
  });

  it('asks the clinic whether someone can come along, and never answers with test preparation', async () => {
    const { patientToken } = (await demo()).patient('Lakshmi');
    for (const [lang, question] of [['en', 'Can my son come with me?'], ['en', 'Can I bring my daughter?'], ['hi', 'क्या मेरा बेटा मेरे साथ आ सकता है?'], ['hi', 'kya mera beta saath aa sakta hai'], ['kn', 'ನನ್ನ ಮಗ ಜೊತೆಗೆ ಬರಬಹುದೇ?']] as const) {
      const { body } = await ask(patientToken, question, lang);
      expect(body, question).toMatchObject({ handoff: true, urgent: false, suggestedAction: { type: 'call_clinic' } });
      expect(body.knowledge, question).toBeUndefined();
    }
    expect(clinicQuestion('Can I bring my medicine with me and stop it?')).toBeNull();
  });
});

describe('Kannada in Latin letters', () => {
  it('understands everyday questions', () => {
    for (const [text, intent] of [['nanna test yavaga', 'when_due'], ['nanu enu madabeku', 'task_list'], ['naanu hege tayari agabeku', 'how_prepare'],
      ['idu yake beku', 'task_detail'], ['nanna report bandideya', 'report_status'], ['nanna maatre yavaga', 'medicine_question'], ['nanage jwara ide', 'symptom_or_diagnosis']]) {
      expect(classifyIntent(text!).intent, text).toBe(intent);
    }
  });
  it('still puts an emergency first', () => {
    for (const text of ['ede novu ide', 'usiru kattutide', 'usiradalu kashta agtide', 'pragne tappidare', 'maatu bartilla', 'nanage sayabeku']) {
      expect(checkRedFlags(text).urgent, text).toBe(true);
    }
    expect(checkRedFlags('nanna test yavaga').urgent).toBe(false);
  });
});
