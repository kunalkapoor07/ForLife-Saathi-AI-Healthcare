/**
 * Text that someone typed and has not sent yet. It waits here while they look at another page.
 * It lives in this tab's memory only, like the chat: never in localStorage or sessionStorage, so nothing stays on a shared computer.
 * Signing out, or opening another clinic, clears it.
 */
const waiting = new Map<string, unknown>();
const STAFF = 'staff:';

const warn = (event: BeforeUnloadEvent) => event.preventDefault();
function watch() {
  // Closing the tab would lose it for good, so the browser asks staff first. A patient's half-typed question is not worth a warning.
  window.removeEventListener('beforeunload', warn);
  if ([...waiting.keys()].some((key) => key.startsWith(STAFF))) window.addEventListener('beforeunload', warn);
}

export const staffKey = (...parts: string[]) => STAFF + parts.join(':');
export const unsent = <T,>(key: string) => waiting.get(key) as T | undefined;
export function keepUnsent(key: string, value: unknown) {
  if (value === null) waiting.delete(key);
  else waiting.set(key, value);
  watch();
}
export function forgetUnsent() {
  waiting.clear();
  watch();
}
