import type { IsoDate, Lang } from '../../shared/types.ts';

/**
 * Dates in this app are calendar days in India, written 'YYYY-MM-DD'.
 * India has one time zone and no daylight saving, so a fixed offset is exact.
 */
const IST_MS = 5.5 * 3600_000;
const DAY_MS = 86_400_000;

export const toIsoDate = (at: Date): IsoDate => new Date(at.getTime() + IST_MS).toISOString().slice(0, 10);

const utc = (date: IsoDate) => Date.parse(`${date}T00:00:00Z`);

export const addDays = (date: IsoDate, days: number): IsoDate =>
  new Date(utc(date) + days * DAY_MS).toISOString().slice(0, 10);

/** Whole days from a to b. Positive when b is later. */
export const daysBetween = (a: IsoDate, b: IsoDate): number => Math.round((utc(b) - utc(a)) / DAY_MS);

export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = utc(value);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export const makeDate = (year: number, month: number, day: number): IsoDate | null => {
  const text = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isRealDate(text) ? text : null;
};

/** Same day N calendar months later; 31 Jan + 1 month = 28 or 29 Feb. */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return makeDate(year, month, Math.min(d, last))!;
}

// Words, so that the voice reads a date naturally -----------------------------

const MONTHS: Record<Lang, string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
  kn: ['ಜನವರಿ', 'ಫೆಬ್ರವರಿ', 'ಮಾರ್ಚ್', 'ಏಪ್ರಿಲ್', 'ಮೇ', 'ಜೂನ್', 'ಜುಲೈ', 'ಆಗಸ್ಟ್', 'ಸೆಪ್ಟೆಂಬರ್', 'ಅಕ್ಟೋಬರ್', 'ನವೆಂಬರ್', 'ಡಿಸೆಂಬರ್'],
};
const WEEKDAYS: Record<Lang, string[]> = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  hi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
  kn: ['ಭಾನುವಾರ', 'ಸೋಮವಾರ', 'ಮಂಗಳವಾರ', 'ಬುಧವಾರ', 'ಗುರುವಾರ', 'ಶುಕ್ರವಾರ', 'ಶನಿವಾರ'],
};

/** "Tuesday, 5 January" in the given language. */
export function spokenDate(date: IsoDate, lang: Lang): string {
  const d = new Date(utc(date));
  return `${WEEKDAYS[lang][d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[lang][d.getUTCMonth()]}`;
}

/** The due line on a task card. Late tasks are stated calmly, without blame. */
export function dueText(dueOn: IsoDate | null, today: IsoDate, lang: Lang): string {
  if (!dueOn) {
    return {
      en: 'The clinic will tell you the date.',
      hi: 'तारीख क्लिनिक बताएगा।',
      kn: 'ದಿನಾಂಕವನ್ನು ಕ್ಲಿನಿಕ್ ತಿಳಿಸುತ್ತದೆ.',
    }[lang];
  }
  const date = spokenDate(dueOn, lang);
  const days = daysBetween(today, dueOn);
  if (days < 0) {
    return {
      en: `This was due on ${date}. You can still do it.`,
      hi: `यह ${date} तक होना था। अब भी करा सकते हैं।`,
      kn: `ಇದು ${date} ಒಳಗೆ ಆಗಬೇಕಿತ್ತು. ಈಗಲೂ ಮಾಡಿಸಬಹುದು.`,
    }[lang];
  }
  if (days === 0) return { en: `Today, ${date}`, hi: `आज, ${date}`, kn: `ಇಂದು, ${date}` }[lang];
  if (days === 1) return { en: `By tomorrow, ${date}`, hi: `कल तक, ${date}`, kn: `ನಾಳೆಯೊಳಗೆ, ${date}` }[lang];
  return { en: `By ${date}`, hi: `${date} तक`, kn: `${date} ಒಳಗೆ` }[lang];
}
