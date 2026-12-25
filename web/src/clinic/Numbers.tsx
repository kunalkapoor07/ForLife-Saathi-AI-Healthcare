import { useState } from 'react';
import type { Metrics, Ratio } from '../../../shared/types.ts';
import { dayDiff, longDate } from '../lib/dates.ts';
import { useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { LANG_EN } from './words.ts';

const pct = (r: number | null) => (r === null ? '' : `${Math.round(r * 100)}%`);
const STAGE = { approved: 'Approved', understood: 'Understood', done_reported: 'Patient says done', confirmed: 'Confirmed' };

export function Numbers() {
  const { api, demo, me, tick } = useClinic();
  const [range, setRange] = useState<Metrics['window']>();
  const { data: m, error, loading, reload } = useLoad(() => api.metrics(range), [api, tick, range]);
  if (!m) return error ? <ErrorNote error={error} onRetry={() => void reload()} title="Numbers could not load" /> : <p role="status">Counting…</p>;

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
  const { operations } = m;

  return (
    <>
      <div className="clinic-page-heading"><div><h1>Analytics</h1><p>Care outcomes and follow-up activity for this clinic.</p></div><span className="clinic-report-period"><Icon name="calendar" size={18} /> {longDate(m.window.from)} to {longDate(m.window.to)}</span></div>
      {!demo.persistent && <p className="text-soft">Demo data from fictional patients.</p>}
      <RangePicker key={`${m.window.from}/${m.window.to}`} range={m.window} today={me.today} loading={loading} onApply={setRange} />
          <button className="btn" onClick={() => {
            const rows = [
              ['metric', 'value'], ['window_from', m.window.from], ['window_to', m.window.to],
              ['due_tasks', due], ['confirmed_tasks', confirmed], ['known_outcomes', m.knownOutcome.num],
              ['questions', m.questions.total], ['no_handoff', directQuestions], ['clinic_follow_up', m.questions.handedOff], ['urgent_flags', m.questions.urgent],
              ['appointments_completed', operations.appointments.completed], ['appointments_cancelled', operations.appointments.cancelled], ['appointments_no_show', operations.appointments.noShow],
              ['reminder_attempts', operations.reminders.attempts], ['reminder_responses', operations.reminders.responses], ['reminder_escalations', operations.reminders.escalated],
              ['engaged_patients', operations.engagement.patients], ['engagement_actions', operations.engagement.actions], ['caregiver_actions', operations.engagement.caregiverActions],
              ...operations.completion.flatMap(row => [[`due_${row.date}`, row.due], [`confirmed_${row.date}`, row.confirmed]]),
            ];
            const blob = new Blob([rows.map((row) => row.join(',')).join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href = url; a.download = demo.persistent ? 'saathi-clinic-metrics.csv' : 'saathi-aggregate-demo-metrics.csv'; a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}>Export aggregate CSV</button>
      {error && <ErrorNote error={error} onRetry={() => void reload()} title="These numbers may be out of date" />}

      <OperationalPanels operations={operations} />

      <section aria-labelledby="lead" className="sheet mt-5 p-5">
        <h2 id="lead" className="mt-0 mb-3 text-xl">Do we know what happened?</h2>
        {due === 0 ? <p className="mb-0">No task has reached its due date in this period.{!demo.persistent && ' Use the demo clock to preview later results.'}</p> : (
          <>
            <div className="flex flex-wrap gap-x-12 gap-y-4">
              <Lead label="Known outcome" r={m.knownOutcome} />
              <Lead label="Confirmed" r={m.northStar} />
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

      <h2 className="mt-8 mb-2 text-xl">Other measures</h2>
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
        <p className="mt-4 mb-0 text-sm text-soft">Urgent flags can overlap with clinic follow-ups. The CSV contains aggregate counts only.</p>
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="sheet p-5">
          <h2 className="mt-0 mb-1 text-lg">Where approved tasks stand</h2>
          <p className="mt-0 text-soft">{m.funnelDefinition}</p>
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
          <p className="mt-0 text-soft">{m.activeDaysDefinition}</p>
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
    </>
  );
}

function RangePicker({ range, today, loading, onApply }: { range: Metrics['window']; today: string; loading: boolean; onApply: (range?: Metrics['window']) => void }) {
  const [error, setError] = useState(false);
  return <form className="sheet mt-4 flex flex-wrap items-end gap-3 p-4" onSubmit={event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const from = String(fields.get('from'));
    const to = String(fields.get('to'));
    const valid = from <= to && to <= today && dayDiff(from, to) < 90;
    setError(!valid);
    if (valid) onApply({ from, to });
  }}>
    <label className="grid min-w-0 gap-1 font-semibold">From<input className="field" type="date" name="from" defaultValue={range.from} max={today} required /></label>
    <label className="grid min-w-0 gap-1 font-semibold">Through<input className="field" type="date" name="to" defaultValue={range.to} max={today} required /></label>
    <button className="btn btn-pen" disabled={loading}>Apply dates</button>
    <button className="btn" type="button" disabled={loading} onClick={() => { setError(false); onApply(); }}>Reset dates</button>
    {error && <p role="alert" className="m-0 w-full text-alarm">Choose up to 90 days ending no later than today.</p>}
  </form>;
}

function OperationalPanels({ operations }: { operations: Metrics['operations'] }) {
  const { appointments, reminders, engagement, completion } = operations;
  const closed = appointments.completed + appointments.noShow;
  return <section className="mt-6" aria-labelledby="operational-metrics">
    <h2 id="operational-metrics" className="text-xl">Clinic activity</h2>
    <div className="grid gap-3 md:grid-cols-3">
      <article className="sheet p-4"><h3 className="mt-0">Missed appointments</h3><p className="my-2 text-2xl font-bold">{appointments.noShow} of {closed}</p><p className="mb-0 text-soft">Of visits marked completed or missed. {appointments.cancelled} cancelled.</p></article>
      <article className="sheet p-4"><h3 className="mt-0">Reminder responses</h3><p className="my-2 text-2xl font-bold">{reminders.responses} of {reminders.attempts}</p><p className="mb-0 text-soft">Simulated attempts with a response. {reminders.escalated} escalated.</p></article>
      <article className="sheet p-4"><h3 className="mt-0">Patient engagement</h3><p className="my-2 text-2xl font-bold">{engagement.patients}</p><p className="mb-0 text-soft">Patients with a task action or question. {engagement.caregiverActions} of {engagement.actions} actions came from caregivers.</p></article>
    </div>
    <div className="sheet mt-4 p-4"><h3 className="mt-0">Care completion by due date</h3>
      {completion.length ? <table className="w-full max-w-xl text-left">
        <thead><tr><th scope="col">Due date</th><th scope="col">Tasks due</th><th scope="col">Confirmed</th></tr></thead>
        <tbody>{completion.map(day => <tr key={day.date} className="border-t border-line"><th scope="row" className="py-2 font-medium"><time dateTime={day.date}>{longDate(day.date)}</time></th><td>{day.due}</td><td>{day.confirmed}</td></tr>)}</tbody>
      </table> : <p className="mb-0">No approved care tasks passed their due date in this period.</p>}
    </div>
  </section>;
}

function Lead({ label, r }: { label: string; r: Ratio }) {
  return (
    <div className="max-w-[440px]">
      <p className="m-0 text-lg font-semibold">{label}</p>
      <p className="m-0 text-4xl leading-tight font-bold">{r.num} of {r.den} <span className="text-xl font-semibold text-soft">({pct(r.rate)})</span></p>
      <p className="mt-1 mb-0 text-[0.95rem] text-soft">{r.definition}</p>
    </div>
  );
}
function RatioRow({ label, r, extra = '' }: { label: string; r: Ratio; extra?: string }) {
  return <Row label={label} count={r.den ? `${r.num} of ${r.den} (${pct(r.rate)})` : 'None yet'} text={`${r.definition} ${extra}`.trim()} />;
}
function Row({ label, count, text }: { label: string; count: string; text: string }) {
  return (
    <div className="grid gap-x-6 gap-y-1 border-b border-line px-4 py-3 last:border-0 md:grid-cols-[190px_230px_1fr]">
      <dt className="font-bold">{label}</dt>
      <dd className="m-0 font-semibold tabular-nums">{count}</dd>
      <dd className="m-0">{text}</dd>
    </div>
  );
}
