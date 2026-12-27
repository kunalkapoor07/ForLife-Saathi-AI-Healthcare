import { useEffect } from 'react';
import { stamp } from '../lib/dates.ts';
import { Link } from '../lib/router.tsx';
import { useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { JoinRequestNotice, useJoinRequests } from './JoinRequestNotice.tsx';
import { GROUPS, groupOf, needsAttention } from './words.ts';

/** A short view of the worklist. Nothing is handled here: each alert opens its own work item. */
export function Notifications() {
  const { api, tick, countWork } = useClinic();
  const queue = useLoad(() => api.worklist(), [api, tick]);
  const joining = useJoinRequests();
  const alerts = needsAttention(queue.data?.items ?? []);
  useEffect(() => { if (queue.data) countWork(queue.data.items); }, [queue.data, countWork]);

  return <>
    <div className="clinic-page-heading"><div><h1>Notifications</h1><p>Open an alert to handle it in the follow-up list.</p></div><Link to="/clinic" className="btn">See all follow-ups</Link></div>
    {queue.error && <ErrorNote error={queue.error} onRetry={() => void queue.reload()} />}
    <div className="mt-6"><JoinRequestNotice pending={joining} /></div>
    <section aria-labelledby="care-alerts" className="my-6">
      <h2 id="care-alerts" className="text-xl">Needs attention{queue.data && ` (${alerts.length})`}</h2>
      {queue.loading && !queue.data && <p role="status">Loading alerts…</p>}
      {queue.data && alerts.length === 0 && <p className="sheet p-4 text-soft">{joining ? 'No other alerts.' : 'No current alerts.'}</p>}
      <ul className="grid list-none gap-2 p-0">
        {GROUPS.flatMap((group) => alerts.filter((alert) => groupOf(alert) === group.id).map((alert) => (
          <li key={alert.key} data-testid="alert" className={`sheet clinic-banner !m-0 ${group.id === 'urgent' ? 'clinic-urgent' : ''}`}>
            <Icon name={group.id === 'urgent' ? 'alert' : alert.callback ? 'phone' : 'bell'} />
            <div>
              <p className="text-sm font-semibold">{group.title}</p>
              <Link to={`/clinic/patients/${alert.patientId}`} className="font-bold">{alert.patientName}</Link>
              <p>{alert.title} · {alert.reasonText}</p>
              {group.id === 'urgent' && <p className="font-semibold">{alert.accepted ? `${alert.accepted.by.name} is handling this.` : 'Nobody is handling this yet.'}</p>}
              {alert.callback && <p>{alert.type !== 'callback' && `Call back wanted. ${alert.callback.reasonText} `}{stamp(alert.callback.at)}</p>}
            </div>
            <Link className={`btn ${group.id === 'urgent' ? 'btn-urgent' : ''}`} aria-label={`Open follow-up for ${alert.patientName}: ${alert.title}`} to={`/clinic?item=${encodeURIComponent(alert.key)}`}>Open follow-up</Link>
          </li>
        )))}
      </ul>
    </section>
  </>;
}
