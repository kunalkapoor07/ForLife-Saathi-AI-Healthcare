import { useState, type ReactNode } from 'react';
import type { ClinicTask, PatientDetail, PatientLinks, StaffRole, TransitionOption } from '../../../shared/types.ts';
import { longDate, relDays, stamp } from '../lib/dates.ts';
import { cameBack, Link, openedFrom } from '../lib/router.tsx';
import { rememberPatientLink } from '../lib/session.ts';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { copyText, Empty, ErrorNote, Leaf } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { Loading } from '../ui/skeletons.tsx';
import { useClinic } from './ctx.tsx';
import { LoadError } from './LoadError.tsx';
import { CallSheet, EditTaskSheet, MessageSheet, MoveSheet, NextCheckSheet, type TaskRef } from './TaskSheets.tsx';
import { ResultsOverTime } from './Results.tsx';
import { TravelSheet } from './TravelSheet.tsx';
import { StepSheet } from './WorkSheets.tsx';
import { VaccinePanel } from './Vaccines.tsx';
import { auditAction, auditText, HELP, LANG_EN, LIVES, MOVE, OUTCOME, STATE, travelText } from './words.ts';

type Open = { kind: 'step'; task: ClinicTask } | { kind: 'call' | 'message' | 'edit' | 'travel' | 'next'; task: ClinicTask } | { kind: 'move'; task: ClinicTask; option: TransitionOption };

export function PatientPage({ id }: { id: string }) {
  const { api, tick, demo, role, say } = useClinic();
  const { data, error, reload } = useLoad(() => api.patient(id), [api, id, tick], [api, `patient:${id}`]);
  const [open, setOpen] = useState<Open | null>(null);
  // Opened from the Overview, the way back leads there and finds the list as it was.
  const [fromOverview] = useState(() => !cameBack() && openedFrom() === '/clinic');

  if (!data) return error ? <LoadError error={error} onRetry={reload} what="load this patient" /> : <Loading label="Loading patient…" />;
  const { patient } = data;
  const done = (m: string) => { setOpen(null); say(m); void reload(); };
  const demoToken = demo.demoPatients.find((p) => p.id === id)?.patientToken;
  const drafts = data.plans.filter((p) => p.status === 'draft');
  const tasks = data.tasks.filter((t) => t.state !== 'suggested');
  const openTasks = tasks.filter((t) => !['confirmed', 'cancelled'].includes(t.state));
  const closed = tasks.filter((t) => ['confirmed', 'cancelled'].includes(t.state));
  /** Checks that are already on a plan or in a draft, so nobody plans them twice. */
  const tasksInHand = new Set(data.tasks.filter((t) => t.templateKey !== 'custom' && !['confirmed', 'cancelled', 'declined'].includes(t.state)).map((t) => t.templateKey));
  const active = data.caregivers.filter((c) => !c.revokedAt);
  const asRef = (t: ClinicTask): TaskRef => ({ taskId: t.id, title: t.title, patientName: patient.name, phone: patient.phone, language: patient.language, ...(active[0] ? { familyContact: { name: active[0].name, relation: active[0].relation } } : {}) });

  return (
    <>
      {fromOverview
        ? <button className="btn btn-plain min-h-10 gap-1 px-0" onClick={() => window.history.back()}><Icon name="back" size={18} />Overview</button>
        : <Link to="/clinic/patients" className="inline-flex min-h-10 items-center gap-1"><Icon name="back" size={18} />All patients</Link>}
      <div className="clinic-page-heading border-b-2 border-pen pb-4">
        <div>
          <h1>{patient.name}</h1>
          <p>{patient.age} years. Reads {LANG_EN[patient.language]}. {patient.about || `${LIVES[patient.livesWith]}.`}</p>
          <p><a className="inline-flex min-h-6 items-center" href={`tel:${patient.phone}`}>{patient.phone}</a> <span className="text-soft">({patient.phoneVerified?'verified':'unverified'})</span></p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/clinic/patients/${id}/plan`} className="btn btn-pen">New plan</Link>
          <Link to={`/clinic/patients/${id}/report`} className="btn min-h-11">Add a report</Link><Link to={`/clinic/appointments?book=1&patient=${id}`} className="btn min-h-11">Book appointment</Link>
        </div>
      </div>
      {error && <LoadError error={error} onRetry={reload} what="update this patient" old />}

      <div className="mt-5 grid items-start gap-8 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0">
          {drafts.map((p) => (
            <div key={p.id} className="banner mb-5" data-tone="late">
              <Icon name="list" />
              <div><p><strong>A draft plan from {stamp(p.createdAt)} is waiting.</strong> The patient cannot see it.</p></div>
              <Link to={`/clinic/patients/${id}/plan?draft=${p.id}`} className="btn">{role === 'doctor' ? 'Check and approve' : 'Open draft'}</Link>
            </div>
          ))}

          <h2 className="mt-0 mb-2 text-xl">Open tasks ({openTasks.length})</h2>
          {openTasks.length === 0
            ? <Empty icon="check" title="No open tasks" level={3}>{drafts.length ? 'The draft plan above is waiting for the doctor.' : 'Start a new plan after the next visit.'}</Empty>
            : <ul className="clinic-rows">{openTasks.map((t, index) => <TaskRow key={t.id} task={t} today={data.today} onOpen={setOpen} role={role} lead={index === 0} />)}</ul>}

          <div className="mt-8"><VaccinePanel id={id} name={patient.name} version={data} /></div>

          {closed.length > 0 && (
            <>
              <h2 className="mt-8 mb-2 text-xl">Finished or stopped ({closed.length})</h2>
              <Folded id="closed-tasks" what="finished or stopped tasks" className="clinic-rows">{closed.map((t) => <TaskRow key={t.id} task={t} today={data.today} onOpen={setOpen} role={role} planned={tasksInHand.has(t.templateKey)} />)}</Folded>
            </>
          )}

          <h2 className="mt-8 mb-2 text-xl">Reports ({data.reports.length})</h2>
          {data.reports.length === 0 && <p className="m-0 text-soft">No reports yet. A report you add stays a draft until the doctor releases it.</p>}
          <ResultsOverTime reports={data.reports} />
          {data.reports.length > 0 && <Folded id="reports" what="reports" className="clinic-rows">
            {data.reports.map((r) => (
              <li key={r.id}>
                <p className="m-0 flex flex-wrap items-center gap-2"><strong>{r.kind === 'other' ? 'Report' : r.kind.replaceAll('_', ' ').toUpperCase()}</strong><span className="tag" data-tone={r.status === 'released' ? 'done' : 'late'}>{r.status === 'released' ? 'Released to patient' : 'Draft, patient cannot see it'}</span><span className="text-soft">{stamp(r.releasedAt ?? r.createdAt)}</span></p>
                {r.values.length > 0 && <p className="mt-1 mb-0">{r.values.map((v) => `${v.name} ${v.value}${v.unit ? ` ${v.unit}` : ''}`).join(', ')}</p>}
                {r.status === 'released' && r.explanation && <p className="mt-1 mb-0 whitespace-pre-line">{r.explanation.en}</p>}
                {r.status === 'draft' && <Link to={`/clinic/patients/${id}/report?report=${r.id}`} className="btn mt-3">Open draft</Link>}
              </li>
            ))}
          </Folded>}
          <Timeline data={data} />
        </div>
        <aside className="grid gap-5">
          <ReachBox id={id} name={patient.name} hasTasks={openTasks.length > 0} {...(demoToken ? { token: demoToken } : {})} />
          <section className="sheet p-4">
            <h2 className="mt-0 mb-2 text-lg">Consent</h2>
            {active.length === 0 && <p className="mt-0">Not shared with family. Only the patient can share, from their own link.</p>}
            {active.map((c) => (
              <dl key={c.id} className="clinic-share border-b border-hair pb-3 mb-3">
                <dt>Shared with</dt><dd><strong>{c.name}</strong> ({c.relation})</dd>
                <dt>They may</dt><dd>{c.canAct ? 'See the plan, arrange tasks and ask for help' : 'See the plan only'}{c.scheduleAccess ? ', and see appointments and reminders' : ''}</dd>
                <dt>Since</dt><dd>{stamp(c.since)}</dd>
                {c.phone && <><dt>Clinic may call</dt><dd><a className="inline-flex min-h-6 items-center" href={`tel:${c.phone}`}>{c.phone}</a></dd></>}
              </dl>
            ))}
            {data.caregivers.filter((c) => c.revokedAt).map((c) => <p key={c.id} className="mt-0 text-soft">{c.name}: sharing stopped {stamp(c.revokedAt!)}</p>)}
            <p className="mb-0">Voice questions: {data.consents.some((c) => c.purpose === 'voice' && c.granted && !c.revokedAt) ? 'agreed' : 'not agreed yet'}.</p>
          </section>
        </aside>
      </div>

      {open?.kind === 'call' && <CallSheet task={asRef(open.task)} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'message' && <MessageSheet task={asRef(open.task)} onClose={() => setOpen(null)} />}
      {open?.kind === 'next' && <NextCheckSheet task={open.task} onClose={() => setOpen(null)} />}
      {open?.kind === 'step' && <StepSheet item={{ key: `task:${open.task.id}`, title: open.task.title, patientName: patient.name, ...(open.task.owner ? { owner: open.task.owner } : {}) }} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'travel' && <TravelSheet item={{ taskId: open.task.id, title: open.task.title, patientName: patient.name, travel: open.task.travel, ...(open.task.owner ? { owner: open.task.owner } : {}) }} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'edit' && <EditTaskSheet task={open.task} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'move' && <MoveSheet taskId={open.task.id} title={open.task.title} to={open.option.to} noteExpected={open.option.noteExpected} noteRequired={open.option.to === 'confirmed' && open.task.kind === 'test' && open.task.state === 'done_elsewhere'} onClose={() => setOpen(null)} onDone={done} />}
    </>
  );
}

/** A long list shows its first rows until someone asks for the rest. */
function Folded({ id, what, className, children }: { id: string; what: string; className: string; children: ReactNode[] }) {
  const [all, setAll] = useState(false);
  return <>
    <ul id={id} className={className}>{all ? children : children.slice(0, FOLD)}</ul>
    {children.length > FOLD && <button className="btn btn-plain mt-1" aria-expanded={all} aria-controls={id} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${children.length}`}<span className="sr-only"> {what}</span></button>}
  </>;
}
const FOLD = 3;

/** One main button for each task, the rest under "More". Only the first task (`lead`) has a filled one. `planned`: the same check already waits on a plan. */
function TaskRow({ task: t, today, role, onOpen, lead, planned }: { task: ClinicTask; today: string; role: StaffRole; onOpen: (o: Open) => void; lead?: boolean; planned?: boolean }) {
  const s = STATE[t.state];
  const closed = ['confirmed', 'cancelled'].includes(t.state);
  const late = !!t.dueOn && t.dueOn < today && !closed;
  const primary = t.allowed.find((o) => ['confirmed', 'reviewed'].includes(o.to)) ?? t.allowed.find((o) => o.to === 'arranged');
  const others = t.allowed.filter((o) => o !== primary);
  const settles = primary && primary.to !== 'arranged' ? primary : undefined;
  const travels = !settles && t.helpReason === 'transport' && ['needs_help', 'arranged'].includes(t.state);
  const calls = !settles && !travels && t.phoneAnswers.length > 0;
  const arrange = primary && !settles ? primary : undefined;
  const mainButton = `btn ${lead ? 'btn-pen' : ''}`;
  return (
    <li className="clinic-task">
      <Leaf date={t.dueOn} tone={t.state === 'confirmed' ? 'done' : late ? 'late' : 'plain'} />
      <div className="min-w-0">
        <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1">
          <strong className="text-lg">{t.title}</strong>
          <span className="tag" data-tone={s.tone}>{s.text}{t.state === 'confirmed' && t.doneElsewhere ? ', done elsewhere' : ''}</span>
          {late && t.dueOn && <span className="tag" data-tone="late">{relDays(t.dueOn, today)}</span>}
        </p>
        {t.state === 'needs_help' && t.helpReason && <p className="mt-1 mb-0"><strong>{HELP[t.helpReason]}.</strong> {t.helpNote && `“${t.helpNote}”`}</p>}
        {t.sourceQuote && <p className="mt-1 mb-0 text-soft">From the note: “{t.sourceQuote}”</p>}
        {t.doctorNote && <p className="mt-1 mb-0">Note to patient: {t.doctorNote}</p>}
        {t.owner && !closed && <p className="mt-1 mb-0">Next step: <strong>{t.owner.name}</strong>, {longDate(t.owner.nextOn)}</p>}
        {t.travel && !closed && <p className="mt-1 mb-0"><strong>{travelText(t.travel)}</strong></p>}
        {t.teachBack && !closed && <p className="mt-1 mb-0">{t.teachBack.result === 'clear' ? 'Said the task back clearly' : 'Could not say the task back clearly yet'}, {stamp(t.teachBack.at)}.</p>}
        {t.contacts[0] && <p className="mt-1 mb-0 text-soft">Last contact {stamp(t.contacts[0].at)}: {OUTCOME[t.contacts[0].outcome].toLowerCase()}{t.contacts[0].note ? ` (${t.contacts[0].note})` : ''}</p>}
      </div>
      <div className="clinic-task-actions">
          {settles && <button className={settles.to === 'confirmed' ? `btn ${lead ? 'btn-done' : ''}` : mainButton} onClick={() => onOpen({ kind: 'move', task: t, option: settles })}>{MOVE[settles.to]}</button>}
          {travels && <button className={mainButton} onClick={() => onOpen({ kind: 'travel', task: t })}>{t.state === 'arranged' ? 'Change travel' : 'Arrange travel'}</button>}
          {calls && <Link className={mainButton} to={`/clinic/patients/${t.patientId}/call?task=${t.id}`}><Icon name="phone" size={16} />Call</Link>}
          {arrange && !travels && !calls && <button className={mainButton} onClick={() => onOpen({ kind: 'move', task: t, option: arrange })}>{MOVE.arranged}</button>}
          {t.state === 'confirmed' && t.kind !== 'vaccine' && (planned ? <p className="clinic-work-wait">Next one is planned</p> : <button className="btn" aria-label={`Plan the next one: ${t.title}`} onClick={() => onOpen({ kind: 'next', task: t })}><Icon name="calendar" size={16} />Plan the next one</button>)}
          {(others.length > 0 || !closed) && (
            <details className="clinic-more">
              <summary className="btn btn-plain" aria-label={`More for ${t.title}`}>More</summary>
              <div>
                {t.phoneAnswers.length > 0 && !calls && <Link className="btn" to={`/clinic/patients/${t.patientId}/call?task=${t.id}`}>Call</Link>}
                {arrange && (travels || calls) && <button className="btn" onClick={() => onOpen({ kind: 'move', task: t, option: arrange })}>{MOVE.arranged}</button>}
                {!closed && <button className="btn" onClick={() => onOpen({ kind: 'call', task: t })}>Log a contact</button>}
                {!closed && <button className="btn" onClick={() => onOpen({ kind: 'message', task: t })}>WhatsApp text</button>}
                {others.map((o) => <button key={o.to} className="btn" onClick={() => onOpen({ kind: 'move', task: t, option: o })}>{MOVE[o.to]}</button>)}
                {role === 'doctor' && !closed && <button className="btn" onClick={() => onOpen({ kind: 'edit', task: t })}>Change task or date</button>}
                {!closed && <button className="btn" onClick={() => onOpen({ kind: 'step', task: t })}>{t.owner ? 'Change owner' : 'Name an owner'}</button>}
              </div>
            </details>
          )}
      </div>
    </li>
  );
}

/** Three ways to reach one patient: their own phone, paper, or a voice call. */
function ReachBox({ id, name, token, hasTasks }: { id: string; name: string; token?: string; hasTasks: boolean }) {
  return (
    <section className="sheet p-4">
      <h2 className="mt-0 mb-2 text-lg">How {name} gets the plan</h2>
      <div className="grid gap-2">
        {hasTasks && <Link to={`/clinic/patients/${id}/call`} className="btn min-h-11 justify-start"><Icon name="phone" />Phone call mode<span className="ml-auto text-sm font-normal text-soft">no smartphone</span></Link>}
        {token && <a className="btn min-h-11 justify-start" href={`/p/print#t=${token}`} target="_blank" rel="noreferrer"><Icon name="print" />Print large-type card</a>}
        {token && <a className="btn min-h-11 justify-start" href={`/p#t=${token}`} target="_blank" rel="noreferrer"><Icon name="next" />See what {name.split(' ')[0]} sees</a>}
      </div>
      <LinkMaker id={id} />
    </section>
  );
}

export function LinkMaker({ id, links: given }: { id: string; links?: PatientLinks }) {
  const { api } = useClinic();
  const [links, setLinks] = useState<PatientLinks | null>(given ?? null);
  const [copied, setCopied] = useState<boolean | null>(null);
  const act = useAction();
  if (!links) {
    return (
      <div className="mt-3 border-t border-line pt-3">
        <p className="mt-0 mb-2">To send the plan by WhatsApp, make a new private link. It is shown once, and older links stop working.</p>
        {act.error && <ErrorNote error={act.error} />}
        <button className="btn" disabled={act.busy} onClick={() => void act.run(async () => { const l = await api.link(id); rememberPatientLink(id, l.patientLink); setLinks(l); })}>Make a link</button>
      </div>
    );
  }
  const full = new URL(links.patientLink, window.location.origin).href;
  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="mt-0 rounded-md bg-paper p-2 text-sm break-all select-all">{full}</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-pen" onClick={() => void copyText(full).then(setCopied)}><Icon name="copy" size={16} />{copied ? 'Copied' : 'Copy link'}</button>
        <a className="btn" href={links.patientLink} target="_blank" rel="noreferrer">Open patient view</a>
        <a className="btn" href={links.printLink} target="_blank" rel="noreferrer"><Icon name="print" size={16} />Print card</a>
      </div>
      {copied === false && <p role="status" className="mb-0">Could not copy. Select the link and copy it.</p>}
      <p className="mt-2 mb-0 text-sm">Anyone with this link can open the plan. Send it only to the patient.</p>
    </div>
  );
}

function Timeline({ data }: { data: PatientDetail }) {
  const [all, setAll] = useState(false);
  const taskName = (id: string | null) => data.tasks.find((t) => t.id === id)?.title;
  const rows = [
    ...data.audit.map((a) => ({ key: `a${a.id}`, at: a.at, who: a.actorName || a.actorRole, what: auditAction(a), detail: [taskName(a.taskId), auditText(a)].filter(Boolean).join('. ') })),
    ...data.messages.map((m) => ({ key: `m${m.id}`, at: m.at, who: m.from === 'patient' ? data.patient.name : 'Family', what: m.urgent ? 'Urgent message' : m.handoff ? 'Question for the clinic' : 'Question answered from the plan', detail: m.text ? `“${m.text}”` : `Topic: ${m.intent.replaceAll('_', ' ')}` })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  // A button that brings one or two more lines is not worth its place.
  const long = rows.length > 7;
  const shown = all || !long ? rows : rows.slice(0, 5);
  return (
    <section className="mt-8">
      <h2 className="mb-2 text-xl">What happened, newest first</h2>
      <p className="mt-0 text-soft">Every change is recorded with who made it. This list cannot be edited.</p>
      <ol className="m-0 list-none border-l-2 border-line p-0 pl-5">
        {shown.map((r) => (
          <li key={r.key} className="relative pb-4 before:absolute before:top-2 before:-left-[26px] before:size-2.5 before:rounded-full before:bg-pen">
            <p className="m-0"><strong>{r.what}</strong> <span className="text-soft">{stamp(r.at)}, {r.who}</span></p>
            {r.detail && <p className="m-0">{r.detail}</p>}
          </li>
        ))}
        {rows.length === 0 && <li>Nothing yet.</li>}
      </ol>
      {long && <button className="btn" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
    </section>
  );
}
