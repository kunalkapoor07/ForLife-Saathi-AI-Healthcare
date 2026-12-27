import { useState } from 'react';
import { call } from '../lib/http.ts';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { copyText, ErrorNote } from '../ui/common.tsx';
import { useClinic } from './ctx.tsx';
import { PatientSignupLink } from './PatientSignupLink.tsx';

type ReviewRequest = {
  id: string;
  username: string;
  /** What the person typed at sign-up. It proves nothing about who they are. */
  name: string;
  phone: string;
  phoneVerified: boolean;
  invitedRecordId: string | null;
};
type OpenRecord = { id: string; name: string; phone: string; birthDate: string | null };

export function ClinicPatientAccess({ onReviewed }: { onReviewed: () => Promise<void> }) {
  const { demo, role } = useClinic();
  const token = demo.sessions[role];
  const [showCode, setShowCode] = useState(false);
  const [code, setCode] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const action = useAction();
  return <div className="my-4 grid gap-3">
    <section className="sheet p-4">
      <button type="button" className="btn" aria-expanded={showCode} onClick={()=>{
        setShowCode(!showCode);
        if (!showCode&&!code) void action.run(async()=>{
          const invitation=await call<{code:string}>('POST','/api/clinic/access/invite-code',token,{});
          setCode(invitation.code);
        });
      }}>Clinic invitation code</button>
      {showCode&&<div className="mt-3">
        {action.error&&<ErrorNote error={action.error}/>}
        {action.busy&&<p role="status">Loading invitation code…</p>}
        {code&&<>
          <label>Shareable clinic code<input className="field" readOnly value={code} onFocus={event=>event.target.select()}/></label>
          <button type="button" className="btn mt-2" onClick={async()=>{
            setCopyStatus(await copyText(code)?'Clinic code copied.':'Select the clinic code above to copy it.');
          }}>Copy clinic code</button>
          <span className="ml-2 text-sm" role="status">{copyStatus}</span>
          <PatientSignupLink token={code} clinicCode/>
        </>}
      </div>}
    </section>
    {role==='doctor'&&<RequestQueue token={token} onReviewed={onReviewed}/>}
  </div>;
}

function RequestQueue({token,onReviewed}:{token:string;onReviewed:()=>Promise<void>}){
  const {tick}=useClinic();
  const list=useLoad(()=>call<{requests:ReviewRequest[];records:OpenRecord[]}>('GET','/api/clinic/access/requests',token),[token,tick]);
  return <section className="sheet p-4" aria-label="Patient join requests">
    <div className="flex flex-wrap justify-between gap-2">
      <h2 className="m-0">Join requests</h2>
      <button type="button" className="btn" onClick={()=>void list.reload()}>Refresh join requests</button>
    </div>
    {list.error&&<ErrorNote error={list.error}/>}
    {list.loading&&!list.data&&<p role="status">Loading requests…</p>}
    {list.data?.requests.length===0&&<p className="mb-0 text-soft">No pending join requests.</p>}
    {list.data?.requests.map(request=><RequestReview key={request.id} request={request} records={list.data!.records} token={token} onReviewed={async()=>{
      await Promise.all([list.reload(),onReviewed()]);
    }}/>)}
  </section>;
}

function RequestReview({request,records,token,onReviewed}:{request:ReviewRequest;records:OpenRecord[];token:string;onReviewed:()=>Promise<void>}){
  // Nothing is preselected: the doctor names the record, and the server checks it again.
  const [selected,setSelected]=useState('');
  const choices=request.invitedRecordId?records.filter(patient=>patient.id===request.invitedRecordId):records;
  const chosen=choices.find(patient=>patient.id===selected);
  const mismatch=!!chosen&&chosen.phone!==request.phone;
  const action=useAction();
  const review=(decision:'approve'|'decline')=>void action.run(async()=>{
    await call('POST','/api/clinic/access/requests/'+request.id+'/review',token,
      decision==='approve'?{decision,patientId:selected}:{decision});
    await onReviewed();
  });
  return <article className="mt-3 rounded-xl border border-line p-3">
    <h3 className="my-1">{request.username}</h3>
    {request.name!==request.username&&<p className="my-0 text-sm">Name given at sign-up: <strong>{request.name}</strong></p>}
    <p className="mt-0 text-sm">{request.phone}{request.phoneVerified?' · SMS verified':''}</p>
    <p className="mt-0 text-sm">{request.invitedRecordId
      ?'Sent with the private invitation for one record. Anyone holding that link could have sent it, so confirm with the patient that this username is theirs.'
      :'Sent with the clinic code. Confirm with the patient which record is theirs before approving.'}</p>
    {choices.length?<label>Patient record<select className="field" value={selected} onChange={event=>setSelected(event.target.value)}>
      <option value="">Choose the patient record</option>
      {choices.map(patient=><option key={patient.id} value={patient.id}>{[patient.name,patient.phone,patient.birthDate&&'born '+patient.birthDate].filter(Boolean).join(' · ')}</option>)}
    </select></label>:<p>There is no patient record available to connect. Add the patient record before approving.</p>}
    {mismatch&&<p className="mb-0" role="status">This record has a different mobile number from the request. Correct the record first, or decline.</p>}
    <div className="mt-3 flex flex-wrap gap-2">
      <button className="btn btn-pen" type="button" disabled={action.busy||!chosen||mismatch} onClick={()=>review('approve')}>Approve access</button>
      <button className="btn" type="button" disabled={action.busy} onClick={()=>review('decline')}>Decline</button>
    </div>
    {action.error&&<ErrorNote error={action.error}/>}
  </article>;
}
