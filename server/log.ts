/**
 * One JSON line per event. Values may only be codes, ids, counts and
 * durations. Never log note text, report text, questions, names, tokens or
 * error messages from the database (they can contain row values).
 */
export function log(event: string, fields: Record<string, string | number | boolean | null | undefined> = {}): void {
  if (process.env.LOG_LEVEL === 'silent') return;
  console.log(JSON.stringify({ at: new Date().toISOString(), event, ...fields }));
}
