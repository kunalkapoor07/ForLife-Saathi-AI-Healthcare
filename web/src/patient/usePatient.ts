import { PATIENT_KEY } from '../lib/account.ts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ui, type UiKey } from '../../../shared/i18n.ts';
import type { Lang, PatientHome, TextSize } from '../../../shared/types.ts';
import { patientApi, type PatientApi } from '../lib/api.ts';
import type { ApiFailure } from '../lib/http.ts';
import { useLoad } from '../lib/useLoad.ts';

export type T = (key: UiKey, vars?: Record<string, string>) => string;

export interface PatientCtx {
  api: PatientApi;
  token: string;
  /** Signed in with a username, so pages can be reopened without the token in the address. */
  account: boolean;
  home: PatientHome;
  lang: Lang;
  size: TextSize;
  t: T;
  reload: () => Promise<void>;
  setLang: (l: Lang) => void;
  setSize: (s: TextSize) => void;
}

export function tokenFromHash(): string {
  return new URLSearchParams(window.location.hash.replace(/^#/, '')).get('t') ?? sessionStorage.getItem(PATIENT_KEY) ?? '';
}
export function useToken(): string {
  const [token, setToken] = useState(tokenFromHash);
  useEffect(() => {
    const on = () => setToken(tokenFromHash());
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => { window.removeEventListener('hashchange', on); window.removeEventListener('popstate', on); };
  }, []);
  return token;
}

const chosenKey = (token: string) => `saathi.lang.${token.slice(0, 10)}`;
function savedLang(token: string): Lang | null {
  try {
    const l = localStorage.getItem(chosenKey(token));
    return l === 'en' || l === 'hi' || l === 'kn' ? l : null;
  } catch { return null; }
}

export function usePatient(token: string,authenticated=false) {
  // Any page can be the first to learn that access has ended. Loading home again then closes them all.
  const recheck = useRef(() => {});
  const api = useMemo(() => patientApi(token, () => recheck.current()), [token]);
  const [lang, setLangState] = useState<Lang | null>(() => savedLang(token));
  const [size, setSizeState] = useState<TextSize | null>(null);
  const load = useLoad(() => api.home(lang ?? undefined), [api, lang]);
  recheck.current = () => void load.reload();

  const setLang = useCallback((l: Lang) => {
    try { localStorage.setItem(chosenKey(token), l); } catch { /* still works for this visit */ }
    setLangState(l);
    api.prefs({ language: l }).catch(() => { /* a saved preference is not worth interrupting anyone for */ });
  }, [api, token]);
  const setSize = useCallback((s: TextSize) => {
    setSizeState(s);
    api.prefs({ textSize: s }).catch(() => {});
  }, [api]);

  const shownSize: TextSize = size ?? load.data?.patient.textSize ?? 'normal';
  const shownLang: Lang = lang ?? load.data?.lang ?? 'en';
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.side = 'patient';
    el.dataset.size = shownSize;
    el.lang = shownLang;
    return () => { delete el.dataset.side; delete el.dataset.size; el.lang = 'en'; };
  }, [shownSize, shownLang]);

  const t = useCallback<T>((key, vars) => ui(shownLang, key, vars), [shownLang]);
  return { api, token, load, chosen: authenticated || lang !== null || sessionStorage.getItem(PATIENT_KEY) === token || new URLSearchParams(location.search).get('showcase')==='1', lang: shownLang, size: shownSize, t, setLang, setSize };
}

export function isDeadLink(e: ApiFailure | null) {
  return e?.status === 401 || e?.status === 403 || e?.status === 404;
}
