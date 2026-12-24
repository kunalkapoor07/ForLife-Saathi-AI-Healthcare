import type { DemoSession } from './session.ts';
import { adoptStaffSession, endDemo } from './session.ts';
import { go } from './router.tsx';
export const ADMIN_KEY='saathi.workspace';
export const PATIENT_KEY='saathi.patient.account';
export type LoginResult={role:'admin'|'doctor'|'coordinator'|'patient';token:string;expiresAt:string;staffSession?:DemoSession;recoveryCode?:string};
export function finishLogin(r:LoginResult){
  if(r.role==='admin'){endDemo();sessionStorage.removeItem(PATIENT_KEY);sessionStorage.setItem(ADMIN_KEY,r.token);go('/admin');}
  else if(r.role==='patient'){endDemo();sessionStorage.removeItem(ADMIN_KEY);sessionStorage.setItem(PATIENT_KEY,r.token);go('/p');}
  else {sessionStorage.removeItem(PATIENT_KEY);sessionStorage.removeItem(ADMIN_KEY);adoptStaffSession(r.staffSession!);go('/clinic');}
}
