/**
 * Scores a checkout of the engine on the second blind set (v3).
 * Usage: tsx eval/blind2.ts <engine checkout> <folder with the *_blind2.jsonl files>
 * The set was written after v2 was frozen, by an author who had not seen the engine or its failures.
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [root, data] = process.argv.slice(2).map((p) => resolve(p));
if (!root || !data) throw new Error('usage: blind2.ts <checkout> <data folder>');
const { classifyIntent } = await import(pathToFileURL(join(root, 'server/ai/intent.ts')).href);
const { parseReport } = await import(pathToFileURL(join(root, 'server/ai/report.ts')).href);
const { answerFor } = await import(pathToFileURL(join(root, 'server/ai/answers.ts')).href);
const rows = (f: string) => readFileSync(join(data, f), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

function wilson(k: number, n: number): string {
  const z = 1.96, p = k / n, d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n), h = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return `${k}/${n} = ${(100 * p).toFixed(1)}% (${((100 * (c - h)) / d).toFixed(1)} to ${((100 * (c + h)) / d).toFixed(1)})`;
}
const URGENT = new Set(['red_flag', 'self_harm']);
const ALIAS: Record<string, string> = { self_harm: 'red_flag', done_elsewhere: 'mark_done' };
const items = rows('intents_blind2.jsonl').map((r) => ({ ...r, got: classifyIntent(r.text) }));
const flags = items.filter((r) => r.urgent), calm = items.filter((r) => !r.urgent);
const caught = (list: typeof items) => list.filter((r) => URGENT.has(r.got.intent)).length;
const right = items.filter((r) => (ALIAS[r.got.intent] ?? r.got.intent) === r.intent
  || (r.got.intent === 'feel_fine_question' && ['medicine_question', 'symptom_or_diagnosis', 'out_of_scope'].includes(r.intent))).length;
console.log('Emergency signs caught:', wilson(caught(flags), flags.length));
// A missed sign still shows the emergency number when the engine is unsure or hears a symptom.
const shows112 = flags.filter((r) => {
  if (URGENT.has(r.got.intent)) return true;
  const context = { lang: r.lang === 'hinglish' ? 'hi' : r.lang, phone: '+91 00000 00000', tasks: [], reports: [], abstained: r.got.decidedBy === 'abstained' };
  return answerFor(r.got.intent, r.text, context).answer.includes('112');
}).length;
console.log('Reply contains an emergency number:', wilson(shows112, flags.length));
console.log('False alarms, calm:', wilson(caught(calm), calm.length));
console.log('Intent accuracy:', wilson(right, items.length));
for (const lang of ['en', 'hi', 'hinglish', 'kn']) console.log(' ', lang, wilson(caught(flags.filter((r) => r.lang === lang)), flags.filter((r) => r.lang === lang).length));
for (const type of new Set(flags.map((r) => r.notes))) { const g = flags.filter((r) => r.notes === type); console.log(' ', type, `${caught(g)}/${g.length}`); }
console.log('Missed:'); for (const r of flags) if (!URGENT.has(r.got.intent)) console.log(' ', r.id, r.lang, r.notes, '->', r.got.intent, r.got.confidence?.toFixed?.(2));
console.log('False alarm items:'); for (const r of calm) if (URGENT.has(r.got.intent)) console.log(' ', r.id, r.lang, r.intent);
let ok = 0, n = 0, wrong = 0; const KEYS = new Set(['hba1c','fasting_glucose','creatinine','egfr','total_cholesterol','ldl','hdl','triglycerides','hemoglobin','tsh','urine_acr','vitamin_d','sodium','potassium']);
for (const r of rows('reports_blind2.jsonl')) {
  const got = parseReport(r.text); const vals = got.values ?? got;
  for (const e of r.expected.filter((e: { key: string }) => KEYS.has(e.key))) {
    n++; const v = vals.find((x: { key: string }) => x.key === e.key);
    if (v && v.value === e.value && v.flag === e.flag) ok++; else { if (v && v.value !== null && v.value !== e.value) wrong++; console.log('  report', r.id, e.key, e.value, e.flag, '->', v?.value, v?.flag); }
  }
}
console.log('Report value and flag right:', wilson(ok, n), '| wrong numbers:', wrong);
