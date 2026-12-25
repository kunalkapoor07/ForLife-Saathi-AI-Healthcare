import { useState } from 'react';
import type { ClinicTask, PatientDetail, PatientLinks, StaffRole, TransitionOption } from '../../../shared/types.ts';
import { longDate, relDays, stamp } from '../lib/dates.ts';
import { Link, useSearch } from '../lib/router.tsx';
import { call } from '../lib/http.ts';
import { PatientSignupLink } from './PatientSignupLink.tsx';
import { rememberPatientLink } from '../lib/session.ts';
import { useAction, useLoad } from '../lib/useLoad.ts';
import { copyText, ErrorNote, Leaf } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { useClinic } from './ctx.tsx';
import { CallSheet, EditTaskSheet, MessageSheet, MoveSheet, type TaskRef } from './TaskSheets.tsx';
import { auditAction, auditText, HELP, LANG_EN, LIVES, MOVE, OUTCOME, STATE } from './words.ts';

type Open = { kind: 'call' | 'message' | 'edit'; task: ClinicTask } | { kind: 'move'; task: ClinicTask; option: TransitionOption };
const sections = { plan:'Care plan', visits:'Visits', reports:'Lab reports', activity:'Activity', access:'Patient access' } as const;

export function PatientPage({ id }: { id: string }) {
  const { api, tick, demo, role, say } = useClinic();
  const { data, error, reload } = useLoad(() => api.patient(id), [api, id, tick]);
  const [open, setOpen] = useState<Open | null>(null);
  const act = useAction();
  const requested = new URLSearchParams(useSearch()).get('section') ?? 'plan';
  const section = Object.hasOwn(sections,requested) ? requested : 'plan';

  if (!data) return error ? <ErrorNote error={error} onRetry={() => void reload()} title="This patient could not load" /> : <p role="status">Loading patient…</p>;
  const { patient } = data;
  const done = (m: string) => { setOpen(null); say(m); void reload(); };
  const demoToken = demo.demoPatients.find((p) => p.id === id)?.patientToken;
  const drafts = data.plans.filter((p) => p.status === 'draft');
  const tasks = data.tasks.filter((t) => t.state !== 'suggested');
  const openTasks = tasks.filter((t) => !['confirmed', 'cancelled'].includes(t.state));
  const closed = tasks.filter((t) => ['confirmed', 'cancelled'].includes(t.state));
  const active = data.caregivers.filter((c) => !c.revokedAt);
  const asRef = (t: ClinicTask): TaskRef => ({ taskId: t.id, title: t.title, patientName: patient.name, phone: patient.phone, language: patient.language, ...(active[0] ? { familyContact: { name: active[0].name, relation: active[0].relation } } : {}) });

  return (
    <>
      <Link to="/clinic/patients" className="inline-flex min-h-10 items-center gap-1"><Icon name="back" size={18} />All patients</Link>
      <div className="mt-1 flex flex-wrap items-start justify-between gap-4 border-b-2 border-pen pb-4">
        <div>
          <h1 className="m-0 text-3xl">{patient.name}</h1>
          <p className="mt-1 mb-0">{patient.age} years. Reads {LANG_EN[patient.language]}. {patient.about || `${LIVES[patient.livesWith]}.`}</p>
          <p className="m-0"><a href={`tel:${patient.phone}`}>{patient.phone}</a> <span className="text-soft">({patient.phoneVerified?'verified':'unverified'})</span></p>
        </div>
      </div>
      <nav className="my-4 flex flex-wrap gap-2" aria-label="Patient record">{Object.entries(sections).map(([key,label])=><Link key={key} to={`/clinic/patients/${id}?section=${key}`} aria-current={section===key?'page':undefined} className={`btn ${section===key?'btn-pen':''}`}>{label}</Link>)}</nav>
      {error && <ErrorNote error={error} onRetry={() => void reload()} title="This page may be out of date" />}
      {act.error && <ErrorNote error={act.error} />}

      {section==='plan'&&<div className="mt-5 grid items-start gap-5 lg:grid-cols-[1fr_340px]"><div className="min-w-0">
          <Link to={`/clinic/patients/${id}/plan`} className="btn btn-pen mb-5">New plan</Link>
          {drafts.map((p) => (
            <p key={p.id} className="mt-0 flex flex-wrap items-center gap-3 rounded-lg bg-marigold-wash px-4 py-3">
              <span className="flex-1">A draft plan from {stamp(p.createdAt)} is waiting. The patient cannot see it.</span>
              <Link to={`/clinic/patients/${id}/plan?draft=${p.id}`} className="btn">{role === 'doctor' ? 'Check and approve' : 'Open draft'}</Link>
            </p>
          ))}

          <h2 className="mt-0 mb-2 text-xl">Open tasks ({openTasks.length})</h2>
          {openTasks.length === 0 && <p>No open tasks. Start a new plan after the next visit.</p>}
          <ul className="sheet m-0 list-none p-0">
            {openTasks.map((t) => <TaskRow key={t.id} task={t} today={data.today} onOpen={setOpen} onAssign={(a) => void act.run(async () => { await api.patchTask(t.id, { assignee: a }); say(`Given to the ${a}.`); await reload(); })} role={role} />)}
          </ul>

          {closed.length > 0 && (
            <>
              <h2 className="mt-8 mb-2 text-xl">Finished or stopped ({closed.length})</h2>
              <ul className="sheet m-0 list-none p-0">{closed.map((t) => <TaskRow key={t.id} task={t} today={data.today} onOpen={setOpen} role={role} />)}</ul>
            </>
          )}

        </div><ReachBox id={id} name={patient.name} hasTasks={openTasks.length > 0} {...(demoToken ? { token: demoToken } : {})}/></div>}
      {section==='visits'&&<PatientVisits id={id}/>}
      {section==='reports'&&<section>
          <Link to={`/clinic/patients/${id}/report`} className="btn btn-pen">Add a report</Link>
          <h2 className="mt-5 mb-2 text-xl">Lab reports ({data.reports.length})</h2>
          {data.reports.length === 0 && <p>No reports yet.</p>}
          <ul className="m-0 grid list-none gap-3 p-0">
            {data.reports.map((r) => (
              <li key={r.id} className="sheet p-4">
                <p className="m-0 flex flex-wrap items-center gap-2"><strong>{r.kind === 'other' ? 'Report' : r.kind.replaceAll('_', ' ').toUpperCase()}</strong><span className="tag" data-tone={r.status === 'released' ? 'done' : 'late'}>{r.status === 'released' ? 'Released to patient' : 'Draft, patient cannot see it'}</span><span className="text-soft">{stamp(r.releasedAt ?? r.createdAt)}</span></p>
                {r.values.length > 0 && <p className="mt-1 mb-0">{r.values.map((v) => `${v.name} ${v.value}${v.unit ? ` ${v.unit}` : ''}`).join(', ')}</p>}
                {r.status === 'released' && r.explanation && <p className="mt-1 mb-0 whitespace-pre-line">{r.explanation.en}</p>}
                {r.status === 'draft' && <Link to={`/clinic/patients/${id}/report?report=${r.id}`} className="btn mt-3">Open draft</Link>}
              </li>
            ))}
          </ul>
      </section>}
      {section==='activity'&&<Timeline data={data}/>}
      {section==='access'&&<div className="grid gap-5">
          {demo.persistent ? <PatientAccess key={id} id={id}/> : demoToken&&<Link to={`/p?showcase=1#t=${demoToken}`} className="btn">Open patient demo</Link>}
          <section className="sheet p-4">
            <h2 className="mt-0 mb-2 text-lg">Consent</h2>
            {active.length === 0 && <p className="mt-0">Not shared with family. Only the patient can share, from their own link.</p>}
            {active.map((c) => <p key={c.id} className="mt-0">Shared with <strong>{c.name}</strong> ({c.relation}) since {stamp(c.since)}. {c.canAct ? 'Can arrange and ask for help.' : 'Can only look.'}</p>)}
            {data.caregivers.filter((c) => c.revokedAt).map((c) => <p key={c.id} className="mt-0 text-soft">{c.name}: stopped {stamp(c.revokedAt!)}</p>)}
            <p className="mb-0">Voice questions: {data.consents.some((c) => c.purpose === 'voice' && c.granted && !c.revokedAt) ? 'agreed' : 'not agreed yet'}.</p>
          </section>
      </div>}

      {open?.kind === 'call' && <CallSheet task={asRef(open.task)} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'message' && <MessageSheet task={asRef(open.task)} onClose={() => setOpen(null)} />}
      {open?.kind === 'edit' && <EditTaskSheet task={open.task} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === 'move' && <MoveSheet taskId={open.task.id} title={open.task.title} to={open.option.to} noteExpected={open.option.noteExpected} noteRequired={open.option.to === 'confirmed' && open.task.kind === 'test' && open.task.state === 'done_elsewhere'} onClose={() => setOpen(null)} onDone={done} />}
    </>
  );
}

function PatientVisits({id}:{id:string}) {
  const { api, tick } = useClinic();
  const load = useLoad(() => api.appointments(), [api,tick]);
  const visits = load.data?.appointments.filter(item=>item.patientId===id) ?? [];
  return <section><Link className="btn btn-pen" to={`/clinic/appointments?book=1&patient=${id}`}>Book appointment</Link>
    <h2>Visits</h2>{load.error&&<ErrorNote error={load.error} onRetry={()=>void load.reload()}/>}
    {load.loading&&!load.data&&<p role="status">Loading visits…</p>}
    {load.data&&!visits.length&&<p>No visits recorded.</p>}
    {visits.length>0&&<ul className="grid list-none gap-2 p-0">{visits.map(v=><li className="sheet p-3" key={v.id}><strong>{longDate(v.day)} · {v.slot} IST</strong><p className="m-0 capitalize">{v.purpose.replaceAll('_',' ')} · {v.status.replaceAll('_',' ')}</p></li>)}</ul>}
    <Link className="btn" to={`/clinic/appointments?patient=${id}`}>Manage visits in Calendar</Link>
  </section>;
}

function PatientAccess({id}:{id:string}) {
  const {demo,role}=useClinic(), token=demo.sessions[role];
  const path=`/api/clinic/operations/patients/${id}`;
  const access=useLoad(()=>call<{status:'enrolled'|'invited'|'not_invited'}>('GET',`${path}/access`,token),[id,token]);
  const invite=useAction();
  const [issued,setIssued]=useState('');
  return <section className="sheet p-4"><h2 className="mt-0">Patient access</h2>
    {access.error&&<ErrorNote error={access.error} onRetry={()=>void access.reload()}/>}
    {access.loading&&!access.data&&<p role="status">Checking enrollment…</p>}
    {access.data&&<p className="m-0 font-semibold">{issued || access.data.status==='invited'?'Invitation pending':access.data.status==='enrolled'?'Account active':'No active invitation'}</p>}
    {access.data&&access.data.status!=='enrolled'&&<button className="btn btn-pen mt-3" disabled={invite.busy} onClick={()=>void invite.run(async()=>{const result=await call<{invite:string}>('POST',`${path}/invite`,token,{});setIssued(result.invite);await access.reload();})}>Invite patient</button>}
    {invite.error&&<ErrorNote error={invite.error}/>}
    {issued&&<PatientSignupLink key={issued} token={issued}/>}
  </section>;
}

function TaskRow({ task: t, today, role, onOpen, onAssign }: { task: ClinicTask; today: string; role: StaffRole; onOpen: (o: Open) => void; onAssign?: (a: StaffRole) => void }) {
  const s = STATE[t.state];
  const closed = ['confirmed', 'cancelled'].includes(t.state);
  const late = !!t.dueOn && t.dueOn < today && !closed;
  const to = t.assignee === 'doctor' ? 'coordinator' : 'doctor';
  const primary = t.allowed.find((o) => ['confirmed', 'reviewed'].includes(o.to)) ?? t.allowed.find((o) => o.to === 'arranged');
  const others = t.allowed.filter((o) => o !== primary);
  return (
    <li className="grid grid-cols-[58px_1fr] gap-4 border-b border-line p-4 last:border-b-0">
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
        {t.contacts[0] && <p className="mt-1 mb-0 text-soft">Last contact {stamp(t.contacts[0].at)}: {OUTCOME[t.contacts[0].outcome].toLowerCase()}{t.contacts[0].note ? ` (${t.contacts[0].note})` : ''}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {primary && <button className={`btn ${primary.to === 'confirmed' ? 'btn-done' : 'btn-pen'}`} onClick={() => onOpen({ kind: 'move', task: t, option: primary })}>{MOVE[primary.to]}</button>}
          {t.phoneAnswers.length > 0 && <Link className="btn" to={`/clinic/patients/${t.patientId}/call?task=${t.id}`}><Icon name="phone" size={16} />Phone call mode</Link>}
          {!closed && <button className="btn" onClick={() => onOpen({ kind: 'message', task: t })}>WhatsApp text</button>}
          {(others.length > 0 || !closed) && (
            <details className="w-full">
              <summary className="inline-flex min-h-10 items-center font-semibold text-pen">More</summary>
              <div className="flex flex-wrap gap-2 pt-1">
                {!closed && <button className="btn" onClick={() => onOpen({ kind: 'call', task: t })}>Log a contact</button>}
                {others.map((o) => <button key={o.to} className="btn" onClick={() => onOpen({ kind: 'move', task: t, option: o })}>{MOVE[o.to]}</button>)}
                {role === 'doctor' && !closed && <button className="btn" onClick={() => onOpen({ kind: 'edit', task: t })}>Change task or date</button>}
                {onAssign && !closed && <button className="btn" onClick={() => onAssign(to)}>Give to {to}</button>}
              </div>
            </details>
          )}
        </div>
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
    ...data.audit.map((a) => ({ key: `a${a.id}`, at: a.at, who: a.actorName || a.actorRole, what: auditAction(a), detail: [taskName(a.taskId), auditText(a)].filter(Boolean).join(': ') })),
    ...data.messages.map((m) => ({ key: `m${m.id}`, at: m.at, who: m.from === 'patient' ? data.patient.name : 'Family', what: m.urgent ? 'Urgent message' : m.handoff ? 'Question for the clinic' : 'Question answered from the plan', detail: m.text ? `“${m.text}”` : `Topic: ${m.intent.replaceAll('_', ' ')}` })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const shown = all ? rows : rows.slice(0, 8);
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
      {rows.length > 8 && <button className="btn" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</button>}
    </section>
  );
}
