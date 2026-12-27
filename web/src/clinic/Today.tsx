import { useEffect, useRef, useState } from 'react';
import {call} from '../lib/http.ts';
import type { ContactOutcome, NextAction, TaskState, WorklistItem } from '../../../shared/types.ts';
import { longDate, relDays, stamp, weekday } from '../lib/dates.ts';
import { go, Link, useSearch } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote, Leaf, Sheet } from '../ui/common.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { JoinRequestNotice, useJoinRequests } from './JoinRequestNotice.tsx';
import { CallSheet, EditTaskSheet, MessageSheet, MoveSheet, type TaskRef } from './TaskSheets.tsx';
import { CancelledNotice } from './CancelledNotice.tsx';
import { NoReceivers, Responsible } from './Alerts.tsx';
import { FamilyLine } from './FamilyLine.tsx';
import { TravelSheet } from './TravelSheet.tsx';
import { MissedSheet, StepSheet } from './WorkSheets.tsx';
import { GROUPS, groupOf, HELP, LANG_EN, LIVES, OUTCOME, travelText, type Group } from './words.ts';

type Open =
  | { kind: 'call'; item: WorklistItem; prefer?: ContactOutcome }
  | { kind: 'message'; item: WorklistItem }
  | { kind: 'move'; item: WorklistItem; to: TaskState; noteRequired?: boolean; heading?: string; hint?: string }
  | { kind: 'answer'; item: WorklistItem }
  | { kind: 'callback'; item: WorklistItem }
  | { kind: 'missed'; item: WorklistItem }
  | { kind: 'step'; item: WorklistItem }
  | { kind: 'travel'; item: WorklistItem }
  | { kind: 'date'; item: WorklistItem };

const NEXT: Record<NextAction, string> = {
  call_now: 'Call now',
  call: 'Call',
  return_call: 'Call back',
  arrange: 'Call and arrange',
  try_other_time: 'Try calling again',
  answer: 'Call and answer',
  confirm: 'Confirm it was done',
  mark_received: 'Add the report',
  review: 'Read the report',
  close: 'Close the task',
  approve_plan: 'Check and approve plan',
  set_date: 'Set a date',
  rebook: 'Ask why and book again',
};
/** These steps open the call page, which covers every open task of the patient in one call. */
const callPage = (i: WorklistItem, action: NextAction) =>
  (action === 'call' || action === 'try_other_time') && !!i.taskId && !!i.state && ['approved', 'understood', 'arranged', 'needs_help'].includes(i.state);
const wantsTravel = (i: WorklistItem) => i.type === 'task' && i.helpReason === 'transport';
/** A group shows this many patients until someone opens it. */
const FOLD = 3;
const DOCTOR_ONLY: NextAction[] = ['review', 'approve_plan', 'set_date'];
type FollowUpFilter = 'all' | 'assistance' | 'callbacks' | Group;

function Metric({ icon, label, value, detail }: { icon: IconName; label: string; value: number | string; detail: string }) {
  return <><span className="clinic-metric-icon"><Icon name={icon} size={21} /></span><span className="clinic-metric-label">{label}</span><strong className="clinic-metric-value">{value}</strong><span className="clinic-metric-detail">{detail}</span></>;
}

const ref = (i: WorklistItem): TaskRef => ({ taskId: i.taskId ?? '', title: i.title, patientName: i.patientName, phone: i.phone, language: i.language, ...(i.familyContact ? { familyContact: i.familyContact } : {}) });

export function Today() {
  const { api, me, tick, role, say, demo, openAlert, countWork } = useClinic();
  const { data, error, reload, loading } = useLoad(() => api.worklist(), [api, tick]);
  useEffect(() => { if (data) countWork(data.items); }, [data, countWork]);
  const [open, setOpen] = useState<Open | null>(null);
  const people=useLoad(()=>api.patients(),[api,tick]);
  const appointments=useLoad(()=>api.appointments(),[api,tick]);
  const reminder=useLoad(()=>call<{jobs:{status:string}[]}>('GET','/api/clinic/operations/reminders',demo.sessions[role]),[demo,role,tick]);

  const joining=useJoinRequests();

  const query = new URLSearchParams(useSearch());
  const requested = query.get('followup');
  const linkedFilter: FollowUpFilter = requested === 'urgent' || requested === 'callbacks' ? requested : 'all';
  const linkedItem = query.get('item');
  const [filter, setFilter] = useState<FollowUpFilter>(linkedFilter);
  const [whose, setWhose] = useState('all');
  const [search, setSearch] = useState('');
  useEffect(() => setFilter(linkedFilter), [linkedFilter]);
  // A notification opens the one work item it is about.
  const linkedRow = useRef<HTMLLIElement>(null);
  const loaded = data !== null;
  useEffect(() => { linkedRow.current?.focus(); }, [linkedItem, loaded]);
  const [unfolded, setUnfolded] = useState<Group[]>([]);

  if (!data) return error ? <ErrorNote error={error} onRetry={() => void reload()} title="The list could not load" /> : <p role="status">Loading today’s list…</p>;

  const done = (m: string) => { setOpen(null); say(m); void reload(); };
  const searchWords = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const items = data.items
    .filter((item) => {
      const group = groupOf(item);
      const matchesFilter = filter === 'all' || group === filter || (filter === 'callbacks' && item.callback !== undefined) || (filter === 'assistance' && (group === 'urgent' || group === 'help'));
      if (linkedItem) return item.key === linkedItem;
      const searchable = `${item.patientName} ${item.title}`.toLocaleLowerCase();
      return matchesFilter && (whose === 'all' || (whose === 'nobody' ? !item.owner : item.assignee === whose || item.owner?.id === whose)) && searchWords.every((word) => searchable.includes(word));
    })
    .sort((a, b) => {
      const groupA = groupOf(a);
      const groupB = groupOf(b);
      // Sort by priority order first, then by due time
      const priorityOrder = ['urgent', 'help', 'doctor', 'late', 'confirm', 'unreachable', 'declined', 'soon', 'wait'];
      const priorityA = priorityOrder.indexOf(groupA);
      const priorityB = priorityOrder.indexOf(groupB);
      if (priorityA !== priorityB) return priorityA - priorityB;
      // Then by due time (items without dueOn come last)
      const dueA = a.dueOn ?? '9999-12-31';
      const dueB = b.dueOn ?? '9999-12-31';
      return dueA.localeCompare(dueB);
    });
  // One card per patient, in the group of their most pressing item, so nobody is called twice.
  const byPatient = new Map<string, WorklistItem[]>();
  for (const item of items) byPatient.set(item.patientId, [...(byPatient.get(item.patientId) ?? []), item]);
  const patients = [...byPatient.values()].map((rows) => ({ first: rows[0]!, rows, group: groupOf(rows[0]!) }));
  const owners = [...new Map(data.items.flatMap((item) => (item.owner ? [[item.owner.id, item.owner.name] as const] : [])))];
  const urgent = data.items.filter((item) => groupOf(item) === 'urgent').length;
  const assistance = urgent + data.items.filter((item) => groupOf(item) === 'help').length;
  const isFiltered = linkedItem !== null || filter !== 'all' || whose !== 'all' || searchWords.length > 0;
  // Searching or filtering means they want the list again, not the one item a link opened.
  const leaveItem = () => { if (linkedItem) go('/clinic', true); };
  const clearFilters = () => { setFilter('all'); setWhose('all'); setSearch(''); if (query.toString()) go('/clinic', true); };
  const showUrgent = () => { clearFilters(); go('/clinic?followup=urgent', true); setFilter('urgent'); document.getElementById('clinic-followups')?.focus(); };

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
      case 'arrange': return wantsTravel(i) ? setOpen({ kind: 'travel', item: i }) : setOpen({ kind: 'call', item: i, prefer: 'arranged' });
      case 'rebook': return setOpen({ kind: 'missed', item: i });
      case 'return_call': return setOpen({ kind: 'callback', item: i });
      case 'answer': case 'call_now':
        if (i.messageId) openAlert(i.messageId);
        return i.messageId ? setOpen({ kind: 'answer', item: i }) : setOpen({ kind: 'call', item: i });
      default:
        // The script page records the patient's own answer, which is what moves the task on.
        return callPage(i, 'call') ? go(`${p}/call?task=${i.taskId}`) : setOpen({ kind: 'call', item: i });
    }
  }

  const takesAcceptance = (i: WorklistItem) => i.type === 'message' && i.reason === 'red_flag_message';

  /** One follow-up on a patient's card: a single main button, the rest under "More". */
  const workItem = (i: WorklistItem, urgentCard: boolean, shared: boolean) => {
    const action = actionOf(i);
    const about = `${i.patientName}, ${i.title}`;
    return (
      <div key={i.key} className="clinic-work-item">
        {i.type !== 'task' ? <span className={`grid h-[58px] place-items-center rounded-lg border-[1.5px] bg-white ${urgentCard ? 'border-alarm text-alarm' : 'border-pen text-pen'}`}><Icon name={urgentCard ? 'alert' : i.type === 'plan' ? 'list' : i.type === 'callback' ? 'phone' : i.type === 'visit' ? 'calendar' : 'help'} size={28} /></span> : <Leaf date={i.dueOn} tone={i.daysOverdue > 0 ? 'late' : 'plain'} />}
        <div className="min-w-0">
          <p className="m-0 font-semibold">{i.title}{i.dueOn && i.type === 'task' && groupOf(i) !== 'late' && <span className="font-normal"> ({relDays(i.dueOn, data.today)})</span>}</p>
          <p className="mt-1 mb-0">{i.reasonText}</p>
          {i.callback && <p className="m-0">{i.type !== 'callback' && <><strong>Call back wanted.</strong> {i.callback.reasonText} </>}<span className="text-[0.95rem] text-soft">{stamp(i.callback.at)}</span></p>}
          {i.helpNote && <p className="m-0">“{i.helpNote}”</p>}
          {i.travel && <p className="m-0"><strong>{travelText(i.travel)}</strong></p>}
          {i.lastContactAt && <p className="m-0 text-[0.95rem] text-soft">Last contact {stamp(i.lastContactAt)}{i.lastContactOutcome ? `: ${OUTCOME[i.lastContactOutcome].toLowerCase()}` : ''}.</p>}
          {takesAcceptance(i) ? <Responsible item={i} about={about} onChanged={reload} /> : i.owner && <p className="m-0 text-[0.95rem]">Next step: <strong>{i.owner.name}</strong>, {longDate(i.owner.nextOn)}{i.owner.nextOn < data.today && <span className="tag ml-2" data-tone="late">{relDays(i.owner.nextOn, data.today)}</span>}</p>}
        </div>
        <div className="clinic-work-actions">
          {DOCTOR_ONLY.includes(action) && role !== 'doctor' ? (
            <p className="m-0 rounded-lg bg-wash px-3 py-2 text-center font-semibold">Waiting for the doctor</p>
          ) : !shared && (
            <button className={`btn min-h-11 w-full ${action === 'confirm' || action === 'close' ? 'btn-done' : takesAcceptance(i) ? (i.accepted?.by.id === me.user?.id ? 'btn-urgent' : '') : i.nextAction === 'call_now' ? 'btn-urgent' : 'btn-pen'}`} onClick={() => next(i)}>
              {['call', 'call_now', 'return_call', 'arrange', 'answer', 'try_other_time'].includes(i.nextAction) && !(action === 'arrange' && wantsTravel(i)) && <Icon name="phone" size={18} />}{action === 'arrange' && wantsTravel(i) ? 'Arrange travel' : NEXT[action]}
            </button>
          )}
          <details className="clinic-more">
            <summary className="btn btn-plain" aria-label={`More for ${about}`}>More</summary>
            <div>
              {i.callback && i.type !== 'callback' && <button className="btn" onClick={() => setOpen({ kind: 'callback', item: i })}>Callback only</button>}
              {i.taskId && i.type === 'task' && <>
                {(i.nextAction !== 'arrange' || wantsTravel(i)) && <button className="btn" onClick={() => setOpen({ kind: 'call', item: i })}>Log contact</button>}
                <button className="btn" onClick={() => setOpen({ kind: 'message', item: i })}>WhatsApp</button>
              </>}
              <button className="btn" aria-label={`${i.accepted ? 'Hand over' : i.owner ? 'Change owner' : 'Name an owner'}: ${about}`} onClick={() => setOpen({ kind: 'step', item: i })}>{i.accepted ? 'Hand over' : i.owner ? 'Change owner' : 'Name an owner'}</button>
            </div>
          </details>
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="clinic-page-heading">
        <div>
          <p className="clinic-page-date"><Icon name="calendar" size={17} />{weekday(data.today)}, {longDate(data.today)}</p>
          <h1>Overview</h1><p>Review the clinic’s follow-ups and appointments.</p>
        </div>
        <div className="flex flex-wrap gap-2"><Link to="/clinic/appointments?book=1" className="btn"><Icon name="calendar"/> Book appointment</Link><Link to="/clinic/patients?add=1" className="btn btn-pen"><Icon name="plus"/> Add patient</Link></div>
      </div>
      {urgent > 0 && <section className="clinic-banner clinic-urgent"><Icon name="alert" size={23} /><div><h2>{urgent} urgent {urgent === 1 ? 'follow-up' : 'follow-ups'}</h2><p>Review these first.</p></div><button className="btn btn-urgent" onClick={showUrgent}>View urgent</button></section>}
      <NoReceivers />
      <JoinRequestNotice pending={joining} />
      <CancelledNotice tasks={data.cancelled} onSeen={done} />
      <section className="sheet clinic-queue-tools" aria-labelledby="clinic-followups">
        <div><h2 id="clinic-followups" tabIndex={-1}>Follow-ups</h2><p>One card for each patient, most urgent first.</p></div>
        <div className="clinic-filter-form">
          <label className="clinic-search"><span>Search follow-ups</span><span className="clinic-search-field"><Icon name="search" size={18} /><input className="field" type="search" value={search} placeholder="Patient name or task" onChange={(event) => { leaveItem(); setSearch(event.target.value); }} /></span></label>
          <label>Filter<select className="field" value={filter} onChange={(event) => { leaveItem(); setFilter(event.target.value as FollowUpFilter); }}><option value="all">All priorities</option><option value="assistance">All assistance</option><option value="callbacks">Callbacks</option>{GROUPS.map((group) => <option key={group.id} value={group.id}>{group.id === 'late' ? 'Overdue' : group.title}</option>)}</select></label>
          <label>Show<select className="field" value={whose} onChange={(event) => { leaveItem(); setWhose(event.target.value); }}><option value="all">everyone’s list</option><option value="doctor">doctor’s list</option><option value="coordinator">coordinator’s list</option><option value="nobody">no owner yet</option>{owners.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        </div>
        <div className="clinic-filter-status"><p role="status">{items.length} of {data.items.length} follow-ups</p>{isFiltered && <button className="btn btn-plain" onClick={clearFilters}>Clear filters</button>}</div>
      </section>
      {error && <ErrorNote error={error} onRetry={() => void reload()} title="The list may be out of date" />}

      {items.length === 0 && (
        <div className="sheet mt-8 max-w-[640px] p-6">
          <h2 className="mt-0 text-xl">{linkedItem ? 'This follow-up is closed' : isFiltered ? 'No matching follow-ups' : joining ? 'No follow-ups due' : 'You’re caught up'}</h2>
          <p>{linkedItem ? 'Someone has already handled it, or it no longer needs action.' : isFiltered ? 'Try a different search or clear the filters.' : 'New follow-ups appear here as patients respond or tasks come due.'}</p>
          {isFiltered ? <button className="btn" onClick={clearFilters}>Show all follow-ups</button> : <Link to="/clinic/patients" className="btn">See all patients</Link>}
        </div>
      )}

      <div aria-busy={loading}>
        {GROUPS.map((g) => {
          const cards = patients.filter((card) => card.group === g.id);
          if (!cards.length) return null;
          // Urgent work is never folded, and neither is a list someone searched or filtered.
          const folded = g.id !== 'urgent' && !isFiltered && cards.length > FOLD && !unfolded.includes(g.id);
          return (
            <section key={g.id} aria-labelledby={`g-${g.id}`} className="clinic-queue-group" data-priority={g.id}>
              <div className="clinic-queue-group-heading">
                <h2 id={`g-${g.id}`} className="m-0 flex items-center gap-2 text-xl">{g.id === 'urgent' && <Icon name="alert" size={22} />}{g.title} ({cards.length})</h2>
                <p className="m-0 text-[0.95rem]">{g.hint}</p>
              </div>
              <ul className="m-0 list-none bg-white p-0">
                {(folded ? cards.slice(0, FOLD) : cards).map(({ first, rows }) => {
                  // Several calls to the same person become one button.
                  const oneCall = rows.filter((i) => callPage(i, actionOf(i))).length > 1;
                  const linked = rows.some((i) => i.key === linkedItem);
                  return (
                    <li key={first.patientId} data-testid="work-row" {...(linked ? { ref: linkedRow, tabIndex: -1 } : {})} className="clinic-work-row">
                      <div className="clinic-work-person">
                        <p className="m-0 flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
                          <Link to={`/clinic/patients/${first.patientId}`} className="text-lg font-bold">{first.patientName}</Link>
                          <span className="text-[0.95rem] text-soft">{first.age} years, {LANG_EN[first.language]}, {LIVES[first.livesWith].toLowerCase()}</span>
                          {rows.length > 1 && <span className="tag">{rows.length} follow-ups</span>}
                        </p>
                        {oneCall && <button className="btn btn-pen min-h-11" onClick={() => go(`/clinic/patients/${first.patientId}/call`)}><Icon name="phone" size={18} />Call once about all tasks</button>}
                      </div>
                      {rows.map((i) => workItem(i, g.id === 'urgent' && groupOf(i) === 'urgent', oneCall && callPage(i, actionOf(i))))}
                    </li>
                  );
                })}
              </ul>
              {folded && <button className="btn btn-plain min-h-12 w-full" onClick={() => setUnfolded([...unfolded, g.id])}>Show {cards.length - FOLD} more<span className="sr-only"> in {g.title}</span></button>}
            </section>
          );
        })}
      </div>

      <h2 className="mt-10 mb-0 text-xl">Clinic at a glance</h2>
      <div className="clinic-metrics">
        <Link to="/clinic/patients" className="clinic-stat clinic-metric"><Metric icon="people" label="Total patients" value={people.data?.length ?? '—'} detail="Open patient directory" /></Link>
        <Link to="/clinic/appointments" className="clinic-stat clinic-metric"><Metric icon="calendar" label="Appointments today" value={appointments.data ? appointments.data.appointments.filter((a) => a.day === data.today && a.status === 'booked').length : '—'} detail="Open appointment schedule" /></Link>
        <div className="clinic-stat clinic-metric"><Metric icon="list" label="Pending follow-ups" value={data.items.length} detail={`${data.counts.overdue} overdue · ${data.counts.callbacks} ${data.counts.callbacks === 1 ? 'callback' : 'callbacks'}`} /></div>
        <button className="clinic-stat clinic-metric" aria-pressed={filter === 'assistance'} onClick={() => setFilter(filter === 'assistance' ? 'all' : 'assistance')}><Metric icon="help" label="Needs assistance" value={assistance} detail={`${urgent} urgent`} /></button>
      </div>
      <section className="sheet clinic-banner"><span className="clinic-metric-icon"><Icon name="phone" size={20} /></span><div><h2>Reminder schedule</h2><p>{reminder.data ? `${reminder.data.jobs.filter((job) => job.status === 'ready').length} due now · ${reminder.data.jobs.filter((job) => job.status === 'answered').length} simulated answers` : reminder.error ? 'Activity unavailable' : 'Loading reminder activity…'}</p></div><Link to="/clinic/reminders" className="btn">Open reminders <Icon name="next" size={17} /></Link></section>

      {open?.kind === 'call' && <CallSheet task={ref(open.item)} {...(open.prefer ? { prefer: open.prefer } : {})} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'message' && <MessageSheet task={ref(open.item)} onClose={() => setOpen(null)} />}
      {open?.kind === 'move' && <MoveSheet taskId={open.item.taskId!} title={`${open.item.title}, ${open.item.patientName}`} to={open.to} noteRequired={open.noteRequired ?? false} {...(open.heading ? { heading: open.heading } : {})} {...(open.hint ? { hint: open.hint } : {})} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'missed' && <MissedSheet item={open.item} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'step' && <StepSheet item={open.item} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'travel' && <TravelSheet item={{ ...open.item, taskId: open.item.taskId! }} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'date' && <EditTaskSheet task={{ id: open.item.taskId!, title: open.item.title, dueOn: open.item.dueOn, doctorNote: null }} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'callback' && <CallbackSheet item={open.item} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'answer' && <AnswerSheet item={data.items.find((i) => i.key === open.item.key) ?? open.item} onChanged={reload} onClose={() => setOpen(null)} onDone={done} />}
    </>
  );
}

function CallbackSheet({ item, onClose, onDone }: { item: WorklistItem; onClose: () => void; onDone: (m: string) => void }) {
  const { api, demo } = useClinic();
  const act = useAction();
  return (
    <Sheet title={`Call back ${item.patientName}`} onClose={onClose}>
      <p className="mt-0">{item.callback!.reasonText}</p>
      <a className="btn btn-pen min-h-12 w-full text-lg" href={`tel:${item.phone}`}><Icon name="phone" />{item.phone}</a>
      {!demo.persistent && <p className="mt-1 text-sm text-soft">Fictional demo number.</p>}
      <FamilyLine contact={item.familyContact} />
      {item.type !== 'callback' && <p>“{item.title}” stays on the list until it is handled too.</p>}
      {act.error && <ErrorNote error={act.error} />}
      <div className="mt-4 flex flex-wrap gap-3">
        <button className="btn btn-done min-h-11 px-5" disabled={act.busy} onClick={() => void act.run(async () => { await api.resolveCallback(item.callback!.id); onDone('Callback marked handled.'); })}>Mark handled</button>
        <button className="btn min-h-11" onClick={onClose}>Not yet</button>
      </div>
    </Sheet>
  );
}

function AnswerSheet({ item, onChanged, onClose, onDone }: { item: WorklistItem; onChanged: () => Promise<void>; onClose: () => void; onDone: (m: string) => void }) {
  const { api, demo } = useClinic();
  const [note, setNote] = useState('');
  const act = useAction();
  return (
    <Sheet title={`${item.reason === 'red_flag_message' ? 'Call' : 'Answer'} ${item.patientName}`} onClose={onClose}>
      <p className="mt-0">{item.reasonText}</p>
      {item.reason === 'red_flag_message' && <Responsible item={item} about={item.patientName} onChanged={onChanged} />}
      {item.helpReason && <p>{HELP[item.helpReason]}</p>}
      <a className="btn btn-pen min-h-12 w-full text-lg" href={`tel:${item.phone}`}><Icon name="phone" />{item.phone}</a>
      {!demo.persistent && <p className="mt-1 text-sm text-soft">Fictional demo number.</p>}
      <FamilyLine contact={item.familyContact} />
      <label className="block font-semibold">What was agreed? (optional)<input className="field mt-1 font-normal" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {act.error && <ErrorNote error={act.error} />}
      <div className="mt-4 flex flex-wrap gap-3">
        <button className="btn btn-done min-h-11 px-5" disabled={act.busy} onClick={() => void act.run(async () => { await api.resolveMessage(item.messageId!, note.trim() || undefined); onDone('Closed.'); })}>I spoke to them, close it</button>
        <button className="btn min-h-11" onClick={onClose}>Not yet</button>
      </div>
    </Sheet>
  );
}
