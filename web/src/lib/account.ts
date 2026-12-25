import type { DemoSession } from './session.ts';
import { adoptStaffSession, endDemo } from './session.ts';
import { call } from './http.ts';
import { go } from './router.tsx';
import { normalizePatientInvite } from '../../../shared/patientInvite.ts';
export const ADMIN_KEY='saathi.workspace';
export const PATIENT_KEY='saathi.patient.account';
export const PATIENT_LOGIN_KEY='saathi.patient.login';
export const PATIENT_CLINIC_KEY='saathi.patient.clinic';
export type LoginResult={role:'admin'|'doctor'|'coordinator'|'patient';token:string;expiresAt:string;staffSession?:DemoSession;recoveryCode?:string};
export function clearPatientLogin(){
  sessionStorage.removeItem(PATIENT_KEY);
  sessionStorage.removeItem(PATIENT_LOGIN_KEY);
  sessionStorage.removeItem(PATIENT_CLINIC_KEY);
}
export function patientInviteFromUrl(){
  const invite=new URLSearchParams(location.hash.slice(1)).get('invite');
  return invite?normalizePatientInvite(invite):null;
}
export const patientInvitePath=(invite:string)=>'/p#invite='+invite;
export async function finishLogin(r:LoginResult,invite?:string|null){
  clearPatientLogin();
  if(r.role==='admin'){endDemo();sessionStorage.setItem(ADMIN_KEY,r.token);
    // A one-clinic admin opens the same clinic view as staff. The workspace stays available in Settings.
    try{const list=await call<{clinics:{id:string}[]}>('GET','/api/workspace/clinics',r.token);if(list.clinics.length===1){const d=await call<DemoSession>('POST','/api/accounts/admin/clinic/'+list.clinics[0]!.id+'/open',r.token,{});adoptStaffSession(d);go('/clinic');return;}}catch{/* fall back to the clinic picker */}
    go('/admin');}
  else if(r.role==='patient'){endDemo();sessionStorage.removeItem(ADMIN_KEY);sessionStorage.setItem(PATIENT_LOGIN_KEY,r.token);go(invite?patientInvitePath(invite):'/p');}
  else {sessionStorage.removeItem(ADMIN_KEY);adoptStaffSession(r.staffSession!);go('/clinic');}
}
