import { useState } from 'react';
import type { Metrics, Ratio } from '../../../shared/types.ts';
import { metricsCsv, SMALL_DAY } from '../../../shared/metricsCsv.ts';
import { addDays, dayDiff, longDate, parts as dateParts, weekStart } from '../lib/dates.ts';
import { useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { LANG_EN } from './words.ts';

const pct = (r: number | null) => (r === null ? '' : `${Math.round(r * 100)}%`);
const spanText = (w: Metrics['window']) => `${longDate(w.from)} to ${longDate(w.to)}`;
/** The same number of days, ending the day before this period starts. */
const before = (w: Metrics['window']): Metrics['window'] => ({ from: addDays(w.from, -dayDiff(w.to, w.from) - 1), to: addDays(w.from, -1) });
const STAGE = { approved: 'Approved', understood: 'Understood', done_reported: 'Patient says done', confirmed: 'Confirmed' };

export function Numbers() {
  const { api, demo, me, tick } = useClinic();
  const [range, setRange] = useState<Metrics['window']>();
  const { data: m, error, loading, reload } = useLoad(() => api.metrics(range), [api, tick, range]);
  const earlier = useLoad(() => m ? api.metrics(before(m.window)) : Promise.resolve(null), [api, tick, m?.window.from, m?.window.to]);
  if (!m) return error ? <ErrorNote error={error} onRetry={() => void reload()} title="Numbers could not load" /> : <p role="status">Counting…</p>;

  // Never compare with numbers that belong to another period.
  const last = earlier.data && earlier.data.window.to === before(m.window).to && earlier.data.window.from === before(m.window).from ? earlier.data : null;
  const due = m.knownOutcome.den;
  const confirmed = m.northStar.num;
  const parts = [
    { name: 'Confirmed', n: confirmed, bg: 'bg-[#1f8a55]', detail: `${m.northStar.confirmedHere} here, ${m.northStar.confirmedElsewhere} elsewhere` },
    { name: 'Not done, reason known', n: Math.max(0, m.knownOutcome.num - confirmed), bg: 'bg-[#eda100]', detail: `${m.knownOutcome.helpAsked} asked for help, ${m.knownOutcome.declined} said no, ${m.knownOutcome.unreachable} cannot be reached` },
    { name: 'Clinic does not know yet', n: Math.max(0, due - m.knownOutcome.num), bg: 'bg-[#8b95ab]', detail: 'Not confirmed, and no reason recorded' },
  ];
  const most = Math.max(1, ...m.activeDays.map((d) => d.actions));
  const top = Math.max(1, m.funnel[0]?.count ?? 1);
  const used = m.activeDays.filter((d) => d.actions > 0).length;

  const directQuestions = Math.max(0, m.questions.total - m.questions.handedOff);
  const directPct = m.questions.total ? Math.round(directQuestions / m.questions.total * 100) : null;

  return (
    <>
      <div className="clinic-page-heading"><div><h1>Analytics</h1><p>Care outcomes and follow-up activity for this clinic.</p></div><span className="clinic-report-period"><Icon name="calendar" size={18} /> {spanText(m.window)}</span></div>
      {!demo.persistent && <p className="text-soft">Demo data from fictional patients.</p>}
      <RangePicker key={`${m.window.from}/${m.window.to}`} range={m.window} today={me.today} loading={loading} onApply={setRange} />
      <div className="sheet mt-4 flex flex-wrap items-center gap-3 p-4">
        <details className="min-w-0 flex-1 basis-72"><summary className="flex min-h-11 cursor-pointer items-center font-semibold text-pen underline underline-offset-3">How this period is counted</summary><p className="m-0 text-soft">Both dates are included, midnight to midnight in India. A task counts from the day after its due date. Results are shown as they stand now, so a period can change when staff confirm something later. The period before it has had more time to be confirmed, so read small changes with care.</p></details>
        <button className="btn" onClick={() => downloadCsv(m, demo.persistent ? 'saathi-clinic-metrics.csv' : 'saathi-aggregate-demo-metrics.csv')}><Icon name="file" size={18} />Export aggregate CSV</button>
        <p className="m-0 w-full text-sm text-soft">The file holds counts and their definitions, with no names, notes or questions. Days with fewer than {SMALL_DAY} tasks due are added together.</p>
      </div>
      {error && <ErrorNote error={error} onRetry={() => void reload()} title="These numbers may be out of date" />}

      <section aria-labelledby="lead" className="sheet mt-5 p-5">
        <h2 id="lead" className="mt-0 mb-3 text-xl">Do we know what happened?</h2>
        {due === 0 ? <p className="mb-0">No task has reached its due date in this period.{!demo.persistent && ' Use the demo clock to preview later results.'}</p> : (
          <>
            <div className="flex flex-wrap gap-x-12 gap-y-4">
              <Lead label="Known outcome" r={m.knownOutcome} last={last?.knownOutcome} />
              <Lead label="Confirmed" r={m.northStar} last={last?.northStar} />
            </div>
            <div role="img" aria-label={`Of ${due} due tasks: ${parts.map((p) => `${p.name} ${p.n}`).join(', ')}`} className="mt-5 flex h-6 gap-0.5">
              {parts.filter((p) => p.n > 0).map((p) => <span key={p.name} title={`${p.name}: ${p.n} of ${due}`} className={`${p.bg} rounded-sm`} style={{ flexGrow: p.n }} />)}
            </div>
            <ul className="m-0 mt-3 grid list-none gap-3 p-0 md:grid-cols-3">
              {parts.map((p) => <li key={p.name} className="flex gap-2"><span aria-hidden="true" className={`mt-1.5 size-3.5 flex-none rounded-sm ${p.bg}`} /><span><strong>{p.name}: {p.n}</strong><span className="block text-[0.95rem] text-soft">{p.detail}</span></span></li>)}
            </ul>
          </>
        )}
      </section>

      <OperationalPanels operations={m.operations} last={last?.operations ?? null} window={m.window} />

      <details className="clinic-more-numbers mt-6">
      <summary className="btn min-h-12">More measures</summary>
      <h2 className="mt-5 mb-2 text-xl">Other measures</h2>
      <dl className="sheet m-0">
            <RatioRow label="Confirmed on time" r={m.onTime} />
            <RatioRow label="Patient said it was clear" r={m.understood} extra={`${m.understood.byPhone} of these said so on a phone call.`} />
            <RatioRow label="Help requests settled" r={m.helpResolved} extra={m.helpResolved.medianHours === null ? '' : `Median time ${Math.round(m.helpResolved.medianHours * 10) / 10} hours.`} />
            <Row label="Draft tasks" count={`${m.draft.approvedUnchanged} kept, ${m.draft.edited} edited, ${m.draft.removed} removed, ${m.draft.pending} waiting`} text={`Of ${m.draft.suggested} drafted. ${m.draft.definition}`} />
            <Row label="Patient questions" count={`${m.questions.total} asked, ${m.questions.handedOff} to the clinic, ${m.questions.urgent} urgent`} text={m.questions.definition} />
            <Row label="Staff minutes saved" count="Not measured" text={m.staffMinutes.definition} />
      </dl>


      <section aria-labelledby="ask-routing-title" className="sheet mt-8 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div><h2 id="ask-routing-title" className="mt-0 mb-1 text-xl">Ask Saathi · answer routing</h2><p className="mt-0 text-soft">Question routing for the selected reporting period.</p></div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[['Questions', m.questions.total], ['No handoff', directQuestions], ['Clinic follow-up', m.questions.handedOff], ['Urgent flags', m.questions.urgent]].map(([label, value]) =>
            <div key={label} className="rounded-xl border border-line bg-wash p-3">
              <p className="m-0 text-sm text-soft">{label}</p><p className="mt-1 mb-0 text-3xl font-bold tabular-nums">{value}</p>
            </div>)}
        </div>
        {directPct === null ? <p>No questions recorded in this period yet.</p> : <div className="mt-4">
          <p className="flex flex-wrap items-baseline justify-between gap-2"><strong>{directPct}% without a clinic handoff</strong><span>{100 - directPct}% routed to the clinic</span></p>
          <div className="flex h-4 overflow-hidden rounded-full bg-wash" role="img" aria-label={directPct + '% without handoff; ' + (100 - directPct) + '% referred'}>
            <div style={{ width: directPct + '%', backgroundColor: '#21785c' }} /><div style={{ width: (100 - directPct) + '%', backgroundColor: '#b97715' }} />
          </div>
        </div>}
        <p className="mt-4 mb-0 text-sm text-soft">Urgent flags can overlap with clinic follow-ups.</p>
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="sheet p-5">
          <h2 className="mt-0 mb-1 text-lg">Where approved tasks stand</h2>
          <Meaning of="Where approved tasks stand">{m.funnelDefinition}</Meaning>
          <table className="w-full border-collapse text-left">
            <tbody>
              {m.funnel.map((f) => (
                <tr key={f.stage}>
                  <th scope="row" className="w-[150px] py-1.5 pr-3 font-medium">{STAGE[f.stage]}</th>
                  <td className="w-10 pr-3 text-right font-bold tabular-nums">{f.count}</td>
                  <td><span className="block h-3.5 rounded-r-sm bg-pen" style={{ width: `${(f.count / top) * 100}%` }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="sheet p-5">
          <h2 className="mt-0 mb-1 text-lg">Days the clinic used Saathi</h2>
          <Meaning of="Days the clinic used Saathi">{m.activeDaysDefinition}</Meaning>
          <div role="img" aria-label={`${used} of the last ${m.activeDays.length} days had at least one action`} className="flex h-[90px] items-end gap-0.5 border-b border-edge">
            {m.activeDays.map((d) => <span key={d.date} title={`${longDate(d.date)}: ${d.actions}`} className="flex-1 rounded-t-sm bg-pen" style={{ height: `${(d.actions / most) * 100}%` }} />)}
          </div>
          <p className="mt-1 mb-0 flex justify-between text-sm"><span>{m.activeDays[0] ? longDate(m.activeDays[0].date) : ''}</span><span>{longDate(m.activeDays.at(-1)?.date ?? m.window.to)}</span></p>
          <p className="mb-0"><strong>{used} of {m.activeDays.length} days</strong> had at least one action.</p>
        </section>
        <section className="sheet p-5 lg:col-span-2">
          <h2 className="mt-0 mb-1 text-lg">Confirmed, by the patient’s language</h2>
          <p className="mt-0 text-soft">If one language is behind, the words may not be working for those patients.</p>
          <p className="m-0 flex flex-wrap gap-x-8 gap-y-1">{m.byLanguage.map((b) => <span key={b.language}>{LANG_EN[b.language]}: <strong>{b.den ? `${b.num} of ${b.den}` : 'none due yet'}</strong></span>)}</p>
        </section>
      </div>
      </details>
    </>
  );
}

function downloadCsv(m: Metrics, name: string) {
  const url = URL.createObjectURL(new Blob([metricsCsv(m)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Definitions stay one tap away, so the numbers are what people see first. */
function Meaning({ of, children }: { of: string; children: string }) {
  return <details><summary className="flex min-h-11 cursor-pointer items-center text-[0.95rem] text-pen underline underline-offset-3">What this counts<span className="sr-only">: {of}</span></summary><p className="mt-0 mb-1 text-[0.95rem] text-soft">{children}</p></details>;
}

/** Below this many, a percentage says more than the numbers do. */
const FEW = 20;
const share = (r: Ratio) => r.den >= FEW ? ` (${pct(r.rate)})` : '';

/** This period next to the one before it, always with the counts, because a clinic’s numbers are small. */
function Change({ now, last }: { now: Ratio; last: Ratio | undefined }) {
  if (!last) return null;
  if (last.rate === null) return <p className="my-1 text-[0.95rem] text-soft">Nothing to compare with in the period before.</p>;
  // With a handful of tasks one answer moves the rate by many points, so only the counts are shown.
  const few = Math.min(now.den, last.den) < FEW;
  const earlier = `${last.num} of ${last.den}${few ? '' : ` (${pct(last.rate)})`} in the period before`;
  if (now.rate === null || few) return <p className="my-1 text-[0.95rem] text-soft">{earlier}{now.rate !== null && '. Too few to compare.'}</p>;
  const points = Math.round(now.rate * 100) - Math.round(last.rate * 100);
  return <p className="my-1 text-[0.95rem]"><strong>{points === 0 ? 'No change' : `${points > 0 ? 'Up' : 'Down'} ${Math.abs(points)} ${Math.abs(points) === 1 ? 'point' : 'points'}`}</strong> <span className="text-soft">from {earlier}</span></p>;
}

function Activity({ title, r, last, detail }: { title: string; r: Ratio; last: Ratio | undefined; detail: string }) {
  return <article className="sheet p-4"><h3 className="mt-0">{title}</h3>
    <p className="my-2 text-2xl font-bold">{r.den ? `${r.num} of ${r.den}` : 'None yet'}</p>
    <Change now={r} last={last} /><p className="mt-0 mb-1">{detail}</p><Meaning of={title}>{r.definition}</Meaning></article>;
}

function RangePicker({ range, today, loading, onApply }: { range: Metrics['window']; today: string; loading: boolean; onApply: (range?: Metrics['window']) => void }) {
  const [error, setError] = useState(false);
  const quick = [
    { name: 'Last 7 days', from: addDays(today, -6) },
    { name: 'Last 30 days', from: addDays(today, -29) },
    { name: 'This month', from: `${today.slice(0, 7)}-01` },
  ];
  return <form className="sheet mt-4 flex flex-wrap items-end gap-3 p-4" onSubmit={event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const from = String(fields.get('from'));
    const to = String(fields.get('to'));
    const valid = from <= to && to <= today && dayDiff(to, from) < 90;
    setError(!valid);
    if (valid) onApply({ from, to });
  }}>
    <div role="group" aria-label="Quick periods" className="flex w-full flex-wrap gap-2">{quick.map(({ name, from }) => {
      const on = range.from === from && range.to === today;
      return <button key={name} type="button" className={`btn min-h-11 ${on ? 'btn-pen' : ''}`} aria-pressed={on} disabled={loading} onClick={() => { setError(false); onApply({ from, to: today }); }}>{name}</button>;
    })}</div>
    <label className="grid min-w-0 gap-1 font-semibold">From<input className="field" type="date" name="from" defaultValue={range.from} max={today} required /></label>
    <label className="grid min-w-0 gap-1 font-semibold">Through<input className="field" type="date" name="to" defaultValue={range.to} max={today} required /></label>
    <button className="btn btn-pen" disabled={loading}>Apply dates</button>
    <button className="btn" type="button" disabled={loading} onClick={() => { setError(false); onApply(); }}>Reset dates</button>
    {error && <p role="alert" className="m-0 w-full text-alarm">Choose up to 90 days ending no later than today.</p>}
  </form>;
}

function OperationalPanels({ operations, last, window }: { operations: Metrics['operations']; last: Metrics['operations'] | null; window: Metrics['window'] }) {
  const { appointments, reminders, engagement, completion, completionDefinition } = operations;
  const { outcomes } = reminders;
  return <section className="mt-6" aria-labelledby="operational-metrics">
    <h2 id="operational-metrics" className="text-xl">Clinic activity</h2>
    <div className="grid gap-3 md:grid-cols-3">
      <Activity title="Visits attended" r={appointments.attendance} last={last?.appointments.attendance} detail={`${appointments.noShow} missed, ${appointments.cancelled} cancelled, ${appointments.unrecorded} past and not marked.`} />
      <Activity title="Reminder responses" r={reminders.response} last={last?.reminders.response} detail={`${outcomes.understood} understood, ${outcomes.needsHelp} asked for help, ${outcomes.stop} asked to stop, ${outcomes.noAnswer} no answer, ${outcomes.wrongNumber} wrong number. ${reminders.escalated} passed to staff.`} />
      <Activity title="Patient engagement" r={engagement.engaged} last={last?.engagement.engaged} detail={`${engagement.actions} updates and questions, ${engagement.caregiverActions} of them from family.`} />
    </div>
    <div className="sheet mt-4 p-4"><h3 className="mt-0 mb-1">Care completion by week</h3>
      <Meaning of="Care completion by week">{completionDefinition}</Meaning>
      {completion.length ? <><WeeklyCompletion completion={completion} window={window} />
      <details className="mt-3"><summary className="flex min-h-11 cursor-pointer items-center font-semibold text-pen underline underline-offset-3">Show each day</summary><table className="w-full max-w-xl text-left">
        <thead><tr><th scope="col">Due date</th><th scope="col">Tasks due</th><th scope="col">Confirmed</th></tr></thead>
        <tbody>{completion.map(day => <tr key={day.date} className="border-t border-line"><th scope="row" className="py-2 font-medium"><time dateTime={day.date}>{longDate(day.date)}</time></th><td>{day.due}</td><td>{day.confirmed}</td></tr>)}</tbody>
      </table></details></> : <p className="mb-0">No approved care tasks passed their due date in this period.</p>}
    </div>
  </section>;
}

/** One row per week, Monday to Sunday. The counts are written out, so the bars never carry a value alone. */
function WeeklyCompletion({ completion, window }: { completion: Metrics['operations']['completion']; window: Metrics['window'] }) {
  const weeks: Array<{ from: string; to: string; due: number; confirmed: number }> = [];
  for (let monday = weekStart(window.from); monday <= window.to; monday = addDays(monday, 7)) {
    const [from, to] = [monday < window.from ? window.from : monday, addDays(monday, 6) > window.to ? window.to : addDays(monday, 6)];
    const days = completion.filter((day) => day.date >= from && day.date <= to);
    weeks.push({ from, to, due: days.reduce((n, day) => n + day.due, 0), confirmed: days.reduce((n, day) => n + day.confirmed, 0) });
  }
  const most = Math.max(1, ...weeks.map((week) => week.due));
  const short = (day: string) => longDate(day).replace(/([A-Z][a-z]{2})[a-z]+/, '$1');
  const label = (from: string, to: string) => from === to ? short(from) : dateParts(from).m === dateParts(to).m ? `${dateParts(from).d} to ${short(to)}` : `${short(from)} to ${short(to)}`;
  return <>
    <p aria-hidden="true" className="mt-0 mb-2 flex flex-wrap gap-x-5 gap-y-1 text-[0.95rem]">
      <span className="flex items-center gap-2"><span className="size-3 rounded-sm bg-[#1f8a55]" />Confirmed</span>
      <span className="flex items-center gap-2"><span className="size-3 rounded-sm bg-[#8b95ab]" />Due, not confirmed</span>
    </p>
    <table className="w-full max-w-3xl text-left">
      <thead><tr className="text-[0.95rem]"><th scope="col" className="w-32 pr-2 font-semibold sm:w-40">Week</th><th scope="col" className="w-12 pr-3 text-right font-semibold">Due</th><th scope="col" className="w-20 pr-3 text-right font-semibold">Confirmed</th><td className="hidden min-[360px]:table-cell" /></tr></thead>
      <tbody>{weeks.map((week) => <tr key={week.from} className="border-t border-line">
        <th scope="row" className="py-2 pr-2 font-medium">{label(week.from, week.to)}</th>
        <td className="pr-3 text-right tabular-nums">{week.due}</td>
        <td className="pr-3 text-right font-bold tabular-nums">{week.confirmed}</td>
        <td className="hidden min-[360px]:table-cell"><span aria-hidden="true" className="flex h-4 gap-0.5" title={`${week.confirmed} of ${week.due} confirmed`}>
          {week.confirmed > 0 && <span className="rounded-r bg-[#1f8a55]" style={{ width: `${week.confirmed / most * 100}%` }} />}
          {week.due > week.confirmed && <span className="rounded-r bg-[#8b95ab]" style={{ width: `${(week.due - week.confirmed) / most * 100}%` }} />}
        </span></td>
      </tr>)}</tbody>
    </table>
  </>;
}

function Lead({ label, r, last }: { label: string; r: Ratio; last: Ratio | undefined }) {
  return (
    <div className="max-w-[440px]">
      <p className="m-0 text-lg font-semibold">{label}</p>
      <p className="m-0 text-4xl leading-tight font-bold">{r.num} of {r.den}<span className="text-xl font-semibold text-soft">{share(r)}</span></p>
      <Change now={r} last={last} /><Meaning of={label}>{r.definition}</Meaning>
    </div>
  );
}
function RatioRow({ label, r, extra = '' }: { label: string; r: Ratio; extra?: string }) {
  return <Row label={label} count={r.den ? `${r.num} of ${r.den}${share(r)}` : 'None yet'} text={r.definition} extra={extra} />;
}
function Row({ label, count, text, extra = '' }: { label: string; count: string; text: string; extra?: string }) {
  return (
    <div className="grid gap-x-6 gap-y-1 border-b border-line px-4 py-3 last:border-0 md:grid-cols-[190px_230px_1fr]">
      <dt className="font-bold">{label}</dt>
      <dd className="m-0 font-semibold tabular-nums">{count}</dd>
      <dd className="m-0">{extra && <p className="m-0">{extra}</p>}<Meaning of={label}>{text}</Meaning></dd>
    </div>
  );
}
