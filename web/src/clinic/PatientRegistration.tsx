import { useState } from 'react';
import type { PatientSummary } from '../../../shared/types.ts';
import { indiaDialCode } from '../../../shared/patientPhone.ts';
import { call } from '../lib/http.ts';
import { useAction,useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { useClinic } from './ctx.tsx';
import { PatientPhoneField } from './PatientPhoneField.tsx';
export function PatientRegistration({patient,onSaved,onInvited}:{patient?:PatientSummary;onSaved:()=>void;onInvited?:(id:string,token:string)=>void}){
  const {demo,role}=useClinic(), token=demo.sessions[role], base='/api/clinic/operations/patients';
  const [name,setName]=useState(patient?.name??'');
  const [age,setAge]=useState(patient?.age??70);
  const [language,setLanguage]=useState(patient?.language??'hi');
  const [livesWith,setLivesWith]=useState(patient?.livesWith??'family');
  const [textSize,setTextSize]=useState(patient?.textSize??'large');
  const [about,setAbout]=useState(patient?.about??'');
  const [link,setLink]=useState('');
  const [phone,setPhone]=useState(patient?.phone||indiaDialCode);
  const [permission,setPermission]=useState(!!patient);
  const [birthDate,setBirthDate]=useState(patient?.birthDate??'');
  const [gender,setGender]=useState(patient?.gender??'');
  const [address,setAddress]=useState(patient?.address??'');
  const [emergencyName,setEmergencyName]=useState(patient?.emergencyName??'');
  const [emergencyPhone,setEmergencyPhone]=useState(patient?.emergencyPhone??'');
  const [assignedDoctorId,setAssignedDoctorId]=useState(patient?.assignedDoctorId??'');
  const doctors=useLoad(()=>demo.persistent?call<{doctors:{id:string;name:string}[]}>('GET','/api/clinic/operations/doctors',token):Promise.resolve({doctors:[]}),[token]);

  const action=useAction();
  return <form className="rounded-xl border border-line bg-white p-4 my-4" onSubmit={e=>{e.preventDefault();void action.run(async()=>{
    const d=await call<{id?:string;patientLink?:string;invite?:string}>(patient?'PUT':'POST',patient?base+'/'+patient.id:base,token,{name,age,language,livesWith,textSize,about,...(demo.persistent?{phone,contactPermission:permission,birthDate:birthDate||null,gender,address,emergencyName,emergencyPhone,assignedDoctorId:assignedDoctorId||null}:{})});
    setLink(d.patientLink??'');
    if(d.id&&d.invite) onInvited?.(d.id,d.invite);
    onSaved();if(!patient){setName('');setAbout('');setPhone(indiaDialCode);setPermission(false);setBirthDate('');setGender('');setAddress('');setEmergencyName('');setEmergencyPhone('');setAssignedDoctorId('');}
  });}}>
    <h2 className="mt-0">{patient?'Edit fictional patient':'Register fictional patient'}</h2><p>{demo.persistent?'Use fictional care records. Only enter contact details you are authorized to store. Phone verification is completed by the patient after account registration.':'Use made-up information only. No real phone numbers are accepted.'}</p>
    {action.error&&<ErrorNote error={action.error}/>}
    <div className="grid gap-3 sm:grid-cols-2">
      <label>Name<input required maxLength={120} className="field" value={name} onChange={e=>setName(e.target.value)}/></label>
      {demo.persistent&&<PatientPhoneField label="Patient phone number" value={phone} onChange={setPhone}/>}
      <label>Age<input type="number" min={18} max={120} required className="field" value={age} onChange={e=>setAge(Number(e.target.value))}/></label>
      <label>Language<select className="field" value={language} onChange={e=>setLanguage(e.target.value as typeof language)}><option value="en">English</option><option value="hi">Hindi</option><option value="kn">Kannada</option></select></label>
      <label>Lives with<select className="field" value={livesWith} onChange={e=>setLivesWith(e.target.value as typeof livesWith)}><option value="alone">Alone</option><option value="spouse">Spouse</option><option value="family">Family</option></select></label>
      <label>Text size<select className="field" value={textSize} onChange={e=>setTextSize(e.target.value as typeof textSize)}><option value="normal">Normal</option><option value="large">Large</option><option value="xlarge">Extra large</option></select></label>
      {demo.persistent&&<details className="sm:col-span-2"><summary className="font-medium text-pen py-2">Additional patient details (optional)</summary><div className="grid gap-3 sm:grid-cols-2 mt-2"><label>Date of birth (optional)<input type="date" className="field" value={birthDate} onChange={e=>setBirthDate(e.target.value)}/></label><label>Gender<select className="field" value={gender} onChange={e=>setGender(e.target.value as typeof gender)}><option value="">Not set</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer_not_to_say">Prefer not to say</option></select></label><label>Fictional address<input className="field" maxLength={300} value={address} onChange={e=>setAddress(e.target.value)}/></label><label>Assigned doctor<select className="field" value={assignedDoctorId} onChange={e=>setAssignedDoctorId(e.target.value)}><option value="">Not assigned</option>{doctors.data?.doctors.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><label>Emergency contact name<input className="field" maxLength={120} value={emergencyName} onChange={e=>setEmergencyName(e.target.value)}/></label><label>Authorized emergency contact number<input className="field" type="tel" value={emergencyPhone} onChange={e=>setEmergencyPhone(e.target.value)}/></label></div></details>}
      <label>Notes<textarea maxLength={500} className="field" value={about} onChange={e=>setAbout(e.target.value)}/></label>
    </div>
    {demo.persistent&&<label className="flex gap-2 mt-3"><input type="checkbox" required checked={permission} onChange={e=>setPermission(e.target.checked)}/> Patient has authorized storage of these contact details.</label>}
    <button className="btn btn-pen mt-3" disabled={action.busy}>{patient?'Save changes':'Register patient'}</button>
    {patient&&<button type="button" className="btn ml-3" disabled={action.busy} onClick={()=>{if(window.confirm('Archive this fictional patient and revoke portal access?'))void action.run(async()=>{await call('POST',base+'/'+patient.id+'/archive',token,{});onSaved();});}}>Archive patient</button>}
    {link&&<p><a className="btn" href={link} target="_blank" rel="noreferrer">Open patient portal</a></p>}
  </form>;
}
