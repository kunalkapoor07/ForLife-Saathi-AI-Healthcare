import type { Intent } from '../../shared/types.ts';
import { conceptsIn, TASK_NAME } from './concepts.ts';
import weights from './weights.json' with { type: 'json' };
import { foldLatin, normalise } from './normalise.ts';

/**
 * A small multinomial logistic regression over hashed words and
 * character n-grams. About 200 KB, runs in under a millisecond, needs no network, and gives the
 * same answer every time. Trained by scripts/train.ts on our own synthetic
 * sentences (server/ai/train). It only picks an intent; it never writes text.
 */
export interface Model {
  version: string;
  buckets: number;
  intents: Intent[];
  /** One scale per intent for the 8-bit weights. */
  scale: number[];
  bias: number[];
  /** Int8 weights, intents x buckets, base64. */
  weights: string;
  /** Below this the model abstains. */
  threshold: number;
}

export interface Guess {
  intent: Intent;
  confidence: number;
}

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * What the model sees: shared concepts and their pairs, whole words, word
 * pairs, and character 2- to 4-grams that survive spelling differences.
 * The name of the care task is replaced by one marker.
 */
export function features(input: string, buckets: number): Map<number, number> {
  const text = normalise(input);
  const words = foldLatin(text.replace(TASK_NAME, ' taskname ')).split(' ').filter(Boolean);
  const counts = new Map<number, number>();
  const add = (key: string, weight: number) => {
    const bucket = hash(key) % buckets;
    counts.set(bucket, (counts.get(bucket) ?? 0) + weight);
  };
  const concepts = conceptsIn(text);
  concepts.forEach((a, i) => {
    add(`k:${a}`, 3);
    for (const b of concepts.slice(i + 1)) add(`kk:${a}+${b}`, 1.5);
  });
  words.forEach((word, i) => {
    add(`w:${word}`, 1.5);
    if (words[i + 1]) add(`b:${word} ${words[i + 1]}`, 1);
    if (word === 'taskname') return;
    const padded = `<${word}>`;
    for (let n = 2; n <= 4; n++) {
      for (let j = 0; j + n <= padded.length; j++) add(`c:${padded.slice(j, j + n)}`, 0.5);
    }
  });
  let norm = 0;
  for (const v of counts.values()) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  for (const [k, v] of counts) counts.set(k, v / norm);
  return counts;
}

export function softmax(scores: number[]): number[] {
  const max = Math.max(...scores);
  const exp = scores.map((x) => Math.exp(x - max));
  const sum = exp.reduce((a, b) => a + b, 0);
  return exp.map((x) => x / sum);
}

export function loadModel(model: Model) {
  const bytes = Buffer.from(model.weights, 'base64');
  const table = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return (text: string): Guess[] => {
    const x = features(text, model.buckets);
    const scores = model.intents.map((_, k) => {
      let sum = 0;
      for (const [bucket, value] of x) sum += table[k * model.buckets + bucket]! * value;
      return model.bias[k]! + sum * model.scale[k]!;
    });
    return softmax(scores)
      .map((confidence, k) => ({ intent: model.intents[k]!, confidence }))
      .sort((a, b) => b.confidence - a.confidence);
  };
}

const model = weights as Model;
export const MODEL_VERSION = model.version;
export const THRESHOLD = model.threshold;
export const guessIntent: (text: string) => Guess[] = model.intents.length > 0 ? loadModel(model) : () => [];
