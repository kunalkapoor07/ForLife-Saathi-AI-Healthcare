import { useState, type ReactNode } from 'react';
import type { Metrics, Ratio } from '../../../shared/types.ts';
import { metricsCsv, SMALL_DAY } from '../../../shared/metricsCsv.ts';
import { addDays, dayDiff, longDate, parts as dateParts, weekStart } from '../lib/dates.ts';
import { useLoad } from '../lib/useLoad.ts';
import { Empty } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { LoadError } from './LoadError.tsx';
import './numbers.css';
import { LANG_EN } from './words.ts';

const pct = (r: number | null) => (r === null ? '' : `${Math.round(r * 100)}%`);
const spanText = (w: Metrics['window']) => `${longDate(w.from)} to ${longDate(w.to)}`;
const things = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
/** The same number of days, ending the day before this period starts. */
const before = (w: Metrics['window']): Metrics['window'] => ({ from: addDays(w.from, -dayDiff(w.to, w.from) - 1), to: addDays(w.from, -1) });
const STAGE = { approved: 'Approved', understood: 'Understood', done_reported: 'Patient says done', confirmed: 'Confirmed' };
const SECTIONS = [
  { id: 'lead', nav: 'Outcomes', title: 'Do we know what happened?' },
  { id: 'obstacles', nav: 'In the way', title: 'What got in the way?' },
  { id: 'weeks', nav: 'By week', title: 'Is it getting better?' },
  { id: 'words', nav: 'Words', title: 'Are the words working?' },
  { id: 'clinic', nav: 'Clinic', title: 'What does the clinic do?' },
  { id: 'ask', nav: 'Ask Saathi', title: 'What did Ask Saathi do?' },
] as const;
type SectionId = typeof SECTIONS[number]['id'];
/** Read now and then, not every week. They open from their heading or from the links on top. */
const FOLDED: SectionId[] = ['clinic', 'ask'];
const titleOf = (id: SectionId) => SECTIONS.find((s) => s.id === id)!.title;

/** Nothing at all was recorded in these dates. One sentence says it, instead of the same one under every heading. */
const nothingIn = (m: Metrics) => {
  const { appointments: a, reminders } = m.operations;
  return m.knownOutcome.den + (m.funnel[0]?.count ?? 0) + m.helpResolved.den + m.questions.total + m.draft.suggested + reminders.attempts
    + a.booked + a.completed + a.cancelled + a.noShow + m.operations.engagement.actions + m.activeDays.filter((d) => d.actions > 0).length === 0;
};

export function Numbers() {
  const { api, demo, me, tick } = useClinic();
  const [range, setRange] = useState<Metrics['window']>();
  const { data: m, error, loading, reload } = useLoad(() => api.metrics(range), [api, tick, range]);
  const earlier = useLoad(() => m ? api.metrics(before(m.window)) : Promise.resolve(null), [api, tick, m?.window.from, m?.window.to]);
  const heading = <div className="clinic-page-heading"><div><h1>Analytics</h1><p>Care outcomes and follow-up activity for this clinic.{!demo.persistent && ' Demo data from fictional patients.'}</p></div></div>;
  if (!m) return <>{heading}{error ? <LoadError error={error} onRetry={reload} what="count the numbers" /> : <NumbersLoading />}</>;

  // Never compare with numbers that belong to another period.
  const last = earlier.data && earlier.data.window.to === before(m.window).to && earlier.data.window.from === before(m.window).from ? earlier.data : null;
  // A period that has not ended can still fill up. A past one cannot.
  const noneDue = m.window.to >= me.today ? 'None due yet' : 'None due';

  return (
    <>
      {heading}
      <PeriodBar range={m.window} today={me.today} loading={loading} onApply={setRange} definitions={definitionsOf(m)} onExport={() => downloadCsv(m, demo.persistent ? 'saathi-clinic-metrics.csv' : 'saathi-aggregate-demo-metrics.csv')} />
      {error && <LoadError error={error} onRetry={reload} what="count the numbers for the dates you chose" old={spanText(m.window)} />}
      {nothingIn(m) ? (
        <div className="mt-6"><Empty icon="chart" title="Nothing to count in these dates">No plan was approved, no task fell due, and there were no visits, reminders or questions. Numbers appear here as the clinic works in Saathi.</Empty></div>
      ) : <>
      <nav aria-label="On this page" className="num-nav sticky">
        {SECTIONS.map((s) => <a key={s.id} href={`#${s.id}`} onClick={() => { if (FOLDED.includes(s.id)) document.querySelector(`#${s.id} > details`)?.setAttribute('open', ''); }}>{s.nav}</a>)}
      </nav>
      <div aria-busy={loading} className={loading ? 'opacity-60' : undefined}>
        <Outcomes m={m} last={last} clock={!demo.persistent} />
        <Obstacles m={m} last={last} />
        <Weeks m={m} last={last} today={me.today} />
        <Words m={m} last={last} noneDue={noneDue} />
        <Activity m={m} last={last} />
        <AskSaathi m={m} />
      </div>
      </>}
    </>
  );
}

/** Grey shapes where the period, the lead answer and its two numbers will stand. */
function NumbersLoading() {
  return <div aria-busy="true">
    <p role="status" className="sr-only">Counting…</p>
    <div aria-hidden="true">
      <span className="bone mt-4 h-11 w-full max-w-[640px]" />
      <div className="num-lead sheet mt-14"><span className="bone h-7 w-1/2" /><div className="num-lead-pair"><span className="bone h-20" /><span className="bone h-20" /></div><span className="bone mt-5 h-10 w-full" /><span className="bone mt-4 h-12 w-3/4" /></div>
    </div>
  </div>;
}

type Part = { m: Metrics; last: Metrics | null };

function Outcomes({ m, last, clock }: Part & { clock: boolean }) {
  const due = m.knownOutcome.den;
  const confirmed = m.northStar.num;
  const parts = [
    { key: 'done', name: 'Confirmed', n: confirmed, detail: `${m.northStar.confirmedHere} here, ${m.northStar.confirmedElsewhere} elsewhere` },
    { key: 'known', name: 'Not done, reason known', n: Math.max(0, m.knownOutcome.num - confirmed), detail: `${m.knownOutcome.helpAsked} asked for help, ${m.knownOutcome.declined} said no, ${m.knownOutcome.unreachable} cannot be reached` },
    { key: 'unknown', name: 'Clinic does not know yet', n: Math.max(0, due - m.knownOutcome.num), detail: 'Not confirmed, and no reason recorded' },
  ];
  return (
    <section id="lead" aria-labelledby="lead-title" className="num-lead sheet">
      <h2 id="lead-title">{titleOf('lead')}</h2>
      {due === 0 ? <p className="mb-0">No task has reached its due date in this period.{clock && ' Use the demo clock to preview later results.'}</p> : (
        <>
          <p className="mt-0 text-soft">Out of {things(due, 'approved task')} whose due date has passed.</p>
          <div className="num-lead-pair">
            <Lead label="Known outcome" r={m.knownOutcome} last={last?.knownOutcome} />
            <Lead label="Confirmed" r={m.northStar} last={last?.northStar} />
          </div>
          <div aria-hidden="true" className="num-whole">
            {parts.filter((p) => p.n > 0).map((p) => <span key={p.key} data-tone={p.key} title={`${p.name}: ${p.n} of ${due}`} style={{ flexGrow: p.n }}>{p.n / due >= 0.08 && p.n}</span>)}
          </div>
          <ul className="num-key">
            {parts.map((p) => <li key={p.key}><span aria-hidden="true" className="num-swatch" data-tone={p.key} /><span><strong>{p.name}: {p.n}</strong><span className="block text-[0.95rem] text-soft">{p.detail}</span></span></li>)}
          </ul>
        </>
      )}
    </section>
  );
}

function Obstacles({ m, last }: Part) {
  const { den: due, num, helpAsked, declined, unreachable } = m.knownOutcome;
  const open = Math.max(0, due - m.northStar.num);
  const help = m.helpResolved;
  return (
    <Question id="obstacles" note="Due tasks that the clinic has not confirmed, by the reason on record.">
      {due === 0 ? <p className="mt-0">No task was due, so nothing is held up.</p> : open === 0 ? <p className="mt-0">Nothing. Every due task is confirmed.</p> : <>
        <p className="mt-0"><strong>{open} of {due}</strong> due {due === 1 ? 'task is' : 'tasks are'} not confirmed.</p>
        <Bars most={due} rows={([
          { name: 'Asked for help', n: helpAsked, of: due, tone: 'known' },
          { name: 'Said no', n: declined, of: due, tone: 'known' },
          { name: 'Cannot be reached', n: unreachable, of: due, tone: 'known' },
          { name: 'Not known yet', n: Math.max(0, due - num), of: due, tone: 'unknown' },
        ] as const).map((row) => ({ ...row, value: row.n || 'None' }))} />
      </>}
      <div className="num-split">
        <Fact title="Help requests settled" r={help} last={last?.helpResolved} none="None asked">
          {help.den > 0 && <p>{help.medianHours === null ? 'Nothing is settled yet, so there is no median time.' : `Median time to settle: ${things(Math.round(help.medianHours * 10) / 10, 'hour')}.`}</p>}
        </Fact>
      </div>
    </Question>
  );
}

function Weeks({ m, last, today }: Part & { today: string }) {
  const { completion } = m.operations;
  return (
    <Question id="weeks" note="Tasks by the week they were due, and how many are confirmed now. Recent weeks have had less time.">
      <h3>Care completion by week</h3>
      {completion.length ? <>
        <WeeklyCompletion completion={completion} window={m.window} today={today} />
        <div className="num-notes"><details><summary className="num-more">Show each day</summary><table className="num-table">
          <thead><tr><th scope="col">Due date</th><th scope="col">Tasks due</th><th scope="col">Confirmed</th></tr></thead>
          <tbody>{completion.map((day) => <tr key={day.date}><th scope="row"><time dateTime={day.date}>{longDate(day.date)}</time></th><td>{day.due}</td><td>{day.confirmed}</td></tr>)}</tbody>
        </table></details></div>
      </> : <><p className="mt-0">No approved care tasks passed their due date in this period.</p></>}
      <div className="num-split">
        <Fact title="Confirmed on time" r={m.onTime} last={last?.onTime} none="None due" />
      </div>
    </Question>
  );
}

function Words({ m, last, noneDue }: Part & { noneDue: string }) {
  const most = Math.max(1, ...m.byLanguage.map((b) => b.den));
  const approved = m.funnel[0]?.count ?? 0;
  return (
    <Question id="words" note="If one language is behind, the words may not be working for those patients.">
      <h3>Confirmed, by the patient’s language</h3>
      <Bars most={most} rows={m.byLanguage.map((b) => ({ name: LANG_EN[b.language], n: b.num, of: b.den, tone: 'done', value: b.den ? <>{b.num} of {b.den}{share(b)}</> : noneDue }))} />
      <h3 className="mt-7">Where approved tasks stand</h3>
      {approved === 0 ? <p className="mt-0">No task was approved in this period.</p>
        : <Bars most={approved} rows={m.funnel.map((f) => ({ name: STAGE[f.stage], n: f.count, of: approved, tone: 'plain', value: f.count || 'None yet' }))} />}
      <div className="num-split">
        <Fact title="Patient said it was clear" r={m.understood} last={last?.understood} none="None approved">
          {m.understood.num > 0 && <p>{m.understood.byPhone} of these said so on a phone call.</p>}
        </Fact>
      </div>
    </Question>
  );
}

function Activity({ m, last }: Part) {
  const { appointments: visits, reminders, engagement } = m.operations;
  const { outcomes } = reminders;
  const before = last?.operations;
  const anyVisit = visits.booked + visits.completed + visits.cancelled + visits.noShow > 0;
  return (
    <Question id="clinic" note="Visits, reminders and the days staff worked in Saathi.">
      <div className="num-split">
        <Fact title="Visits attended" r={visits.attendance} last={before?.appointments.attendance} none={anyVisit ? 'None marked yet' : 'No visits'}>
          {anyVisit && <Counts rows={[['Missed', visits.noShow], ['Cancelled', visits.cancelled], ['Past and not marked', visits.unrecorded]]} />}
        </Fact>
        <Fact title="Reminder responses" r={reminders.response} last={before?.reminders.response} none="No attempts">
          {reminders.attempts > 0 && <Counts rows={[['Understood', outcomes.understood], ['Asked for help', outcomes.needsHelp], ['Asked to stop', outcomes.stop], ['No answer', outcomes.noAnswer], ['Wrong number', outcomes.wrongNumber], ['Passed to staff', reminders.escalated]]} />}
        </Fact>
        <Fact title="Patient engagement" r={engagement.engaged} last={before?.engagement.engaged} none="No patients on the list">
          {engagement.engaged.den > 0 && <Counts rows={[['Updates and questions', engagement.actions], ['Of these, from family', engagement.caregiverActions]]} />}
        </Fact>
      </div>
      <DaysUsed m={m} />
    </Question>
  );
}

function DaysUsed({ m }: { m: Metrics }) {
  const days = m.activeDays;
  const used = days.filter((d) => d.actions > 0).length;
  const most = Math.max(1, ...days.map((d) => d.actions));
  const busiest = days.find((d) => d.actions === most);
  return <>
    <h3 className="mt-7">Days the clinic used Saathi</h3>
    <p className="mt-0"><strong>{used} of the last {things(days.length, 'day')}</strong> of this period had at least one action.{busiest && ` The busiest was ${longDate(busiest.date)}, with ${things(busiest.actions, 'action')}.`}</p>
    {used > 0 && <>
      <div aria-hidden="true" className="num-days">{days.map((d) => <span key={d.date} title={`${longDate(d.date)}: ${things(d.actions, 'action')}`}><i style={{ height: `${(d.actions / most) * 100}%` }} /></span>)}</div>
      <p aria-hidden="true" className="mt-1 mb-0 flex max-w-xl justify-between text-[0.95rem] text-soft"><span>{longDate(days[0]!.date)}</span>{days.length > 1 && <span>{longDate(days.at(-1)!.date)}</span>}</p>
    </>}
    <div className="num-notes">
      {used > 0 && <details><summary className="num-more">Show actions each day</summary><table className="num-table">
        <thead><tr><th scope="col">Day</th><th scope="col">Actions</th></tr></thead>
        <tbody>{days.map((d) => <tr key={d.date}><th scope="row"><time dateTime={d.date}>{longDate(d.date)}</time></th><td>{d.actions || 'None'}</td></tr>)}</tbody>
      </table></details>}
    </div>
  </>;
}

function AskSaathi({ m }: { m: Metrics }) {
  const { total, handedOff, urgent } = m.questions;
  const direct = Math.max(0, total - handedOff);
  const { draft } = m;
  const value = (n: number) => n === 0 ? 'None' : `${n} of ${total}${share({ num: n, den: total, rate: n / total })}`;
  return (
    <Question id="ask" note="Questions from patients and family, and tasks drafted from the doctor’s notes.">
      <h3>Patient questions</h3>
      {total === 0 ? <p className="mt-0">No questions were asked in this period.</p> : <>
        <p className="mt-0"><strong>{things(total, 'question')}</strong> asked.</p>
        <Bars most={total} rows={[
          { name: 'Answered without the clinic', n: direct, of: total, tone: 'plain', value: value(direct) },
          { name: 'Passed to the clinic', n: handedOff, of: total, tone: 'known', value: value(handedOff) },
        ]} />
        <p><strong>Urgent flags: {urgent || 'none'}.</strong> An urgent question can also be one passed to the clinic, so do not add these together.</p>
      </>}

      <h3 className="mt-7">Draft tasks</h3>
      {draft.suggested === 0 ? <p className="mt-0">No tasks were drafted from notes in this period.</p> : <>
        <p className="mt-0"><strong>{things(draft.suggested, 'task')}</strong> drafted for the doctor to check.</p>
        <Bars most={draft.suggested} rows={([['Kept as drafted', draft.approvedUnchanged], ['Edited', draft.edited], ['Removed', draft.removed], ['Waiting for the doctor', draft.pending]] as const).map(([name, n]) => ({ name, n, of: draft.suggested, tone: 'plain', value: n || 'None' }))} />
      </>}

      <p className="mt-7 mb-0"><strong>Staff minutes saved:</strong> Not measured. The app cannot see how long staff spend.</p>
    </Question>
  );
}

function Question({ id, note, children }: { id: SectionId; note: string; children: ReactNode }) {
  if (FOLDED.includes(id)) return (
    <section id={id} aria-labelledby={`${id}-title`} className="num-section">
      <details className="clinic-fold num-fold">
        <summary><span><h2 id={`${id}-title`}>{titleOf(id)}</h2><span className="text-soft">{note}</span></span></summary>
        <div className="min-w-0">{children}</div>
      </details>
    </section>
  );
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="num-section">
      <div><h2 id={`${id}-title`}>{titleOf(id)}</h2><p className="mt-0 text-soft">{note}</p></div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

type Tone = 'done' | 'known' | 'unknown' | 'plain';
/** The filled part is the count, the outline is everything it is out of. Name and count are written on the same row. */
function Bars({ rows, most }: { rows: Array<{ name: string; n: number; of: number; value: ReactNode; tone: Tone }>; most: number }) {
  return (
    <ul className="num-bars">{rows.map((row) => (
      <li key={row.name}>
        <span className="num-bar-name">{row.name}</span>
        <strong className="num-bar-value">{row.value}</strong>
        <span aria-hidden="true" className="num-bar">{row.of > 0 && <span className="num-track" title={`${row.name}: ${row.n} of ${row.of}`} style={{ width: `${(row.of / most) * 100}%` }}>{row.n > 0 && <span className="num-fill" data-tone={row.tone} style={{ width: `${(row.n / row.of) * 100}%` }} />}</span>}</span>
      </li>
    ))}</ul>
  );
}

function Counts({ rows }: { rows: Array<[string, number]> }) {
  return <dl className="num-counts">{rows.map(([name, n]) => <div key={name}><dt>{name}</dt><dd>{n || 'None'}</dd></div>)}</dl>;
}

function downloadCsv(m: Metrics, name: string) {
  const url = URL.createObjectURL(new Blob([metricsCsv(m)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


/** Below this many, a percentage says more than the numbers do. */
const FEW = 20;
const share = (r: Pick<Ratio, 'num' | 'den' | 'rate'>) => r.den >= FEW ? ` (${pct(r.rate)})` : '';

/** This period next to the one before it, always with the counts, because a clinic’s numbers are small. */
function Change({ now, last }: { now: Ratio; last: Ratio | undefined }) {
  if (!last || last.rate === null) return null;
  // With a handful of tasks one answer moves the rate by many points, so only the counts are shown.
  const few = Math.min(now.den, last.den) < FEW;
  const earlier = `${last.num} of ${last.den}${few ? '' : ` (${pct(last.rate)})`} in the period before`;
  if (now.rate === null || few) return <p className="my-1 text-[0.95rem] text-soft">{earlier}{now.rate !== null && '. Too few to compare.'}</p>;
  const points = Math.round(now.rate * 100) - Math.round(last.rate * 100);
  return <p className="my-1 text-[0.95rem]"><strong>{points === 0 ? 'No change' : `${points > 0 ? 'Up' : 'Down'} ${Math.abs(points)} ${Math.abs(points) === 1 ? 'point' : 'points'}`}</strong> <span className="text-soft">from {earlier}</span></p>;
}

function Fact({ title, r, last, none, children }: { title: string; r: Ratio; last: Ratio | undefined; none: string; children?: ReactNode }) {
  return (
    <div className="num-fact">
      <div>
        <h3>{title}</h3>
        <p className="num-figure">{r.den ? <>{r.num} of {r.den}<small>{share(r)}</small></> : none}</p>
      </div>
      <div>
        {(r.den > 0 || !!last?.den) && <Change now={r} last={last} />}
        {children}
      </div>
    </div>
  );
}

function Lead({ label, r, last }: { label: string; r: Ratio; last: Ratio | undefined }) {
  return (
    <div className="min-w-0">
      <p className="m-0 text-lg font-semibold">{label}</p>
      <p className="num-hero">{r.num} of {r.den}<small>{share(r)}</small></p>
      <Change now={r} last={last} />
    </div>
  );
}

/** Every number of this page, in the order it appears, with the words that come with the number. */
const definitionsOf = (m: Metrics): Array<[string, string]> => [
  ['Known outcome', m.knownOutcome.definition],
  ['Confirmed', m.northStar.definition],
  ['Help requests settled', m.helpResolved.definition],
  ['Care completion by week', m.operations.completionDefinition],
  ['Confirmed on time', m.onTime.definition],
  ['Where approved tasks stand', m.funnelDefinition],
  ['Patient said it was clear', m.understood.definition],
  ['Visits attended', m.operations.appointments.attendance.definition],
  ['Reminder responses', m.operations.reminders.response.definition],
  ['Patient engagement', m.operations.engagement.engaged.definition],
  ['Days the clinic used Saathi', m.activeDaysDefinition],
  ['Patient questions', m.questions.definition],
  ['Draft tasks', m.draft.definition],
  ['Staff minutes saved', m.staffMinutes.definition],
];

function PeriodBar({ range, today, loading, definitions, onApply, onExport }: { definitions: Array<[string, string]>;  range: Metrics['window']; today: string; loading: boolean; onApply: (range?: Metrics['window']) => void; onExport: () => void }) {
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const [how, setHow] = useState(false);
  const quick = [
    { name: 'Last 7 days', from: addDays(today, -6) },
    { name: 'Last 30 days', from: addDays(today, -29) },
    { name: 'This month', from: `${today.slice(0, 7)}-01` },
  ];
  return <div className="num-period">
    <div className="num-period-line">
      <p className="num-period-now"><Icon name="calendar" size={18} /><span className="sr-only">Period: </span>{spanText(range)}</p>
      <div role="group" aria-label="Quick periods" className="segmented">{quick.map(({ name, from }) =>
        <button key={name} type="button" aria-pressed={range.from === from && range.to === today} disabled={loading} onClick={() => { setError(false); onApply({ from, to: today }); }}>{name}</button>)}</div>
      <button type="button" className="btn" aria-expanded={open} onClick={() => { setError(false); setOpen(!open); }}>Choose dates</button>
      <button type="button" className="btn num-export" onClick={onExport}><Icon name="file" size={18} />Export aggregate CSV</button>
    </div>
    {open && <form key={`${range.from}/${range.to}`} className="num-dates" onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const from = String(fields.get('from'));
      const to = String(fields.get('to'));
      const valid = from <= to && to <= today && dayDiff(to, from) < 90;
      setError(!valid);
      if (valid) onApply({ from, to });
    }}>
      <label>From<input className="field" type="date" name="from" defaultValue={range.from} max={today} required /></label>
      <label>Through<input className="field" type="date" name="to" defaultValue={range.to} max={today} required /></label>
      <button className="btn btn-pen" disabled={loading}>Apply dates</button>
      <button className="btn" type="button" disabled={loading} onClick={() => { setError(false); onApply(); }}>Reset dates</button>
      {error && <p role="alert" className="m-0 w-full text-alarm">Choose up to 90 days ending no later than today.</p>}
    </form>}
    <details onToggle={(event) => setHow(event.currentTarget.open)}><summary className="num-more">How these are counted</summary>
      <p className="mt-0 max-w-[75ch] text-soft">Both dates are included, midnight to midnight in India. A task counts from the day after its due date. Results are shown as they stand now, so a period can change when staff confirm something later. The period before it has had more time to be confirmed, so read small changes with care.</p>
      <p className="max-w-[75ch] text-soft">The CSV file holds counts and their definitions, with no names, notes or questions. Days with fewer than {SMALL_DAY} tasks due are added together.</p>
      {/* Written out only when open, so each name stands on the page once. */}
      {how && <dl className="num-meanings">{definitions.map(([name, words]) => <div key={name}><dt>{name}</dt><dd>{words}</dd></div>)}</dl>}
    </details>
  </div>;
}

/** One entry per week, Monday to Sunday: rows on a phone, columns where there is room. Every count is written out. */
function WeeklyCompletion({ completion, window, today }: { completion: Metrics['operations']['completion']; window: Metrics['window']; today: string }) {
  const weeks: Array<{ from: string; to: string; running: boolean; due: number; confirmed: number }> = [];
  for (let monday = weekStart(window.from); monday <= window.to; monday = addDays(monday, 7)) {
    const sunday = addDays(monday, 6);
    const [from, to] = [monday < window.from ? window.from : monday, sunday > window.to ? window.to : sunday];
    const days = completion.filter((day) => day.date >= from && day.date <= to);
    weeks.push({ from, to, running: today <= sunday, due: days.reduce((n, day) => n + day.due, 0), confirmed: days.reduce((n, day) => n + day.confirmed, 0) });
  }
  const most = Math.max(1, ...weeks.map((week) => week.due));
  const short = (day: string) => longDate(day).replace(/([A-Z][a-z]{2})[a-z]+/, '$1');
  const label = (from: string, to: string) => from === to ? short(from) : dateParts(from).m === dateParts(to).m ? `${dateParts(from).d} to ${short(to)}` : `${short(from)} to ${short(to)}`;
  return <div className="num-weeks">
    <p aria-hidden="true" className="num-legend">
      <span><span className="num-swatch" data-tone="done" />Confirmed</span>
      <span><span className="num-swatch" data-tone="rest" />Due, not confirmed</span>
    </p>
    <ol>{weeks.map((week) => <li key={week.from}>
      <span className="num-week-name">{label(week.from, week.to)}{week.running && <span className="num-week-now">Still running</span>}</span>
      <span className="num-week-plot">
        <span className="num-week-value">{week.due ? <><strong>{week.confirmed} of {week.due}</strong><span className="sr-only"> confirmed</span></> : week.running ? 'None due yet' : 'None due'}</span>
        {week.due > 0 && <span aria-hidden="true" className="num-stack" title={`${week.confirmed} of ${week.due} confirmed`} style={{ '--size': week.due / most } as React.CSSProperties}>
          {week.confirmed > 0 && <span data-tone="done" style={{ flexGrow: week.confirmed }} />}
          {week.due > week.confirmed && <span data-tone="rest" style={{ flexGrow: week.due - week.confirmed }} />}
        </span>}
      </span>
    </li>)}</ol>
  </div>;
}
