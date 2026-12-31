import { useEffect, useState } from 'react';
import type { ClinicTask, ContactChannel, ContactOutcome, FamilyContact, Lang, TaskState } from '../../../shared/types.ts';
import { addMonths } from '../lib/dates.ts';
import { go } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { copyText, ErrorNote, Sheet } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { FormSheet } from './FormSheet.tsx';
import { FamilyLine } from './FamilyLine.tsx';
import { LANG_EN, MOVE, OUTCOME } from './words.ts';

export interface TaskRef { taskId: string; title: string; patientName: string; phone: string; language: Lang; familyContact?: FamilyContact }

export function CallSheet({ task, onClose, onDone, prefer }: { task: TaskRef; onClose: () => void; onDone: (message: string) => void; prefer?: ContactOutcome }) {
  const { api, demo } = useClinic();
  const [channel, setChannel] = useState<ContactChannel>('call');
  const [outcome, setOutcome] = useState<ContactOutcome | null>(prefer ?? null);
  const [note, setNote] = useState('');
  const act = useAction();
  return (
    <FormSheet title={`Contact ${task.patientName}`} dirty={note.trim() !== '' || outcome !== (prefer ?? null)} onClose={onClose}>
      <p className="mt-0">{task.title}. Speaks {LANG_EN[task.language]}.</p>
      <a className="btn btn-pen mb-1 min-h-12 w-full text-lg" href={`tel:${task.phone}`}><Icon name="phone" />{task.phone}</a>
      {!demo.persistent && <p className="mt-1 text-sm text-soft">Demo number. It does not connect to anyone.</p>}
      <FamilyLine contact={task.familyContact} />
      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-1 p-0 font-semibold">How did you contact them?</legend>
        <div className="flex flex-wrap gap-4">
          {(['call', 'whatsapp', 'visit'] as ContactChannel[]).map((c) => (
            <label key={c} className="flex min-h-10 items-center gap-2"><input type="radio" name="channel" className="size-4 accent-pen" checked={channel === c} onChange={() => setChannel(c)} />{c === 'call' ? 'Call' : c === 'whatsapp' ? 'WhatsApp' : 'In person'}</label>
          ))}
        </div>
      </fieldset>
      <fieldset className="m-0 mt-3 border-0 p-0">
        <legend className="mb-1 p-0 font-semibold">What happened?</legend>
        <div className="grid gap-2">
          {(Object.keys(OUTCOME) as ContactOutcome[]).map((o) => (
            <label key={o} className={`flex min-h-11 items-center gap-2 rounded-lg border-[1.5px] px-3 ${outcome === o ? 'border-pen bg-wash font-semibold' : 'border-line'}`}>
              <input type="radio" name="outcome" className="size-4 accent-pen" checked={outcome === o} onChange={() => setOutcome(o)} />{OUTCOME[o]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="mt-3 block font-semibold">Note (optional)<input className="field mt-1 font-normal" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {act.error && <ErrorNote error={act.error} />}
      <div className="mt-4 flex gap-3">
        <button className="btn btn-pen min-h-11 px-5" disabled={!outcome || act.busy} onClick={() => outcome && void act.run(async () => { await api.contact(task.taskId, channel, outcome, note.trim() || undefined); onDone(`Saved: ${OUTCOME[outcome].toLowerCase()}.`); })}>Save</button>
        <button className="btn min-h-11" onClick={onClose}>Cancel</button>
      </div>
    </FormSheet>
  );
}

export function MessageSheet({ task, onClose }: { task: TaskRef; onClose: () => void }) {
  const { api } = useClinic();
  const [lang, setLang] = useState<Lang>(task.language);
  const [text, setText] = useState('');
  const [copied, setCopied] = useState<boolean | null>(null);
  const load = useLoad(() => api.messageDraft(task.taskId, lang), [api, task.taskId, lang]);
  useEffect(() => { if (load.data) setText(load.data.text); }, [load.data]);
  return (
    <Sheet title={`Message for ${task.patientName}`} onClose={onClose}>
      <p className="mt-0">Copy this and send it from the clinic’s own WhatsApp. Saathi does not send messages.</p>
      <label className="mb-3 block font-semibold">Language
        <select className="field mt-1 font-normal" value={lang} onChange={(e) => { setLang(e.target.value as Lang); setCopied(null); }}>
          {(['en', 'hi', 'kn'] as Lang[]).map((l) => <option key={l} value={l}>{LANG_EN[l]}</option>)}
        </select>
      </label>
      {load.error && <ErrorNote error={load.error} onRetry={() => void load.reload()} />}
      <label className="block font-semibold">Message
        <textarea lang={lang} className="field mt-1 font-normal" rows={7} value={text} onChange={(e) => { setText(e.target.value); setCopied(null); }} />
      </label>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button className="btn btn-pen min-h-11 px-5" disabled={!text} onClick={() => void copyText(text).then(setCopied)}><Icon name="copy" />Copy message</button>
        <button className="btn min-h-11" onClick={onClose}>Close</button>
        <span role="status">{copied === true ? 'Copied.' : copied === false ? 'Could not copy. Select the text and copy it.' : ''}</span>
      </div>
    </Sheet>
  );
}

/** Used for every state change, so nothing moves on a stray tap. */
export function MoveSheet({ taskId, title, to, noteExpected, noteRequired, heading, action = MOVE[to], hint, onStale, onClose, onDone }: {
  taskId: string; title: string; to: TaskState; noteExpected?: boolean; noteRequired?: boolean; heading?: string; action?: string; hint?: string;
  /** Someone else was faster: read the list again. */ onStale: () => Promise<void>; onClose: () => void; onDone: (message: string, task: ClinicTask) => void;
}) {
  const { api } = useClinic();
  const [note, setNote] = useState('');
  const act = useAction();
  const stale = act.error?.status === 409;
  useEffect(() => { if (stale) void onStale(); }, [stale]);
  if (stale) return (
    <FormSheet key="stale" title="Someone has already updated this task" dirty={false} onClose={onClose}>
      <p className="mt-0 font-semibold">{title}</p>
      <p role="alert">Nothing was changed now. The page behind this message shows how the task stands.</p>
      <button className="btn btn-pen min-h-11 px-5" onClick={onClose}>Close</button>
    </FormSheet>
  );
  return (
    <FormSheet title={heading ?? `${MOVE[to]}?`} dirty={note.trim() !== ''} onClose={onClose}>
      <p className="mt-0 font-semibold">{title}</p>
      {hint && <p>{hint}</p>}
      <label className="block font-semibold">Note {noteRequired ? '(needed: where and when it was done)' : noteExpected ? '(please add one)' : '(optional)'}
        <input className="field mt-1 font-normal" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {act.error && <ErrorNote error={act.error} />}
      <div className="mt-4 flex gap-3">
        <button className={`btn min-h-11 px-5 ${to === 'confirmed' ? 'btn-done' : 'btn-pen'}`} disabled={act.busy || (noteRequired && !note.trim())} onClick={() => void act.run(async () => { const after = await api.move(taskId, to, note.trim() || undefined); onDone(`${title}: ${MOVE[to].toLowerCase()}.`, after); })}>{action}</button>
        <button className="btn min-h-11" onClick={onClose}>Cancel</button>
      </div>
    </FormSheet>
  );
}

const MONTHS_AHEAD = [3, 6, 12];
/** Drafts the same check again for a later day. The clinic chooses the day: nothing is suggested, and the doctor approves the draft like any other. */
export function NextCheckSheet({ task, onClose }: { task: Pick<ClinicTask, 'patientId' | 'title' | 'templateKey'>; onClose: () => void }) {
  const { api, me } = useClinic();
  const [dueOn, setDueOn] = useState('');
  const act = useAction();
  return (
    <FormSheet title={`Plan the next one: ${task.title}`} dirty={dueOn !== ''} onClose={onClose}>
      <form onSubmit={(event) => {
        event.preventDefault();
        void act.run(async () => {
          const { planId } = await api.manualPlan(task.patientId, '');
          try {
            await api.addTask(planId, { templateKey: task.templateKey, ...(task.templateKey === 'custom' ? { title: task.title } : {}), dueOn });
          } catch (error) {
            // Never leave an empty draft on the doctor's list.
            await api.discard(planId).catch(() => undefined);
            throw error;
          }
          go(`/clinic/patients/${task.patientId}/plan?draft=${planId}`);
        });
      }}>
        <div role="group" aria-label="When" className="flex flex-wrap gap-2">
          {MONTHS_AHEAD.map((n) => { const day = addMonths(me.today, n); return <button key={n} type="button" className="btn min-h-11 flex-1" aria-pressed={dueOn === day} onClick={() => setDueOn(day)}>In {n} months</button>; })}
        </div>
        <label className="mt-3 block font-semibold">Due by<input type="date" className="field mt-1 font-normal" required min={me.today} value={dueOn} onChange={(event) => setDueOn(event.target.value)} /></label>
        <p className="mb-0 text-soft">This makes a draft plan. The patient sees nothing until the doctor approves it.</p>
        {act.error && <ErrorNote error={act.error} title="The draft was not made" />}
        <div className="mt-4 flex gap-3"><button className="btn btn-pen min-h-11 px-5" disabled={!dueOn || act.busy}>Make the draft</button><button type="button" className="btn min-h-11" onClick={onClose}>Cancel</button></div>
      </form>
    </FormSheet>
  );
}

export function EditTaskSheet({ task, onClose, onDone }: { task: Pick<ClinicTask, 'id' | 'title' | 'dueOn' | 'doctorNote'>; onClose: () => void; onDone: (message: string) => void }) {
  const { api, me } = useClinic();
  const [title, setTitle] = useState(task.title);
  const [dueOn, setDueOn] = useState(task.dueOn ?? '');
  const [note, setNote] = useState(task.doctorNote ?? '');
  const act = useAction();
  return (
    <FormSheet title="Change this task" dirty={title !== task.title || dueOn !== (task.dueOn ?? '') || note !== (task.doctorNote ?? '')} onClose={onClose}>
      <div className="grid gap-3">
        <label className="font-semibold">Task<input className="field mt-1 font-normal" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="font-semibold">Due by<input type="date" className="field mt-1 font-normal" min={me.today} value={dueOn} onChange={(e) => setDueOn(e.target.value)} /></label>
        <label className="font-semibold">Note to the patient (shown as you write it, not translated)<textarea className="field mt-1 font-normal" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      {act.error && <ErrorNote error={act.error} />}
      <div className="mt-4 flex gap-3">
        <button
          className="btn btn-pen min-h-11 px-5"
          disabled={act.busy || !title.trim()}
          onClick={() => void act.run(async () => {
            await api.patchTask(task.id, {
              ...(title.trim() !== task.title ? { title: title.trim() } : {}),
              ...(dueOn !== (task.dueOn ?? '') ? { dueOn: dueOn || null } : {}),
              ...(note.trim() !== (task.doctorNote ?? '') ? { doctorNote: note.trim() } : {}),
            });
            onDone('Task changed.');
          })}
        >Save changes</button>
        <button className="btn min-h-11" onClick={onClose}>Cancel</button>
      </div>
    </FormSheet>
  );
}
