/** Resource limits for untrusted JSON, applied before any schema validation. */
export const MAX_JSON_DEPTH = 32;
export type JsonProblem = 'too_deep' | 'unstorable_text';

/**
 * Inspect iteratively so a deeply nested but small JSON document never consumes
 * the JavaScript call stack. Check keys as well as values: JSONB also rejects
 * NUL and lone surrogate code points in object member names.
 */
export function inspectJson(value: unknown): JsonProblem | null {
  const pending: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  while (pending.length) {
    const current = pending.pop()!;
    if (current.depth > MAX_JSON_DEPTH) return 'too_deep';
    if (typeof current.value === 'string') {
      if (/\0|\p{Surrogate}/u.test(current.value)) return 'unstorable_text';
      continue;
    }
    if (current.value === null || typeof current.value !== 'object') continue;
    for (const [key, child] of Object.entries(current.value)) {
      if (/\0|\p{Surrogate}/u.test(key)) return 'unstorable_text';
      pending.push({ value: child, depth: current.depth + 1 });
    }
  }
  return null;
}
