import { makeDate } from '../domain/dates.ts';
import type { IsoDate, Lang, Localized, ReportKind, ReportValue, ReportWarning } from '../../shared/types.ts';
import { plainDigits } from './due.ts';
import { INSTRUCTION_LIKE } from './noteCues.ts';

/**
 * Reads values from the text of a lab report and drafts fixed sentences.
 *
 * Safety rules:
 *  - A value is compared only with the range printed on that report. Without
 *    a printed range we say "unknown"; we never use a range of our own.
 *  - Tables of named bands ("prediabetes 5.7-6.4") are not a normal range.
 *  - A number that looks impossible is shown to the doctor with a warning and
 *    is left out of the text for the patient.
 *  - The draft says where the number is against the range, and nothing about
 *    what illness that could mean. The doctor releases it, or not.
 */
interface Analyte {
  key: string;
  kinds: ReportKind[];
  /** Name in the doctor's list and in the text. */
  name: Localized;
  alias: string;
  /** Outside these limits the number is a typing or scanning error. */
  possible: [number, number];
  /** Skip when these words follow the name (another test). */
  not?: string;
}

const a = (
  key: string, kinds: ReportKind[], alias: string, possible: [number, number], en: string, hi: string, kn: string, not?: string,
): Analyte => ({ key, kinds, alias, possible, name: { en, hi, kn }, ...(not ? { not } : {}) });

/**
 * Text recognition often reads the 1 in "HbA1c" as l, I or both, the c as e,
 * and adds a space. No other test has such a name, so these count as HbA1c.
 * Without them "Hb Alc 7.2" would pass for a haemoglobin of 7.2.
 */
const MISREAD_A1C = 'a\\s?(?:[li|][1li|]?|1[li|]|1(?=\\s?e))\\s?[ce]';

/** Longer names first where one contains another. */
const ANALYTES: readonly Analyte[] = [
  a('hba1c', ['hba1c'], `hb\\s*a\\s?1\\s*c|(?:hb|ha?emoglobin)\\s*${MISREAD_A1C}|hba1|a1c|glycated\\s+ha?emoglobin|glycosylated\\s+ha?emoglobin(?:\\s*\\(hba1c\\))?`, [3, 20], 'HbA1c (3-month sugar)', 'HbA1c (3 महीने की शुगर)', 'HbA1c (3 ತಿಂಗಳ ಶುಗರ್)'),
  a('estimated_average_glucose', ['hba1c'], 'estimated\\s+average\\s+glucose(?:\\s*\\(eag\\))?|eag|mean\\s+(?:blood|plasma)\\s+glucose', [40, 500], 'Average sugar (estimated)', 'औसत शुगर (अनुमान)', 'ಸರಾಸರಿ ಶುಗರ್ (ಅಂದಾಜು)'),
  a('fasting_glucose', ['sugar'], '(?:fasting\\s+(?:blood\\s+|plasma\\s+)?(?:glucose|sugar)|(?:glucose|sugar)(?:\\s*,)?\\s*\\(?fasting\\)?|fbs|fbg|fpg)(?:\\s*\\((?:fbs|fbg|fpg)\\))?', [20, 900], 'Fasting sugar', 'खाली पेट की शुगर', 'ಖಾಲಿ ಹೊಟ್ಟೆಯ ಶುಗರ್'),
  a('post_meal_glucose', ['sugar'], '(?:post[- ]?prandial\\s+(?:blood\\s+|plasma\\s+)?(?:glucose|sugar)|(?:glucose|sugar)(?:\\s*,)?\\s*\\(?(?:pp|post[- ]?prandial)\\)?|ppbs|ppbg|pp\\s+(?:sugar|glucose)|2\\s*hr\\s+(?:glucose|sugar))(?:\\s*\\((?:ppbs|2\\s*hrs?)\\))?', [20, 900], 'Sugar after food', 'खाने के बाद की शुगर', 'ಊಟದ ನಂತರದ ಶುಗರ್'),
  a('random_glucose', ['sugar'], '(?:random\\s+(?:blood\\s+|plasma\\s+)?(?:glucose|sugar)|(?:glucose|sugar)(?:\\s*,)?\\s*\\(?random\\)?|rbs|rbg)(?:\\s*\\(rbs\\))?', [20, 900], 'Sugar at the time of the test', 'जाँच के समय की शुगर', 'ಪರೀಕ್ಷೆಯ ಸಮಯದ ಶುಗರ್'),
  a('total_cholesterol', ['lipid'], '(?:total|serum|s\\.)\\s+cholesterol|cholesterol\\s*[,-]?\\s*\\(?total\\)?|cholesterol|t\\.?\\s*chol|chol', [50, 900], 'Total cholesterol', 'कुल कोलेस्ट्रॉल', 'ಒಟ್ಟು ಕೊಲೆಸ್ಟ್ರಾಲ್', '\\s*[/:]\\s*hdl'),
  a('ldl', ['lipid'], '(?:ldl)(?:[- ]?c)?(?:\\s*[- ]?\\s*cholesterol)?(?:\\s*,?\\s*(?:direct|calculated))?', [5, 700], 'LDL cholesterol', 'LDL कोलेस्ट्रॉल', 'LDL ಕೊಲೆಸ್ಟ್ರಾಲ್', '\\s*/\\s*hdl'),
  a('hdl', ['lipid'], '(?:hdl)(?:[- ]?c)?(?:\\s*[- ]?\\s*cholesterol)?', [5, 200], 'HDL cholesterol', 'HDL कोलेस्ट्रॉल', 'HDL ಕೊಲೆಸ್ಟ್ರಾಲ್'),
  a('vldl', ['lipid'], '(?:vldl)(?:[- ]?c)?(?:\\s*[- ]?\\s*cholesterol)?', [1, 300], 'VLDL cholesterol', 'VLDL कोलेस्ट्रॉल', 'VLDL ಕೊಲೆಸ್ಟ್ರಾಲ್'),
  a('triglycerides', ['lipid'], 'triglycerides?|trigs?|tgl?', [10, 6000], 'Triglycerides (blood fat)', 'ट्राइग्लिसराइड (खून की चर्बी)', 'ಟ್ರೈಗ್ಲಿಸರೈಡ್ (ರಕ್ತದ ಕೊಬ್ಬು)'),
  a('acr', ['urine_acr'], '(?:urine\\s+)?(?:micro)?albumin\\s*[/:-]?\\s*(?:to\\s+)?creat(?:inine)?\\s*(?:ratio)?(?:\\s*\\((?:u?acr)\\))?|u?acr|a[/:]c\\s+ratio', [0, 20000], 'Urine protein (ACR)', 'पेशाब में प्रोटीन (ACR)', 'ಮೂತ್ರದ ಪ್ರೋಟೀನ್ (ACR)'),
  a('urine_albumin', ['urine_acr'], '(?:urine|urinary|spot\\s+urine)\\s+(?:micro)?albumin|microalbumin(?:,?\\s*urine)?', [0, 20000], 'Urine albumin', 'पेशाब में एल्ब्यूमिन', 'ಮೂತ್ರದ ಅಲ್ಬುಮಿನ್'),
  a('urine_creatinine', ['urine_acr'], '(?:urine|urinary)\\s+creatinine|creatinine\\s*,?\\s*\\(?urine\\)?', [1, 1000], 'Urine creatinine', 'पेशाब में क्रिएटिनिन', 'ಮೂತ್ರದ ಕ್ರಿಯಾಟಿನಿನ್'),
  a('egfr', ['kidney'], 'e\\s?-?gfr|estimated\\s+gfr|(?:estimated\\s+)?glomerular\\s+filtration\\s+rate(?:\\s*\\(egfr\\))?', [1, 200], 'Kidney filter rate (eGFR)', 'किडनी की छानने की दर (eGFR)', 'ಕಿಡ್ನಿ ಸೋಸುವ ದರ (eGFR)'),
  a('creatinine', ['kidney'], '(?:serum\\s+|s\\.?\\s*)?creatinine(?:\\s*,?\\s*\\(?serum\\)?)?|s\\.?\\s*creat|creat|cr(?=\\s*[:=]?\\s*\\d)', [0.1, 25], 'Creatinine', 'क्रिएटिनिन', 'ಕ್ರಿಯಾಟಿನಿನ್', '\\s*(?:ratio|clearance)'),
  a('urea', ['kidney'], '(?:blood\\s+|serum\\s+|s\\.?\\s*)?urea(?!\\s+nitrogen)', [2, 500], 'Urea', 'यूरिया', 'ಯೂರಿಯಾ'),
  a('bun', ['kidney'], 'blood\\s+urea\\s+nitrogen(?:\\s*\\(bun\\))?|bun', [1, 250], 'Urea nitrogen (BUN)', 'यूरिया नाइट्रोजन (BUN)', 'ಯೂರಿಯಾ ನೈಟ್ರೋಜನ್ (BUN)'),
  a('uric_acid', ['kidney'], '(?:serum\\s+)?uric\\s+acid', [0.5, 30], 'Uric acid', 'यूरिक एसिड', 'ಯೂರಿಕ್ ಆಸಿಡ್'),
  a('sodium', ['kidney'], '(?:serum\\s+|s\\.?\\s*)?sodium(?:\\s*\\(?na\\+?\\)?)?|na\\+?(?=\\s*[:=]?\\s*\\d)', [90, 200], 'Sodium', 'सोडियम', 'ಸೋಡಿಯಂ'),
  a('potassium', ['kidney'], '(?:serum\\s+|s\\.?\\s*)?potassium(?:\\s*\\(?k\\+?\\)?)?|k\\+?(?=\\s*[:=]?\\s*\\d)', [1, 12], 'Potassium', 'पोटैशियम', 'ಪೊಟ್ಯಾಸಿಯಂ'),
  a('mch', ['cbc'], 'mch(?!c)|mean\\s+corpuscular\\s+ha?emoglobin(?!\\s+conc)', [5, 60], 'MCH', 'MCH', 'MCH'),
  a('mchc', ['cbc'], 'mchc', [15, 50], 'MCHC', 'MCHC', 'MCHC'),
  a('hemoglobin', ['cbc'], 'ha?emoglobin(?:\\s*\\(?hb\\)?)?|hgb|hb', [2, 25], 'Haemoglobin', 'हीमोग्लोबिन', 'ಹಿಮೋಗ್ಲೋಬಿನ್', '\\s*(?:a\\s?[\\dli|]|electrophoresis)'),
  a('wbc', ['cbc'], '(?:total\\s+)?(?:wbc|leu[ck]ocyte)\\s*(?:count)?(?:\\s*\\((?:tlc|wbc)\\))?|tlc|white\\s+(?:blood\\s+)?cells?(?:\\s+count)?', [0.1, 500000], 'White cells (WBC)', 'सफ़ेद कोशिकाएँ (WBC)', 'ಬಿಳಿ ರಕ್ತಕಣ (WBC)'),
  a('platelets', ['cbc'], 'platelets?(?:\\s+count)?|plt', [0.05, 3000000], 'Platelets', 'प्लेटलेट', 'ಪ್ಲೇಟ್‌ಲೆಟ್', '\\s+(?:volume|distribution)'),
  a('rbc', ['cbc'], '(?:total\\s+)?rbc(?:\\s+count)?|red\\s+(?:blood\\s+)?cells?(?:\\s+count)?', [0.5, 10], 'Red cells (RBC)', 'लाल कोशिकाएँ (RBC)', 'ಕೆಂಪು ರಕ್ತಕಣ (RBC)', '\\s+distribution'),
  a('hematocrit', ['cbc'], 'ha?ematocrit(?:\\s*\\((?:hct|pcv)\\))?|hct|pcv|packed\\s+cell\\s+volume', [5, 80], 'Packed cell volume (PCV)', 'PCV', 'PCV'),
  a('mcv', ['cbc'], 'mcv', [40, 160], 'MCV', 'MCV', 'MCV'),
  a('esr', ['cbc'], 'esr|erythrocyte\\s+sedimentation\\s+rate', [0, 200], 'ESR', 'ESR', 'ESR'),
  a('tsh', ['thyroid'], '(?:serum\\s+)?tsh|thyroid\\s+stimulating\\s+hormone(?:\\s*\\(tsh\\))?', [0, 500], 'TSH (thyroid)', 'TSH (थायरॉइड)', 'TSH (ಥೈರಾಯ್ಡ್)', '\\s+receptor'),
  a('free_t4', ['thyroid'], 'free\\s+t4|ft4|free\\s+thyroxine', [0.05, 100], 'Free T4', 'फ्री T4', 'ಫ್ರೀ T4'),
  a('free_t3', ['thyroid'], 'free\\s+t3|ft3', [0.05, 60], 'Free T3', 'फ्री T3', 'ಫ್ರೀ T3'),
  a('t4', ['thyroid'], '(?:total\\s+)?t4|(?:total\\s+)?thyroxine(?:\\s*\\(t4\\))?', [0.1, 400], 'T4', 'T4', 'T4'),
  a('t3', ['thyroid'], '(?:total\\s+)?t3|triiodothyronine(?:\\s*\\(t3\\))?', [0.05, 1000], 'T3', 'T3', 'T3'),
  a('vitamin_d', ['other'], '(?:25[- ]?(?:oh|hydroxy)[- ]*)?vit(?:amin)?\\.?\\s*d3?(?:\\s*,?\\s*\\(?25[- ]?(?:oh|hydroxy)(?:\\s*vit(?:amin)?\\s*d)?\\)?)?', [1, 400], 'Vitamin D', 'विटामिन D', 'ವಿಟಮಿನ್ D'),
  a('vitamin_b12', ['other'], 'vit(?:amin)?\\.?\\s*b\\s*-?12|cobalamin', [20, 5000], 'Vitamin B12', 'विटामिन B12', 'ವಿಟಮಿನ್ B12'),
];

/** "Non-HDL" is another test than "HDL", and "mg/g creat" is a unit. */
const NAME_START = '(?<![\\p{L}\\p{N}]|non[\\s-]{1,2}|/\\s?(?:g|gm|mmol)\\s)';
const NAME_END = '(?![\\p{L}\\p{N}])';
const NUMBER = '\\d{1,3}(?:,\\d{2,3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?';
const UNIT =
  '%|mg\\s*/\\s*d\\s*l|g\\s*/\\s*l|g(?:m|ms)?\\s*/\\s*d\\s*l|gm?\\s*%|mg\\s*%|mmol\\s*/\\s*l|mmol\\s*/\\s*mol|m?eq\\s*/\\s*l|[µuμm]\\s*iu\\s*/\\s*m\\s*l|miu\\s*/\\s*l|[µuμ]mol\\s*/\\s*l|(?:ng|pg|[µuμ]g|mcg)\\s*/\\s*(?:d\\s*l|m\\s*l|l)|[np]mol\\s*/\\s*l' +
  '|m\\s*l\\s*/\\s*min(?:\\s*/\\s*1\\.73\\s*(?:sq\\.?\\s*)?m?\\s*(?:2|²|\\^2)?)?|mg\\s*/\\s*(?:g|gm|mmol)(?:\\s*(?:of\\s+)?creat(?:inine)?)?|(?:cells?|/)?\\s*/?\\s*(?:cu\\.?\\s*mm|cumm|mm3|mm³|[µuμ]l)|(?:x\\s*)?10\\s*\\^?\\s*[369³⁶⁹]\\s*/\\s*(?:[µuμ]?l|cumm)|(?:lakhs?|lacs?|million|mill|thousand|k)(?:\\s*/\\s*(?:cu\\.?\\s*mm|cumm|[µuμ]l|mm3))?|fl|pg|mm\\s*/\\s*(?:1st\\s+)?h(?:r|our)?';
const BAND_WORDS = /(?:non[- ]?diabet|pre[- ]?diabet|diabet|good\s+control|fair|poor|action|goal|target|desirable|optimal|border\s*line|near|high\s*[:><]|very\s+high|low\s+risk|risk|deficien|insufficien|sufficien|toxic|mild|moderate|severe|stage|trimester)/iu;

interface Range {
  low: number | null;
  high: number | null;
}

const toNumber = (text: string): number => Number(text.replace(/,/g, ''));

/** What the page as a whole tells about how to read a line. */
interface Layout {
  /** Printed on the report; picks one of two ranges ("M: 13-17 F: 12-15"). */
  sex: 'm' | 'f' | null;
  /** The table has a second column with old results. */
  previousColumn: boolean;
}

/** Letters scanned as digits or the other way round: "1O.4", "l3.5", "Hemog1obin". */
const OCR_DAMAGE = /(?<![\p{L}\d])(?:\d+[OolI]\d*[.,]\d|[OolI]\d*[.,]\d)|(?<!\p{L})\p{L}{3,}\d\p{L}{3,}/u;

const MISREAD_NAME = new RegExp(`(?<![\\p{L}\\d])(?:hb|ha?emoglobin)\\s*${MISREAD_A1C}(?![\\p{L}\\d])`, 'iu');

export interface ParsedReport {
  values: ReportValue[];
  warnings: ReportWarning[];
}

export function parseReport(raw: string): ParsedReport {
  const warnings = new Set<ReportWarning>();
  const text = plainDigits(raw);
  const values: DatedValue[] = [];

  const lines = splitLines(text);

  const sex = /\b(?:sex|gender)\s{0,9}(?:[:/-]\s{0,9})?(m|f)|\b\d{2,3}\s{0,3}(?:y|yrs?|years?)?\s{0,3}\/\s{0,3}(m|f)\b/iu.exec(text);
  const layout: Layout = {
    sex: ((sex?.[1] ?? sex?.[2])?.toLowerCase() as Layout['sex']) ?? null,
    previousColumn: /\b(?:previous|prev|earlier)\b/iu.test(lines.slice(0, 6).map((l) => l.line).join(' ')),
  };

  lines.forEach(({ line, start }, index) => {
    if (OCR_DAMAGE.test(line) || MISREAD_NAME.test(line)) warnings.add('value_looks_wrong');
    if (INSTRUCTION_LIKE.test(line)) {
      warnings.add('instruction_like_text_ignored');
      return;
    }
    const names = findNames(line);
    names.forEach((name, i) => {
      const segmentEnd = names[i + 1]?.start ?? line.length;
      let segment = line.slice(name.end, segmentEnd);
      let quoteEnd = start + segmentEnd;
      const isLast = i === names.length - 1;
      if (isLast && !/\d/.test(segment)) {
        // Some PDFs put the number, the unit and the range on lines of their own.
        const rest = untilNextTest(lines.slice(index + 1, index + 9));
        const last = rest.at(-1);
        if (last) {
          segment += '\n' + rest.map((l) => l.line).join('\n');
          quoteEnd = last.start + last.line.length;
        }
      }
      const quoted = raw.slice(start + name.start, quoteEnd);
      // Bands and ranges are often printed on the lines below a single test.
      const below = isLast ? followingLines(lines.slice(index + 1, index + 7).map((l) => l.line)) : '';
      const value = readValue(name.analyte, segment, below, layout, warnings);
      if (!value) return;
      const quote = quoted.trimEnd().replace(/[,;|]+$/, '');
      values.push({ value: { ...value, sourceQuote: quote }, date: writtenDate(quote) });
    });
  });

  const kept = dropDuplicates(values, warnings);
  if (kept.length === 0) warnings.add('no_values_found');
  return { values: kept, warnings: [...warnings] };
}

/** Lines with their positions. A line without an end is cut, which keeps the work per line small. */
const MAX_LINE = 400;

function splitLines(text: string): Array<{ line: string; start: number }> {
  const lines: Array<{ line: string; start: number }> = [];
  let start = 0;
  while (start <= text.length) {
    const newline = text.indexOf('\n', start);
    const end = newline < 0 ? text.length : newline;
    let from = start;
    while (end - from > MAX_LINE) {
      const space = text.lastIndexOf(' ', from + MAX_LINE);
      const to = space > from ? space : from + MAX_LINE;
      lines.push({ line: text.slice(from, to), start: from });
      from = to;
    }
    lines.push({ line: text.slice(from, end), start: from });
    start = end + 1;
  }
  return lines;
}

function untilNextTest<T extends { line: string }>(rest: T[]): T[] {
  const end = rest.slice(0, 8).findIndex((l) => findNames(l.line).length > 0 || !l.line.trim());
  return end < 0 ? rest.slice(0, 8) : rest.slice(0, end);
}

/** Continuation lines: a reference range or bands, but no other test. */
function followingLines(rest: string[]): string {
  const taken: string[] = [];
  for (const line of rest.slice(0, 6)) {
    if (!line.trim() || findNames(line).length > 0) break;
    if (!/(?:ref|range|interval|normal|biological)/iu.test(line) && !BAND_WORDS.test(line)) break;
    taken.push(line);
  }
  return taken.join('\n');
}

const NAMES = ANALYTES.map((analyte) => ({
  analyte, pattern: new RegExp(`${NAME_START}(?:${analyte.alias})${NAME_END}${analyte.not ? `(?!${analyte.not})` : ''}`, 'giu'),
}));

function findNames(line: string): Array<{ analyte: Analyte; start: number; end: number }> {
  const found: Array<{ analyte: Analyte; start: number; end: number }> = [];
  if (!/[a-z]/iu.test(line)) return found; // every name has a Latin letter
  for (const { analyte, pattern } of NAMES) {
    for (const m of line.matchAll(pattern)) {
      const start = m.index;
      const end = start + m[0].length;
      const clash = found.findIndex((f) => start < f.end && end > f.start);
      if (clash >= 0) {
        // Keep the longer name: "urine creatinine" over "creatinine".
        const other = found[clash]!;
        if (end - start <= other.end - other.start) continue;
        found.splice(clash, 1);
      }
      found.push({ analyte, start, end });
    }
  }
  found.sort((x, y) => x.start - y.start);
  // "HbA1c (glycated haemoglobin) 7.2" names one test twice.
  return found.filter((f, i) => {
    const next = found[i + 1];
    return !next || next.analyte.key !== f.analyte.key || /\d/.test(line.slice(f.end, next.start));
  });
}

function readValue(
  analyte: Analyte, segment: string, below: string, layout: Layout, warnings: Set<ReportWarning>,
): Omit<ReportValue, 'sourceQuote'> | null {
  // "21/11/2026: 118 | 20/12/2026: 104": read from the latest date on.
  const text = fromLatestDate(segment.replace(/\b(?:result|observed|value|unit)s?\b\s*:?/giu, (m) => ' '.repeat(m.length)));
  // Hide dates and times, which are numbers but not results.
  const hidden = text.replace(DATE, (m) => ' '.repeat(m.length)).replace(/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?/giu, (m) => ' '.repeat(m.length));

  // The result is the first number that is not itself a range.
  const numbers = new RegExp(`(?<![\\d.,/-])(?<sign>[<>≤≥]=?\\s*)?(?<n>${NUMBER})(?![\\d,]*\\d)`, 'gu');
  let hit: RegExpExecArray | null = null;
  for (const m of hidden.matchAll(numbers)) {
    const after = hidden.slice(m.index + m[0].length, m.index + m[0].length + 60);
    const before = hidden.slice(Math.max(0, m.index - 60), m.index);
    if (/^\s*(?:-|–|to)\s*\d/u.test(after) || /(?:ref|range|normal|interval|limit|up\s*to|less\s+than|method)[^\d]*$/iu.test(before)) continue;
    if (/^\s*(?:hrs?|hours?|months?|years?|yrs?)\b/iu.test(after)) continue;
    if (/[([][^)\]]*$/u.test(before) && !m.groups?.sign && /^\s*[^)\]]*(?:-|–|to)\s*\d/u.test(after)) continue;
    hit = m as RegExpExecArray;
    break;
  }
  if (!hit) {
    // Damaged text ("1O.2", "l3.5") is reported, not guessed.
    if (/(?:\d[OolIS]|[OolIS]\d)[\d.]*/u.test(segment)) warnings.add('value_looks_wrong');
    return null;
  }

  const value = toNumber(hit.groups!.n!);
  const sign = hit.groups?.sign ? (/[<≤]/u.test(hit.groups.sign) ? '<' : '>') : undefined;
  let rest = hidden.slice(hit.index + hit[0].length);
  if (/^[OolIS]|^\.\s|^\s?[.,]\s?\d/u.test(rest) || /[OolIS]$/u.test(hidden.slice(0, hit.index))) {
    // "1O.2": a scanning error. Half a number is worse than none.
    warnings.add('value_looks_wrong');
    return null;
  }

  const unitPattern = new RegExp(`^\\s*(?:\\(?\\s*(?:h|l|high|low|\\*+)\\s*\\)?\\s+)?[([]?\\s*(${UNIT})(?![\\p{L}])`, 'iu');
  const unitBefore = new RegExp(`(?:^|[\\s([])(${UNIT})[)\\]]?\\s*[:=-]?\\s*$`, 'iu').exec(hidden.slice(0, hit.index));
  const previous = layout.previousColumn ? new RegExp(`^\\s+(?:${NUMBER})(?=\\s)`, 'u').exec(rest) : null;
  if (previous) rest = ' '.repeat(previous[0].length) + rest.slice(previous[0].length);
  const unitHit = unitPattern.exec(rest) ?? unitBefore;
  const unit = unitHit ? unitHit[1]!.replace(/\s+/g, ' ').trim() : null;

  const afterUnit = unitHit && unitHit !== unitBefore ? rest.slice(unitHit[0].length) : rest;
  const range = readRange(forSex(`${afterUnit}\n${below}`, layout.sex));
  const labFlag = /(?:^|[\s([*])(h|l|high|low)(?=$|[\s)\]*,;])/iu.exec(rest.replace(BAND_WORDS, ''))?.[1]?.toLowerCase()[0];

  let flag: ReportValue['flag'] = 'unknown';
  if (range) {
    if (range.low !== null && value < range.low) flag = 'below';
    else if (range.high !== null && value > range.high) flag = 'above';
    else flag = 'within';
  }

  let confidence = 0.95;
  const [min, max] = analyte.possible;
  // Haemoglobin in g/L is ten times the number in g/dL.
  const factor = analyte.key === 'hemoglobin' && unit && /^g\s*\/\s*l$/iu.test(unit) ? 10 : 1;
  const impossible = value < min * factor || value > max * factor || (range?.high != null && value > range.high * 60);
  if (impossible) {
    warnings.add('value_looks_wrong');
    confidence = 0.3;
  }
  if (!range) {
    warnings.add('range_missing');
    confidence = Math.min(confidence, 0.85);
  }
  if (!unit) {
    warnings.add('unit_missing');
    confidence = Math.min(confidence, 0.75);
  }
  if (labFlag && range && ((labFlag === 'h') !== (flag === 'above') || (labFlag === 'l') !== (flag === 'below'))) {
    warnings.add('lab_flag_disagrees');
    confidence = Math.min(confidence, 0.5);
  }
  return {
    key: analyte.key, name: analyte.name.en, value, ...(sign ? { comparator: sign } : {}), unit, refLow: range?.low ?? null, refHigh: range?.high ?? null, flag, confidence,
  };
}

/** "M: 13-17 F: 12-15": the half for the sex printed on the report, or nothing. */
function forSex(text: string, sex: Layout['sex']): string {
  const male = /(?<![\p{L}])(?:m|males?|men)\s*[:=-]?\s*(?=[<>\d])/iu.exec(text);
  const female = /(?<![\p{L}])(?:f|females?|women)\s*[:=-]?\s*(?=[<>\d])/iu.exec(text);
  if (!male || !female) return text;
  if (!sex) return '';
  const [own, other] = sex === 'm' ? [male, female] : [female, male];
  return text.slice(own.index + own[0].length, other.index > own.index ? other.index : undefined);
}

const DATE = /\b\d{1,2}([/.-])\d{1,2}\1(?:\d{4}|\d{2})\b|\b\d{1,2}[\s-]*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,.-]*(?:\d{4}|\d{2}(?![\d.]))?/giu;

/** With two or more dated results in a row, the text from the latest date onwards. */
function fromLatestDate(segment: string): string {
  const dated = [...segment.matchAll(DATE)].map((m) => ({ at: m.index, date: writtenDate(m[0]) })).filter((d) => d.date);
  if (dated.length < 2) return segment;
  const latest = dated.reduce((a, b) => (b.date! > a.date! ? b : a));
  return segment.slice(latest.at);
}

/** One printed interval, or null. Several named bands are not an interval. */
function readRange(text: string): Range | null {
  // "Desirable < 100" alone is one limit. Next to other bands it is not.
  const single = /desirable|optimal/iu.test(text) && !/diabet|goal|target|risk/iu.test(text) && (text.match(/\d+(?:\.\d+)?/g) ?? []).length === 1;
  if (!single && BAND_WORDS.test(text.replace(/normal\s+(?:range|value|limits?)|biological\s+ref\w*/giu, ''))) return null;
  const between = new RegExp(`(?<![\\d.])(${NUMBER})\\s*(?:-|–|—|to)\\s*(${NUMBER})`, 'iu').exec(text);
  if (between) {
    const low = toNumber(between[1]!);
    const high = toNumber(between[2]!);
    return low < high ? { low, high } : null;
  }
  const upper = new RegExp(`(?:<|≤|<=|less\\s+than|up\\s*to|upto|below|max\\.?)\\s*=?\\s*(${NUMBER})`, 'iu').exec(text);
  const lower = new RegExp(`(?:>|≥|>=|more\\s+than|greater\\s+than|above|min\\.?)\\s*=?\\s*(${NUMBER})`, 'iu').exec(text);
  if (upper && !lower) return { low: null, high: toNumber(upper[1]!) };
  if (lower && !upper) return { low: toNumber(lower[1]!), high: null };
  return null;
}

interface DatedValue {
  value: ReportValue;
  date: IsoDate | null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** The day-first date printed next to a value, if there is one. */
function writtenDate(text: string): IsoDate | null {
  const m = /\b(\d{1,2})[/. -](\d{1,2}|[a-z]{3})[a-z]*[/., -]+(\d{4}|\d{2})\b/iu.exec(text);
  if (!m) return null;
  const month = /\d/.test(m[2]!) ? Number(m[2]) : MONTHS.indexOf(m[2]!.toLowerCase()) + 1;
  return makeDate(m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]), month, Number(m[1]));
}

/** The same test twice: keep the latest dated one, else the first, and tell the doctor. */
function dropDuplicates(values: DatedValue[], warnings: Set<ReportWarning>): ReportValue[] {
  const byKey = new Map<string, DatedValue>();
  for (const next of values) {
    const kept = byKey.get(next.value.key);
    if (kept && kept.value.value !== next.value.value) warnings.add('duplicate_value');
    if (!kept || (next.date && kept.date && next.date > kept.date)) byKey.set(next.value.key, next);
  }
  return [...byKey.values()].map((d) => d.value);
}

// ---------------------------------------------------------------------------
// Fixed sentences for the patient
// ---------------------------------------------------------------------------

const TEXT: Record<Lang, {
  open: string;
  value: (name: string, value: string) => string;
  between: (low: string, high: string) => string;
  upTo: (high: string) => string;
  from: (low: string) => string;
  within: string;
  above: string;
  below: string;
  noRange: string;
  nothing: string;
  close: string;
}> = {
  en: {
    open: 'This is what your report says, in plain words.',
    value: (n, v) => `${n}: ${v}.`,
    between: (l, h) => `The range printed on your report is ${l} to ${h}.`,
    upTo: (h) => `The report prints a range of up to ${h}.`,
    from: (l) => `The report prints a range of ${l} or more.`,
    within: 'Your number is inside this range.',
    above: 'Your number is above this range.',
    below: 'Your number is below this range.',
    noRange: 'Your report does not print one clear range for this.',
    nothing: 'Your report has reached the clinic.',
    close: 'A number alone does not tell the full story. Your doctor will tell you what it means for you. Please do not change any medicine on your own.',
  },
  hi: {
    open: 'आपकी रिपोर्ट में क्या लिखा है, आसान शब्दों में।',
    value: (n, v) => `${n}: ${v}।`,
    between: (l, h) => `रिपोर्ट पर छपी सीमा ${l} से ${h} है।`,
    upTo: (h) => `रिपोर्ट पर छपी सीमा ${h} तक है।`,
    from: (l) => `रिपोर्ट पर छपी सीमा ${l} या उससे ज़्यादा है।`,
    within: 'आपका नंबर इस सीमा के अंदर है।',
    above: 'आपका नंबर इस सीमा से ऊपर है।',
    below: 'आपका नंबर इस सीमा से नीचे है।',
    noRange: 'रिपोर्ट पर इसकी एक साफ़ सीमा नहीं छपी है।',
    nothing: 'आपकी रिपोर्ट क्लिनिक में आ गई है।',
    close: 'सिर्फ़ नंबर से पूरी बात पता नहीं चलती। आपके लिए इसका क्या मतलब है, यह डॉक्टर बताएँगे। अपने आप कोई दवा न बदलें।',
  },
  kn: {
    open: 'ನಿಮ್ಮ ವರದಿಯಲ್ಲಿ ಏನಿದೆ ಎಂಬುದು ಸರಳ ಮಾತಿನಲ್ಲಿ.',
    value: (n, v) => `${n}: ${v}.`,
    between: (l, h) => `ವರದಿಯಲ್ಲಿ ಮುದ್ರಿಸಿರುವ ಮಿತಿ ${l} ರಿಂದ ${h}.`,
    upTo: (h) => `ವರದಿಯಲ್ಲಿ ಮುದ್ರಿಸಿರುವ ಮಿತಿ ${h} ವರೆಗೆ.`,
    from: (l) => `ವರದಿಯಲ್ಲಿ ಮುದ್ರಿಸಿರುವ ಮಿತಿ ${l} ಅಥವಾ ಹೆಚ್ಚು.`,
    within: 'ನಿಮ್ಮ ಸಂಖ್ಯೆ ಈ ಮಿತಿಯ ಒಳಗಿದೆ.',
    above: 'ನಿಮ್ಮ ಸಂಖ್ಯೆ ಈ ಮಿತಿಗಿಂತ ಹೆಚ್ಚಿದೆ.',
    below: 'ನಿಮ್ಮ ಸಂಖ್ಯೆ ಈ ಮಿತಿಗಿಂತ ಕಡಿಮೆ ಇದೆ.',
    noRange: 'ವರದಿಯಲ್ಲಿ ಇದಕ್ಕೆ ಒಂದು ಸ್ಪಷ್ಟ ಮಿತಿ ಮುದ್ರಿಸಿಲ್ಲ.',
    nothing: 'ನಿಮ್ಮ ವರದಿ ಕ್ಲಿನಿಕ್‌ಗೆ ತಲುಪಿದೆ.',
    close: 'ಸಂಖ್ಯೆಯಿಂದ ಮಾತ್ರ ಪೂರ್ತಿ ವಿಷಯ ತಿಳಿಯುವುದಿಲ್ಲ. ಇದರ ಅರ್ಥವನ್ನು ಡಾಕ್ಟರ್ ನಿಮಗೆ ಹೇಳುತ್ತಾರೆ. ನೀವಾಗಿಯೇ ಯಾವುದೇ ಔಷಧಿ ಬದಲಾಯಿಸಬೇಡಿ.',
  },
};

/** Below this the number is not repeated to the patient; the doctor must look first. */
const SAY_IT = 0.5;

export function explainReport(values: ReportValue[]): Localized {
  const write = (lang: Lang): string => {
    const t = TEXT[lang];
    const usable = values.filter((v) => v.confidence >= SAY_IT);
    if (usable.length === 0) return `${t.nothing} ${t.close}`;
    const lines = usable.map((v) => {
      const name = ANALYTES.find((x) => x.key === v.key)?.name[lang] ?? v.name;
      const number = `${v.comparator ?? ''}${v.value}`;
      const parts = [t.value(name, v.unit ? `${number} ${v.unit}` : number)];
      if (v.flag === 'unknown') parts.push(t.noRange);
      else {
        if (v.refLow !== null && v.refHigh !== null) parts.push(t.between(String(v.refLow), String(v.refHigh)));
        else if (v.refHigh !== null) parts.push(t.upTo(String(v.refHigh)));
        else parts.push(t.from(String(v.refLow)));
        parts.push(t[v.flag]);
      }
      return parts.join(' ');
    });
    return [t.open, ...lines, t.close].join('\n');
  };
  return { en: write('en'), hi: write('hi'), kn: write('kn') };
}
