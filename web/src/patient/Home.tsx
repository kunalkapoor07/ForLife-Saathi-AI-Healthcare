import { useEffect, useRef, useState } from 'react';
import type { PatientTask } from '../../../shared/types.ts';
import { useAction } from '../lib/useLoad.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { ListenButton, PageLeaf, PatientError } from './parts.tsx';
import { TaskFlow, type Flow, type Notice } from './TaskActions.tsx';
import type { PatientCtx } from './usePatient.ts';

const isOpen = (x: PatientTask) => x.step === 'to_do' || x.step === 'arranged';
const byDate = (a: PatientTask, b: PatientTask) => (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999');

export function speakable(task: PatientTask, prepareLabel: string) {
  const end = (s: string) => (/[.!?।]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);
  return [task.title, task.what, task.why, task.dueText, ...(task.prepare.length ? [prepareLabel, ...task.prepare] : [])].filter(Boolean).map(end).join(' ');
}

export function Home({ ctx, notice, setNotice, open }: { ctx: PatientCtx; notice: Notice | null; setNotice: (n: Notice | null) => void; open: (v: 'reports' | 'family') => void }) {
  const { home, t, lang, api, reload } = ctx;
  const [picked, setPicked] = useState<string | null>(null);
  const [flow, setFlow] = useState<Flow | null>(null);
  const [preset, setPreset] = useState<'not_clear' | null>(null);
  const act = useAction();
  const noticeRef = useRef<HTMLDivElement>(null);
  const caregiver = home.role === 'caregiver';

  const todo = home.tasks.filter(isOpen).sort(byDate);
  const waiting = home.tasks.filter((x) => x.step === 'help_coming' || x.step === 'waiting_for_clinic').sort(byDate);
  const finished = home.tasks.filter((x) => x.step === 'done' || x.step === 'declined');
  const task = todo.find((x) => x.id === picked) ?? todo[0];
  const rest = todo.filter((x) => x !== task);

  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);

  async function sent(n: Notice) {
    setFlow(null);
    setPreset(null);
    setPicked(null);
    await reload();
    setNotice(n);
    window.scrollTo(0, 0);
  }
  const undo = (id: string) => act.run(async () => { await api.move(id, 'undo'); await sent({ text: t('undone') }); });

  const can = (m: PatientTask['allowed'][number]) => !!task?.allowed.includes(m);

  return (
    <>
      <h1 className="mt-5 mb-1 text-[1.35rem]">{t('hello', { name: home.viewer?.name ?? home.patient.name })}</h1>
      {caregiver ? (
        <div className="mb-5 rounded-xl border-2 border-pen bg-wash p-4">
          <p className="m-0 font-semibold">{t('careBanner', { name: home.patient.name })}</p>
          <p className="mt-1 mb-0">{home.canAct ? t('careCanAct') : t('careViewOnly', { name: home.patient.name })} {t('careOnlyShared')}</p>
        </div>
      ) : (
        <p className="mt-0 mb-5">{t('from', { clinic: home.clinic.name })}</p>
      )}

      {notice && (
        <div ref={noticeRef} tabIndex={-1} role="status" className="mb-6 rounded-xl border-2 border-leaf bg-leaf-wash p-4 outline-none">
          <p className="m-0 flex items-start gap-3 font-semibold"><Icon name="check" size="1.4em" />{notice.text}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {notice.undoTaskId && <button className="btn min-h-14 px-5" disabled={act.busy} onClick={() => void undo(notice.undoTaskId!)}>{t('undo')}</button>}
            <button className="btn min-h-14 px-5" onClick={() => setNotice(null)}>{t('close')}</button>
          </div>
        </div>
      )}
      {act.error && <div className="mb-5"><PatientError error={act.error} t={t} /></div>}

      {task ? (
        <>
          <PageLeaf strip={t(task.overdue ? 'nextLate' : 'next')} late={task.overdue} dueOn={task.dueOn} lang={lang} dueText={task.dueText} more={rest.length > 0}>
            <h2 id="leaf-title" className="mt-4 mb-2 text-[1.6rem]">{task.title}</h2>
            {task.state === 'arranged' && <p className="mt-0 mb-2"><span className="tag text-[1rem]" data-tone="done">{t('state_arranged')}</span></p>}
            {task.doctorTitle && <p className="mt-0">{t('doctorWrote')}: {task.doctorTitle}</p>}
            <p className="mt-0 mb-4">{task.what}</p>
            <ListenButton key={task.id + lang} text={speakable(task, t('prepare'))} lang={lang} t={t} />
            <Fact label={t('why')}>{task.why}</Fact>
            {task.prepare.length > 0 && (
              <Fact label={t('prepare')}>
                {task.prepare.length === 1 ? task.prepare[0] : <ul className="m-0 pl-6">{task.prepare.map((p) => <li key={p} className="list-disc">{p}</li>)}</ul>}
              </Fact>
            )}
            {task.doctorNote && <Fact label={t('doctorSays')}>{task.doctorNote}</Fact>}
            {can('understood') && (
              <div className="mt-5 rounded-xl bg-wash p-4">
                <p className="mt-0 mb-3 text-[1.1rem] font-bold">{t('isItClear')}</p>
                <div className="grid gap-3">
                  <button
                    className="btn btn-xl"
                    disabled={act.busy}
                    onClick={() => void act.run(async () => { await api.move(task.id, 'understood'); await reload(); setNotice({ text: t('understoodThanks') }); setPicked(task.id); })}
                  >
                    <Icon name="check" />{t('yesClear')}
                  </button>
                  <button className="btn btn-xl" onClick={() => { setPreset('not_clear'); setFlow('help'); }}><Icon name="help" />{t('noClear')}</button>
                </div>
              </div>
            )}
          </PageLeaf>

          <div className={`grid gap-3 ${rest.length ? 'mt-10' : 'mt-6'}`}>
            {can('done_reported') && <button className="btn btn-xl btn-done" onClick={() => setFlow('done')}><Icon name="check" />{t('iHaveDone')}</button>}
            {caregiver && can('arranged') && <button className="btn btn-xl btn-done" onClick={() => setFlow('arranged')}><Icon name="check" />{t('careArranged')}</button>}
            {can('needs_help') && <button className="btn btn-xl btn-help" onClick={() => setFlow('help')}><Icon name="help" />{t('iNeedHelp')}</button>}
            {!caregiver && (can('needs_help') || can('declined')) && <button className="btn btn-xl" onClick={() => setFlow('notnow')}><Icon name="later" />{t('notNow')}</button>}
            {caregiver && can('done_elsewhere') && <button className="btn btn-xl" onClick={() => setFlow('elsewhere')}><Icon name="pin" />{t('careDoneElsewhere')}</button>}
          </div>
        </>
      ) : (
        <section className="page-leaf" data-tone="plain" data-more="false">
          <div className="page-leaf-strip text-[1.25rem] font-bold">{t('today')}</div>
          <div className="px-4 py-6">
            <h2 className="mt-0 mb-2 text-[1.5rem]">{t('nothingNow')}</h2>
            <p className="m-0">{t('nothingNowSub')}</p>
          </div>
        </section>
      )}

      {rest.length > 0 && (
        <List title={t('alsoToDo')}>
          {rest.map((x) => (
            <li key={x.id}>
              <button className="btn btn-xl w-full justify-between text-left" onClick={() => { setPicked(x.id); setNotice(null); window.scrollTo(0, 0); }}>
                <span><span className="block">{x.title}</span><span className="block text-[1rem] font-normal">{x.dueText}</span></span>
                <Icon name="next" />
              </button>
            </li>
          ))}
        </List>
      )}
      {waiting.length > 0 && (
        <List title={t('waitingTasks')}>
          {waiting.map((x) => <StatusRow key={x.id} task={x} t={t} busy={act.busy} onUndo={() => void undo(x.id)} />)}
        </List>
      )}
      {finished.length > 0 && (
        <List title={t('finishedTasks')}>
          {finished.map((x) => <StatusRow key={x.id} task={x} t={t} busy={act.busy} onUndo={() => void undo(x.id)} />)}
        </List>
      )}

      {!caregiver && (
        <nav aria-label={t('allTasks')} className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-3">
          <Row icon="file" onClick={() => open('reports')} count={home.reports.length}>{t('reports')}</Row>
          <Row icon="people" onClick={() => open('family')}>{t('familyTitle')}</Row>
          <a className="btn btn-xl justify-start" href={`/p/print#t=${ctx.token}`}><Icon name="print" />{t('print')}</a>
        </nav>
      )}

      {flow && task && <TaskFlow flow={flow} task={task} ctx={ctx} {...(preset ? { preset } : {})} onClose={() => { setFlow(null); setPreset(null); }} onSent={(n) => void sent(n)} />}
    </>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <h3 className="m-0 text-[1rem] text-pen">{label}</h3>
      <div>{children}</div>
    </div>
  );
}
function List({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mt-0 mb-3 text-[1.2rem]">{title}</h2>
      <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-3 p-0">{children}</ul>
    </section>
  );
}
function Row({ icon, onClick, count, children }: { icon: IconName; onClick: () => void; count?: number; children: string }) {
  return (
    <button className="btn btn-xl w-full justify-start text-left" onClick={onClick}>
      <Icon name={icon} /><span className="flex-1">{children}{count ? ` (${count})` : ''}</span><Icon name="next" />
    </button>
  );
}
function StatusRow({ task, t, busy, onUndo }: { task: PatientTask; t: PatientCtx['t']; busy: boolean; onUndo: () => void }) {
  const done = task.step === 'done';
  return (
    <li className="rounded-xl border-2 border-line bg-white p-4">
      <p className="m-0 font-bold">{task.title}</p>
      <p className={`mt-1 mb-0 flex items-start gap-2 ${done ? 'text-leaf' : ''}`}>{done && <Icon name="check" size="1.4em" />}{t(`state_${task.state}`)}</p>
      {task.allowed.includes('undo') && <button className="btn mt-3 min-h-14 px-5" disabled={busy} onClick={onUndo}>{t('undo')}</button>}
    </li>
  );
}
