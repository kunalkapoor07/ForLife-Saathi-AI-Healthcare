import type { ClinicWeek, ReviewItem } from '../../../shared/types.ts';
import { useState } from 'react';
import { dayDiff, longDate, relDays } from '../lib/dates.ts';
import { Link } from '../lib/router.tsx';
import { useLoad } from '../lib/useLoad.ts';
import { Empty } from '../ui/common.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { useClinic } from './ctx.tsx';
import { LoadError } from './LoadError.tsx';
import { StepSheet } from './WorkSheets.tsx';
import { WeekTable } from './WeekTable.tsx';

/** Once a week: what came in, what is stuck, what nobody owns, what was cleared. */
export function Review() {
  const { api, tick, say } = useClinic();
  const { data, error, reload } = useLoad(() => api.review(), [api, tick], [api, 'review']);
  const [step, setStep] = useState<ReviewItem | null>(null);
  if (!data) return error ? <LoadError error={error} onRetry={reload} what="load the weekly review" /> : <Loading label="Loading the review…" />;
  const week = data.weeks[0] as ClinicWeek;
  const facts: Array<[string, number]> = [['New this week', week.opened], ['Cleared this week', week.cleared], ['Stuck', data.stuck.length], ['No owner yet', data.unowned.length]];
  const waited = (item: ReviewItem) => { const n = dayDiff(data.today, item.openedOn); return n > 0 ? ` (${n} ${n === 1 ? 'day' : 'days'})` : ''; };
  const row = (item: ReviewItem) => (
    <li key={item.key} data-testid="review-item" className="grid gap-x-5 gap-y-1 border-b border-hair px-4 py-3 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,1fr)_150px]">
      <p className="m-0 min-w-0"><Link to={`/clinic?item=${encodeURIComponent(item.key)}`} className="font-bold">{item.patientName}</Link><span className="block font-semibold [overflow-wrap:anywhere]">{item.title}</span></p>
      <p className="m-0 min-w-0 sm:col-start-1 xl:col-start-auto">{item.reasonText}</p>
      <p className="m-0 min-w-0 text-[0.95rem] text-soft sm:col-start-1 xl:col-start-auto">Waiting since {longDate(item.openedOn)}{waited(item)}.{item.owner && <span className="block">{item.owner.name} planned {longDate(item.owner.nextOn)} ({relDays(item.owner.nextOn, data.today)}).</span>}</p>
      <button className="btn mt-1 min-h-11 justify-self-start sm:col-start-2 sm:row-span-3 sm:row-start-1 sm:mt-0 sm:justify-self-end xl:col-start-4 xl:row-span-1" aria-label={`${item.owner ? 'Change owner' : 'Name an owner'}: ${item.patientName}, ${item.title}`} onClick={() => setStep(item)}>{item.owner ? 'Change owner' : 'Name an owner'}</button>
    </li>
  );
  return (
    <>
      <div className="clinic-page-heading"><div><h1>Weekly review</h1><p>Ten minutes, once a week. For each item, name one person and the day they will act.</p></div></div>
      {error && <LoadError error={error} onRetry={reload} what="update the weekly review" old />}
      {data.drifting && <div className="banner mt-4" data-tone="late"><p><strong>Three missed weeks in a row.</strong> Agree together what is in the way.</p></div>}
      <dl className="mt-5 mb-0 grid grid-cols-2 gap-x-10 gap-y-2 border-y border-line py-3 sm:flex sm:flex-wrap">
        {facts.map(([label, value]) => <div key={label} className="flex flex-row-reverse items-baseline justify-end gap-2"><dt className="text-soft">{label}</dt><dd className="m-0 text-2xl font-bold">{value}</dd></div>)}
      </dl>

      <h2 className="mt-7 mb-1 text-xl">Stuck ({data.stuck.length})</h2>
      <p className="mt-0 mb-3 text-soft">Nothing agreed within two working days, or the planned day has passed.</p>
      {data.stuck.length ? <ul className="sheet m-0 list-none p-0">{data.stuck.map(row)}</ul> : <Empty icon="check" title="Nothing is stuck" level={3}>No item has waited past two working days or its planned day.</Empty>}

      <h2 className="mt-8 mb-1 text-xl">No owner yet ({data.unowned.length})</h2>
      <p className="mt-0 mb-3 text-soft">Newer items, still inside two working days.</p>
      {data.unowned.length ? <ul className="sheet m-0 list-none p-0">{data.unowned.map(row)}</ul> : <Empty icon="people" title="Every newer item has an owner" level={3} />}

      {data.owners.length > 0 && <><h2 className="mt-8 mb-2 text-xl">Who has what</h2><ul className="sheet m-0 list-none p-0">{data.owners.map((o) => <li key={o.name} className="flex justify-between gap-3 border-b border-line px-4 py-3 last:border-b-0"><span>{o.name}</span><strong>{o.items} {o.items === 1 ? 'item' : 'items'}</strong></li>)}</ul></>}

      <h2 className="mt-8 mb-2 text-xl">Week by week</h2>
      <WeekTable weeks={data.weeks} name="this clinic" />
      {step && <StepSheet item={step} onClose={() => setStep(null)} onDone={(message) => { setStep(null); say(message); void reload(); }} />}
    </>
  );
}
