import { useState } from 'react';
import { call } from '../lib/http.ts';
import { useAction,useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
type Info={phone:string;phoneVerified:boolean;verificationAvailable:boolean;name:string;username:string};
export function PhoneVerification({token,clinicId,clinicPhone,clinicVerified,onVerified}:{token:string;clinicId?:string;clinicPhone?:string;clinicVerified?:boolean;onVerified?:()=>void}){
 const info=useLoad(()=>call<Info>('GET','/api/accounts/me',token),[token]), [sent,setSent]=useState(false),[code,setCode]=useState('');
 const action=useAction();
 if(!info.data)return info.error?<ErrorNote error={info.error}/>:null;
 if(!(clinicPhone??info.data.phone))return null;
 const verified=clinicId?clinicVerified:info.data.phoneVerified;
 return <section className="my-3 rounded-xl border border-line bg-white p-3"><p className="m-0"><strong>{clinicId?'Clinic phone':'Account phone'}:</strong> {clinicPhone??info.data.phone} · {verified?'Verified':'Unverified'}</p>
 {!verified&&(!info.data.verificationAvailable?<p className="mb-0 text-soft">SMS verification is not configured. This number is not verified.</p>:<>
 {action.error&&<ErrorNote error={action.error}/>}
 <button className="btn mt-2" disabled={action.busy} onClick={()=>void action.run(async()=>{await call('POST','/api/accounts/phone/start',token,clinicId?{clinicId}:{});setSent(true);})}>Send verification SMS</button>
 {sent&&<form className="mt-3" onSubmit={e=>{e.preventDefault();void action.run(async()=>{await call('POST','/api/accounts/phone/check',token,{code,...(clinicId?{clinicId}:{})});setSent(false);setCode('');await info.reload();onVerified?.();});}}><label>Verification code<input className="field" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={e=>setCode(e.target.value)}/></label><button className="btn btn-pen mt-2" disabled={action.busy}>Verify number</button></form>}
 </>)}</section>;
}
