import { call } from '../lib/http.ts';
import { Link } from '../lib/router.tsx';
import { useLoad } from '../lib/useLoad.ts';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';

/** How many people wait for access to a record. Demos have no accounts, so they have no requests. */
export function useJoinRequests() {
  const { demo, role, tick } = useClinic();
  const token = demo.sessions[role];
  return useLoad(async () => demo.persistent ? (await call<{ pending: number }>('GET', '/api/clinic/access/requests/count', token)).pending : 0, [token, demo.persistent, tick]).data ?? 0;
}

export function JoinRequestNotice({ pending }: { pending: number }) {
  const { role } = useClinic();
  if (!pending) return null;
  return <section className="sheet clinic-banner" aria-label="Join requests waiting">
    <span className="clinic-metric-icon"><Icon name="people" size={20} /></span>
    <div><h2>{pending} {pending === 1 ? 'patient is' : 'patients are'} waiting to join</h2><p>{role === 'doctor' ? 'Choose the record for each request, then approve or decline.' : 'A doctor needs to review this.'}</p></div>
    <Link to="/clinic/patients" className="btn min-h-11">{role === 'doctor' ? 'Review requests' : 'Open patients'}</Link>
  </section>;
}
