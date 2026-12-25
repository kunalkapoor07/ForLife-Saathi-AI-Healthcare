import { addDays, daysBetween, isRealDate, makeDate, toIsoDate } from '../domain/dates.ts';
import type { IsoDate } from '../../shared/types.ts';

/**
 * Reads "when" out of a clinic note: "2/52", "after 10 days", "teen mahine
 * baad", "by 15 Jan", "3 monthly". Returns day counts, never a guess: words
 * such as "after Diwali" come back as `unclear` so the doctor sets the date.
 *
 * Counting rule: a month is 30 days and a year is 365, which is how clinics
 * say it ("3 months" = 90 days). The doctor sees the date before approving.
 */
export interface DueMatch {
  start: number;
  end: number;
  /** Days from today. Null when it cannot be worked out. */
  days: number | null;
  /** Written as a date or weekday, not as an interval. */
  calendar: boolean;
  repeats: boolean;
  unclear: boolean;
  past: boolean;
  /** "for 2 weeks" or "x 5 days": how long, not when. */
  duration: boolean;
  /** "at next visit": the same day as the follow-up visit. */
  withFollowUp: boolean;
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  twelve: 12, fifteen: 15, couple: 2,
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, das: 10,
  pandrah: 15,
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पाँच': 5, 'पांच': 5, 'छह': 6, 'छः': 6, 'सात': 7, 'दस': 10, 'पंद्रह': 15,
  'ಒಂದು': 1, 'ಎರಡು': 2, 'ಮೂರು': 3, 'ನಾಲ್ಕು': 4, 'ಐದು': 5, 'ಆರು': 6, 'ಹತ್ತು': 10,
};
const NUM = `(?:\\d{1,3}|${Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length).join('|')})`;

const UNITS: Array<[RegExp, number]> = [
  [/^(?:days?|dys?|d|din|dino|dinon|दिन|दिनों|ದಿನ[\p{L}\p{M}]*)$/iu, 1],
  [/^(?:weeks?|wks?|w|hafte|hafta|hafton|haftey|हफ्ते|हफ़्ते|हफ्ता|हफ़्ता|सप्ताह|ವಾರ[\p{L}\p{M}]*)$/iu, 7],
  [/^(?:months?|mths?|mnths?|mos?|m|mahine|mahina|mahino|mahinon|महीने|महीना|महीनों|माह|ತಿಂಗಳ[\p{L}\p{M}]*)$/iu, 30],
  [/^(?:years?|yrs?|y|saal|साल|वर्ष|ವರ್ಷ[\p{L}\p{M}]*)$/iu, 365],
];
const UNIT =
  '(?:days?|dys?|weeks?|wks?|months?|mths?|mnths?|mos?|years?|yrs?|hafte|haftey|hafta|hafton|dinon|dino|din|mahine|mahina|mahinon|mahino|saal|d|w|m|y' +
  '|दिनों|दिन|हफ्ते|हफ़्ते|हफ्ता|हफ़्ता|सप्ताह|महीनों|महीने|महीना|माह|साल|वर्ष|(?:ದಿನ|ವಾರ|ತಿಂಗಳ|ವರ್ಷ)[\\p{L}\\p{M}]*)';

/** Letters and combining marks on either side mean we are inside a word. */
const L = '(?<![\\p{L}\\p{M}\\p{N}])';
const R = '(?![\\p{L}\\p{M}\\p{N}])';

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WEEKDAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WEEKDAY = '(?:sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?)';

const toNumber = (text: string): number => NUMBER_WORDS[text.toLowerCase()] ?? Number(text);
const unitDays = (text: string): number => UNITS.find(([re]) => re.test(text))?.[1] ?? 1;
const monthNumber = (name: string): number => MONTH_NAMES.indexOf(name.toLowerCase().slice(0, 3)) + 1;
const monthEnd = (year: number, month: number): IsoDate => toIsoDate(new Date(Date.UTC(year, month, 0)));

type Found = Partial<Omit<DueMatch, 'start' | 'end'>> | null;
type Reader = [RegExp, (m: RegExpExecArray, today: IsoDate) => Found];
const re = (source: string) => new RegExp(source, 'giu');

function fromDate(date: IsoDate, today: IsoDate): Found {
  const days = daysBetween(today, date);
  return days < 0 ? { past: true } : { days, calendar: true };
}

/** A day and month without a year means the next time that date comes round. */
function fromDayMonth(day: number, month: number, yearText: string | undefined, today: IsoDate): Found {
  const thisYear = Number(today.slice(0, 4));
  if (yearText) {
    const date = makeDate(yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText), month, day);
    return date ? fromDate(date, today) : null;
  }
  const date = makeDate(thisYear, month, day);
  if (!date) return null;
  if (date >= today) return fromDate(date, today);
  const next = makeDate(thisYear + 1, month, day);
  return next ? fromDate(next, today) : null;
}

/**
 * Tried in order; the first reader to claim a stretch of text wins, so the
 * specific ones ("3 days back") come before the general ones ("3 days").
 */
const READERS: Reader[] = [
  // The past, and lengths of time that have gone by. Never a due date.
  [re(`${L}(?:since|from|for|x|over)?\\s*(?:the\\s+)?(?:last|past|pichle|पिछले|ಕಳೆದ)\\s+(?:${NUM}\\s*)?${UNIT}${R}`), () => ({ past: true })],
  [re(`${L}(?:since|h/o|x/o)\\s+${NUM}\\s*${UNIT}${R}`), () => ({ past: true })],
  [re(`${L}${NUM}\\s*(?:-|to)?\\s*${UNIT}\\s*(?:back|ago|pehle|earlier|prior|पहले|ಹಿಂದೆ)${R}`), () => ({ past: true })],
  [re(`${L}${NUM}\\s*${UNIT}\\s*se${R}`), () => ({ past: true })],
  [re(`${L}(?:yesterday|last\\s+(?:visit|year|${MONTH}|${WEEKDAY}))${R}`), () => ({ past: true })],
  [re(`${L}for\\s+(?:now|the\\s+moment)${R}`), () => ({ past: true })],
  // A gap between doses, not a date: "2 doses, 2 months apart".
  [re(`${L}${NUM}\\s*(?:-|to)?\\s*${UNIT}\\s*(?:apart|interval|gap)${R}`), () => ({ past: true })],
  // Ages: "68 yrs old", "68y/F", "68 yr male".
  [re(`${L}\\d{2,3}\\s*(?:years?|yrs?|y)\\.?\\s*(?:old|/?o\\b|/?\\s*[mf]\\b|male|female|lady|gentleman)`), () => ({ past: true })],

  // Tied to the follow-up visit.
  [re(`${L}(?:at|before|by|on|during|prior to|till|until)\\s+(?:the\\s+|his\\s+|her\\s+)?(?:next|nxt|follow[- ]?up|review)\\s*(?:visit|appointment|opd|review)?${R}`), () => ({ withFollowUp: true })],
  [re(`${L}(?:nxt visit|agli baar|agle visit|agli visit)${R}`), () => ({ withFollowUp: true })],

  // Repeating: "every 3 months", "q3 months", "3 monthly", "monthly".
  [re(`${L}(?:every|each|once (?:in|every)|q|har)\\.?\\s*(${NUM})?\\s*(${UNIT})${R}`), (m) => {
    const days = toNumber(m[1] ?? '1') * unitDays(m[2]!);
    return { days: days < 7 ? null : days, repeats: true };
  }],
  [re(`${L}(${NUM})\\s*-?\\s*(week|month|year)ly${R}`), (m) => ({ days: toNumber(m[1]!) * unitDays(m[2]!), repeats: true })],
  [re(`${L}(daily|weekly|fortnightly|monthly|quarterly|half[- ]?yearly|yearly|annually|annual|rozana|roz)${R}`), (m) => {
    const days: Record<string, number> = {
      weekly: 7, fortnightly: 14, monthly: 30, quarterly: 90, halfyearly: 180, yearly: 365, annually: 365, annual: 365,
    };
    return { days: days[m[1]!.toLowerCase().replace(/[- ]/g, '')] ?? null, repeats: true };
  }],

  // Clinic shorthand: n/7 days, n/52 weeks, n/12 months.
  [re(`${L}(\\d{1,2})\\s*/\\s*52${R}`), (m) => ({ days: Number(m[1]) * 7 })],
  // "on 3/12" is 3 December; any other "3/12" is three months.
  [re(`(?<![\\p{L}\\p{M}\\p{N}/.])(?<!${L}(?:on|by|before|dt|dated|date|till|upto|up to)\\.?\\s*)(\\d{1,2})\\s*/\\s*(7|12)(?![\\p{N}/.-])`), (m) => ({
    days: Number(m[1]) * (m[2] === '7' ? 1 : 30),
  })],

  // Written dates. India writes the day first.
  [re(`${L}(\\d{4})-(\\d{2})-(\\d{2})${R}`), (m, today) => (isRealDate(m[0]) ? fromDate(m[0], today) : null)],
  [re(`${L}(\\d{1,2})\\s*[/.-]\\s*(\\d{1,2})\\s*[/.-]\\s*(\\d{4}|\\d{2})${R}`), (m, today) => fromDayMonth(Number(m[1]), Number(m[2]), m[3], today)],
  [re(`(?<=${L}(?:on|by|before|dt|dated|date|till|upto|up to)\\.?\\s*)(\\d{1,2})\\s*/\\s*(\\d{1,2})(?![\\p{N}/])`), (m, today) =>
    fromDayMonth(Number(m[1]), Number(m[2]), undefined, today)],
  [re(`${L}(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?(${MONTH})\\.?(?:,?\\s*(\\d{4}|'\\d{2}))?${R}`), (m, today) =>
    fromDayMonth(Number(m[1]), monthNumber(m[2]!), m[3]?.replace("'", ''), today)],
  [re(`${L}(${MONTH})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?${R}`), (m, today) =>
    fromDayMonth(Number(m[2]), monthNumber(m[1]!), m[3], today)],
  // "1st week of Jan": the end of that week.
  [re(`${L}(1st|2nd|3rd|4th|first|second|third|fourth|last)\\s+(?:week|wk)\\s+(?:of\\s+)?(${MONTH})${R}`), (m, today) => {
    const week = { '1st': 1, first: 1, '2nd': 2, second: 2, '3rd': 3, third: 3 }[m[1]!.toLowerCase()] ?? 4;
    return fromDayMonth(week * 7, monthNumber(m[2]!), undefined, today);
  }],
  // "Oct 2024": history when it has gone, otherwise the end of that month.
  [re(`${L}(${MONTH})\\s+(\\d{4})${R}`), (m, today) => fromDate(monthEnd(Number(m[2]), monthNumber(m[1]!)), today)],

  // "for 2 weeks", "x 5 days": how long.
  [re(`${L}(?:for|x|×)\\s*(?:${NUM}\\s*(?:-|to)\\s*)?(${NUM})\\s*(${UNIT})${R}`), (m) => ({
    duration: true, days: toNumber(m[1]!) * unitDays(m[2]!),
  })],

  // "after 2-3 weeks": the later end, because it is a "by" date.
  [re(`${L}${NUM}\\s*(?:-|–|to|se|or|/)\\s*(${NUM})\\s*(${UNIT})${R}`), (m) => ({ days: toNumber(m[1]!) * unitDays(m[2]!) })],
  [re(`(?<cue>${L}(?:after|in|within|by|next|post|under)\\s+(?:about\\s+|around\\s+|another\\s+)?)?${L}(?<n>${NUM})\\s*(?:-\\s*)?(?<unit>${UNIT})(?<tail>'s?|s')?(?<after>\\s*(?:time|later|baad|bad|mein|me|ke baad|ke andar|tak|बाद|में|के बाद|के अंदर|ನಂತರ|ಬಿಟ್ಟು|ಒಳಗೆ))?${R}`), (m) => {
    const { cue, n: nText, unit: unitText, after } = m.groups as Record<string, string | undefined>;
    const n = toNumber(nText!);
    const unit = unitDays(unitText!);
    if (!/^\d/.test(nText!) && !/\s/.test(m[0].slice((cue ?? '').length + nText!.length)[0] ?? '')) return null; // "any" is not "an y"
    // Without a cue, "70 y" is an age, "5 m" a distance and "do" an English verb.
    const bare = !cue && !after;
    if (unit === 365 && n > (bare ? 2 : 10)) return { past: true };
    const attached = /^\d/.test(nText!) && n <= 12 && /\dm$/iu.test(m[0]); // "rv 3m"
    if (bare && ((/^[my]$/iu.test(unitText!) && !attached) || /^(?:do|a|an)$/iu.test(nText!))) return null;
    return { days: n * unit };
  }],

  // Plain words.
  [re(`${L}(?:day after tomorrow|parso|parson|परसों|ನಾಡಿದ್ದು)${R}`), () => ({ days: 2 })],
  [re(`${L}(?:tomorrow|tmrw|tmr|kal|कल|ನಾಳೆ)${R}`), () => ({ days: 1 })],
  [re(`${L}(?:today|now|immediately|asap|urgently|stat|aaj|abhi|आज|अभी|ಇಂದು|ಈಗ)${R}`), () => ({ days: 0 })],
  [re(`${L}(?:in\\s+)?(?:a\\s+)?fortnight${R}`), () => ({ days: 14 })],
  [re(`${L}(?:next|nxt|agle|agla|अगले|ಮುಂದಿನ)\\s+(?:week|wk|hafte|hafta|हफ्ते|हफ़्ते|सप्ताह|ವಾರ)${R}`), () => ({ days: 7 })],
  [re(`${L}(?:next|nxt|agle|agla|अगले|ಮುಂದಿನ)\\s+(?:month|mth|mnth|mahine|mahina|महीने|ತಿಂಗಳು?)${R}`), () => ({ days: 30 })],
  [re(`${L}next\\s+year${R}`), () => ({ days: 365 })],
  [re(`${L}(?:within\\s+)?(?:this|is)\\s+(?:week|hafte)${R}`), () => ({ days: 7 })],
  [re(`${L}(?:by\\s+|before\\s+)?(?:(?:the\\s+)?(?:end of (?:the |this )?month|month[- ]end)|(?:within )?this month)${R}`), (_m, today) =>
    fromDate(monthEnd(Number(today.slice(0, 4)), Number(today.slice(5, 7))), today)],
  [re(`${L}(?:on|by|next|this|coming|before)\\s+(?:next\\s+|coming\\s+)?(${WEEKDAY})${R}`), (m, today) => {
    const target = WEEKDAY_NAMES.indexOf(m[1]!.toLowerCase().slice(0, 3));
    const current = new Date(`${today}T00:00:00Z`).getUTCDay();
    return { days: (target - current + 7) % 7 || 7, calendar: true };
  }],
  [re(`${L}(?:in|by|during)\\s+(${MONTH})${R}`), (m, today) => {
    const month = monthNumber(m[1]!);
    const year = Number(today.slice(0, 4)) + (month < Number(today.slice(5, 7)) ? 1 : 0);
    return fromDate(monthEnd(year, month), today);
  }],

  // Real, but not a date we can compute.
  [re(`${L}(?:after|before|by|post|around|till|until)\\s+(?:the\\s+)?(?:diwali|holi|navratri|ramzan|ramadan|eid|dussehra|dasara|ugadi|pongal|christmas|new year|winters?|summers?|monsoon|rains?|travel|trip|discharge|surgery|wedding|\\w+\\s+settles)${R}`), () => ({ unclear: true })],
  [re(`${L}(?:diwali|holi|dussehra|eid|sardi|garmi)\\s+(?:ke\\s+baad|se\\s+pehle|ke\\s+pehle)${R}`), () => ({ unclear: true })],
  [re(`${L}(?:at\\s+(?:your|patient'?s?|his|her)\\s+convenience|when possible|some ?time|soon|later on)${R}`), () => ({ unclear: true })],
];

/** Devanagari and Kannada digits to 0-9. Same length, so offsets stay valid. */
export const plainDigits = (text: string): string =>
  text
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[೦-೯]/g, (d) => String(d.charCodeAt(0) - 0x0ce6));

export function findDue(rawText: string, today: IsoDate): DueMatch[] {
  const text = plainDigits(rawText);
  // Every date has a word in it, or two numbers with a mark between them.
  if (text.length < 2 || !/\p{L}|\d\s*[/.-]\s*\d/u.test(text)) return [];
  const found: DueMatch[] = [];
  for (const [pattern, read] of READERS) {
    for (const m of text.matchAll(pattern)) {
      const start = m.index;
      const end = start + m[0].length;
      if (found.some((f) => start < f.end && end > f.start)) continue;
      const value = read(m as RegExpExecArray, today);
      if (!value) continue;
      found.push({
        start, end, days: null, calendar: false, repeats: false, unclear: false, past: false, duration: false,
        withFollowUp: false, ...value,
      });
    }
  }
  return found.sort((a, b) => a.start - b.start);
}

export const dueDate = (days: number | null, today: IsoDate): IsoDate | null => (days === null ? null : addDays(today, days));
