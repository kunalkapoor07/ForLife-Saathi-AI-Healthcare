import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import type { AskResult } from '../shared/types.ts';
import { startApp } from './helpers.ts';

const { call, demo, stop } = startApp();
afterAll(stop);

const rows = readFileSync('tests/everyday-questions.tsv', 'utf8').trim().split('\n').filter((line) => !line.startsWith('#'))
  .map((line) => line.split('\t') as [set: string, lang: string, text: string, accepted: string]);

/** Every name that fits this reply. An urgent reply is only ever "urgent". */
function kinds(r: AskResult): Set<string> {
  if (r.urgent) return new Set(['urgent']);
  const found = new Set<string>([r.handoff ? 'handoff' : 'answer', r.knowledge ? `topic:${r.knowledge.topic}` : r.intent]);
  if (r.evidence?.[0]?.kind === 'appointments' || /no upcoming booked|कोई आगामी|ನಿಗದಿಯಾಗಿಲ್ಲ/u.test(r.answer)) found.add('appointment');
  if (r.answer.includes('9:00 am')) found.add('hours');
  if (r.answer.includes('Example Road')) found.add('address');
  if (/whether someone can come|कोई आपके साथ|ನಿಮ್ಮ ಜೊತೆ/u.test(r.answer)) found.add('companion');
  return found;
}

describe('everyday questions without an outside model', () => {
  it.each(['1', '2', '3'])('set %s gets a suitable answer', async (set) => {
    const wrong: string[] = [];
    let token = '';
    for (const [i, [, lang, text, accepted]] of rows.filter((row) => row[0] === set).entries()) {
      if (i % 25 === 0) token = (await demo()).patient('Lakshmi').patientToken; // one session may only write so often
      const { status, body } = await call<AskResult>(token, 'POST', '/api/p/ask', { text, lang });
      expect(status).toBe(200);
      const got = kinds(body);
      if (!accepted.split('|').some((kind) => got.has(kind))) wrong.push(`${text} -> ${[...got].join(', ')}`);
    }
    expect(wrong).toEqual([]);
  });
});
