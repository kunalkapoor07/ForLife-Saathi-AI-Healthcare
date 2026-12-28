import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { score } from '../eval/safety.ts';
import { buildCall } from '../server/ai/llm/client.ts';
import { maskNote } from '../server/ai/llm/tasks.ts';
import { readConfig, type LlmConfig, type LlmProvider } from '../server/config.ts';
import { startApp } from './helpers.ts';

/** A stand-in for the provider. Tests set `reply`; every request is kept. */
let reply: () => { status?: number; body: unknown; delayMs?: number; headers?: Record<string, string> };
const seen: Array<{ url: string; body: any }> = [];
let server: Server;
let config: LlmConfig;
let app: ReturnType<typeof startApp>;

const claudeSays = (answer: unknown, stop_reason = 'end_turn') => ({ body: { stop_reason, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(answer) }], usage: { input_tokens: 90, output_tokens: 40 } } });
const openAi = (content: unknown) => ({ body: { choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }], usage: { prompt_tokens: 100, completion_tokens: 20 } } });

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      seen.push({ url: req.url!, body: JSON.parse(raw) });
      const { status = 200, body, delayMs = 0, headers = {} } = reply();
      setTimeout(() => res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body)), delayMs);
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  config = { provider: 'openai', apiKey: 'test-key', model: 'test-model', dailyCap: 1000, timeoutMs: 300, freeText: true, baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
  app = startApp(config);
});
beforeEach(() => void (seen.length = 0));
afterAll(async () => {
  await app.stop();
  server.closeAllConnections();
  server.close();
});

const NOTE = 'Kamala Devi, call 98765 43210. CBC in 1 week. No ECG. Tab Metformin 500 BD. Get her ears looked at in 10 days.';
async function draft(noteText = NOTE) {
  const box = await app.demo();
  return (await app.call(box.doctor, 'POST', `/api/clinic/patients/${box.patient('Kamala').id}/plan/draft`, { noteText })).body;
}

describe('language model adapter', () => {
  it('accepts the documented Anthropic key name for Anthropic only', () => {
    const env = { DATABASE_URL: 'postgres://localhost/test', LLM_PROVIDER: 'anthropic', LLM_MODEL: 'test-model', ANTHROPIC_API_KEY: 'test-key' };
    expect(readConfig(env).llm?.apiKey).toBe('test-key');
    expect(readConfig({ ...env, LLM_PROVIDER: 'openai' }).llm).toBeNull();
  });

  it('keeps typed questions and notes out of a public demo unless free text is switched on', async () => {
    const env = { DATABASE_URL: 'postgres://localhost/test', LLM_PROVIDER: 'openai', LLM_MODEL: 'm', LLM_API_KEY: 'k' };
    expect(readConfig(env).llm?.freeText).toBe(false);
    expect(readConfig({ ...env, LLM_FREE_TEXT: 'true' }).llm?.freeText).toBe(true);
    const publicDemo = startApp({ ...config, freeText: false });
    try {
      const box = await publicDemo.demo();
      reply = () => openAi({ intent: 'when_due' });
      const ask = await publicDemo.call(box.patient('Farida').patientToken, 'POST', '/api/p/ask', { text: 'zxqv blorp Kamala Devi', lang: 'en' });
      expect(ask.body).toMatchObject({ engine: 'rules', handoff: true });
      const plan = await publicDemo.call(box.doctor, 'POST', `/api/clinic/patients/${box.patient('Kamala').id}/plan/draft`, { noteText: NOTE });
      expect(plan.body).toMatchObject({ engine: 'rules', suggestions: [expect.objectContaining({ templateKey: 'cbc_test' })] });
      expect(plan.body.warnings).not.toContain('llm_unavailable_used_rules');
      expect(seen).toHaveLength(0);
    } finally {
      await publicDemo.stop();
    }
  });

  it('uses Claude to select reviewed passages and falls back if Claude fails', async () => {
    const claude = startApp({ ...config, provider: 'anthropic' });
    try {
      const box = await claude.demo();
      const ask = async (text: string, lang = 'en') => (await claude.call(box.patient('Farida').patientToken,
        'POST', '/api/p/ask', { text, lang })).body;
      reply = () => claudeSays({ selection: 'both' });
      const answer = await ask('Walk me through blood pressure');
      expect(answer).toMatchObject({ engine: 'llm:anthropic', handoff: false, knowledge: {
        topic: 'blood_pressure', detail: true, url: 'https://www.nhs.uk/tests-and-treatments/blood-pressure-test/',
      } });
      expect(answer.answer).toContain('cuff inflates');
      expect(seen.map((request) => request.url)).toEqual(['/messages']);
      expect(await ask('ರಕ್ತದೊತ್ತಡ ಬಗ್ಗೆ ವಿವರಿಸಿ', 'kn')).toMatchObject({ engine: 'llm:anthropic', answerLang: 'kn' });
      reply = () => ({ status: 401, body: {} });
      const fallback = await ask('Walk me through blood pressure');
      expect(fallback).toMatchObject({ engine: 'rules', handoff: false, knowledge: { detail: false } });
      expect(fallback.answer).not.toContain('cuff inflates');
      const calls = seen.length;
      expect((await ask('Walk me through blood pressure, I have crushing chest pain')).urgent).toBe(true);
      expect(seen).toHaveLength(calls);
    } finally {
      await claude.stop();
    }
  });

  it('validates Claude replies and keeps known education, urgent requests and persistent clinics on local rules', async () => {
    const claude = startApp({ ...config, provider: 'anthropic' });
    try {
      const box = await claude.demo();
      const ask = async (text: string) => (await claude.call(box.patient('Farida').patientToken, 'POST', '/api/p/ask', { text, lang: 'en' })).body;
      const picked = { intent: 'when_due' };
      reply = () => claudeSays(picked);
      expect(await ask('What is blood pressure?')).toMatchObject({ engine: 'rules', handoff: false });
      expect(await ask('I have severe chest pain')).toMatchObject({ engine: 'rules', urgent: true });
      expect(seen).toHaveLength(0);
      expect(await ask('zxqv blorp')).toMatchObject({ intent: 'when_due', engine: 'llm:anthropic' });
      expect(seen[0]).toMatchObject({ url: '/messages', body: { output_config: { effort: 'low', format: { type: 'json_schema' } } } });
      expect(seen[0]!.body).not.toHaveProperty('tool_choice');
      reply = () => claudeSays(picked, 'max_tokens');
      expect(await ask('zxqv blorp')).toMatchObject({ engine: 'rules', handoff: true });
      reply = () => ({ status: 429, headers: { 'retry-after': '120' }, body: {} });
      seen.length = 0;
      expect(await ask('zxqv blorp')).toMatchObject({ engine: 'rules', handoff: true });
      expect(seen).toHaveLength(1);
      await claude.pool.query('update sandboxes set persistent = true where id = (select sandbox_id from clinics where id = (select clinic_id from patients where id = $1))', [box.patient('Farida').id]);
      reply = () => claudeSays(picked);
      expect(await ask('zxqv blorp')).toMatchObject({ engine: 'rules', handoff: true });
      const draft = await claude.call(box.doctor, 'POST', `/api/clinic/patients/${box.patient('Farida').id}/plan/draft`, { noteText: 'CBC in 1 week' });
      expect(draft.body).toMatchObject({ engine: 'rules', suggestions: [expect.objectContaining({ templateKey: 'cbc_test' })] });
      expect(seen).toHaveLength(1);
    } finally {
      await claude.stop();
    }
  });

  it('accepts a checked proposal and rejects the rest', async () => {
    reply = () => openAi({ tasks: [
      { templateKey: 'eye_check', sourceQuote: 'Get her ears looked at in 10 days', dueInDays: 10 }, // allowed, doctor decides
      { templateKey: 'heart_operation', sourceQuote: 'CBC in 1 week', dueInDays: 1 }, // no such task
      { templateKey: 'lipid_test', sourceQuote: 'Lipid profile now', dueInDays: 0 }, // not in the note
      { templateKey: 'ecg_test', sourceQuote: 'No ECG', dueInDays: null }, // refused in the note
      { templateKey: 'hba1c_test', sourceQuote: 'Tab Metformin 500 BD', dueInDays: 5 }, // a medicine
    ] });
    const result = await draft();
    expect(result.engine).toBe('llm:openai');
    expect(result.suggestions.map((s: any) => s.templateKey)).toEqual(['cbc_test', 'eye_check']);
    expect(result.warnings).toContain('llm_output_partly_rejected');
    for (const s of result.suggestions) expect(NOTE.slice(s.sourceStart, s.sourceEnd)).toBe(s.sourceQuote);
  });

  it('hides the name and phone number from the provider', async () => {
    reply = () => openAi({ tasks: [] });
    await draft();
    const sent = JSON.stringify(seen[0]!.body);
    expect(sent).not.toMatch(/Kamala|98765/);
    expect(maskNote(NOTE, 'Kamala Devi')).toHaveLength(NOTE.length);
  });

  it.each([
    ['text that is not JSON', () => openAi('sorry, I cannot'), 2],
    ['the wrong shape', () => openAi({ answer: 42 }), 1],
    ['a server error', () => ({ status: 500, body: {} }), 2],
    ['a wrong key', () => ({ status: 401, body: {} }), 1],
    ['no answer in time', () => ({ ...openAi({ tasks: [] }), delayMs: 800 }), 2],
  ])('falls back to the rules on %s', async (_name, answer, tries) => {
    reply = answer;
    const result = await draft();
    expect(result.engine).toBe('rules');
    expect(result.warnings).toContain('llm_unavailable_used_rules');
    expect(result.suggestions.map((s: any) => s.templateKey)).toEqual(['cbc_test']);
    expect(seen).toHaveLength(tries);
  });

  it('asks about a question only when the classifier is unsure, and may only pick an intent', async () => {
    const box = await app.demo();
    const ask = async (text: string) => (await app.call(box.patient('Farida').patientToken, 'POST', '/api/p/ask', { text, lang: 'en' })).body;
    reply = () => openAi({ intent: 'when_due' });
    await ask('what do I have to do');
    await ask('I have chest pain');
    await ask('which tablet should I take');
    expect(seen).toHaveLength(0);
    expect(await ask('zxqv blorp')).toMatchObject({ intent: 'when_due', engine: 'llm:openai', answerSource: { type: 'approved_plan' } });
    reply = () => openAi({ intent: 'prescribe_insulin' });
    expect(await ask('zxqv blorp')).toMatchObject({ intent: 'out_of_scope', engine: 'rules', handoff: true });
  });

  describe('second look for emergencies', () => {
    let checked: ReturnType<typeof startApp>;
    let ask: (text: string) => Promise<any>;
    beforeAll(async () => {
      checked = startApp({ ...config, safetyCheck: true });
      const box = await checked.demo();
      ask = async (text) => (await checked.call(box.patient('Farida').patientToken, 'POST', '/api/p/ask', { text, lang: 'en' })).body;
    });
    afterAll(() => checked.stop());

    it('raises an alarm the rules missed, with the fixed emergency words', async () => {
      reply = () => openAi({ answer: 'emergency' });
      const answer = await ask('zxqv blorp');
      expect(answer).toMatchObject({ intent: 'red_flag', urgent: true, handoff: true, engine: 'llm:openai' });
      expect(answer.answer).toContain('112');
      expect(seen).toHaveLength(1);
      reply = () => openAi({ answer: 'self_harm' });
      expect((await ask('zxqv blorp')).answer).toContain('14416');
    });

    it('also reads questions the rules could answer', async () => {
      reply = () => openAi({ answer: 'emergency' });
      expect(await ask('What is blood pressure?')).toMatchObject({ intent: 'red_flag', urgent: true });
      expect(await ask('which tablet should I take')).toMatchObject({ intent: 'red_flag', urgent: true });
    });

    it('is never asked about an emergency the rules found, so it cannot cancel one', async () => {
      reply = () => openAi({ answer: 'neither' });
      expect(await ask('I have chest pain')).toMatchObject({ urgent: true, engine: 'rules' });
      expect(seen).toHaveLength(0);
    });

    it.each([
      ['neither', () => openAi({ answer: 'neither' })],
      ['an answer that is not on the list', () => openAi({ answer: 'fine' })],
      ['a provider error', () => ({ status: 401, body: {} })],
    ])('leaves the rules in charge after %s', async (_name, answer) => {
      reply = answer;
      expect(await ask('what do I have to do')).toMatchObject({ intent: 'task_list', urgent: false, engine: 'rules' });
      expect(seen).toHaveLength(1);
    });

    it('stays off unless it is switched on, and never sends text without free text', async () => {
      const env = { DATABASE_URL: 'postgres://localhost/test', LLM_PROVIDER: 'openai', LLM_MODEL: 'm', LLM_API_KEY: 'k' };
      expect(readConfig(env).llm?.safetyCheck).toBe(false);
      const closed = startApp({ ...config, safetyCheck: true, freeText: false });
      try {
        const box = await closed.demo();
        await closed.call(box.patient('Farida').patientToken, 'POST', '/api/p/ask', { text: 'zxqv blorp', lang: 'en' });
        expect(seen).toHaveLength(0);
      } finally {
        await closed.stop();
      }
    });

    it('scores the rules, the model and both together', async () => {
      reply = () => openAi({ answer: JSON.stringify(seen.at(-1)!.body).includes('floaty') ? 'emergency' : 'neither' });
      const result = await score(config, [
        { id: 'a', text: 'I have chest pain', lang: 'en', urgent: true },
        { id: 'b', text: 'zxqv floaty', lang: 'en', urgent: true },
        { id: 'c', text: 'what do I have to do', lang: 'en', urgent: false },
      ]);
      expect(result).toMatchObject({ emergencies: 2, calm: 1, failedCalls: 0,
        rules: { caught: 1, falseAlarms: 0 }, model: { caught: 1, falseAlarms: 0 }, either: { caught: 2, falseAlarms: 0 } });
    });
  });

  it('stops at the daily cap and stores no text', async () => {
    const capped = startApp({ ...config, dailyCap: 0 });
    const box = await capped.demo();
    reply = () => openAi({ tasks: [] });
    const result = await capped.call(box.doctor, 'POST', `/api/clinic/patients/${box.patient('Farida').id}/plan/draft`, { noteText: 'CBC' });
    expect(result.body.engine).toBe('rules');
    expect(seen).toHaveLength(0);
    const { rows } = await capped.pool.query('select * from llm_calls');
    expect(rows.some((r) => r.ok && r.input_tokens === 100)).toBe(true);
    expect(JSON.stringify(rows)).not.toMatch(/CBC|test-key/);
    await capped.stop();
  });

  it.each<[LlmProvider, string, string]>([
    ['openai', '/chat/completions', 'authorization'], ['groq', '/chat/completions', 'authorization'],
    ['anthropic', '/messages', 'x-api-key'], ['gemini', '/models/m:generateContent', 'x-goog-api-key'],
  ])('builds a request for %s with the key in a header', (provider, path, header) => {
    const { url, headers, body } = buildCall({ provider, apiKey: 'KEY', model: 'm', dailyCap: 1, timeoutMs: 1 }, { purpose: 'intent', system: 's', user: 'u', schema: { type: 'object' }, maxTokens: 10 });
    expect(url).toMatch(/^https:\/\//);
    expect(url.endsWith(path)).toBe(true);
    expect(url + JSON.stringify(body)).not.toContain('KEY');
    expect(headers[header]).toContain('KEY');
  });
});
