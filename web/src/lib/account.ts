import type { DemoSession } from './session.ts';
import { adoptStaffSession, endDemo } from './session.ts';
import { call } from './http.ts';
import { go } from './router.tsx';
export const ADMIN_KEY='saathi.workspace';
export const PATIENT_KEY='saathi.patient.account';
export type LoginResult={role:'admin'|'doctor'|'coordinator'|'patient';token:string;expiresAt:string;staffSession?:DemoSession;recoveryCode?:string};
export async function finishLogin(r:LoginResult){
  if(r.role==='admin'){endDemo();sessionStorage.removeItem(PATIENT_KEY);sessionStorage.setItem(ADMIN_KEY,r.token);
    // A one-clinic admin opens the same clinic view as staff. The workspace stays available in Settings.
    try{const list=await call<{clinics:{id:string}[]}>('GET','/api/workspace/clinics',r.token);if(list.clinics.length===1){const d=await call<DemoSession>('POST','/api/accounts/admin/clinic/'+list.clinics[0]!.id+'/open',r.token,{});adoptStaffSession(d);go('/clinic');return;}}catch{/* fall back to the clinic picker */}
    go('/admin');}
  else if(r.role==='patient'){endDemo();sessionStorage.removeItem(ADMIN_KEY);sessionStorage.setItem(PATIENT_KEY,r.token);go('/p');}
  else {sessionStorage.removeItem(PATIENT_KEY);sessionStorage.removeItem(ADMIN_KEY);adoptStaffSession(r.staffSession!);go('/clinic');}
}
