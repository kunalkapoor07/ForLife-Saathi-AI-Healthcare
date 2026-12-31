import { useSyncExternalStore } from 'react';
import type { DemoStart, StaffRole } from '../../../shared/types.ts';
import { startDemo } from './api.ts';
import { forgetUnsent } from './unsent.ts';

/** The demo sandbox this browser is using. Synthetic data only; it expires after 24 hours. */
export interface DemoSession extends DemoStart { role: StaffRole; authenticated?: boolean; persistent?: boolean; showcase?: boolean }

const KEY = 'saathi.demo';
const listeners = new Set<() => void>();
let raw: string | null = read();
let parsed: DemoSession | null = parse(raw);
/** A demo was here and its 24 hours are over. An account that timed out is not a demo. */
let ended = !parsed && wasDemo(raw);
export const demoEnded = () => ended;

function read() { try { return sessionStorage.getItem(KEY)??localStorage.getItem(KEY); } catch { return null; } }
function wasDemo(s: string | null) { try { return !!s && !(JSON.parse(s) as DemoSession).persistent; } catch { return false; } }
function parse(s: string | null): DemoSession | null {
  if (!s) return null;
  try {
    const d = JSON.parse(s) as DemoSession;
    return new Date(d.expiresAt).getTime() > Date.now() ? d : null;
  } catch { return null; }
}
function set(d: DemoSession | null, expired = false) {
  ended = expired && !!parsed && !parsed.persistent;
  parsed = d;
  raw = d ? JSON.stringify(d) : null;
  try { if(d?.persistent&&raw){sessionStorage.setItem(KEY,raw);localStorage.removeItem(KEY);}else{sessionStorage.removeItem(KEY);if(raw)localStorage.setItem(KEY,raw);else localStorage.removeItem(KEY);} } catch { /* private mode: keep it in memory */ }
  listeners.forEach((l) => l());
}
window.addEventListener('storage', (e) => {
  if (e.key === KEY && !parsed?.persistent) {
    const before = parsed?.sandboxId;
    raw = e.newValue;
    parsed = parse(raw);
    if (parsed?.sandboxId !== before) forgetUnsent();
    listeners.forEach((l) => l());
  }
});

export function useDemo(): DemoSession | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => parsed);
}
export async function newDemo(showcase=false): Promise<DemoSession> {
  const d: DemoSession = { ...(await startDemo(showcase)), role: 'doctor', showcase };
  forgetUnsent();
  set(d);
  return d;
}
export async function currentOrNewDemo(): Promise<DemoSession> { return parsed ?? newDemo(); }
export async function openShowcase(): Promise<DemoSession> { return parsed && parsed.showcase && !parsed.authenticated && parsed.demoPatients.length && new Date(parsed.expiresAt).getTime()>Date.now() ? parsed : newDemo(true); }
export function setRole(role: StaffRole) { if (parsed && !parsed.authenticated) set({ ...parsed, role }); }
/** A new link switches the older ones off, so keep the newest for the demo's own "see what they see" buttons. */
export function rememberPatientLink(patientId: string, link: string) {
  const token = new URLSearchParams(link.split('#')[1] ?? '').get('t');
  if (parsed && token) set({ ...parsed, demoPatients: parsed.demoPatients.map((p) => (p.id === patientId ? { ...p, patientToken: token } : p)) });
}
/** True while a staff member is signed in with an account in this browser. A demo does not count. */
export const staffSignedIn = () => Boolean(parsed?.authenticated);
/** The clinic session in this tab, so a password change does not sign this tab out. */
export const staffToken = () => parsed?.authenticated ? parsed.sessions[parsed.role] || null : null;
/** `expired`: the server no longer knows this demo, so the clinic page can say why it is gone. */
export function endDemo(expired = false) { forgetUnsent(); set(null, expired); }

export function adoptStaffSession(d: DemoSession) { forgetUnsent(); set(d); }
