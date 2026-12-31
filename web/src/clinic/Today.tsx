import { useEffect, useRef, useState, type ReactNode } from 'react';
import {call} from '../lib/http.ts';
import type { ContactOutcome, NextAction, TaskState, WorklistItem } from '../../../shared/types.ts';
import { longDate, relDays, stamp, weekday } from '../lib/dates.ts';
import { keep, recall } from '../lib/kept.ts';
import { cameBack, go, Link, useSearch } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { Empty, ErrorNote, Leaf, Sheet } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { JoinRequestNotice, useJoinRequests } from './JoinRequestNotice.tsx';
import { CallSheet, EditTaskSheet, MessageSheet, MoveSheet, type TaskRef } from './TaskSheets.tsx';
import { CancelledNotice } from './CancelledNotice.tsx';
import { NoReceivers, Responsible } from './Alerts.tsx';
import { FamilyLine } from './FamilyLine.tsx';
import { TravelSheet } from './TravelSheet.tsx';
import { FormSheet } from './FormSheet.tsx';
import { keepPlace } from './focus.ts';
import { LoadError } from './LoadError.tsx';
import { More } from './More.tsx';
import { MissedSheet, StepSheet } from './WorkSheets.tsx';
import { GROUPS, groupOf, HELP, LANG_EN, LIVES, OUTCOME, travelText, type Group } from './words.ts';

type Open =
  | { kind: 'call'; item: WorklistItem; prefer?: ContactOutcome }
  | { kind: 'message'; item: WorklistItem }
  | { kind: 'move'; item: WorklistItem; to: TaskState; noteRequired?: boolean; heading?: string; action?: string; hint?: string }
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
type FollowUpFilter = 'all' | 'assistance' | 'overdue' | 'callbacks' | Group;
/** Reported as done and waiting for the clinic. A date that has passed is no longer a delay, only the day it was due. */
const saidDone = (i: WorklistItem) => ['done_reported', 'done_elsewhere', 'report_received', 'reviewed'].includes(i.state ?? '');
/** The same items that the server counts as overdue: an open task whose date has passed, in whatever group it stands. */
const isOverdue = (i: WorklistItem) => i.daysOverdue > 0 && ['approved', 'understood', 'arranged', 'needs_help'].includes(i.state ?? '');

/** The priority order is the clinic's own. The other two only help to find someone, and urgent messages stay on top in all three. */
type Sort = 'priority' | 'due' | 'name';
const SORTED: Record<Exclude<Sort, 'priority'>, { title: string; hint: string }> = {
  due: { title: 'By due date', hint: 'The oldest date first, whatever the priority.' },
  name: { title: 'By name', hint: 'From A to Z, whatever the priority.' },
};
const LISTS: Record<'doctor' | 'coordinator', string> = { doctor: 'Doctor’s list', coordinator: 'Coordinator’s list' };

/** How this person left the list. Back from a patient brings it as it was; a link to the Overview starts fresh. */
interface Left { filter: FollowUpFilter; whose: string; sort: Sort; search: string; unfolded: Group[]; opened: string[] }
/** Someone waits for an answer or a decision, so these always stand open on a patient's card. */
const ALWAYS_OPEN: Group[] = ['urgent', 'help', 'doctor'];

const ref = (i: WorklistItem): TaskRef => ({ taskId: i.taskId ?? '', title: i.title, patientName: i.patientName, phone: i.phone, language: i.language, ...(i.familyContact ? { familyContact: i.familyContact } : {}) });

export function Today() {
  const { api, me, tick, role, say, demo, openAlert, countWork } = useClinic();
  const { data, error, reload, loading } = useLoad(() => api.worklist(), [api, tick], [api, 'worklist']);
  useEffect(() => { if (data) countWork(data.items); }, [data, countWork]);
  const [open, setOpen] = useState<Open | null>(null);
  // Both only fill the line under the list, so they are read once and not on every refresh.
  const people=useLoad(()=>api.patients(),[api],[api,'patients']);
  const appointments=useLoad(()=>api.appointments(),[api,tick],[api,'appointments']);
  const reminder=useLoad(()=>call<{jobs:{status:string}[]}>('GET','/api/clinic/operations/reminders',demo.sessions[role]),[api],[api,'reminders']);

  const joining=useJoinRequests();

  const query = new URLSearchParams(useSearch());
  const requested = query.get('followup');
  const linkedFilter: FollowUpFilter = requested === 'urgent' || requested === 'callbacks' ? requested : 'all';
  const linkedItem = query.get('item');
  const [left] = useState(() => (cameBack() && !requested && !linkedItem ? recall<Left>(api, 'overview') : null));
  const [filter, setFilter] = useState<FollowUpFilter>(left?.filter ?? linkedFilter);
  const [whose, setWhose] = useState(left?.whose ?? 'all');
  const [sort, setSort] = useState<Sort>(left?.sort ?? 'priority');
  const [search, setSearch] = useState(left?.search ?? '');
  const lastLinked = useRef(linkedFilter);
  useEffect(() => { if (lastLinked.current !== linkedFilter) { lastLinked.current = linkedFilter; setFilter(linkedFilter); } }, [linkedFilter]);
  // A notification opens the one work item it is about.
  const linkedRow = useRef<HTMLLIElement>(null);
  const linkedFound = !!data?.items.some((item) => item.key === linkedItem);
  useEffect(() => { linkedRow.current?.focus(); }, [linkedItem, linkedFound]);
  const [unfolded, setUnfolded] = useState<Group[]>(left?.unfolded ?? []);
  /** Patients whose other follow-ups someone opened. */
  const [opened, setOpened] = useState<string[]>(left?.opened ?? []);
  useEffect(() => keep(api, 'overview', { filter, whose, sort, search, unfolded, opened } satisfies Left), [api, filter, whose, sort, search, unfolded, opened]);
  const [narrowing, setNarrowing] = useState(false);

  // Searching or filtering means they want the list again, not the one item a link opened.
  const leaveItem = () => { if (linkedItem) go('/clinic', true); };
  const today = data?.today ?? me.today;
  const booked = appointments.data?.appointments.filter((a) => a.day === today && a.status === 'booked').length;
  const inGroup = (...groups: Group[]) => data?.items.filter((item) => groups.includes(groupOf(item))).length;
  const urgent = inGroup('urgent') ?? 0;
  /** While someone still has to accept an urgent message, the bar above every page says so. One red notice is enough. */
  const barShows = !!data?.items.some((item) => groupOf(item) === 'urgent' && !item.accepted);
  /** One number of the summary. Pressing it shows those items, and pressing it again shows everything. */
  const figure = (value: number | undefined, words: string, to: FollowUpFilter) => (
    <button aria-pressed={!linkedItem && filter === to} disabled={value === undefined} onClick={() => { leaveItem(); setWhose('all'); setSearch(''); setFilter(filter === to ? 'all' : to); }}><Figure value={value}>{words}</Figure>{!linkedItem && filter === to && <Icon name="close" size={16} />}</button>
  );
  const head = (
    <>
      <div className="clinic-page-heading">
        <div>
          <p className="clinic-page-date">{weekday(today)}, {longDate(today)}</p>
          <h1>Overview</h1>
        </div>
        <div className="flex flex-wrap gap-2"><Link to="/clinic/appointments?book=1" className="btn"><Icon name="calendar"/> Book appointment</Link><Link to="/clinic/patients?add=1" className="btn btn-pen"><Icon name="plus"/> Add patient</Link></div>
      </div>
      <div role="group" aria-label="Today in numbers" className="clinic-figures">
        {figure(inGroup('urgent', 'help'), 'need help', 'assistance')}
        {figure(data?.counts.overdue, 'overdue, not done', 'overdue')}
        {figure(data?.counts.callbacks, data?.counts.callbacks === 1 ? 'callback' : 'callbacks', 'callbacks')}
        {figure(inGroup('doctor'), 'for the doctor', 'doctor')}
        <Link to="/clinic/appointments?show=today"><Figure value={booked}>{booked === 1 ? 'visit today' : 'visits today'}</Figure><Icon name="next" size={16} /></Link>
      </div>
    </>
  );

  // The list from a moment ago may not have the item yet that a notification is about.
  if (!data || (linkedItem && !linkedFound && loading)) return <>{head}{error ? <LoadError error={error} onRetry={reload} what="load the follow-ups" /> : <ListLoading />}</>;

  const done = (m: string) => { setOpen(null); say(m); void reload().then(() => keepPlace('clinic-followups')); };
  const searchWords = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const items = data.items
    .filter((item) => {
      const group = groupOf(item);
      const matchesFilter = filter === 'all' || group === filter || (filter === 'overdue' && isOverdue(item)) || (filter === 'callbacks' && item.callback !== undefined) || (filter === 'assistance' && (group === 'urgent' || group === 'help'));
      if (linkedItem) return item.key === linkedItem;
      const searchable = `${item.patientName} ${item.title}`.toLocaleLowerCase();
      return matchesFilter && (whose === 'all' || (whose === 'nobody' ? !item.owner : item.assignee === whose || item.owner?.id === whose)) && searchWords.every((word) => searchable.includes(word));
    })
    .sort((a, b) => {
      const groupA = groupOf(a);
      const groupB = groupOf(b);
      // By due date, a card shows its oldest task first. Urgent work stays on top of its card.
      if (sort === 'due' && groupA !== 'urgent' && groupB !== 'urgent') return (a.dueOn ?? '9999-12-31').localeCompare(b.dueOn ?? '9999-12-31');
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
  const oldest = (rows: WorklistItem[]) => rows.reduce((day, i) => (i.dueOn && i.dueOn < day ? i.dueOn : day), '9999-12-31');
  const byGroup = GROUPS.map((g) => ({ id: g.id as Group | 'sorted', title: g.title, hint: g.hint, cards: patients.filter((card) => card.group === g.id) }));
  const sections = (sort === 'priority' ? byGroup : [
    byGroup[0]!,
    { id: 'sorted' as const, ...SORTED[sort], cards: patients.filter((card) => card.group !== 'urgent').sort((a, b) => (sort === 'due' ? oldest(a.rows).localeCompare(oldest(b.rows)) : a.first.patientName.localeCompare(b.first.patientName))) },
  ]).filter((section) => section.cards.length > 0);
  const owners = [...new Map(data.items.flatMap((item) => (item.owner ? [[item.owner.id, item.owner.name] as const] : [])))];
  const isFiltered = linkedItem !== null || filter !== 'all' || whose !== 'all' || searchWords.length > 0;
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
      case 'close': return setOpen({ kind: 'move', item: i, to: 'confirmed', heading: 'Close the task?', action: 'Close the task', hint: 'The doctor has read the report. Closing it counts it as finished.' });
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

  /** The other tasks of this patient can be asked about in the same call. */
  const callOnce = (i: WorklistItem, lead: boolean) => <button className={`btn ${lead ? 'btn-pen' : ''}`} onClick={() => go(`/clinic/patients/${i.patientId}/call`)}><Icon name="phone" size={18} />Call once about all tasks</button>;

  /**
   * One follow-up of a patient: task, due date, reason, who has it, and a single main button. The rest is under "More".
   * On a wide screen these are columns. Only the first one of a patient (`lead`) has a filled button. `call` is the one button for several calls:
   * 'here' puts it on this row, 'elsewhere' means another row has it.
   */
  const workItem = (i: WorklistItem, urgentCard: boolean, call: 'own' | 'here' | 'elsewhere', lead: boolean) => {
    const action = actionOf(i);
    const about = `${i.patientName}, ${i.title}`;
    const late = i.daysOverdue > 0 && !saidDone(i);
    // The date already says how late it is.
    const reason = (i.reason === 'overdue' || i.reason === 'overdue_long') && /^\d+ days? late\.$/.test(i.reasonText) ? 'The date has passed. Not confirmed.' : i.reasonText;
    return (
      <div key={i.key} className="clinic-work-item" data-shared={call === 'elsewhere' || undefined}>
        <span className="clinic-work-mark">{i.type !== 'task' ? <span className={`grid size-[58px] place-items-center rounded-lg border-[1.5px] bg-white ${urgentCard ? 'border-alarm text-alarm' : 'border-pen text-pen'}`}><Icon name={urgentCard ? 'alert' : i.type === 'plan' ? 'list' : i.type === 'callback' ? 'phone' : i.type === 'visit' ? 'calendar' : 'help'} size={28} /></span> : <Leaf date={i.dueOn} tone={late ? 'late' : 'plain'} />}</span>
        <div className="clinic-work-words">
          <p className="clinic-work-task">{i.title}</p>
          <p className="clinic-work-due">{i.type === 'task' && (i.dueOn
            ? <><span>{longDate(i.dueOn)}</span> {!(saidDone(i) && i.dueOn < data.today) && <span className={late ? 'tag' : 'text-soft'} data-tone={late ? 'late' : undefined}>{relDays(i.dueOn, data.today)}</span>}</>
            : <span className="text-soft">No date yet</span>)}</p>
          <div className="clinic-work-reason">
            <p>{reason}</p>
            {i.callback && <p>{i.type !== 'callback' && <><strong>Call back wanted.</strong> {i.callback.reasonText} </>}<span className="text-soft">{stamp(i.callback.at)}</span></p>}
            {i.helpNote && <p>“{i.helpNote}”</p>}
            {i.travel && <p><strong>{travelText(i.travel)}</strong></p>}
            {takesAcceptance(i) && <Responsible item={i} about={about} onChanged={reload} />}
            {i.lastContactAt && <p className="text-soft">Last contact {stamp(i.lastContactAt)}{i.lastContactOutcome ? `: ${OUTCOME[i.lastContactOutcome].toLowerCase()}` : ''}.</p>}
          </div>
          <p className="clinic-work-owner"><Icon name="people" size={16} /><span>
            {takesAcceptance(i) && i.accepted ? <strong>{i.accepted.by.name}</strong>
              : i.owner && !takesAcceptance(i) ? <>Next step: <strong>{i.owner.name}</strong>, {longDate(i.owner.nextOn)}{i.owner.nextOn < data.today && <> <span className="tag" data-tone="late">{relDays(i.owner.nextOn, data.today)}</span></>}</>
              : LISTS[i.assignee]}
          </span></p>
        </div>
        <div className="clinic-work-actions">
          {call === 'here' ? callOnce(i, lead) : call === 'elsewhere' ? null : DOCTOR_ONLY.includes(action) && role !== 'doctor' ? (
            <p className="clinic-work-wait">Waiting for the doctor</p>
          ) : (
            <button className={`btn ${takesAcceptance(i) ? (i.accepted?.by.id === me.user?.id ? 'btn-urgent' : '') : i.nextAction === 'call_now' ? 'btn-urgent' : !lead ? '' : action === 'confirm' || action === 'close' ? 'btn-done' : 'btn-pen'}`} onClick={() => next(i)}>
              {['call', 'call_now', 'return_call', 'arrange', 'answer', 'try_other_time'].includes(i.nextAction) && !(action === 'arrange' && wantsTravel(i)) && <Icon name="phone" size={18} />}{action === 'arrange' && wantsTravel(i) ? 'Arrange travel' : NEXT[action]}
            </button>
          )}
          <More about={about}>
              {i.callback && i.type !== 'callback' && <button className="btn" onClick={() => setOpen({ kind: 'callback', item: i })}>Callback only</button>}
              {i.taskId && i.type === 'task' && <>
                {(i.nextAction !== 'arrange' || wantsTravel(i)) && <button className="btn" onClick={() => setOpen({ kind: 'call', item: i })}>Log contact</button>}
                <button className="btn" onClick={() => setOpen({ kind: 'message', item: i })}>WhatsApp</button>
              </>}
              <button className="btn" aria-label={`${i.accepted ? 'Hand over' : i.owner ? 'Change owner' : 'Name an owner'}: ${about}`} onClick={() => setOpen({ kind: 'step', item: i })}>{i.accepted ? 'Hand over' : i.owner ? 'Change owner' : 'Name an owner'}</button>
          </More>
        </div>
      </div>
    );
  };

  return (
    <>
      {head}
      {urgent > 0 && !barShows && <section className="banner mb-3" data-tone="urgent"><Icon name="alert" size={23} /><div><h2>{urgent} urgent {urgent === 1 ? 'follow-up' : 'follow-ups'}</h2><p>Review these first.</p></div><button className="btn btn-urgent" onClick={showUrgent}>View urgent</button></section>}
      <NoReceivers />
      <JoinRequestNotice pending={joining} />
      <CancelledNotice tasks={data.cancelled} onSeen={done} />
      <section className="clinic-tools" aria-labelledby="clinic-followups">
        <div className="clinic-tools-title"><h2 id="clinic-followups" tabIndex={-1}>Follow-ups</h2><p role="status">{items.length} of {data.items.length} follow-ups</p>{isFiltered && <button className="btn btn-plain" onClick={clearFilters}>Clear filters</button>}<button className="btn btn-plain clinic-narrow" aria-expanded={narrowing} onClick={() => setNarrowing(!narrowing)}>{narrowing ? 'Hide filters' : 'Filters'}</button></div>
        <div className="clinic-tools-form" data-narrowing={narrowing || filter !== 'all' || whose !== 'all' || sort !== 'priority' || undefined}>
          <label className="clinic-search"><span className="sr-only">Search follow-ups</span><span className="clinic-search-field"><Icon name="search" size={18} /><input className="field" type="search" value={search} placeholder="Patient name or task" onChange={(event) => { leaveItem(); setSearch(event.target.value); }} /></span></label>
          <label><span>Filter</span><select className="field" value={filter} onChange={(event) => { leaveItem(); setFilter(event.target.value as FollowUpFilter); }}><option value="all">All priorities</option><option value="assistance">All assistance</option><option value="overdue">All overdue</option><option value="callbacks">Callbacks</option>{GROUPS.map((group) => <option key={group.id} value={group.id}>{group.title}</option>)}</select></label>
          <label><span>Show</span><select className="field" value={whose} onChange={(event) => { leaveItem(); setWhose(event.target.value); }}><option value="all">everyone’s list</option><option value="doctor">doctor’s list</option><option value="coordinator">coordinator’s list</option><option value="nobody">no owner yet</option>{owners.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label><span>Sort</span><select className="field" value={sort} onChange={(event) => setSort(event.target.value as Sort)}><option value="priority">by priority</option><option value="due">by due date</option><option value="name">by name</option></select></label>
        </div>
      </section>
      {error && <LoadError error={error} onRetry={reload} what="update the follow-ups" old />}

      {items.length === 0 && (
        <Empty
          icon={linkedItem || !isFiltered ? 'check' : 'search'}
          title={linkedItem ? 'This follow-up is closed' : isFiltered ? 'No matching follow-ups' : joining ? 'No follow-ups due' : 'You’re caught up'}
          action={isFiltered ? <button className="btn" onClick={clearFilters}>Show all follow-ups</button> : <Link to="/clinic/patients" className="btn">See all patients</Link>}
        >
          {linkedItem ? 'Someone has already handled it, or it no longer needs action.' : isFiltered ? 'Try a different search or clear the filters.' : 'New follow-ups appear here as patients respond or tasks come due.'}
        </Empty>
      )}

      <div aria-busy={loading} className="clinic-queue">
        {sections.length > 0 && <div aria-hidden="true" className="clinic-queue-columns"><span>Patient</span><div><span>Task</span><span>Due date</span><span>Reason</span><span>Owner</span><span>Action</span></div></div>}
        {sections.map((g) => {
          // Urgent work is never folded, and neither is a list someone searched, filtered or sorted.
          const folded = g.id !== 'urgent' && sort === 'priority' && !isFiltered && g.cards.length > FOLD && !unfolded.includes(g.id as Group);
          return (
            <section key={g.id} aria-labelledby={`g-${g.id}`} className="clinic-queue-group" data-priority={g.id}>
              <div className="clinic-queue-group-heading">
                <h2 id={`g-${g.id}`} className="m-0 flex items-center gap-2 text-lg">{g.id === 'urgent' && <Icon name="alert" size={22} />}{g.title} ({g.cards.length})</h2>
                <p className="m-0 text-[0.95rem]" data-hint>{g.hint}</p>
              </div>
              <ul className="m-0 list-none bg-white p-0">
                {(folded ? g.cards.slice(0, FOLD) : g.cards).map(({ first, rows, group }) => {
                  const linked = rows.some((i) => i.key === linkedItem);
                  // One follow-up per patient in full. The others wait in one line that names them.
                  const waits = isFiltered || opened.includes(first.patientId) ? [] : rows.slice(1).filter((i) => !ALWAYS_OPEN.includes(groupOf(i)) && !i.callback);
                  const shown = rows.filter((i) => !waits.includes(i));
                  // Several calls to the same person become one button, on the first row that needs a call.
                  const sameCall = rows.filter((i) => callPage(i, actionOf(i)));
                  const host = sameCall.length > 1 ? shown.find((i) => sameCall.includes(i)) : undefined;
                  const callOf = (i: WorklistItem) => (sameCall.length < 2 || !sameCall.includes(i) ? 'own' : i === host ? 'here' : 'elsewhere');
                  return (
                    <li key={first.patientId} data-testid="work-row" {...(linked ? { ref: linkedRow, tabIndex: -1 } : {})} className="clinic-work-row">
                      <div className="clinic-work-person">
                        <Link to={`/clinic/patients/${first.patientId}`} className="text-lg font-bold">{first.patientName}</Link>
                        <span className="text-[0.95rem] text-soft">{first.age} years, {LANG_EN[first.language]}, {LIVES[first.livesWith].toLowerCase()}</span>
                        {(g.id === 'sorted' || (rows.length > 1 && waits.length === 0)) && <span className="flex flex-wrap gap-1">
                          {g.id === 'sorted' && <span className="tag" data-tone={group === 'help' || group === 'late' ? 'late' : undefined}>{GROUPS.find((x) => x.id === group)!.title}</span>}
                          {rows.length > 1 && waits.length === 0 && <span className="tag">{rows.length} follow-ups</span>}
                        </span>}
                      </div>
                      <div className="min-w-0">
                        {shown.map((i) => workItem(i, g.id === 'urgent' && groupOf(i) === 'urgent', callOf(i), i === first))}
                        {waits.length > 0 && (
                          <button className="clinic-work-rest" onClick={(event) => { const row = event.currentTarget.closest('li'); setOpened([...opened, first.patientId]); if (row) { row.tabIndex = -1; row.focus({ preventScroll: true }); } }}>
                            <span><strong>{waits.length} more:</strong> {waits.map((i) => `${i.title}${i.dueOn && i.type === 'task' ? `, ${saidDone(i) && i.dueOn < data.today ? `was due ${longDate(i.dueOn)}` : relDays(i.dueOn, data.today)}` : ''}`).join('; ')}<span className="sr-only"> for {first.patientName}. Show</span></span><Icon name="next" size={18} />
                          </button>
                        )}
                        {sameCall.length > 1 && !host && <div className="mt-2 flex justify-end">{callOnce(first, false)}</div>}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {folded && <button className="btn btn-plain min-h-12 w-full" onClick={() => setUnfolded([...unfolded, g.id as Group])}>Show {g.cards.length - FOLD} more<span className="sr-only"> in {g.title}</span></button>}
            </section>
          );
        })}
      </div>

      <p className="clinic-also">
        <Link to="/clinic/reminders">Reminder schedule</Link>
        <span>{reminder.data ? `${reminder.data.jobs.filter((job) => job.status === 'ready').length} due now, ${reminder.data.jobs.filter((job) => job.status === 'answered').length} simulated answers` : reminder.error ? 'Activity unavailable' : 'Loading reminder activity…'}</span>
        <Link to="/clinic/patients">All patients</Link>
        <span>{people.data?.length ?? '–'} registered</span>
      </p>

      {open?.kind === 'call' && <CallSheet task={ref(open.item)} {...(open.prefer ? { prefer: open.prefer } : {})} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'message' && <MessageSheet task={ref(open.item)} onClose={() => setOpen(null)} />}
      {open?.kind === 'move' && <MoveSheet taskId={open.item.taskId!} title={`${open.item.title}, ${open.item.patientName}`} to={open.to} noteRequired={open.noteRequired ?? false} {...(open.heading ? { heading: open.heading } : {})} {...(open.action ? { action: open.action } : {})} {...(open.hint ? { hint: open.hint } : {})} onStale={reload} onClose={() => setOpen(null)} onDone={done} />}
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
    <FormSheet dirty={note.trim() !== ''} title={`${item.reason === 'red_flag_message' ? 'Call' : 'Answer'} ${item.patientName}`} onClose={onClose}>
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
    </FormSheet>
  );
}

/** A number that has not loaded is a dash. It is never shown as zero. */
function Figure({ value, children }: { value: number | undefined; children: ReactNode }) {
  return <><strong>{value ?? '–'}</strong> {children}</>;
}

/** Grey lines where the search, the filters and the first rows will stand. */
function ListLoading() {
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">Loading today’s list…</p>
      <div aria-hidden="true">
        <span className="bone mt-6 h-6 w-40" />
        <span className="bone mt-4 h-11 w-full" />
        <div className="sheet mt-7 overflow-hidden">
          <span className="bone h-11 w-full rounded-none" />
          {[0, 1, 2, 3].map((n) => <div key={n} className="flex items-start gap-4 border-t border-line p-4 first:border-t-0">
            <span className="min-w-0 flex-1"><span className="bone h-5 w-2/5" /><span className="bone mt-2 h-4 w-3/4" /><span className="bone mt-2 h-4 w-1/2" /></span>
            <span className="bone h-11 w-32 flex-none" />
          </div>)}
        </div>
      </div>
    </div>
  );
}
