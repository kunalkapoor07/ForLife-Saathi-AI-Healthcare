/**
 * Trains the intent classifier and writes server/ai/weights.json.
 *
 *   npm run train
 *
 * Multinomial logistic regression, full-batch gradient descent with momentum
 * and L2. There is no randomness, so the same sentences give the same file.
 * It also prints a 5-fold check on the training sentences. That number only
 * says that training works; the held-out set in eval/ is the real test.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { INTENTS, type Intent } from '../shared/types.ts';
import { features, loadModel, softmax, type Model } from '../server/ai/classifier.ts';

const BUCKETS = 8192;
const EPOCHS = 400;
const RATE = 6;
const MOMENTUM = 0.9;
const L2 = 2e-5;
const THRESHOLD = 0.3;
const LANGS = ['en', 'hi', 'hinglish', 'kn'] as const;

/** Task names put in place of {t}. */
const TASKS: Record<(typeof LANGS)[number], string[]> = {
  en: ['the flu vaccine', 'the blood test', 'sugar test', 'the eye check', 'ECG', 'pneumonia vaccine', 'cholesterol test', 'the injection', 'my follow up'],
  hinglish: ['flu ka teeka', 'khoon ki jaanch', 'sugar test', 'aankh ki jaanch', 'ecg', 'nimonia ka tika', 'cholesterol test', 'injection', 'checkup'],
  hi: ['फ्लू का टीका', 'खून की जांच', 'शुगर टेस्ट', 'आंख की जांच', 'ईसीजी', 'निमोनिया का टीका', 'कोलेस्ट्रॉल टेस्ट', 'इंजेक्शन', 'चेकअप'],
  kn: ['ಫ್ಲೂ ಲಸಿಕೆ', 'ರಕ್ತ ಪರೀಕ್ಷೆ', 'ಶುಗರ್ ಟೆಸ್ಟ್', 'ಕಣ್ಣಿನ ಪರೀಕ್ಷೆ', 'ಇಸಿಜಿ', 'ನ್ಯುಮೋನಿಯಾ ಲಸಿಕೆ', 'ಕೊಲೆಸ್ಟ್ರಾಲ್ ಟೆಸ್ಟ್', 'ಇಂಜೆಕ್ಷನ್', 'ಚೆಕಪ್'],
};
/** How many task names each sentence with {t} gets. */
const FILLS = 3;

interface Example {
  /** Bucket numbers and their values, as arrays because the loop is hot. */
  index: Int32Array;
  value: Float64Array;
  y: number;
  /** Sentences made from one template stay in one fold. */
  group: number;
  text: string;
  weight: number;
}

function load(): Example[] {
  const examples: Example[] = [];
  let group = 0;
  for (const lang of LANGS) {
    const lines = readFileSync(new URL(`../server/ai/train/${lang}.jsonl`, import.meta.url), 'utf8').trim().split('\n');
    for (const line of lines) {
      const { intent, text } = JSON.parse(line) as { intent: Intent; text: string };
      const y = INTENTS.indexOf(intent);
      if (y < 0) throw new Error(`Unknown intent "${intent}" in ${lang}.jsonl`);
      const names = TASKS[lang];
      const texts = text.includes('{t}')
        ? Array.from({ length: FILLS }, (_, i) => text.replaceAll('{t}', names[(group * FILLS + i) % names.length]!))
        : [text];
      for (const t of texts) {
        const x = features(t, BUCKETS);
        examples.push({
          index: Int32Array.from(x.keys()), value: Float64Array.from(x.values()), y, group, text: t, weight: 1 / texts.length,
        });
      }
      group++;
    }
  }
  return examples;
}

function train(examples: Example[]): Pick<Model, 'scale' | 'bias' | 'weights'> {
  const K = INTENTS.length;
  const W = new Float64Array(K * BUCKETS);
  const V = new Float64Array(K * BUCKETS);
  const b = new Float64Array(K);
  const vb = new Float64Array(K);
  // Every intent counts the same, however many sentences it has.
  const perClass = new Float64Array(K);
  for (const e of examples) perClass[e.y]! += e.weight;
  const weightOf = (e: Example) => e.weight / (K * perClass[e.y]!);

  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    const g = new Float64Array(K * BUCKETS);
    const gb = new Float64Array(K);
    for (const e of examples) {
      const { index, value } = e;
      const scores = Array.from(b);
      for (let k = 0; k < K; k++) {
        let sum = 0;
        for (let j = 0; j < index.length; j++) sum += W[k * BUCKETS + index[j]!]! * value[j]!;
        scores[k]! += sum;
      }
      const p = softmax(scores);
      const w = weightOf(e);
      for (let k = 0; k < K; k++) {
        const error = (p[k]! - (k === e.y ? 1 : 0)) * w;
        gb[k]! += error;
        for (let j = 0; j < index.length; j++) g[k * BUCKETS + index[j]!]! += error * value[j]!;
      }
    }
    for (let i = 0; i < W.length; i++) {
      V[i] = MOMENTUM * V[i]! - RATE * (g[i]! + L2 * W[i]!);
      W[i]! += V[i]!;
    }
    for (let k = 0; k < K; k++) {
      vb[k] = MOMENTUM * vb[k]! - RATE * 0.1 * gb[k]!;
      b[k]! += vb[k]!;
    }
  }

  // Store each weight in one byte.
  const bytes = new Int8Array(K * BUCKETS);
  const scale: number[] = [];
  for (let k = 0; k < K; k++) {
    const row = W.subarray(k * BUCKETS, (k + 1) * BUCKETS);
    const max = row.reduce((a, v) => Math.max(a, Math.abs(v)), 1e-9);
    scale.push(Number((max / 127).toPrecision(6)));
    row.forEach((v, i) => (bytes[k * BUCKETS + i] = Math.round((v / max) * 127)));
  }
  return { scale, bias: Array.from(b, (v) => Number(v.toFixed(5))), weights: Buffer.from(bytes.buffer).toString('base64') };
}

const modelOf = (parts: ReturnType<typeof train>, version: string): Model => ({
  version, buckets: BUCKETS, intents: [...INTENTS], ...parts, threshold: THRESHOLD,
});

const examples = load();
console.log(`${examples.length} sentences from ${new Set(examples.map((e) => e.group)).size} lines`);

if (!process.argv.includes('--no-check')) {
  const FOLDS = 5;
  let right = 0, answered = 0, answeredRight = 0;
  const misses: string[] = [];
  for (let fold = 0; fold < FOLDS; fold++) {
    const guess = loadModel(modelOf(train(examples.filter((e) => e.group % FOLDS !== fold)), 'fold'));
    for (const e of examples.filter((x) => x.group % FOLDS === fold)) {
      const best = guess(e.text)[0]!;
      const ok = best.intent === INTENTS[e.y];
      if (ok) right++;
      else misses.push(`${INTENTS[e.y]} -> ${best.intent} ${best.confidence.toFixed(2)} | ${e.text}`);
      if (best.confidence >= THRESHOLD) {
        answered++;
        if (ok) answeredRight++;
      }
    }
  }
  const pct = (n: number, d: number) => `${((100 * n) / d).toFixed(1)}%`;
  console.log(`5-fold on training sentences: ${pct(right, examples.length)} right; ${pct(answered, examples.length)} above the threshold, ${pct(answeredRight, answered)} of those right`);
  if (process.argv.includes('--misses')) console.log(misses.join('\n'));
}

const parts = train(examples);
const version = createHash('sha256').update(parts.weights).digest('hex').slice(0, 8);
writeFileSync(new URL('../server/ai/weights.json', import.meta.url), JSON.stringify(modelOf(parts, version)) + '\n');
console.log(`Wrote server/ai/weights.json, version ${version}`);
