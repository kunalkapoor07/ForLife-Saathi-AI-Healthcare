import { useState } from 'react';
import {call} from '../lib/http.ts';
import type { ContactOutcome, NextAction, StaffRole, TaskState, WorklistItem } from '../../../shared/types.ts';
import { longDate, relDays, stamp, weekday } from '../lib/dates.ts';
import { go, Link } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote, Leaf, Sheet } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { CallSheet, EditTaskSheet, MessageSheet, MoveSheet, type TaskRef } from './TaskSheets.tsx';
import { GROUPS, groupOf, HELP, LANG_EN, LIVES, OUTCOME } from './words.ts';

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

const ref = (i: WorklistItem): TaskRef => ({ taskId: i.taskId ?? '', title: i.title, patientName: i.patientName, phone: i.phone, language: i.language, ...(i.familyContact ? { familyContact: i.familyContact } : {}) });

export function Today() {
  const { api, tick, role, say, demo } = useClinic();
  const { data, error, reload, loading } = useLoad(() => api.worklist(), [api, tick]);
  const [open, setOpen] = useState<Open | null>(null);
  const people=useLoad(()=>api.patients(),[api,tick]);
  const appointments=useLoad(()=>api.appointments(),[api,tick]);
  const reminder=useLoad(()=>call<{jobs:{status:string}[];callbacks:unknown[]}>('GET','/api/clinic/operations/reminders',demo.sessions[role]),[demo,role,tick]);

  const [filter,setFilter]=useState<'all'|'urgent'|'help'|'late'|'assistance'>('all');
  const [whose, setWhose] = useState<'all' | StaffRole>('all');
  const act = useAction();

  if (!data) return error ? <ErrorNote error={error} onRetry={() => void reload()} title="The list could not load" /> : <p role="status">Loading today’s list…</p>;

  const done = (m: string) => { setOpen(null); say(m); void reload(); };
  const items = data.items.filter((i) => (whose === 'all' || i.assignee === whose)&&(filter==='all'||groupOf(i)===filter||(filter==='assistance'&&['urgent','help'].includes(groupOf(i)))));
  const now = items.filter((i) => !['soon', 'wait'].includes(groupOf(i))).length;
  const urgent = items.filter((i) => groupOf(i) === 'urgent').length;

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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="m-0 text-3xl">Overview</h1><p className="mt-1 mb-0 text-soft">{weekday(data.today)}, {longDate(data.today)}</p>
          <p className="mt-1 mb-0 text-lg">
            {now === 0 ? 'Nothing needs you right now.' : `${now} ${now === 1 ? 'thing needs' : 'things need'} someone today.`}
            {urgent > 0 && <strong className="text-alarm"> {urgent} urgent. Start there.</strong>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2"><Link to="/clinic/patients?add=1" className="btn btn-pen"><Icon name="plus"/> Add patient</Link><Link to="/clinic/appointments?book=1" className="btn"><Icon name="calendar"/> Book appointment</Link></div>
      </div>
      <div className="grid grid-cols-2 gap-3 my-6 lg:grid-cols-4">
        <Link to="/clinic/patients" className="clinic-stat no-underline text-ink"><Icon name="people" size={24}/><p className="mb-1 text-sm text-soft">Total patients</p><strong className="text-3xl">{people.data?.length??'—'}</strong></Link>
        <Link to="/clinic/appointments" className="clinic-stat no-underline text-ink"><Icon name="calendar" size={24}/><p className="mb-1 text-sm text-soft">Appointments today</p><strong className="text-3xl">{appointments.data?appointments.data.appointments.filter(a=>a.day===data.today&&a.status==='booked').length:'—'}</strong></Link>
        <div className="clinic-stat"><Icon name="list" size={24}/><p className="mb-1 text-sm text-soft">Pending follow-ups</p><strong className="text-3xl">{data.items.length}</strong></div>
        <button className="clinic-stat text-left" aria-pressed={filter==='assistance'} onClick={()=>setFilter(filter==='assistance'?'all':'assistance')}><Icon name="help" size={24}/><p className="mb-1 text-sm text-soft">Needs assistance</p><strong className="text-3xl">{data.items.filter(i=>['urgent','help'].includes(groupOf(i))).length}</strong></button>
      </div>
      <section className="sheet p-4 mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="m-0 text-lg">Reminder activity</h2><p className="m-0 text-soft">{reminder.data?`${reminder.data.jobs.filter(j=>j.status==='ready').length} ready · ${reminder.data.jobs.filter(j=>j.status==='answered').length} answered · ${reminder.data.callbacks.length} callbacks`:'—'}</p></div><Link to="/clinic/reminders" className="btn"><Icon name="phone"/> Open reminders</Link></section>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="m-0 text-xl">Follow-ups</h2><label className="flex items-center gap-2">Filter<select className="field w-auto" value={filter} onChange={e=>setFilter(e.target.value as typeof filter)}><option value="all">All</option><option value="urgent">Urgent</option><option value="help">Needs help</option><option value="assistance">All assistance</option><option value="late">Overdue</option></select></label><label className="flex items-center gap-2 font-semibold">Show
          <select className="field w-auto font-normal" value={whose} onChange={(e) => setWhose(e.target.value as 'all' | StaffRole)}>
            <option value="all">everyone’s list</option>
            <option value="doctor">doctor’s list</option>
            <option value="coordinator">coordinator’s list</option>
          </select>
        </label>
      </div>
      {error && <ErrorNote error={error} onRetry={() => void reload()} title="The list may be out of date" />}
      {act.error && <ErrorNote error={act.error} />}

      {items.length === 0 && (
        <div className="sheet mt-8 max-w-[640px] p-6">
          <h2 className="mt-0 text-xl">The list is empty</h2>
          <p>{whose === 'all' ? 'Every approved task is either finished or not due yet. Tasks come here when a patient asks for help, is late, or says something is done.' : 'Nothing is assigned here. Look at everyone’s list.'}</p>
          <Link to="/clinic/patients" className="btn">See all patients</Link>
        </div>
      )}

      <div aria-busy={loading}>
        {GROUPS.map((g) => {
          const rows = items.filter((i) => groupOf(i) === g.id);
          if (!rows.length) return null;
          return (
            <section key={g.id} aria-labelledby={`g-${g.id}`} className="mt-7">
              <div className={`flex flex-wrap items-baseline gap-x-3 border-b-2 pb-1 ${g.id === 'urgent' ? 'border-alarm text-alarm' : 'border-pen'}`}>
                <h2 id={`g-${g.id}`} className="m-0 flex items-center gap-2 text-xl">{g.id === 'urgent' && <Icon name="alert" size={22} />}{g.title} ({rows.length})</h2>
                <p className="m-0 text-[0.95rem] text-soft">{g.hint}</p>
              </div>
              <ul className="m-0 list-none bg-white p-0">
                {rows.map((i) => (
                  <li key={i.key} data-testid="work-row" className={`grid grid-cols-[58px_1fr] gap-x-4 gap-y-3 border-b border-line px-3 py-4 md:grid-cols-[58px_1fr_300px] ${g.id === 'urgent' ? 'bg-alarm-wash' : ''}`}>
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
                        <div className="flex flex-wrap justify-center">
                          {i.nextAction !== 'arrange' && <button className="btn btn-plain px-1.5 text-[0.9rem]" onClick={() => setOpen({ kind: 'call', item: i })}>Log contact</button>}
                          <button className="btn btn-plain px-1.5 text-[0.9rem]" onClick={() => setOpen({ kind: 'message', item: i })}>WhatsApp</button>
                          <button className="btn btn-plain px-1.5 text-[0.9rem]" disabled={act.busy} onClick={() => assign(i)}>Give to {i.assignee === 'doctor' ? 'coordinator' : 'doctor'}</button>
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {open?.kind === 'call' && <CallSheet task={ref(open.item)} {...(open.prefer ? { prefer: open.prefer } : {})} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'message' && <MessageSheet task={ref(open.item)} onClose={() => setOpen(null)} />}
      {open?.kind === 'move' && <MoveSheet taskId={open.item.taskId!} title={`${open.item.title}, ${open.item.patientName}`} to={open.to} noteRequired={open.noteRequired ?? false} {...(open.heading ? { heading: open.heading } : {})} {...(open.hint ? { hint: open.hint } : {})} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'date' && <EditTaskSheet task={{ id: open.item.taskId!, title: open.item.title, dueOn: open.item.dueOn, doctorNote: null }} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'answer' && <AnswerSheet item={open.item} onClose={() => setOpen(null)} onDone={done} />}
    </>
  );
}

function AnswerSheet({ item, onClose, onDone }: { item: WorklistItem; onClose: () => void; onDone: (m: string) => void }) {
  const { api } = useClinic();
  const [note, setNote] = useState('');
  const act = useAction();
  return (
    <Sheet title={`${item.reason === 'red_flag_message' ? 'Call' : 'Answer'} ${item.patientName}`} onClose={onClose}>
      <p className="mt-0">{item.reasonText}</p>
      {item.helpReason && <p>{HELP[item.helpReason]}</p>}
      <a className="btn btn-pen min-h-12 w-full text-lg" href={`tel:${item.phone}`}><Icon name="phone" />{item.phone}</a>
      <p className="mt-1 text-sm text-soft">Demo number. It does not connect to anyone.</p>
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
