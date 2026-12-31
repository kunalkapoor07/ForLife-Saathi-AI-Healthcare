import { calendarFile, type CalendarEntry } from '../lib/calendar.ts';

/** Hands the entry over as a small file, which the calendar on the phone opens. */
export function saveToCalendar({ file, ...entry }: CalendarEntry & { file: string }) {
  if (!Number.isFinite(entry.start.getTime())) return;
  const url = URL.createObjectURL(new Blob([calendarFile(entry)], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = file; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
