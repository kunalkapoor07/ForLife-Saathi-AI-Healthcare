import { normalise } from './normalise.ts';

/**
 * Home readings that cannot wait, by numbers only. No model takes part.
 *
 * The limits follow public patient guidance and still need a clinician's approval:
 *   blood pressure  180/120 or more: an emergency with symptoms, otherwise rest and measure again
 *                   https://my.clevelandclinic.org/health/articles/16563-high-blood-pressure--when-to-seek-emergency-care
 *   blood sugar     below 70 mg/dL (about 4 mmol/L)
 *                   https://www.nhs.uk/conditions/low-blood-sugar-hypoglycaemia/
 *                   400 mg/dL or more. Guidance names 600 or drowsiness; this is lower on purpose
 *                   https://my.clevelandclinic.org/health/diseases/21147-hyperosmolar-hyperglycemic-state
 *   oxygen          92% or less
 *                   https://www.england.nhs.uk/coronavirus/documents/c1541-self-monitoring-covid-19-diary-v2-print-version-january-2022/
 */
export const LIMITS = { systolic: 180, diastolic: 120, sugarLow: 70, sugarHigh: 400, oxygen: 92 } as const;

export type Reading = 'sugar' | 'oxygen' | 'pressure';

const E = '(?![\\p{L}\\p{M}\\p{N}])';
const B = '(?<![\\p{L}\\p{M}\\p{N}])';
const PRESSURE = `${B}(?:bp|b\\.?p\\.?|blood pressure|pressure|बीपी|बी पी|ब्लड प्रेशर|रक्तचाप|ಬಿಪಿ|ಬಿ ಪಿ|ರಕ್ತದೊತ್ತಡ)`;
const SUGAR = `${B}(?:sugar|glucose|शुगर|शक्कर|ग्लूकोज|ಶುಗರ್|ಸಕ್ಕರೆ|ಗ್ಲೂಕೋಸ್)`;
const OXYGEN = `${B}(?:oxygen|spo2|sp o2|sats?|saturation|ऑक्सीजन|ಆಕ್ಸಿಜನ್|ಆಮ್ಲಜನಕ)`;
/** A few words may stand between the name and the number, but not another number. */
const GAP = '[^\\d]{0,30}?';
/** Not a reading: a dose, a price, a time or a count. */
const OTHER_UNIT = `(?!\\s*(?:mg(?!\\s*/?\\s*dl)|mcg|rs|rupees?|rupaye|₹|रुपये|रुपए|ರೂ|days?|weeks?|months?|hours?|hrs?|minutes?|din|ghante|baje|saal|times|years?|gm|g(?![a-z])|grams?|spoons?|units?|st(?![a-z])|th(?![a-z])|tari?kh|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|तारीख|जनवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर|यूनिट|ग्राम|ತಾರೀಖು|ಜನವರಿ|ಫೆಬ್ರವರಿ|ಮಾರ್ಚ್|ಡಿಸೆಂಬರ್|दिन|घंटे|बजे|महीने|साल|ದಿನ|ಗಂಟೆ|ತಿಂಗಳು|ವರ್ಷ))`;
const NUMBER = `(?<![\\d.])(\\d{2,3}|\\d{1,2}\\.\\d)(?![\\d]|\\.\\d)${OTHER_UNIT}`;
const PAIR = new RegExp(`(?<![\\d./])(\\d{2,3})\\s*(?:/|\\\\|-|,|\\s|by|over|upon|bata|बटा|बाय|ಬೈ)\\s*(\\d{2,3})(?![\\d./])${OTHER_UNIT}`, 'gu');

/** "If it goes above 180", "what should it be": a question about numbers, not a reading. */
const NOT_A_READING = new RegExp(
  `${B}(?:if|when|agar|jab|target|goal|range|limit|should|hona chahiye|kitn[aei]|price|cost|charges?|fees?|kharcha?|अगर|जब|कितन[ाीे]|होना चाहिए|खर्च|ಎಷ್ಟು|ಇರಬೇಕು|ಆದರೆ)${E}`, 'u',
);
const PAST = /(?:last|previous|pichh?l[ei]|पिछल[ेी]|ಕಳೆದ)\s+(?:week|month|year|time|visit|hafte|mahine|saal|baar|हफ्ते|महीने|साल|बार|ವಾರ|ತಿಂಗಳು|ವರ್ಷ)|(?:ago|pehle|पहले|ಹಿಂದೆ)(?![\p{L}\p{M}])/u;
const LONG_TEST = /hb\s?a1c|a1c|(?:3|three|teen|तीन|ಮೂರು)\s*(?:months?|mahine|महीने|ತಿಂಗಳ)/u;

/** Reads as people type it: any digits, "210/120", "210 by 120". */
function tidy(input: string): string {
  return input.normalize('NFC').toLowerCase()
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966))
    .replace(/[೦-೯]/g, (d) => String(d.charCodeAt(0) - 0xce6))
    .replace(/[%?!।"'“”‘’]/g, ' ')
    .replace(/[.,:;=](?!\d)/g, ' ')
    .replace(/\s+/g, ' ');
}

/** "I am 65 and have sugar": an age is not a reading. */
const AGE = new RegExp(`${B}(?:age|aged|umar|umr|umra|i am|i m|he is|she is|main|उम्र|मैं|ವಯಸ್ಸು|ನಾನು)\\s*(?:is\\s*|hai\\s*)?\\d{2}${E}`, 'gu');

/** Numbers beside the name, on either side of it. */
function beside(text: string, name: string): number[] {
  return [`${name}${GAP}${NUMBER}`, `${NUMBER}[^\\d]{0,5}?${name}`]
    .flatMap((source) => [...text.matchAll(new RegExp(source, 'gu'))].map((m) => Number(m[1])));
}

/** The first dangerous reading in a message, or null. */
export function dangerousReading(input: string): Reading | null {
  const text = tidy(input).replace(AGE, ' ');
  if (NOT_A_READING.test(text) || PAST.test(text)) return null;

  const pairs = [...text.matchAll(PAIR)].map((m) => [Number(m[1]), Number(m[2])] as const)
    .filter(([high, low]) => high > low && high >= 70 && high <= 300 && low >= 30 && low <= 200);
  const named = new RegExp(PRESSURE, 'u').test(text);
  // A pair written with a slash is a blood pressure even without the name.
  const isPressure = named || /\d{3}\s*\/\s*\d{2,3}/u.test(text);

  if (beside(text, OXYGEN).some((n) => Number.isInteger(n) && n >= 40 && n <= LIMITS.oxygen)) return 'oxygen';
  if (!LONG_TEST.test(text)) {
    const sugars = beside(text.replace(PAIR, ' '), SUGAR)
      // One decimal and a small number is mmol/L, as some meters show.
      .map((n) => (Number.isInteger(n) ? n : n * 18)).filter((n) => n >= 20 && n <= 999);
    if (sugars.some((n) => n < LIMITS.sugarLow || n >= LIMITS.sugarHigh)) return 'sugar';
  }
  if (isPressure) {
    if (pairs.some(([high, low]) => high >= LIMITS.systolic || low >= LIMITS.diastolic)) return 'pressure';
    if (named && pairs.length === 0 && beside(text, PRESSURE).some((n) => n >= LIMITS.systolic && n <= 300)) return 'pressure';
  }
  return null;
}

/** Any of these beside a very high blood pressure makes it an emergency now. */
const UNWELL = /head|sir(?![a-z])|sar(?![a-z])|dizz|gidd|chakk?ar|blur|vision|see|chest|breath|saa?ns|confus|weak|numb|vomit|ulti|nausea|sweat|pasee?na|unwell|not (?:feeling )?(?:well|good)|tabiyat|ghabra|dard|pain|सिर|चक्कर|धुंध|सीने|सांस|कमजोर|सुन्न|उल्टी|पसीन|तबीयत|घबरा|दर्द|ತಲೆ|ಮಂಜು|ಎದೆ|ಉಸಿರ|ಸುಸ್ತು|ವಾಂತಿ|ಬೆವರ|ನೋವು|ಹುಷಾರಿಲ್ಲ/u;
export const feelsUnwell = (input: string) => UNWELL.test(normalise(input));
