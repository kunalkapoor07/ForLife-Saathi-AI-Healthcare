import { stamp } from '../lib/dates.ts';
import { call } from '../lib/http.ts';
import { Link } from '../lib/router.tsx';
import { useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { GROUPS, groupOf } from './words.ts';

type Callback = { id: string; patient_id: string; name: string; created_at: string };

export function Notifications() {
  const { api, tick, demo, role } = useClinic();
  const token = demo.sessions[role];
  const queue = useLoad(() => api.worklist(), [api, tick]);
  const callbacks = useLoad(() => call<{ callbacks: Callback[] }>('GET', '/api/clinic/operations/reminders', token), [token, tick]);
  const alerts = queue.data?.items.filter((item) => groupOf(item) === 'urgent' || item.daysOverdue > 0 || item.state === 'needs_help' || item.type === 'message') ?? [];

  return <>
    <div className="clinic-page-heading"><div><h1>Notifications</h1><p>Review care alerts and requests for a callback.</p></div><Link to="/clinic" className="btn">Go to overview</Link></div>
    {queue.error && <ErrorNote error={queue.error} onRetry={() => void queue.reload()} />}
    {callbacks.error && <ErrorNote error={callbacks.error} onRetry={() => void callbacks.reload()} />}
    <section aria-labelledby="care-alerts" className="my-6">
      <h2 id="care-alerts" className="text-xl">Care follow-ups</h2>
      {queue.loading && !queue.data && <p role="status">Loading care alerts…</p>}
      {queue.data && alerts.length === 0 && <p className="sheet p-4 text-soft">No current alerts.</p>}
      <ul className="grid list-none gap-2 p-0">
        {GROUPS.flatMap((group) => alerts.filter((alert) => groupOf(alert) === group.id).map((alert) => (
          <li key={alert.key} className={`sheet clinic-banner !m-0 ${group.id === 'urgent' ? 'clinic-urgent' : ''}`}>
            <Icon name={group.id === 'urgent' ? 'alert' : 'bell'} />
            <div><p className="text-sm font-semibold">{group.title}</p><Link to={`/clinic/patients/${alert.patientId}`} className="font-bold">{alert.patientName}</Link><p>{alert.title} · {alert.reasonText}</p></div>
            {group.id === 'urgent' && <Link className="btn btn-urgent" to="/clinic?followup=urgent">Open urgent queue</Link>}
          </li>
        )))}
      </ul>
    </section>
    <section aria-labelledby="callback-alerts" className="my-6">
      <h2 id="callback-alerts" className="text-xl">Callback requests</h2>
      {callbacks.loading && !callbacks.data && <p role="status">Loading callbacks…</p>}
      {callbacks.data?.callbacks.length === 0 && <p className="sheet p-4 text-soft">No pending callbacks.</p>}
      <ul className="grid list-none gap-2 p-0">{callbacks.data?.callbacks.map((request) => (
        <li key={request.id} className="sheet clinic-banner !m-0"><Icon name="phone" /><div><Link to={`/clinic/patients/${request.patient_id}`} className="font-bold">{request.name}</Link><p>Requested a clinic callback · {stamp(request.created_at)}</p></div><Link to="/clinic/reminders" className="btn">Open reminders</Link></li>
      ))}</ul>
    </section>
  </>;
}
