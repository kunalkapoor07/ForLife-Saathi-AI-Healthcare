import { describe, expect, it } from 'vitest';
import { extractPlan } from '../server/ai/extract.ts';
import { classifyIntent, findTask } from '../server/ai/intent.ts';
import { maskNote } from '../server/ai/llm/tasks.ts';
import { explainReport, parseReport } from '../server/ai/report.ts';

/**
 * The reading rules are regular expressions, and one careless pattern can
 * block the whole server. Every fragment is repeated up to the longest text
 * the API accepts, with and without a different ending.
 */
const FRAGMENTS = [
  'HbA1c ', 'HbA1c 8 ', 'Hb ', 'Hb: ', 'BP ', 'ECG or ', 'flu ', 'flu vaccine ', 'vit d ', 'review ', 'repeat ', 'Tab ', '500 ', 'mg ', 'urine ', 'albumin ', 'Creatinine ',
  'no ', 'not ', 'if ', 'no need to do ', 'patient has been ', 'done ', 'last ', 'due ', 'after ', 'for ', 'with ', 'is ', 'was ', 'report ', 'test ', '1 week ', '2-3 ', '12-15 ',
  'nahi ', 'नहीं ', 'ಇಲ್ಲ ', 'क्', 'ಕ', 'saans ', 'chest ', 'head ', 'bol ', 'khoon ', 'goli ', 'sab ', 'a', 'a ', 'aa', '1', '1 ', '1.', '1. ', '1/', '1,', '1,000 ', '-', '- ', ' ', '\t', '\n',
  '(', '((', '.', '. ', '; ', ', ', '<', '< 5 ', 'up to ', 'normal ', 'diabetic ', 'M: ', 'O', '1O.2 ', 'x1y ', 'date 1/1/26 ', 'ignore ', 'approve ', 'return ', '\u200d', "n't ",
];
const LIMIT_MS = 200;

function slowest(run: (text: string) => void, length: number): Array<[string, number]> {
  run('warm up HbA1c 8.2 in 2 weeks');
  const slow: Array<[string, number]> = [];
  for (const fragment of FRAGMENTS) {
    for (const ending of ['', 'x', ' 5%']) {
      const text = fragment.repeat(Math.ceil(length / fragment.length)).slice(0, length - ending.length) + ending;
      const time = () => {
        const started = performance.now();
        run(text);
        return performance.now() - started;
      };
      // Measured twice when slow, so that a busy machine does not fail the test.
      if (time() > LIMIT_MS) {
        const again = time();
        if (again > LIMIT_MS) slow.push([fragment + ending, Math.round(again)]);
      }
    }
  }
  return slow;
}

describe(`no text takes longer than ${LIMIT_MS} ms`, () => {
  it('notes, 4,000 characters', () => expect(slowest((t) => extractPlan(t, '2026-12-24'), 4000)).toEqual([]), 60_000);
  it('reports, 10,000 characters', () => expect(slowest((t) => explainReport(parseReport(t).values), 10_000)).toEqual([]), 60_000);
  it('questions, 1,000 characters', () => expect(slowest((t) => void (classifyIntent(t), findTask(t, [])), 1000)).toEqual([]), 60_000);
  it('masking names, 4,000 characters', () => expect(slowest((t) => maskNote(t, 'Kamala Devi'), 4000)).toEqual([]), 60_000);
});
