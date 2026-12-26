import { useState } from 'react';
import { copyText } from '../ui/common.tsx';
import { Qr } from '../ui/Qr.tsx';

export function PatientSignupLink({ token, clinicCode = false }: { token: string; clinicCode?: boolean }) {
  const [copyStatus, setCopyStatus] = useState('');
  const url = new URL('/signup?role=patient', window.location.origin);
  url.hash = new URLSearchParams({ invite: token }).toString();
  const link = url.href;

  return <section className="mt-3 rounded-xl border border-line bg-white p-3">
    <label>{clinicCode?'Clinic invitation link':'Private patient signup link'}<input className="field" readOnly value={link} onFocus={event => event.target.select()} /></label>
    <p className="my-2 text-sm text-soft">{clinicCode?'Patients can sign in or create an account from this link. A clinic doctor reviews each request.':'Share privately with the patient. The link allows one request, expires in seven days, and requires doctor approval.'}</p>
    <button type="button" className="btn btn-pen" onClick={async () => {
      const copied = await copyText(link);
      setCopyStatus(copied ? 'Signup link copied.' : 'Select the link above to copy it.');
    }}>Copy signup link</button>
    <span className="ml-2 text-sm" role="status">{copyStatus}</span>
    <div className="mt-3 flex flex-wrap items-center gap-3"><Qr text={link} label="QR code for the signup link" width={176} /><p className="m-0 min-w-[180px] flex-1 text-sm">If the patient is with you, they can scan this with their phone camera. There is no code to type.</p></div>
  </section>;
}
