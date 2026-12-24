import { useState } from 'react';
import { LANG_NAME, ui, UI_LANGS, type UiKey } from '../../../shared/i18n.ts';
import { TEMPLATES } from '../../../shared/templates.ts';
import type { ClinicTask, HelpReason, Lang, PhoneAnswer } from '../../../shared/types.ts';
import type { PhoneAnswerBody } from '../lib/api.ts';
import { longDate, weekday } from '../lib/dates.ts';
import { go, Link } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { HELP, LANG_EN, STATE } from './words.ts';

const ANSWERS: Array<{ answer: PhoneAnswer; icon: IconName; label: string; saved: string }> = [
  { answer: 'understood', icon: 'check', label: 'Understood, will do it', saved: 'Saved: understood.' },
  { answer: 'done_here', icon: 'clinic', label: 'Done, at this clinic', saved: 'Saved: says it is done here. The clinic still has to confirm it.' },
  { answer: 'done_elsewhere', icon: 'pin', label: 'Done, somewhere else', saved: 'Saved: says it was done elsewhere. The clinic still has to confirm it.' },
  { answer: 'needs_help', icon: 'help', label: 'Needs help', saved: '' },
  { answer: 'feel_fine', icon: 'fine', label: 'Feels fine, asks if it is needed', saved: 'Saved: feels fine, asks if it is needed. It is on the list for a call back.' },
  { answer: 'declined', icon: 'close', label: 'Does not want it', saved: 'Saved: does not want it.' },
  { answer: 'no_answer', icon: 'phone', label: 'Nobody picked up', saved: 'Saved: no answer.' },
];
const REASONS: HelpReason[] = ['transport', 'alone', 'cost', 'not_clear', 'fear', 'other'];

/**
 * For patients without a smartphone. Staff read approved words aloud in the patient's language
 * and record the same answers the patient would have tapped.
 */
export function PhoneCall({ id }: { id: string }) {
  const { api, tick, me, say } = useClinic();
  const { data, error, reload } = useLoad(() => api.patient(id), [api, id, tick]);
  const [taskId, setTaskId] = useState(() => new URLSearchParams(window.location.search).get('task') ?? '');
  const [chosenLang, setLang] = useState<Lang | null>(null);
  const [askWhy, setAskWhy] = useState(false);
  const [note, setNote] = useState('');
  const [inPerson, setInPerson] = useState(false);
  const act = useAction();

  if (!data) return error ? <ErrorNote error={error} onRetry={() => void reload()} title="This patient could not load" /> : <p role="status">Loading…</p>;
  const { patient } = data;
  const lang = chosenLang ?? patient.language;
  const open = data.tasks.filter((t) => t.phoneAnswers.length > 0).sort((a, b) => (a.dueOn ?? '9').localeCompare(b.dueOn ?? '9'));
  const task = open.find((t) => t.id === taskId) ?? open[0];
  const back = <Link to={`/clinic/patients/${id}`} className="inline-flex min-h-10 items-center gap-1"><Icon name="back" size={18} />{patient.name}</Link>;
  if (!task) return <>{back}<h1 className="mt-1 text-3xl">Phone call mode</h1><p>There is no open task to call {patient.name} about.</p></>;

  const save = (body: PhoneAnswerBody, saved: string) => void act.run(async () => {
    await api.phoneAnswer(task.id, { ...body, ...(inPerson ? { via: 'in_person' as const } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
    setNote('');
    setAskWhy(false);
    const next = open.find((t) => t.id !== task.id);
    if (next && body.answer !== 'no_answer') { setTaskId(next.id); await reload(); say(`${saved} Next: ${next.title}.`); }
    else { go(`/clinic/patients/${id}`); setTimeout(() => say(saved), 0); }
  });

  return (
    <>
      {back}
      <h1 className="mt-1 mb-1 text-3xl">Phone call mode</h1>
      <p className="mt-0 max-w-[75ch]">For patients without a smartphone. Read the lines aloud, then record what {patient.name} says. It counts the same as an answer from their phone, and the record shows that you entered it.</p>
      <div className="flex flex-wrap items-center gap-3">
        <a className="btn btn-pen min-h-12 px-5 text-lg" href={`tel:${patient.phone}`}><Icon name="phone" />Call {patient.phone}</a>
        <span className="text-soft">Demo number. It does not connect to anyone.</span>
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <section className="sheet p-5" aria-labelledby="script">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 id="script" className="m-0 text-xl">Say this</h2>
            <div role="group" aria-label="Script language" className="flex gap-1">
              {UI_LANGS.map((l) => <button key={l} lang={l} aria-pressed={lang === l} className={`btn ${lang === l ? 'border-pen bg-pen text-white' : ''}`} onClick={() => setLang(l)}>{LANG_NAME[l]}</button>)}
            </div>
          </div>
          {open.length > 1 && (
            <label className="mb-4 block font-semibold">Task
              <select className="field mt-1 font-normal" value={task.id} onChange={(e) => { setTaskId(e.target.value); setAskWhy(false); }}>{open.map((t) => <option key={t.id} value={t.id}>{t.title}{t.dueOn ? `, by ${longDate(t.dueOn)}` : ''}</option>)}</select>
            </label>
          )}
          <Script task={task} lang={lang} name={patient.name} clinic={me.clinic.name} phone={me.clinic.phone} />
        </section>

        <section className="sheet p-5 lg:sticky lg:top-4" aria-labelledby="answer">
          <h2 id="answer" className="mt-0 mb-1 text-xl">What did they say?</h2>
          <p className="mt-0">{task.title}. <span className="text-soft">Now: {STATE[task.state].text.toLowerCase()}.</span></p>
          {act.error && <ErrorNote error={act.error} title="The answer was not saved" />}
          {!askWhy ? (
            <div className="grid gap-2">
              {ANSWERS.filter((a) => task.phoneAnswers.includes(a.answer)).map((a) => (
                <Answer key={a.answer} icon={a.icon} busy={act.busy} onClick={() => (a.answer === 'needs_help' ? setAskWhy(true) : save({ answer: a.answer }, a.saved))}>{a.label}</Answer>
              ))}
            </div>
          ) : (
            <div className="grid gap-2">
              <p className="m-0 font-semibold">What is in the way?</p>
              {REASONS.map((r) => <Answer key={r} icon="help" busy={act.busy} onClick={() => save({ answer: 'needs_help', helpReason: r }, `Saved: ${HELP[r].toLowerCase()}.`)}>{HELP[r]}</Answer>)}
              <button className="btn btn-plain" onClick={() => setAskWhy(false)}>Back</button>
            </div>
          )}
          <label className="mt-4 block font-semibold">Note (optional, fill before you tap)<input className="field mt-1 font-normal" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <label className="mt-3 flex min-h-10 items-center gap-2"><input type="checkbox" className="size-5 flex-none accent-pen" checked={inPerson} onChange={(e) => setInPerson(e.target.checked)} />They told me in person, not by phone</label>
          <p className="mb-0 text-sm text-soft">If they mention feeling very unwell, stop the script and tell them to call 112.</p>
        </section>
      </div>
      <p className="mt-4 text-soft">These lines are fixed and use only the approved task. {patient.name} speaks {LANG_EN[patient.language]}.</p>
    </>
  );
}

function Answer({ icon, busy, onClick, children }: { icon: IconName; busy: boolean; onClick: () => void; children: string }) {
  return <button className="btn min-h-12 justify-start text-left" disabled={busy} onClick={onClick}><Icon name={icon} />{children}</button>;
}

function Script({ task, lang, name, clinic, phone }: { task: ClinicTask; lang: Lang; name: string; clinic: string; phone: string }) {
  const tpl = TEMPLATES[task.templateKey];
  const build = (l: Lang) => {
    const s = (k: UiKey, v?: Record<string, string>) => ui(l, k, v);
    const title = task.title === tpl.title.en ? tpl.title[l] : task.title;
    return [
      [s('callOpen', { name, clinic }), s('callOkTime')],
      [s('callAbout'), `${title}.`, tpl.what[l], tpl.why[l], ...(task.dueOn ? [`${s('by', { date: `${longDate(task.dueOn, l)}, ${weekday(task.dueOn, l)}` })}.`] : []), ...tpl.prepare.map((p) => p[l]), ...(task.doctorNote ? [task.doctorNote] : [])],
      [s('callCheck'), s('callAskDone'), s('callAskHelp')],
      [s('callClose', { phone })],
    ];
  };
  const main = build(lang);
  const gloss = build('en');
  return (
    <ol className="m-0 grid list-none gap-4 p-0">
      {main.map((lines, i) => (
        <li key={i} className="border-l-4 border-marigold pl-4">
          <p lang={lang} className="m-0 text-[1.3rem] font-medium">{lines.join(' ')}</p>
          {lang !== 'en' && <p lang="en" className="mt-1 mb-0 text-soft">{gloss[i]!.join(' ')}</p>}
        </li>
      ))}
    </ol>
  );
}
