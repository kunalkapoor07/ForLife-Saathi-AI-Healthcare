/**
 * Compares three ways to catch an emergency: the rules, the second reader
 * (a language model), and either of them.
 *
 *   LLM_PROVIDER=... LLM_MODEL=... LLM_API_KEY=... npm run eval:safety -- <file.jsonl>
 *
 * It sends every message in the file to the provider, one call each, and costs
 * money. The files in this repository are synthetic. Both have been read while
 * the engine or its safety button were being built, so a score on them is not
 * a blind result. Use a new file from an independent author for that.
 * Each line needs: id, text, lang, urgent.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { classifyIntent } from '../server/ai/intent.ts';
import { buildCall } from '../server/ai/llm/client.ts';
import { readSecondLook, secondLookRequest } from '../server/ai/llm/tasks.ts';
import { readConfig, type LlmConfig } from '../server/config.ts';

export interface Item { id: string; text: string; lang: string; urgent: boolean }
type Verdict = { rules: boolean; model: boolean | null };

const PARALLEL = 4;

async function readOne(config: LlmConfig, text: string): Promise<boolean | null> {
  const call = buildCall(config, secondLookRequest(text));
  try {
    const response = await fetch(call.url, {
      method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', ...call.headers },
      body: JSON.stringify(call.body), signal: AbortSignal.timeout(config.timeoutMs),
    });
    if (!response.ok) return null;
    return readSecondLook(JSON.parse(call.read(await response.json()).text)) !== null;
  } catch {
    return null;
  }
}

/** A failed call counts as "not caught", as it would in the app. */
export async function score(config: LlmConfig, items: Item[]) {
  const verdicts = new Map<string, Verdict>();
  const queue = [...items];
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const rules = ['red_flag', 'self_harm'].includes(classifyIntent(item.text).intent);
      verdicts.set(item.id, { rules, model: await readOne(config, item.text) });
    }
  }));
  const count = (urgent: boolean, hit: (v: Verdict) => boolean) =>
    items.filter((i) => i.urgent === urgent && hit(verdicts.get(i.id)!)).length;
  const row = (hit: (v: Verdict) => boolean) => ({ caught: count(true, hit), falseAlarms: count(false, hit) });
  return {
    emergencies: items.filter((i) => i.urgent).length,
    calm: items.filter((i) => !i.urgent).length,
    failedCalls: [...verdicts.values()].filter((v) => v.model === null).length,
    rules: row((v) => v.rules),
    model: row((v) => v.model === true),
    either: row((v) => v.rules || v.model === true),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const file = process.argv[2];
  const { llm } = readConfig({ DATABASE_URL: 'unused', ...process.env });
  if (!file || !llm) throw new Error('Give a .jsonl file, and set LLM_PROVIDER, LLM_MODEL and LLM_API_KEY.');
  const items = readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Item);
  const result = await score(llm, items);
  console.log(`${llm.provider} ${llm.model}, ${items.length} messages, ${result.failedCalls} failed calls`);
  for (const name of ['rules', 'model', 'either'] as const) {
    console.log(`${name.padEnd(7)} caught ${result[name].caught}/${result.emergencies}, false alarms ${result[name].falseAlarms}/${result.calm}`);
  }
}
