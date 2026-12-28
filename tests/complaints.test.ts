import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { findComplaints } from '../server/ai/complaints.ts';
import { usableAnswer } from '../server/ai/llm/generalAnswer.ts';
import type { AskResult } from '../shared/types.ts';
import { startApp } from './helpers.ts';

/** Everyday complaints and the advice each should get. */
const COMPLAINTS: Array<[string, string]> = [
  ['i have leg pain', 'leg_pain'], ['leg pain', 'leg_pain'], ['my legs are hurting at night', 'leg_pain'], ['mere pair me dard hai', 'leg_pain'],
  ['मेरे पैर में दर्द है', 'leg_pain'], ['ನನಗೆ ಕಾಲು ನೋವು', 'leg_pain'], ['kaalu novu', 'leg_pain'], ['calf cramps', 'leg_pain'],
  ['i have eaten so much', 'overeating'], ['ih have eaten so much', 'overeating'], ['i ate too much sweets', 'overeating'], ['i have acidity', 'overeating'],
  ['i have gas', 'overeating'], ['maine bahut kha liya', 'overeating'], ['khana zyada ho gaya', 'overeating'], ['pet bhar gaya bahut kha liya', 'overeating'], ['मैंने बहुत खा लिया', 'overeating'],
  ['body pain', 'body_ache'], ['my whole body is paining', 'body_ache'], ['i have body ache', 'body_ache'], ['badan me dard', 'body_ache'],
  ['बदन दर्द हो रहा है', 'body_ache'], ['ಮೈಕೈ ನೋವು', 'body_ache'],
  ['ghutne me dard', 'knee_joint'], ['shoulder pain since two days', 'knee_joint'], ['my back hurts', 'back_neck'], ['kamar me dard hai', 'back_neck'],
  ['sir dard ho raha hai', 'headache'], ['i have a headache', 'headache'], ['my stomach hurts', 'stomach_ache'], ['pet me dard', 'stomach_ache'],
  ['constipation', 'constipation'], ['loose motion ho rahe hai', 'loose_motion_vomiting'], ['sore throat', 'sore_throat_cold'], ['i have fever', 'fever'],
  ['i feel dizzy', 'dizziness'], ['i cant sleep', 'sleep'], ['i am feeling tired', 'tired'],
];

/** Stand-in for Claude. It shows what the app does with a reply, not how good real advice is. */
const ADVICE = 'Rest the leg and raise it on a pillow. See a doctor if it swells. Call 112 if you become breathless.';
let kind = 'answer';
let answer = ADVICE;
const seen: any[] = [];
let server: Server;
const local = startApp();
let ai: ReturnType<typeof startApp>;
let tokens: { local: string; ai: string };
const post = async (app: ReturnType<typeof startApp>, token: string, text: string, lang = 'en') =>
  (await app.call<AskResult>(token, 'POST', '/api/p/ask', { text, lang })).body;

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      seen.push(JSON.parse(raw));
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ kind, answer }) }], usage: {} }));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  ai = startApp({ provider: 'anthropic', apiKey: 'test-key', model: 'claude-opus-5-6', dailyCap: 1000, timeoutMs: 500, freeText: false, symptomAnswers: true,
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
  tokens = { local: (await local.demo()).patient('Lakshmi').patientToken, ai: (await ai.demo()).patient('Lakshmi').patientToken };
});
beforeEach(() => { seen.length = 0; kind = 'answer'; answer = ADVICE; });
afterAll(async () => { await local.stop(); await ai.stop(); server.closeAllConnections(); server.close(); });

describe('Everyday complaints', () => {
  it.each(COMPLAINTS)('%s -> %s', (text, key) => {
    expect(findComplaints(text).map((item) => item.key)).toContain(key);
  });

  it('gives care advice and still tells the clinic and shows the warning signs', async () => {
    const result = await post(local, tokens.local, 'i have leg pain');
    expect(result).toMatchObject({ intent: 'symptom_or_diagnosis', handoff: true, safetyCheck: true, urgent: false, answerSource: { type: 'fixed_template' } });
    expect(result.answer).toContain('raise it on a pillow');
    expect(result.answer).toContain('sent your message to the clinic');
    expect(result.evidence?.[0]?.kind).toBe('health_reference');
  });

  it('answers in the language of the app', async () => {
    expect((await post(local, tokens.local, 'बदन दर्द हो रहा है', 'hi')).answer).toContain('बदन दर्द में');
  });

  it('keeps emergencies and medicine questions first', async () => {
    for (const text of ['i have chest pain', 'leg pain and i cannot breathe', 'sudden weakness in one leg']) {
      expect((await post(local, tokens.local, text)).urgent, text).toBe(true);
    }
    expect((await post(local, tokens.local, 'which tablet for leg pain')).intent).toBe('medicine_question');
  });

  it('leaves surgery and pregnancy to the clinic, and ignores "no pain"', () => {
    for (const text of ['leg pain after my operation', 'i am pregnant and have back pain', 'no more pain now']) expect(findComplaints(text), text).toEqual([]);
  });
});

describe('Complaints written by Claude', () => {
  it('is off unless its own switch is on', async () => {
    await post(local, tokens.local, 'i have leg pain');
    expect(seen).toHaveLength(0);
  });

  it('shows the advice as written by AI and keeps the handoff', async () => {
    const result = await post(ai, tokens.ai, 'i have leg pain Lakshmi 98765 43210');
    expect(result).toMatchObject({ engine: 'llm:anthropic', handoff: true, safetyCheck: true, answerSource: { type: 'ai_general' } });
    expect(result.answer).toContain(ADVICE);
    expect(result.answer).toContain('sent your message to the clinic');
    expect(JSON.stringify(seen)).not.toMatch(/Lakshmi|98765/);
  });

  it('never sends an emergency or a medicine question', async () => {
    await post(ai, tokens.ai, 'i have chest pain');
    await post(ai, tokens.ai, 'can i take a tablet for leg pain');
    expect(seen).toHaveLength(0);
  });

  it('raises the alarm when Claude says it is urgent', async () => {
    kind = 'urgent'; answer = '';
    const result = await post(ai, tokens.ai, 'i feel something very strange in my leg');
    expect(result.urgent).toBe(true);
  });

  it('falls back to the reviewed text when the reply names a medicine or a dose', async () => {
    for (const bad of ['Take paracetamol and rest the leg for a day.', 'Take 500 mg at night and rest the leg.']) {
      answer = bad;
      const result = await post(ai, tokens.ai, 'i have leg pain');
      expect(result.answer).not.toContain(bad);
      expect(result.answer).toContain('raise it on a pillow');
    }
    expect(usableAnswer(ADVICE, 'en')).toBe(ADVICE);
  });
});
