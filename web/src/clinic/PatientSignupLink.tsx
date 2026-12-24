import { useState } from 'react';
import { copyText } from '../ui/common.tsx';

export function PatientSignupLink({ token }: { token: string }) {
  const [copyStatus, setCopyStatus] = useState('');
  const url = new URL('/signup?role=patient', window.location.origin);
  url.hash = new URLSearchParams({ invite: token }).toString();
  const link = url.href;

  return <section className="mt-3 rounded-xl border border-line bg-white p-3">
    <label>Private patient signup link<input className="field" readOnly value={link} onFocus={event => event.target.select()} /></label>
    <p className="my-2 text-sm text-soft">Share privately with the patient. The link works once and expires in seven days.</p>
    <button type="button" className="btn btn-pen" onClick={async () => {
      const copied = await copyText(link);
      setCopyStatus(copied ? 'Signup link copied.' : 'Select the link above to copy it.');
    }}>Copy signup link</button>
    <span className="ml-2 text-sm" role="status">{copyStatus}</span>
  </section>;
}
