import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { TEMPLATE_KEYS, TEMPLATES } from '../../../shared/templates.ts';
import type { ApproveResult, ClinicTask, DraftResult, Suggestion, TemplateKey, Unmatched } from '../../../shared/types.ts';
import { addDays, longDate, relDays } from '../lib/dates.ts';
import { Link } from '../lib/router.tsx';
import { rememberPatientLink } from '../lib/session.ts';
import { keepUnsent, staffKey, unsent } from '../lib/unsent.ts';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { SAMPLE_NOTES } from '../samples.ts';
import { ErrorNote, Leaf } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { LinkMaker } from './PatientPage.tsx';
import { EditTaskSheet } from './TaskSheets.tsx';
import { DRAFT_WARNING, FLAG, KIND, MUST_DECIDE, WHY_LEFT } from './words.ts';

type Item = Suggestion & { doctorNote: string | null };
type Choice = 'keep' | 'remove' | null;
type Choices = Record<string, Choice>;

const fromTask = (t: ClinicTask): Item => ({
  taskId: t.id, templateKey: t.templateKey, kind: t.kind, title: t.title, dueInDays: null, dueOn: t.dueOn,
  sourceQuote: t.sourceQuote ?? '', sourceStart: t.sourceStart ?? 0, sourceEnd: t.sourceEnd ?? 0, confidence: t.confidence ?? 1, flags: t.flags, doctorNote: t.doctorNote,
});
const mustDecide = (s: Item) => s.flags.some((f) => MUST_DECIDE.includes(f));

export function NewPlan({ id }: { id: string }) {
  const { api, me, role } = useClinic();
  const draftId = new URLSearchParams(window.location.search).get('draft');
  const detail = useLoad(() => api.patient(id), [api, id]);
  const noteKey = staffKey('note', id);
  const [text, setText] = useState(() => unsent<string>(noteKey) ?? '');
  const [kept] = useState(text);
  useEffect(() => keepUnsent(noteKey, text.trim() ? text : null), [noteKey, text]);
  const [draft, setDraft] = useState<DraftResult | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [choice, setChoice] = useState<Choices>({});
  const [result, setResult] = useState<ApproveResult | null>(null);
  const act = useAction();
  const aiOn = me.clinic.features.plan_drafter;

  function openDraft(d: DraftResult, list: Item[]) {
    setDraft(d);
    setItems(list);
    setChoice(Object.fromEntries(list.map((s) => [s.taskId, mustDecide(s) ? null : 'keep'])));
    window.scrollTo(0, 0);
  }
  // A plan drafted earlier: rebuild it from the stored tasks.
  const resumed = useRef(false);
  useEffect(() => {
    if (!draftId || !detail.data || resumed.current) return;
    const plan = detail.data.plans.find((p) => p.id === draftId && p.status === 'draft');
    if (!plan) return;
    resumed.current = true;
    openDraft(
      { planId: plan.id, engine: plan.engine, noteText: plan.noteText, suggestions: [], unmatched: [], warnings: [] },
      detail.data.tasks.filter((t) => t.planId === plan.id && t.state === 'suggested').map(fromTask),
    );
  }, [draftId, detail.data]);

  const name = detail.data?.patient.name ?? 'patient';
  const start = (mode: 'draft' | 'manual') => void act.run(async () => {
    const d = mode === 'draft' ? await api.draft(id, text) : await api.manualPlan(id, text.trim());
    // The note is stored with the draft now.
    setText('');
    openDraft(d, d.suggestions.map((s) => ({ ...s, doctorNote: null })));
  });
  const head = (title: string) => (
    <>
      <Link to={`/clinic/patients/${id}`} className="inline-flex min-h-10 items-center gap-1"><Icon name="back" size={18} />{name}</Link>
      <h1 className="mt-1 mb-2 text-3xl">{title}</h1>
    </>
  );

  if (detail.error && !detail.data) return <ErrorNote error={detail.error} onRetry={() => void detail.reload()} title="This patient could not load" />;

  if (result) {
    return (
      <>
        {head(`${name}’s plan is live`)}
        <p className="text-lg">{result.approved} {result.approved === 1 ? 'task is' : 'tasks are'} approved{result.removed ? ` and ${result.removed} removed` : ''}. Each one stays with the clinic until you confirm it.</p>
        <div className="sheet max-w-[600px] p-5">
          <h2 className="mt-0 mb-2 text-xl">Now give it to {name}</h2>
          <p className="m-0">Send the link, hand over the printed card, or call if they have no smartphone.</p>
          <Link to={`/clinic/patients/${id}/call`} className="btn mt-3"><Icon name="phone" size={16} />Phone call mode</Link>
          <LinkMaker id={id} links={result} />
        </div>
        <p className="mt-5"><Link to={`/clinic/patients/${id}`} className="btn">Back to {name}</Link></p>
      </>
    );
  }

  if (!draft) {
    return (
      <>
        {head(`New plan for ${name}`)}
        {!aiOn && <p className="rounded-lg bg-wash px-4 py-3"><strong>Plan drafting is switched off.</strong> You can add tasks by hand below. {role === 'doctor' ? <Link to="/clinic/switches">Change AI switches</Link> : 'Only the doctor can switch it on.'}</p>}
        <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
          <div>
            <label className="block font-semibold" htmlFor="note">What was said in the consultation{aiOn ? '' : ' (optional)'}</label>
            <p className="mt-0 mb-2 text-soft">Paste the note as you wrote it. Do not enter real patient information.</p>
            <textarea id="note" className="field text-lg leading-relaxed" rows={9} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />
            {kept.trim() && kept === text && <p role="status" className="mt-2 mb-0 text-soft">This is the note you typed before. It is not saved yet.</p>}
            {act.error && <ErrorNote error={act.error} title="The draft was not made" />}
            <div className="mt-4 flex flex-wrap gap-3">
              {aiOn && <button className="btn btn-pen min-h-12 px-5" disabled={act.busy || !text.trim()} onClick={() => start('draft')}>{act.busy ? 'Reading the note…' : 'Draft tasks from this note'}</button>}
              <button className={`btn min-h-12 px-5 ${aiOn ? '' : 'btn-pen'}`} disabled={act.busy} onClick={() => start('manual')}>Add tasks by hand</button>
            </div>
          </div>
          <section>
            <h2 className="mt-0 mb-2 text-lg">Use a sample note</h2>
            <div className="grid gap-2">
              {SAMPLE_NOTES.map((s) => <button key={s.id} className="btn justify-start text-left" onClick={() => setText(s.text)}>{s.label}</button>)}
            </div>
          </section>
        </div>
      </>
    );
  }

  return (
    <Review
      id={id} name={name} draft={draft} items={items} openTasks={(detail.data?.tasks ?? []).filter((t) => !['suggested', 'confirmed', 'cancelled', 'declined'].includes(t.state))} choice={choice} setChoice={setChoice} head={head}
      addItem={(s) => { setItems((l) => [...l, s]); setChoice((c) => ({ ...c, [s.taskId]: 'keep' })); }}
      refresh={async () => {
        const fresh = new Map((await api.patient(id)).tasks.map((t) => [t.id, t]));
        setItems((l) => l.map((s) => { const t = fresh.get(s.taskId); return t ? { ...s, title: t.title, dueOn: t.dueOn, doctorNote: t.doctorNote, flags: t.flags } : s; }));
      }}
      onApproved={(r) => { rememberPatientLink(id, r.patientLink); setResult(r); window.scrollTo(0, 0); }}
    />
  );
}

function Review({ id, name, draft, items, openTasks, choice, setChoice, head, addItem, refresh, onApproved }: {
  id: string; name: string; draft: DraftResult; items: Item[]; openTasks: ClinicTask[]; choice: Choices; setChoice: (f: (c: Choices) => Choices) => void;
  head: (t: string) => ReactNode; addItem: (s: Item) => void; refresh: () => Promise<void>; onApproved: (r: ApproveResult) => void;
}) {
  const { api, me, role, say } = useClinic();
  const [active, setActive] = useState<string | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const [adding, setAdding] = useState<{ title: string } | null>(items.length === 0 ? { title: '' } : null);
  const act = useAction();
  const kept = items.filter((s) => choice[s.taskId] === 'keep');
  const removed = items.filter((s) => choice[s.taskId] === 'remove');
  const undecided = items.length - kept.length - removed.length;
  const number = useMemo(() => new Map(items.map((s, i) => [s.taskId, i + 1])), [items]);
  const engine = draft.engine === 'manual' ? 'Written by hand.' : draft.engine === 'rules' ? 'Drafted by fixed rules.' : `Drafted by an AI model (${draft.engine.replace('llm:', '')}).`;

  function focusCard(taskId: string) {
    setActive(taskId);
    document.getElementById(`s-${taskId}`)?.scrollIntoView({ block: 'center' });
  }
  const approve = () => void act.run(async () => { onApproved(await api.approve(draft.planId, kept.map((s) => s.taskId), removed.map((s) => s.taskId))); });

  return (
    <>
      {head(`Check the plan for ${name}`)}
      <p className="mt-0">{engine} The patient sees nothing until the doctor approves.</p>
      {draft.warnings.filter((w) => w !== 'duplicate_of_open_task').map((w) => <p key={w} className="my-2 flex items-center gap-2 rounded-lg bg-marigold-wash px-4 py-2 text-marigold-ink"><Icon name="alert" />{DRAFT_WARNING[w]}</p>)}

      <div className={`mt-4 grid items-start gap-6 ${draft.noteText ? 'lg:grid-cols-[5fr_7fr]' : ''}`}>
        {draft.noteText && (
          <section>
            <h2 className="mt-0 mb-2 text-xl">Your note</h2>
            <NoteText text={draft.noteText} items={items} unmatched={draft.unmatched} active={active} number={number} onPick={focusCard} />
            {draft.unmatched.length > 0 && (
              <>
                <h3 className="mt-4 mb-1 text-base">Not turned into tasks ({draft.unmatched.length})</h3>
                <ul className="m-0 list-none p-0">
                  {draft.unmatched.map((u) => (
                    <li key={u.start} className="border-b border-line py-2">
                      <span className="note-left">{u.text}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2">{WHY_LEFT[u.why]}
                        {(u.why === 'not_recognised' || u.why === 'conditional') && <button className="btn btn-plain min-h-8 px-1 underline" onClick={() => setAdding({ title: u.text.replace(/[.\s]+$/, '').slice(0, 120) })}>Add as a task</button>}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}

        <section className="min-w-0">
          <h2 className="mt-0 mb-2 text-xl">Tasks for the patient ({items.length})</h2>
          <ul className="m-0 grid list-none gap-3 p-0">
            {items.map((s) => {
              const c = choice[s.taskId];
              const ask = mustDecide(s) && !c;
              const twin = s.templateKey === 'custom' ? undefined : openTasks.find((t) => t.templateKey === s.templateKey);
              return (
                <li
                  key={s.taskId} id={`s-${s.taskId}`} data-testid="suggestion"
                  onMouseEnter={() => setActive(s.taskId)} onFocus={() => setActive(s.taskId)}
                  className={`sheet p-4 ${ask ? 'border-2 border-dashed border-marigold-ink' : active === s.taskId ? 'border-pen' : ''} ${c === 'remove' ? 'bg-paper' : ''}`}
                >
                  <div className="flex gap-4">
                    <Leaf date={s.dueOn} />
                    <div className="min-w-0 flex-1">
                      <p className={`m-0 text-lg font-bold ${c === 'remove' ? 'line-through' : ''}`}>{s.sourceQuote ? `${number.get(s.taskId)}. ` : ''}{s.title}</p>
                      <p className="m-0">{KIND[s.kind]}{s.dueOn ? `, due ${longDate(s.dueOn)} (${relDays(s.dueOn, me.today)})` : ', no date yet'}</p>
                      <p className="mt-1 mb-0 text-soft">{s.sourceQuote ? <>From your note: “{s.sourceQuote}”</> : 'Added by hand'}</p>
                      {s.doctorNote && <p className="mt-1 mb-0">Note to patient: {s.doctorNote}</p>}
                      {twin && <p className="mt-1 mb-0 flex items-start gap-2 text-marigold-ink"><Icon name="alert" size={18} />Already open{twin.dueOn ? `, due ${longDate(twin.dueOn)}` : ''}. Remove this one unless you want both.</p>}
                      {s.flags.map((f) => <p key={f} className="mt-1 mb-0 flex items-start gap-2 text-marigold-ink"><Icon name="alert" size={18} />{FLAG[f]}</p>)}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button aria-pressed={c === 'keep'} className={`btn ${c === 'keep' ? 'border-leaf bg-leaf-wash' : ''}`} onClick={() => setChoice((x) => ({ ...x, [s.taskId]: 'keep' }))}>{c === 'keep' && <Icon name="check" size={16} />}{c === 'keep' ? 'Included' : 'Include'}</button>
                    <button aria-pressed={c === 'remove'} className={`btn ${c === 'remove' ? 'border-ink' : ''}`} onClick={() => setChoice((x) => ({ ...x, [s.taskId]: 'remove' }))}>{c === 'remove' ? 'Removed' : 'Remove'}</button>
                    {role === 'doctor' && <button className="btn" onClick={() => setEditing(s)}>Edit</button>}
                    {ask && <strong className="text-marigold-ink">Include or remove?</strong>}
                  </div>
                </li>
              );
            })}
          </ul>
          {adding
            ? <AddTask key={adding.title} planId={draft.planId} today={me.today} initialTitle={adding.title} onAdded={(s) => { addItem(s); setAdding(null); say('Task added.'); }} onCancel={items.length ? () => setAdding(null) : undefined} />
            : <button className="btn mt-3" onClick={() => setAdding({ title: '' })}>Add another task</button>}
        </section>
      </div>

      {act.error && <ErrorNote error={act.error} title="The plan was not approved" />}
      <div className="sticky bottom-0 z-10 -mx-4 mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t-2 border-pen bg-white px-4 py-3">
        {role === 'doctor' ? (
          <>
            <button className="btn btn-done min-h-12 px-6 text-lg" disabled={act.busy || kept.length === 0 || undecided > 0} onClick={approve}>
              {act.busy ? 'Approving…' : `Approve ${kept.length} ${kept.length === 1 ? 'task' : 'tasks'}${removed.length ? `, remove ${removed.length}` : ''}`}
            </button>
            <span>{undecided > 0 ? <strong>{undecided} {undecided === 1 ? 'task needs' : 'tasks need'} a yes or no from you first.</strong> : 'You are approving the words and dates the patient will see.'}</span>
          </>
        ) : <span><strong>Saved as a draft.</strong> Only the doctor can approve. It is on the doctor’s list now.</span>}
        <Link to={`/clinic/patients/${id}`} className="btn ml-auto hidden md:inline-flex">Leave as draft</Link>
      </div>
      {editing && <EditTaskSheet task={{ id: editing.taskId, title: editing.title, dueOn: editing.dueOn, doctorNote: editing.doctorNote }} onClose={() => setEditing(null)} onDone={(m) => { setEditing(null); say(m); void act.run(refresh); }} />}
    </>
  );
}

/** The note as written, with each sentence that became a task marked and numbered. */
function NoteText({ text, items, unmatched, active, number, onPick }: { text: string; items: Item[]; unmatched: Unmatched[]; active: string | null; number: Map<string, number>; onPick: (id: string) => void }) {
  const pieces = useMemo(() => {
    const src = items.filter((s) => s.sourceQuote && s.sourceEnd > s.sourceStart);
    const cuts = [...new Set([0, text.length, ...src.flatMap((s) => [s.sourceStart, s.sourceEnd]), ...unmatched.flatMap((u) => [u.start, u.end])])]
      .filter((n) => n >= 0 && n <= text.length).sort((a, b) => a - b);
    return cuts.slice(0, -1).map((from, i) => {
      const to = cuts[i + 1]!;
      return {
        from, words: text.slice(from, to),
        tasks: src.filter((s) => s.sourceStart <= from && s.sourceEnd >= to),
        ends: src.filter((s) => s.sourceEnd === to),
        left: unmatched.some((u) => u.start <= from && u.end >= to),
      };
    });
  }, [text, items, unmatched]);
  return (
    <p className="sheet m-0 p-4 text-lg leading-[1.9] whitespace-pre-wrap">
      {pieces.map((p) => p.tasks.length ? (
        <mark key={p.from} className="note-mark" data-active={p.tasks.some((s) => s.taskId === active)} data-low={p.tasks.some(mustDecide)} onClick={() => onPick(p.tasks[0]!.taskId)}>
          {p.words}{p.ends.length > 0 && <sup className="ml-0.5 font-bold">{p.ends.map((s) => number.get(s.taskId)).join(', ')}</sup>}
        </mark>
      ) : p.left ? <span key={p.from} className="note-left">{p.words}</span> : <span key={p.from}>{p.words}</span>)}
    </p>
  );
}

function AddTask({ planId, today, initialTitle, onAdded, onCancel }: { planId: string; today: string; initialTitle: string; onAdded: (s: Item) => void; onCancel: (() => void) | undefined }) {
  const { api } = useClinic();
  const [key, setKey] = useState<TemplateKey>(initialTitle ? 'custom' : 'follow_up_visit');
  const [title, setTitle] = useState(initialTitle);
  const [dueOn, setDueOn] = useState(addDays(today, 14));
  const [note, setNote] = useState('');
  const act = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void act.run(async () => {
      const s = await api.addTask(planId, { templateKey: key, ...(key === 'custom' ? { title: title.trim() } : {}), dueOn: dueOn || null, ...(note.trim() ? { doctorNote: note.trim() } : {}) });
      onAdded({ ...s, doctorNote: note.trim() || null });
    });
  };
  return (
    <form onSubmit={submit} className="sheet mt-3 grid gap-3 p-4">
      <h3 className="m-0 text-lg">Add a task</h3>
      <label className="font-semibold">What
        <select className="field mt-1 font-normal" value={key} onChange={(e) => setKey(e.target.value as TemplateKey)}>
          {TEMPLATE_KEYS.map((k) => <option key={k} value={k}>{k === 'custom' ? 'Something else (your own words)' : TEMPLATES[k].title.en}</option>)}
        </select>
      </label>
      {key === 'custom' && <label className="font-semibold">Your words (shown as written, not translated)<input className="field mt-1 font-normal" maxLength={120} required value={title} onChange={(e) => setTitle(e.target.value)} /></label>}
      <label className="font-semibold">Due by<input type="date" className="field mt-1 font-normal" min={today} value={dueOn} onChange={(e) => setDueOn(e.target.value)} /></label>
      <label className="font-semibold">Note to the patient (optional)<input className="field mt-1 font-normal" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {act.error && <ErrorNote error={act.error} />}
      <div className="flex gap-3">
        <button className="btn btn-pen min-h-11 px-5" disabled={act.busy || (key === 'custom' && !title.trim())}>Add task</button>
        {onCancel && <button type="button" className="btn min-h-11" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
