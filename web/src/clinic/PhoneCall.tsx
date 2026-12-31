import { useState } from 'react';
import { LANG_NAME, ui, UI_LANGS, type UiKey } from '../../../shared/i18n.ts';
import { TEMPLATES } from '../../../shared/templates.ts';
import type { ClinicTask, HelpReason, Lang, PhoneAnswer, TeachBack } from '../../../shared/types.ts';
import type { PhoneAnswerBody } from '../lib/api.ts';
import { longDate, weekday } from '../lib/dates.ts';
import { go, Link } from '../lib/router.tsx';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { Empty, ErrorNote } from '../ui/common.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { useClinic } from './ctx.tsx';
import { LoadError } from './LoadError.tsx';
import { FamilyLine } from './FamilyLine.tsx';
import { TravelSheet } from './TravelSheet.tsx';
import { HELP, LANG_EN, STATE, travelText } from './words.ts';

const ANSWERS: Array<{ answer: PhoneAnswer; icon: IconName; label: string; saved: string }> = [
  { answer: 'understood', icon: 'check', label: 'Understood, will do it', saved: 'Saved: understood.' },
  { answer: 'done_here', icon: 'clinic', label: 'Done, at this clinic', saved: 'Saved: says it is done here. The clinic still has to confirm it.' },
  { answer: 'done_elsewhere', icon: 'pin', label: 'Done, somewhere else', saved: 'Saved: says it was done elsewhere. The clinic still has to confirm it.' },
  { answer: 'needs_help', icon: 'help', label: 'Needs help', saved: '' },
  { answer: 'feel_fine', icon: 'fine', label: 'Feels fine, asks if it is needed', saved: 'Saved: feels fine, asks if it is needed. It is on the list for a call back.' },
  { answer: 'declined', icon: 'close', label: 'Does not want it', saved: 'Saved: does not want it.' },
];
const REASONS: HelpReason[] = ['transport', 'alone', 'cost', 'not_clear', 'fear', 'other'];

/**
 * Call mode: every open task of one patient on one page. Staff read approved words aloud in the
 * patient's language and record the same answers the patient would have tapped, one tap for each task.
 */
export function PhoneCall({ id }: { id: string }) {
  const { api, tick, me, say, demo } = useClinic();
  const { data, error, reload } = useLoad(() => api.patient(id), [api, id, tick]);
  const [first] = useState(() => new URLSearchParams(window.location.search).get('task') ?? '');
  const [chosenLang, setLang] = useState<Lang | null>(null);
  const [inPerson, setInPerson] = useState(false);
  /** What was recorded in this call. An answered task stays on the page, so staff can see what they saved. */
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [travelFor, setTravelFor] = useState<ClinicTask | null>(null);
  const missed = useAction();

  if (!data) return error ? <LoadError error={error} onRetry={reload} what="load this patient" /> : <Loading label="Loading…" />;
  const { patient } = data;
  const lang = chosenLang ?? patient.language;
  const tasks = data.tasks
    .filter((t) => t.phoneAnswers.length > 0 || saved[t.id])
    .sort((a, b) => Number(b.id === first) - Number(a.id === first) || (a.dueOn ?? '9').localeCompare(b.dueOn ?? '9'));
  const waiting = tasks.filter((t) => !saved[t.id]);
  const family = data.caregivers.find((c) => !c.revokedAt);
  const back = <Link to={`/clinic/patients/${id}`} className="inline-flex min-h-10 items-center gap-1"><Icon name="back" size={18} />{patient.name}</Link>;
  if (!tasks.length) return <>{back}<div className="clinic-page-heading"><div><h1>Phone call mode</h1></div></div><Empty icon="phone" title="Nothing to call about" action={<Link to={`/clinic/patients/${id}`} className="btn">Back to {patient.name}</Link>}>There is no open task to call {patient.name} about.</Empty></>;

  const via = inPerson ? { via: 'in_person' as const } : {};
  const nobody = () => void missed.run(async () => {
    for (const task of waiting) await api.phoneAnswer(task.id, { answer: 'no_answer', ...via });
    go(`/clinic/patients/${id}`);
    setTimeout(() => say('Saved: no answer.'), 0);
  });
  const many = tasks.length > 1;
  const line = (keys: UiKey[], v?: Record<string, string>) => ({ main: keys.map((k) => ui(lang, k, v)).join(' '), gloss: keys.map((k) => ui('en', k, v)).join(' ') });

  return (
    <>
      {back}
      <div className="clinic-page-heading"><div><h1>Phone call mode</h1>
      <p>{many ? `One call for all ${tasks.length} open tasks. ` : ''}Read the lines aloud, then tap what {patient.name} says. It counts the same as an answer from their phone, and the record shows that you entered it.</p></div></div>
      <div className="flex flex-wrap items-center gap-3">
        <a className="btn btn-pen min-h-12 px-5 text-lg" href={`tel:${patient.phone}`}><Icon name="phone" />Call {patient.phone}</a>
        <button className="btn min-h-12" disabled={missed.busy || !waiting.length || waiting.length < tasks.length} onClick={nobody}>Nobody picked up</button>
        {!demo.persistent && <span className="text-soft">Demo number. It does not connect to anyone.</span>}
      </div>
      {missed.error && <ErrorNote error={missed.error} title="The call was not saved for every task" />}
      {family && <FamilyLine contact={{ name: family.name, relation: family.relation, ...(family.phone ? { phone: family.phone } : {}) }} />}
      <p className="font-semibold text-alarm">If they mention feeling very unwell, stop the script and tell them to call 112.</p>

      <section className="sheet clinic-call-card mt-4" aria-labelledby="script">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="script" className="m-0 text-xl">Say this</h2>
          <div role="group" aria-label="Script language" className="segmented">
            {UI_LANGS.map((l) => <button key={l} lang={l} aria-pressed={lang === l} onClick={() => setLang(l)}>{LANG_NAME[l]}</button>)}
          </div>
        </div>
        <Line lang={lang} {...line(['callOpen', 'callOkTime', many ? 'callAboutMany' : 'callAbout'], { name: patient.name, clinic: me.clinic.name, count: String(tasks.length) })} />
        <label className="mt-3 flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 flex-none accent-pen" checked={inPerson} onChange={(e) => setInPerson(e.target.checked)} />They are telling me in person, not by phone</label>
      </section>

      {tasks.map((task, index) => (
        <TaskCard
          key={task.id} task={task} lang={lang} place={many ? `${index + 1} of ${tasks.length}` : ''} saved={saved[task.id]} via={via}
          onSaved={async (message) => { setSaved((old) => ({ ...old, [task.id]: message })); say(message); await reload(); }}
          onReload={reload} onTravel={() => setTravelFor(task)}
        />
      ))}

      <section className="sheet clinic-call-card mt-4" aria-labelledby="closing">
        <h2 id="closing" className="mt-0 mb-3 text-xl">Before you hang up</h2>
        <Line lang={lang} {...line(['callClose'], { phone: me.clinic.phone })} />
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Link to={`/clinic/patients/${id}`} className={`btn min-h-11 px-5 ${waiting.length ? '' : 'btn-done'}`}>Finish the call</Link>
          <span role="status">{waiting.length ? `${waiting.length} ${waiting.length === 1 ? 'task has' : 'tasks have'} no answer yet.` : 'Every task has an answer.'}</span>
        </div>
      </section>
      <p className="mt-4 text-soft">These lines are fixed and use only the approved tasks. {patient.name} speaks {LANG_EN[patient.language]}.</p>
      {travelFor && (
        <TravelSheet
          item={{ taskId: travelFor.id, title: travelFor.title, patientName: patient.name, travel: travelFor.travel, ...(travelFor.owner ? { owner: travelFor.owner } : {}) }}
          onClose={() => setTravelFor(null)} onDone={(message) => { setTravelFor(null); say(message); void reload(); }}
        />
      )}
    </>
  );
}

function TaskCard({ task, lang, place, saved, via, onSaved, onReload, onTravel }: {
  task: ClinicTask; lang: Lang; place: string; saved: string | undefined; via: { via?: 'in_person' };
  onSaved: (message: string) => Promise<void>; onReload: () => Promise<unknown>; onTravel: () => void;
}) {
  const { api, say } = useClinic();
  const [askWhy, setAskWhy] = useState(false);
  const [note, setNote] = useState('');
  const act = useAction();
  const save = (body: PhoneAnswerBody, message: string) => void act.run(async () => {
    await api.phoneAnswer(task.id, { ...body, ...via, ...(note.trim() ? { note: note.trim() } : {}) });
    setNote('');
    setAskWhy(false);
    await onSaved(message);
  });
  const teach = (result: TeachBack) => void act.run(async () => {
    await api.teachBack(task.id, result);
    say(result === 'clear' ? 'Saved: they said it back clearly.' : 'Saved: not clear yet. Read it again, slowly.');
    await onReload();
  });
  const open = ['approved', 'understood', 'arranged', 'needs_help'].includes(task.state);
  return (
    <section className="sheet clinic-call-card mt-4" aria-labelledby={`call-${task.id}`}>
      <h2 id={`call-${task.id}`} className="mt-0 mb-1 text-xl">{task.title}</h2>
      <p className="mt-0 mb-3 text-soft">{place && `Task ${place}. `}{task.dueOn ? `By ${longDate(task.dueOn)}. ` : ''}Now: {STATE[task.state].text.toLowerCase()}.{task.travel ? ` ${travelText(task.travel)}` : ''}</p>
      <div className="clinic-call-grid">
        <div className="grid gap-4">
          <Line lang={lang} main={taskLines(task, lang)} gloss={taskLines(task, 'en')} />
          {open && (
            <div>
              <Line lang={lang} main={ui(lang, 'callTeachBack')} gloss={ui('en', 'callTeachBack')} />
              <div role="group" aria-label={`Could they say it back? ${task.title}`} className="mt-2 flex flex-wrap gap-2">
                {([['clear', 'Said it back clearly'], ['not_clear', 'Not clear yet']] as const).map(([result, label]) => (
                  <button key={result} className={`btn min-h-11 ${task.teachBack?.result === result ? 'border-pen bg-wash' : ''}`} aria-pressed={task.teachBack?.result === result} disabled={act.busy} onClick={() => teach(result)}>{label}</button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div role="group" aria-labelledby={`answer-${task.id}`}>
          <h3 id={`answer-${task.id}`} className="mt-0 mb-2 text-lg">What did they say?</h3>
          {act.error && <ErrorNote error={act.error} title="The answer was not saved" />}
          {saved ? (
            <>
              <p className="m-0 flex gap-2 font-semibold text-leaf"><Icon name="check" />{saved}</p>
              {task.helpReason === 'transport' && <button className="btn btn-pen mt-3 min-h-11 w-full" onClick={onTravel}>Arrange travel</button>}
            </>
          ) : !askWhy ? (
            <div className="clinic-call-answers">
              {ANSWERS.filter((a) => task.phoneAnswers.includes(a.answer)).map((a) => (
                <Answer key={a.answer} icon={a.icon} busy={act.busy} onClick={() => (a.answer === 'needs_help' ? setAskWhy(true) : save({ answer: a.answer }, a.saved))}>{a.label}</Answer>
              ))}
              {task.helpReason === 'transport' && <Answer icon="calendar" busy={act.busy} onClick={onTravel}>Arrange travel</Answer>}
              <label className="mt-1 block font-semibold">Note (optional, fill before you tap)<input className="field mt-1 font-normal" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></label>
            </div>
          ) : (
            <div className="clinic-call-answers">
              <p className="m-0 font-semibold">What is in the way?</p>
              {REASONS.map((r) => <Answer key={r} icon="help" busy={act.busy} onClick={() => save({ answer: 'needs_help', helpReason: r }, `Saved: ${HELP[r].toLowerCase()}.`)}>{HELP[r]}</Answer>)}
              <button className="btn btn-plain" onClick={() => setAskWhy(false)}>Back</button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Answer({ icon, busy, onClick, children }: { icon: IconName; busy: boolean; onClick: () => void; children: string }) {
  return <button className="btn min-h-12 justify-start text-left" disabled={busy} onClick={onClick}><Icon name={icon} />{children}</button>;
}

function Line({ lang, main, gloss }: { lang: Lang; main: string; gloss: string }) {
  return (
    <div className="clinic-call-line">
      <p lang={lang} className="m-0 text-[1.25rem] font-medium">{main}</p>
      {lang !== 'en' && <p lang="en" className="mt-1 mb-0 text-soft">{gloss}</p>}
    </div>
  );
}

/** Short on purpose: what, by when, how to prepare, and the doctor's own words. */
function taskLines(task: ClinicTask, l: Lang): string {
  const tpl = TEMPLATES[task.templateKey];
  const title = task.title === tpl.title.en ? tpl.title[l] : task.title;
  return [
    `${title}.`, tpl.what[l], tpl.why[l], ...(task.dueOn ? [`${ui(l, 'by', { date: `${longDate(task.dueOn, l)}, ${weekday(task.dueOn, l)}` })}.`] : []),
    ...tpl.prepare.map((p) => p[l]), ...(task.doctorNote ? [task.doctorNote] : []), ui(l, 'callAskDone'), ui(l, 'callAskHelp'),
  ].join(' ');
}
