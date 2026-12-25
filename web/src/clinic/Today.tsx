import { useEffect, useState } from 'react';
import {call} from '../lib/http.ts';
import type { ContactOutcome, NextAction, StaffRole, TaskState, WorklistItem } from '../../../shared/types.ts';
import { longDate, relDays, stamp, weekday } from '../lib/dates.ts';
import { go, Link, useSearch } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote, Leaf, Sheet } from '../ui/common.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { CallSheet, EditTaskSheet, MessageSheet, MoveSheet, type TaskRef } from './TaskSheets.tsx';
import { GROUPS, groupOf, HELP, LANG_EN, LIVES, OUTCOME, type Group } from './words.ts';

type Open =
  | { kind: 'call'; item: WorklistItem; prefer?: ContactOutcome }
  | { kind: 'message'; item: WorklistItem }
  | { kind: 'move'; item: WorklistItem; to: TaskState; noteRequired?: boolean; heading?: string; hint?: string }
  | { kind: 'answer'; item: WorklistItem }
  | { kind: 'date'; item: WorklistItem };

const NEXT: Record<NextAction, string> = {
  call_now: 'Call now',
  call: 'Call',
  arrange: 'Call and arrange',
  try_other_time: 'Try calling again',
  answer: 'Call and answer',
  confirm: 'Confirm it was done',
  mark_received: 'Add the report',
  review: 'Read the report',
  close: 'Close the task',
  approve_plan: 'Check and approve plan',
  set_date: 'Set a date',
};
const DOCTOR_ONLY: NextAction[] = ['review', 'approve_plan', 'set_date'];
type FollowUpFilter = 'all' | 'attention' | 'callbacks' | Group;
type Callback = { id: string; patient_id: string; name: string; phone: string; created_at: string };

function Metric({ icon, label, value, detail }: { icon: IconName; label: string; value: number | string; detail: string }) {
  return <><span className="clinic-metric-icon"><Icon name={icon} size={21} /></span><span className="clinic-metric-label">{label}</span><strong className="clinic-metric-value">{value}</strong><span className="clinic-metric-detail">{detail}</span></>;
}

const ref = (i: WorklistItem): TaskRef => ({ taskId: i.taskId ?? '', title: i.title, patientName: i.patientName, phone: i.phone, language: i.language, ...(i.familyContact ? { familyContact: i.familyContact } : {}) });

export function Today({ inbox = false }: { inbox?: boolean }) {
  const { api, tick, role, say, demo } = useClinic();
  const { data, error, reload, loading } = useLoad(() => api.worklist(), [api, tick]);
  const [open, setOpen] = useState<Open | null>(null);
  const people=useLoad(()=>api.patients(),[api,tick]);
  const appointments=useLoad(()=>api.appointments(),[api,tick]);
  const callbacks = useLoad(() => call<{ callbacks: Callback[] }>('GET','/api/clinic/operations/callbacks',demo.sessions[role]), [demo,role,tick]);

  const requested = new URLSearchParams(useSearch()).get('followup');
  const linkedFilter: FollowUpFilter = requested === 'urgent' || requested === 'callbacks' || requested === 'attention' ? requested : inbox ? 'attention' : 'all';
  const [filter, setFilter] = useState<FollowUpFilter>(linkedFilter);
  const [whose, setWhose] = useState<'all' | StaffRole>('all');
  const [search, setSearch] = useState('');
  useEffect(() => setFilter(linkedFilter), [linkedFilter]);
  const act = useAction();

  if (!data) return error ? <ErrorNote error={error} onRetry={() => void reload()} title="The list could not load" /> : <p role="status">Loading today’s list…</p>;

  const done = (m: string) => { setOpen(null); say(m); void reload(); };
  const searchWords = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const items = data.items.filter((item) => {
    const group = groupOf(item);
    const matchesFilter = filter === 'all' || group === filter || (filter === 'attention' && ['urgent', 'help', 'doctor'].includes(group));
    const searchable = `${item.patientName} ${item.title}`.toLocaleLowerCase();
    return matchesFilter && (whose === 'all' || item.assignee === whose) && searchWords.every((word) => searchable.includes(word));
  });
  const urgent = data.items.filter((item) => groupOf(item) === 'urgent').length;
  const callbackRows = ['all', 'attention', 'callbacks'].includes(filter) ? (callbacks.data?.callbacks ?? []).filter(row => searchWords.every(word => row.name.toLocaleLowerCase().includes(word))) : [];
  const isFiltered = filter !== 'all' || whose !== 'all' || searchWords.length > 0;
  const clearFilters = () => { setFilter('all'); setWhose('all'); setSearch(''); };
  const showUrgent = () => { clearFilters(); setFilter('urgent'); document.getElementById('clinic-followups')?.focus(); };

  // The doctor may accept a test done elsewhere without a report. The coordinator has to add the report.
  const outsideTest = (i: WorklistItem) => i.kind === 'test' && i.state === 'done_elsewhere' && i.nextAction === 'confirm';
  const actionOf = (i: WorklistItem): NextAction => (role === 'coordinator' && outsideTest(i) ? 'mark_received' : i.nextAction);

  function next(i: WorklistItem) {
    const p = `/clinic/patients/${i.patientId}`;
    switch (actionOf(i)) {
      case 'approve_plan': return go(`${p}/plan?draft=${i.planId ?? ''}`);
      case 'review': return go(`${p}/report?task=${i.taskId ?? ''}`);
      case 'mark_received': return go(`${p}/report?task=${i.taskId ?? ''}`);
      case 'confirm': return setOpen({ kind: 'move', item: i, to: 'confirmed', noteRequired: outsideTest(i), hint: i.state === 'done_elsewhere' ? 'Done at another place. If you know where and when, add it to the note.' : 'Only confirmed tasks count as finished.' });
      case 'close': return setOpen({ kind: 'move', item: i, to: 'confirmed', heading: 'Close the task?', hint: 'The doctor has read the report. Closing it counts it as finished.' });
      case 'set_date': return setOpen({ kind: 'date', item: i });
      case 'arrange': return setOpen({ kind: 'call', item: i, prefer: 'arranged' });
      case 'answer': case 'call_now': return i.messageId ? setOpen({ kind: 'answer', item: i }) : setOpen({ kind: 'call', item: i });
      default:
        // The script page records the patient's own answer, which is what moves the task on.
        return i.taskId && i.state && ['approved', 'understood', 'arranged', 'needs_help'].includes(i.state) ? go(`${p}/call?task=${i.taskId}`) : setOpen({ kind: 'call', item: i });
    }
  }
  const assign = (i: WorklistItem) => {
    const to: StaffRole = i.assignee === 'doctor' ? 'coordinator' : 'doctor';
    void act.run(async () => { await api.patchTask(i.taskId!, { assignee: to }); say(`Given to the ${to}.`); await reload(); });
  };

  return (
    <>
      <div className="clinic-page-heading">
        <div>
          <p className="clinic-page-date"><Icon name="calendar" size={17} />{weekday(data.today)}, {longDate(data.today)}</p>
          <h1>Today</h1>
        </div>
        <div className="flex flex-wrap gap-2"><Link to="/clinic/appointments?book=1" className="btn"><Icon name="calendar"/> Book appointment</Link><Link to="/clinic/patients?add=1" className="btn btn-pen"><Icon name="plus"/> Add patient</Link></div>
      </div>
      {urgent > 0 && <section className="clinic-banner clinic-urgent"><Icon name="alert" size={23} /><div><h2>{urgent} urgent {urgent === 1 ? 'follow-up' : 'follow-ups'}</h2><p>Review these first.</p></div><button className="btn btn-urgent" onClick={showUrgent}>View urgent</button></section>}
      <section className="sheet clinic-queue-tools" aria-labelledby="clinic-followups">
        <div><h2 id="clinic-followups" tabIndex={-1}>Follow-ups</h2><p>Sorted by clinical priority.</p></div>
        <div className="clinic-filter-form">
          <label className="clinic-search"><span>Search follow-ups</span><span className="clinic-search-field"><Icon name="search" size={18} /><input className="field" type="search" value={search} placeholder="Patient name or task" onChange={(event) => setSearch(event.target.value)} /></span></label>
          <label>Filter<select className="field" value={filter} onChange={(event) => setFilter(event.target.value as FollowUpFilter)}><option value="all">All follow-ups</option><option value="attention">Needs attention</option><option value="callbacks">Callbacks</option>{GROUPS.map((group) => <option key={group.id} value={group.id}>{group.id === 'late' ? 'Overdue' : group.title}</option>)}</select></label>
          <label>Assigned to<select className="field" disabled={filter === 'callbacks'} value={whose} onChange={(event) => setWhose(event.target.value as 'all' | StaffRole)}><option value="all">Everyone</option><option value="doctor">Doctor</option><option value="coordinator">Coordinator</option></select></label>
        </div>
        <div className="clinic-filter-status"><p role="status">{items.length + callbackRows.length} of {data.items.length + (callbacks.data?.callbacks.length ?? 0)} follow-ups</p>{isFiltered && <button className="btn btn-plain" onClick={clearFilters}>Clear filters</button>}</div>
      </section>
      {error && <ErrorNote error={error} onRetry={() => void reload()} title="The list may be out of date" />}
      {act.error && <ErrorNote error={act.error} />}

      {callbacks.error && <ErrorNote error={callbacks.error} onRetry={() => void callbacks.reload()} title="Callbacks could not load" />}
      {items.length === 0 && callbackRows.length === 0 && !callbacks.loading && (
        <div className="sheet mt-8 max-w-[640px] p-6">
          <h2 className="mt-0 text-xl">{isFiltered ? 'No matching follow-ups' : 'You’re caught up'}</h2>
          <p>{isFiltered ? 'Try a different search or clear the filters.' : 'New follow-ups appear here as patients respond or tasks come due.'}</p>
          {isFiltered ? <button className="btn" onClick={clearFilters}>Show all follow-ups</button> : <Link to="/clinic/patients" className="btn">See all patients</Link>}
        </div>
      )}

      <div aria-busy={loading}>
        {GROUPS.map((g) => {
          const rows = items.filter((i) => groupOf(i) === g.id);
          if (!rows.length) return null;
          return (
            <section key={g.id} aria-labelledby={`g-${g.id}`} className="clinic-queue-group" data-priority={g.id}>
              <div className="clinic-queue-group-heading">
                <h2 id={`g-${g.id}`} className="m-0 flex items-center gap-2 text-xl">{g.id === 'urgent' && <Icon name="alert" size={22} />}{g.title} ({rows.length})</h2>
                <p className="m-0 text-[0.95rem]">{g.hint}</p>
              </div>
              <ul className="m-0 list-none bg-white p-0">
                {rows.map((i) => (
                  <li key={i.key} data-testid="work-row" className="clinic-work-row grid grid-cols-[48px_minmax(0,1fr)] gap-x-3 gap-y-3 px-3 py-4 md:grid-cols-[58px_minmax(0,1fr)_minmax(200px,31%)] md:px-4">
                    {i.type !== 'task' ? <span className={`grid h-[58px] place-items-center rounded-lg border-[1.5px] bg-white ${g.id === 'urgent' ? 'border-alarm text-alarm' : 'border-pen text-pen'}`}><Icon name={g.id === 'urgent' ? 'alert' : i.type === 'plan' ? 'list' : 'help'} size={28} /></span> : <Leaf date={i.dueOn} tone={i.daysOverdue > 0 ? 'late' : 'plain'} />}
                    <div className="min-w-0">
                      <p className="m-0 flex flex-wrap items-baseline gap-x-3">
                        <Link to={`/clinic/patients/${i.patientId}`} className="text-lg font-bold">{i.patientName}</Link>
                        <span className="text-[0.95rem] text-soft">{i.age} years, {LANG_EN[i.language]}, {LIVES[i.livesWith].toLowerCase()}</span>
                      </p>
                      <p className="m-0 font-semibold">{i.title}{i.dueOn && i.type === 'task' && g.id !== 'late' && <span className="font-normal"> ({relDays(i.dueOn, data.today)})</span>}</p>
                      <p className="mt-1 mb-0">{i.reasonText}</p>
                      {i.helpNote && <p className="m-0">“{i.helpNote}”</p>}
                      {i.lastContactAt && <p className="m-0 text-[0.95rem] text-soft">Last contact {stamp(i.lastContactAt)}{i.lastContactOutcome ? `: ${OUTCOME[i.lastContactOutcome].toLowerCase()}` : ''}.</p>}
                    </div>
                    <div className="col-span-2 flex flex-col gap-1 md:col-span-1">
                      {DOCTOR_ONLY.includes(actionOf(i)) && role !== 'doctor' ? (
                        <p className="m-0 rounded-lg bg-wash px-3 py-2 text-center font-semibold">Waiting for the doctor</p>
                      ) : (
                        <button className={`btn min-h-11 w-full ${actionOf(i) === 'confirm' || actionOf(i) === 'close' ? 'btn-done' : i.nextAction === 'call_now' ? 'btn-urgent' : 'btn-pen'}`} onClick={() => next(i)}>
                          {['call', 'call_now', 'arrange', 'answer', 'try_other_time'].includes(i.nextAction) && <Icon name="phone" size={18} />}{NEXT[actionOf(i)]}
                        </button>
                      )}
                      {i.taskId && i.type === 'task' && (
                        <details className="clinic-row-actions">
                          <summary>More actions</summary>
                          <div className="flex flex-wrap justify-center">
                          {i.nextAction !== 'arrange' && <button className="btn btn-plain px-1.5 text-[0.9rem]" onClick={() => setOpen({ kind: 'call', item: i })}>Log contact</button>}
                          <button className="btn btn-plain px-1.5 text-[0.9rem]" onClick={() => setOpen({ kind: 'message', item: i })}>WhatsApp</button>
                          <button className="btn btn-plain px-1.5 text-[0.9rem]" disabled={act.busy} onClick={() => assign(i)}>Give to {i.assignee === 'doctor' ? 'coordinator' : 'doctor'}</button>
                          </div>
                        </details>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      {callbackRows.length > 0 && <section aria-labelledby="clinic-callbacks" className="clinic-queue-group">
        <h2 id="clinic-callbacks" className="clinic-queue-group-heading m-0 text-xl">Callbacks ({callbackRows.length})</h2>
        <ul className="m-0 list-none bg-white p-0">{callbackRows.map(row => <li className="clinic-work-row flex flex-wrap items-center justify-between gap-3 px-4 py-3" key={row.id}>
          <div><Link to={`/clinic/patients/${row.patient_id}`} className="font-bold">{row.name}</Link><p className="m-0 text-sm text-soft">Requested {stamp(row.created_at)}</p></div>
          {row.phone.trim() && <a href={`tel:${row.phone}`} className="btn btn-pen">Return call</a>}
          <button className="btn" disabled={act.busy} onClick={() => void act.run(async () => { await call('POST', `/api/clinic/operations/callbacks/${row.id}/resolve`, demo.sessions[role], {}); await callbacks.reload(); say('Callback marked handled.'); })}>Mark handled</button>
        </li>)}</ul>
      </section>}
      <details className="sheet mt-5 p-4"><summary className="font-semibold">Clinic summary</summary><div className="clinic-metrics">
        <Link to="/clinic/patients" className="clinic-stat clinic-metric"><Metric icon="people" label="Total patients" value={people.data?.length ?? '—'} detail="Patient directory" /></Link>
        <Link to="/clinic/appointments" className="clinic-stat clinic-metric"><Metric icon="calendar" label="Appointments today" value={appointments.data?.appointments.filter(a => a.day === data.today && a.status === 'booked').length ?? '—'} detail="Clinic calendar" /></Link>
        <Link to="/clinic/numbers" className="clinic-stat clinic-metric"><Metric icon="list" label="Pending follow-ups" value={data.items.length} detail={`${data.counts.overdue} overdue · Analytics`} /></Link>
      </div></details>

      {open?.kind === 'call' && <CallSheet task={ref(open.item)} {...(open.prefer ? { prefer: open.prefer } : {})} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'message' && <MessageSheet task={ref(open.item)} onClose={() => setOpen(null)} />}
      {open?.kind === 'move' && <MoveSheet taskId={open.item.taskId!} title={`${open.item.title}, ${open.item.patientName}`} to={open.to} noteRequired={open.noteRequired ?? false} {...(open.heading ? { heading: open.heading } : {})} {...(open.hint ? { hint: open.hint } : {})} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'date' && <EditTaskSheet task={{ id: open.item.taskId!, title: open.item.title, dueOn: open.item.dueOn, doctorNote: null }} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'answer' && <AnswerSheet item={open.item} onClose={() => setOpen(null)} onDone={done} />}
    </>
  );
}

function AnswerSheet({ item, onClose, onDone }: { item: WorklistItem; onClose: () => void; onDone: (m: string) => void }) {
  const { api, demo } = useClinic();
  const [note, setNote] = useState('');
  const act = useAction();
  return (
    <Sheet title={`${item.reason === 'red_flag_message' ? 'Call' : 'Answer'} ${item.patientName}`} onClose={onClose}>
      <p className="mt-0">{item.reasonText}</p>
      {item.helpReason && <p>{HELP[item.helpReason]}</p>}
      <a className="btn btn-pen min-h-12 w-full text-lg" href={`tel:${item.phone}`}><Icon name="phone" />{item.phone}</a>
      {!demo.persistent && <p className="mt-1 text-sm text-soft">Fictional demo number.</p>}
      {item.familyContact && <p>The patient shared their plan with {item.familyContact.name} ({item.familyContact.relation}).</p>}
      <label className="block font-semibold">What was agreed? (optional)<input className="field mt-1 font-normal" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {act.error && <ErrorNote error={act.error} />}
      <div className="mt-4 flex flex-wrap gap-3">
        <button className="btn btn-done min-h-11 px-5" disabled={act.busy} onClick={() => void act.run(async () => { await api.resolveMessage(item.messageId!, note.trim() || undefined); onDone('Closed.'); })}>I spoke to them, close it</button>
        <button className="btn min-h-11" onClick={onClose}>Not yet</button>
      </div>
    </Sheet>
  );
}
