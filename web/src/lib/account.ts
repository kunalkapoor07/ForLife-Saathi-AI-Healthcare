import type { DemoSession } from './session.ts';
import { adoptStaffSession, endDemo, staffToken } from './session.ts';
import { call } from './http.ts';
import { go } from './router.tsx';
import { normalizePatientInvite } from '../../../shared/patientInvite.ts';
export const ADMIN_KEY='saathi.workspace';
export const PATIENT_KEY='saathi.patient.account';
export const PATIENT_LOGIN_KEY='saathi.patient.login';
export const PATIENT_CLINIC_KEY='saathi.patient.clinic';
export type LoginResult={role:'admin'|'doctor'|'coordinator'|'patient';token:string;expiresAt:string;staffSession?:DemoSession;recoveryCode?:string};
/** A patient who asked to stay signed in keeps the login on this phone. Everyone else keeps it for this tab only. */
export function patientLoginToken(){
  try{return sessionStorage.getItem(PATIENT_LOGIN_KEY)??localStorage.getItem(PATIENT_LOGIN_KEY);}catch{return null;}
}
export function clearPatientLogin(){
  sessionStorage.removeItem(PATIENT_KEY);
  sessionStorage.removeItem(PATIENT_LOGIN_KEY);
  try{localStorage.removeItem(PATIENT_LOGIN_KEY);}catch{/* storage is off, so nothing was kept */}
  sessionStorage.removeItem(PATIENT_CLINIC_KEY);
}
export function patientInviteFromUrl(){
  const invite=new URLSearchParams(location.hash.slice(1)).get('invite');
  return invite?normalizePatientInvite(invite):null;
}
export const patientInvitePath=(invite:string)=>'/p#invite='+invite;
/** Every login this browser holds. A password change keeps these and ends the rest. */
export function loginsHere(){
  return [sessionStorage.getItem(ADMIN_KEY),patientLoginToken(),staffToken()].filter((t):t is string=>!!t&&/^[\w-]{43}$/.test(t));
}
/** A clinic session that timed out: say why, and come back to the same page afterwards. */
export const sessionEndedPath=(page:string)=>'/login?ended=1&next='+encodeURIComponent(page);
/** Only pages of this app's clinic side, so a link cannot send anyone to another site. */
export function nextClinicPage(){
  const next=new URLSearchParams(location.search).get('next')??'';
  return /^\/clinic(\/[\w-]+)*$/.test(next)?next:'/clinic';
}
export async function finishLogin(r:LoginResult,invite?:string|null,remember=false,clinicPage='/clinic'){
  clearPatientLogin();
  if(r.role==='admin'){endDemo();sessionStorage.setItem(ADMIN_KEY,r.token);
    // A one-clinic admin opens the same clinic view as staff. The workspace stays available in Settings.
    try{const list=await call<{clinics:{id:string}[]}>('GET','/api/workspace/clinics',r.token);if(list.clinics.length===1){const d=await call<DemoSession>('POST','/api/accounts/admin/clinic/'+list.clinics[0]!.id+'/open',r.token,{});adoptStaffSession(d);go(clinicPage);return;}}catch{/* fall back to the clinic picker */}
    go('/admin');}
  else if(r.role==='patient'){endDemo();sessionStorage.removeItem(ADMIN_KEY);sessionStorage.setItem(PATIENT_LOGIN_KEY,r.token);if(remember)try{localStorage.setItem(PATIENT_LOGIN_KEY,r.token);}catch{/* still signed in for this tab */}go(invite?patientInvitePath(invite):'/p');}
  else {sessionStorage.removeItem(ADMIN_KEY);adoptStaffSession(r.staffSession!);go(clinicPage);}
}
