/** One entry for the calendar on the person's own phone or computer. It is a file they open themselves; nothing is sent anywhere. */
export interface CalendarEntry {
  title: string;
  description: string;
  start: Date;
  minutes: number;
  /** When to ring, as the calendar format writes it: '-PT30M' is 30 minutes before, '-P1D' a day before. */
  alarms: string[];
  /** The same id again replaces the earlier entry in most calendars. */
  id?: string;
}

/** Lines are at most 75 bytes long, and a Hindi or Kannada letter takes three. */
function fold(line: string) {
  const encoder = new TextEncoder();
  let output = '', bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (bytes + size > 75) { output += '\r\n '; bytes = 1; }
    output += ch; bytes += size;
  }
  return output;
}

export function calendarFile({ title, description, start, minutes, alarms, id }: CalendarEntry, now = new Date()): string {
  const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d+/g, '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Saathi//Care Tools Demo//EN', 'BEGIN:VEVENT',
    `UID:${id ?? crypto.randomUUID()}@saathi.demo`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(new Date(start.getTime() + minutes * 60_000))}`,
    `SUMMARY:${escape(title)}`, `DESCRIPTION:${escape(description)}`,
    ...alarms.flatMap((trigger) => ['BEGIN:VALARM', `TRIGGER:${trigger}`, 'ACTION:DISPLAY', `DESCRIPTION:${escape(title)}`, 'END:VALARM']),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}
