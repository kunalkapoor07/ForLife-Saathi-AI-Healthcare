import { MONTHS, WEEKDAYS, type UiLang } from '../../../shared/i18n.ts';

/** Dates travel as 'YYYY-MM-DD'. Read them as plain calendar days, never through a time zone. */
export function parts(iso: string) {
  const [y = 1970, m = 1, d = 1] = iso.slice(0, 10).split('-').map(Number);
  return { y, m, d, week: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}
export function longDate(iso: string, lang: UiLang = 'en') {
  const p = parts(iso);
  return `${p.d} ${MONTHS[lang][p.m - 1]}`;
}
export function month(iso: string, lang: UiLang = 'en') {
  return MONTHS[lang][parts(iso).m - 1]!;
}
export function weekday(iso: string, lang: UiLang = 'en') {
  return WEEKDAYS[lang][parts(iso).week]!;
}
export function addDays(iso: string, n: number) {
  const p = parts(iso);
  return new Date(Date.UTC(p.y, p.m - 1, p.d + n)).toISOString().slice(0, 10);
}
/** The same day some months later, or the last day of a shorter month: 31 August and 6 months is 28 February. */
export function addMonths(iso: string, n: number) {
  const p = parts(iso);
  const last = new Date(Date.UTC(p.y, p.m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(p.y, p.m - 1 + n, Math.min(p.d, last))).toISOString().slice(0, 10);
}
export function dayDiff(a: string, b: string) {
  const x = parts(a);
  const y = parts(b);
  return Math.round((Date.UTC(x.y, x.m - 1, x.d) - Date.UTC(y.y, y.m - 1, y.d)) / 86400000);
}
/** The Monday of that week, as on the calendars clinics use. */
export const weekStart = (iso: string) => addDays(iso, -((parts(iso).week + 6) % 7));
/** Relative wording for staff: "3 days late", "today", "in 5 days". */
export function relDays(iso: string, today: string) {
  const n = dayDiff(iso, today);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n > 0) return `in ${n} days`;
  return n === -1 ? '1 day late' : `${-n} days late`;
}
/** The time in India now, as 'HH:MM'. The demo clock moves days, never the time of day. */
export const timeNow = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
export function stamp(ts: string) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(d);
}
