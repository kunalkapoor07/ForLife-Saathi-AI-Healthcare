/**
 * Lists that were loaded a moment ago, and how a list was searched. A page that opens again shows them at once, while it loads the new ones.
 * They hang on the connection of one signed-in person, so another role, another clinic or signing out can never see them.
 * They live in this tab's memory only.
 */
const store = new WeakMap<object, Map<string, { at: number; value: unknown }>>();
/** Older than this, a page rather shows that it is loading. */
const KEEP_MS = 5 * 60_000;

export function keep(owner: object, key: string, value: unknown) {
  const mine = store.get(owner) ?? new Map<string, { at: number; value: unknown }>();
  mine.set(key, { at: Date.now(), value });
  store.set(owner, mine);
}
export function recall<T>(owner: object, key: string): T | null {
  const found = store.get(owner)?.get(key);
  return found && Date.now() - found.at < KEEP_MS ? (found.value as T) : null;
}
