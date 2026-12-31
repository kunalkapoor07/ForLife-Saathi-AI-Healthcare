import { useEffect } from 'react';
import { longDate, stamp } from '../lib/dates.ts';
import { Link } from '../lib/router.tsx';
import { useLoad } from '../lib/useLoad.ts';
import { Empty } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { useClinic } from './ctx.tsx';
import { LoadError } from './LoadError.tsx';
import { JoinRequestNotice, useJoinRequests } from './JoinRequestNotice.tsx';
import { GROUPS, groupOf, needsAttention } from './words.ts';

/** A short view of the worklist. Nothing is handled here: each alert opens its own work item. */
export function Notifications() {
  const { api, tick, countWork } = useClinic();
  const queue = useLoad(() => api.worklist(), [api, tick], [api, 'worklist']);
  const joining = useJoinRequests();
  const alerts = needsAttention(queue.data?.items ?? []);
  useEffect(() => { if (queue.data) countWork(queue.data.items); }, [queue.data, countWork]);

  return <>
    <div className="clinic-page-heading"><div><h1>Notifications</h1><p>Open an alert to handle it in the follow-up list.</p></div><Link to="/clinic" className="btn">See all follow-ups</Link></div>
    {queue.error && <LoadError error={queue.error} onRetry={queue.reload} what="load the notifications" old={!!queue.data} />}
    <JoinRequestNotice pending={joining} />
    <section aria-labelledby="care-alerts">
      <h2 id="care-alerts" className="mt-0 mb-2 text-xl">Needs attention{queue.data && ` (${alerts.length})`}</h2>
      {queue.loading && !queue.data && <Loading label="Loading alerts…" rows={5} />}
      {queue.data && alerts.length === 0 && <Empty icon="check" title={joining ? 'No other alerts' : 'No current alerts'} level={3}>Urgent messages, late tasks, questions and callbacks appear here.</Empty>}
      {alerts.length > 0 && <ul className="clinic-rows">
        {GROUPS.flatMap((group) => alerts.filter((alert) => groupOf(alert) === group.id).map((alert) => (
          <li key={alert.key} data-testid="alert" className="clinic-alert" data-tone={group.id === 'urgent' ? 'urgent' : undefined}>
            <Icon name={group.id === 'urgent' ? 'alert' : alert.callback ? 'phone' : 'bell'} size={22} />
            <div>
              <p className="flex flex-wrap items-baseline gap-x-3"><Link to={`/clinic/patients/${alert.patientId}`} className="text-lg font-bold">{alert.patientName}</Link><span className="tag" data-tone={group.id === 'urgent' ? 'urgent' : group.id === 'help' || group.id === 'late' ? 'late' : undefined}>{group.title}</span></p>
              <p><strong>{alert.title}.</strong> {alert.reasonText}</p>
              {group.id === 'urgent' && <p className="font-semibold">{alert.accepted ? `${alert.accepted.by.name} is handling this, since ${stamp(alert.accepted.at)}.` : 'Nobody is handling this yet.'}</p>}
              {alert.callback && <p>{alert.type !== 'callback' && `Call back wanted. ${alert.callback.reasonText} `}{stamp(alert.callback.at)}</p>}
              {/* Only the times that the clinic really has. A question has none in this list. */}
              {(alert.type === 'task' && alert.dueOn || alert.lastContactAt) && <p className="text-soft">{[alert.type === 'task' && alert.dueOn && `Due date ${longDate(alert.dueOn)}`, alert.lastContactAt && `Last contact ${stamp(alert.lastContactAt)}`].filter(Boolean).join(' · ')}</p>}
            </div>
            <Link className={`btn ${group.id === 'urgent' ? 'btn-urgent' : 'btn-plain'}`} aria-label={`Open follow-up for ${alert.patientName}: ${alert.title}`} to={`/clinic?item=${encodeURIComponent(alert.key)}`}><span>Open<span className="max-sm:hidden"> follow-up</span></span></Link>
          </li>
        )))}
      </ul>}
    </section>
  </>;
}
