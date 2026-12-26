import type { ClinicWeek, ReviewItem } from '../../../shared/types.ts';
import { useState } from 'react';
import { longDate, relDays } from '../lib/dates.ts';
import { Link } from '../lib/router.tsx';
import { useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { useClinic } from './ctx.tsx';
import { StepSheet } from './WorkSheets.tsx';
import { WeekTable } from './WeekTable.tsx';

/** Once a week: what came in, what is stuck, what nobody owns, what was cleared. */
export function Review() {
  const { api, tick, say } = useClinic();
  const { data, error, reload } = useLoad(() => api.review(), [api, tick]);
  const [step, setStep] = useState<ReviewItem | null>(null);
  if (!data) return error ? <ErrorNote error={error} onRetry={() => void reload()} title="The review could not load" /> : <p role="status">Loading the review…</p>;
  const week = data.weeks[0] as ClinicWeek;
  const facts: Array<[string, number]> = [['New this week', week.opened], ['Cleared this week', week.cleared], ['Stuck', data.stuck.length], ['No owner yet', data.unowned.length]];
  const row = (item: ReviewItem) => (
    <li key={item.key} data-testid="review-item" className="sheet flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0 flex-1 basis-64">
        <p className="m-0"><Link to={`/clinic?item=${encodeURIComponent(item.key)}`} className="text-lg font-bold">{item.patientName}</Link></p>
        <p className="m-0 font-semibold">{item.title}</p>
        <p className="m-0">{item.reasonText}</p>
        <p className="m-0 text-soft">Waiting since {longDate(item.openedOn)}.{item.owner && ` ${item.owner.name} planned ${longDate(item.owner.nextOn)} (${relDays(item.owner.nextOn, data.today)}).`}</p>
      </div>
      <button className="btn min-h-11" aria-label={`${item.owner ? 'Change owner' : 'Name an owner'}: ${item.patientName}, ${item.title}`} onClick={() => setStep(item)}>{item.owner ? 'Change owner' : 'Name an owner'}</button>
    </li>
  );
  return (
    <>
      <div className="clinic-page-heading"><div><h1>Weekly review</h1><p>Ten minutes, once a week: clear what is stuck and name an owner for the rest.</p></div></div>
      {error && <ErrorNote error={error} onRetry={() => void reload()} title="This page may be out of date" />}
      {data.drifting && <p className="rounded-lg bg-marigold-wash px-4 py-3 text-marigold-ink"><strong>Three missed weeks in a row.</strong> Agree together what is in the way.</p>}
      <dl className="mt-5 mb-0 grid grid-cols-2 gap-3 md:grid-cols-4">
        {facts.map(([label, value]) => <div key={label} className="sheet p-4"><dt className="text-soft">{label}</dt><dd className="m-0 text-3xl font-bold tabular-nums">{value}</dd></div>)}
      </dl>

      <h2 className="mt-8 mb-1 text-xl">Stuck ({data.stuck.length})</h2>
      <p className="mt-0 text-soft">Nothing agreed within two working days, or the planned day has passed.</p>
      {data.stuck.length ? <ul className="m-0 grid list-none gap-3 p-0">{data.stuck.map(row)}</ul> : <p className="sheet p-4">Nothing is stuck.</p>}

      <h2 className="mt-8 mb-1 text-xl">No owner yet ({data.unowned.length})</h2>
      <p className="mt-0 text-soft">Newer items. Name one person and a day.</p>
      {data.unowned.length ? <ul className="m-0 grid list-none gap-3 p-0">{data.unowned.map(row)}</ul> : <p className="sheet p-4">Every newer item has an owner.</p>}

      {data.owners.length > 0 && <><h2 className="mt-8 mb-2 text-xl">Who has what</h2><ul className="sheet m-0 list-none p-0">{data.owners.map((o) => <li key={o.name} className="flex justify-between gap-3 border-b border-line px-4 py-3 last:border-b-0"><span>{o.name}</span><strong>{o.items} {o.items === 1 ? 'item' : 'items'}</strong></li>)}</ul></>}

      <h2 className="mt-8 mb-2 text-xl">Week by week</h2>
      <WeekTable weeks={data.weeks} name="this clinic" />
      {step && <StepSheet item={step} onClose={() => setStep(null)} onDone={(message) => { setStep(null); say(message); void reload(); }} />}
    </>
  );
}
