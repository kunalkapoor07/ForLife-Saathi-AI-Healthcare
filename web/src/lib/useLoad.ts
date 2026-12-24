import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiFailure } from './http.ts';

export function toFailure(e: unknown): ApiFailure {
  return e instanceof ApiFailure ? e : new ApiFailure('unknown', e instanceof Error ? e.message : 'Something did not work.', 0);
}

/** Load data, keep showing the old data while reloading, and keep it if a reload fails. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef(load);
  latest.current = load;
  const run = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++run.current;
    setLoading(true);
    try {
      const d = await latest.current();
      if (mine === run.current) { setData(d); setError(null); }
    } catch (e) {
      if (mine === run.current) setError(toFailure(e));
    } finally {
      if (mine === run.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); return () => { run.current++; }; }, deps);
  return { data, error, loading, reload, setData };
}

/** Run one action at a time and remember what went wrong. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiFailure | null>(null);
  const run = useCallback(async (fn: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try { await fn(); return true; } catch (e) { setError(toFailure(e)); return false; } finally { setBusy(false); }
  }, []);
  return { busy, error, run, clear: () => setError(null) };
}
