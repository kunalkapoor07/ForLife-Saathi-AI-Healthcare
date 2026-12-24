import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { UiKey } from '../../../shared/i18n.ts';
import { retrieveEducationTopic, resolveEducationFollowup, type KnowledgeTopic } from '../../../server/ai/knowledge.ts';
import type { AskResult, PatientTask } from '../../../shared/types.ts';
import type { ApiFailure } from '../lib/http.ts';
import { useMic } from '../lib/speech.ts';
import { toFailure } from '../lib/useLoad.ts';
import { Icon } from '../ui/icons.tsx';
import { CarePanel, ListenButton, PatientError, PatientSheet, UrgentPanel } from './parts.tsx';
import { TaskFlow, type Flow, type Notice } from './TaskActions.tsx';
import type { PatientCtx } from './usePatient.ts';

const HEALTH_PROMPTS = {
  en: { title: 'Common health questions', more: 'Tell me more', source: 'Source', questions: ['What is fever?', 'What is blood pressure?', 'What is diabetes?', 'What is HbA1c?', 'What is dehydration?'] },
  hi: { title: 'सामान्य स्वास्थ्य के सवाल', more: 'और बताइए', source: 'स्रोत', questions: ['बुखार क्या है?', 'रक्तचाप क्या है?', 'मधुमेह क्या है?', 'HbA1c क्या है?', 'निर्जलीकरण क्या है?'] },
  kn: { title: 'ಸಾಮಾನ್ಯ ಆರೋಗ್ಯ ಪ್ರಶ್ನೆಗಳು', more: 'ಇನ್ನಷ್ಟು ಹೇಳಿ', source: 'ಮೂಲ', questions: ['ಜ್ವರ ಎಂದರೇನು?', 'ರಕ್ತದೊತ್ತಡ ಎಂದರೇನು?', 'ಮಧುಮೇಹ ಎಂದರೇನು?', 'HbA1c ಎಂದರೇನು?', 'ನಿರ್ಜಲೀಕರಣ ಎಂದರೇನು?'] },
} as const;

const READY: UiKey[] = ['q_task_list', 'q_when', 'q_prepare', 'q_why', 'q_transport', 'q_report'];

/** Self-harm gets the calm panel. The number is a second check: only the fixed self-harm reply names Tele-MANAS. */
const isSelfHarm = (r: AskResult) => r.intent === 'self_harm' || r.answer.includes('14416');

export function Ask({ ctx, focusTask, onSent }: { ctx: PatientCtx; focusTask?: PatientTask; onSent: (n: Notice) => void }) {
  const { api, t, lang, home, reload } = ctx;
  const [text, setText] = useState('');
  const [heard, setHeard] = useState<string | null>(null);
  const [asked, setAsked] = useState<{ q: string; via: 'voice' | 'text' } | null>(null);
  const [result, setResult] = useState<AskResult | null>(null);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const [urgent, setUrgent] = useState<AskResult | null>(null);
  const [voiceNotice, setVoiceNotice] = useState(false);
  const [voiceOk, setVoiceOk] = useState(home.consents.voice);
  const [flow, setFlow] = useState<{ flow: Flow; task: PatientTask; preset?: 'transport' | 'cost' } | null>(null);
  const [choosing, setChoosing] = useState<Flow | null>(null);
  const mic = useMic(lang, setHeard);
  const answerRef = useRef<HTMLDivElement>(null);
  const lastEducation = useRef<KnowledgeTopic | null>(null);
  const lastTask = useRef<string | undefined>(undefined);
  const healthCopy = HEALTH_PROMPTS[lang];
  useEffect(() => { lastEducation.current = null; lastTask.current = undefined; }, [ctx.token, lang]);

  useEffect(() => { if (result) answerRef.current?.focus(); }, [result]);

  async function ask(q: string, via: 'voice' | 'text') {
    setAsked({ q, via });
    setHeard(null);
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const query = resolveEducationFollowup(q, lastEducation.current);
      const taskFollowup = [t('q_when'), t('q_prepare'), t('q_why')].includes(q) || /^(?:when is it due|how (?:do|should) i prepare|why is it (?:needed|important))[?.!]?$ /i.test(q + ' ');
      const r = await api.ask(query, lang, via, focusTask?.id ?? (taskFollowup ? lastTask.current : undefined));
      lastEducation.current = !r.handoff && !r.urgent && r.answer.includes('\n\nSource: ') ? retrieveEducationTopic(query) : null;
      lastTask.current = !r.handoff && !r.urgent && r.answerSource.type === 'approved_plan' ? r.answerSource.taskId : undefined;
      if (r.urgent) setUrgent(r);
      setResult(r);
      if (via === 'text') setText('');
    } catch (e) {
      setError(toFailure(e));
    } finally {
      setBusy(false);
    }
  }
  const closeUrgent = () => { setUrgent(null); void reload(); };
  const submit = (e: FormEvent) => { e.preventDefault(); if (text.trim()) void ask(text.trim(), 'text'); };
  async function allowVoice() {
    setVoiceNotice(false);
    try { await api.voiceConsent(true); setVoiceOk(true); mic.start(); } catch (e) { setAsked(null); setError(toFailure(e)); }
  }

  const action = result?.suggestedAction;
  const sourceParts = result?.answer.split('\n\nSource: ');
  const citation = sourceParts?.length === 2 ? /^(.+) — (https:\/\/www\.(?:nhs\.uk|diabetes\.org\.uk)\/[^\s]+)$/.exec(sourceParts[1] ?? '') : null;
  const answerBody = citation ? sourceParts?.[0] ?? result?.answer ?? '' : result?.answer ?? '';
  function startAction() {
    if (action?.type !== 'transition') return;
    const task = home.tasks.find((x) => x.id === action.taskId);
    const f: Flow = action.to === 'needs_help' ? 'help' : action.to === 'done_elsewhere' ? 'elsewhere' : action.to === 'arranged' ? 'arranged' : 'done';
    const preset = action.helpReason === 'transport' || action.helpReason === 'cost' ? { preset: action.helpReason } : {};
    if (task) setFlow({ flow: f, task, ...preset });
    else setChoosing(f);
  }

  if (!home.qaEnabled) {
    return <><h1 className="mt-5 text-[1.5rem]">{t('askTitle')}</h1><p className="text-[1.15rem]">{t('askOff')}</p></>;
  }
  const micMessage = !mic.supported ? 'askNoMic' : mic.state === 'failed' ? 'askMicFailed' : mic.state === 'blocked' ? 'askMicBlocked' : null;

  return (
    <>
      <h1 className="mt-5 mb-1 text-[1.5rem]">{t('askTitle')} <span className="tag align-middle text-[1rem]" data-tone="late">{t('trial')}</span></h1>
      <p className="mt-0 mb-3">{t('askSub')}</p>
      <p className="mt-0 mb-5 rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink">{t('trialNote')}</p>

      <div aria-live="polite">
        {busy && <p className="rounded-xl bg-wash p-4 font-semibold">{t('askThinking')}…</p>}
      </div>
      {error && <div className="mb-5"><PatientError error={error} t={t} {...(asked ? { onRetry: () => void ask(asked.q, asked.via) } : {})} /></div>}

      {result && !busy && (
        <div ref={answerRef} tabIndex={-1} className="mb-6 rounded-2xl border-2 border-pen bg-white p-4 outline-none">
          {asked && <p className="mt-0 mb-3 text-soft">“{asked.q}”</p>}
          <p className="mt-0 mb-3 text-[1.2rem] font-semibold whitespace-pre-line" lang={result.answerLang}>{answerBody}</p>
          {citation && <p className="mt-0 mb-3 text-sm"><strong>{healthCopy.source}: </strong><a className="underline text-pen" href={citation[2]} target="_blank" rel="noreferrer">{citation[1]}</a></p>}
          {result.handoff ? (
            <p className="mb-4 rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink">{t('askHandoff')}</p>
          ) : result.answerSource.type !== 'none' && (
            <p className="mb-4 flex items-center gap-2 text-leaf"><Icon name="check" />{t(result.answerSource.type === 'approved_plan' ? 'askFromPlan' : 'askFixed')}</p>
          )}
          <div className="grid gap-3">
            {action?.type === 'transition' && (
              <button className={`btn btn-xl ${action.to === 'needs_help' ? 'btn-help' : 'btn-done'}`} onClick={startAction}>
                {t(action.to === 'needs_help' ? (action.helpReason === 'feel_fine' ? 'confirmTell' : 'askActionHelp') : 'askActionDone')}
              </button>
            )}
            {(result.handoff || action?.type === 'call_clinic') && (
              <a className="btn btn-xl btn-pen" href={`tel:${home.clinic.phone}`}><Icon name="phone" />{t('callClinic')}</a>
            )}
            {lastEducation.current && !result.handoff && <button className="btn btn-xl" disabled={busy} onClick={() => void ask(healthCopy.more, 'text')}>{healthCopy.more}</button>}
            <ListenButton key={result.messageId} text={answerBody} lang={result.answerLang} t={t} quiet />
          </div>
        </div>
      )}

      {heard !== null ? (
        <section className="rounded-2xl border-2 border-pen bg-wash p-4" aria-live="polite">
          <h2 className="mt-0 mb-2 text-[1.1rem]">{t('askHeard')}</h2>
          <p className="mt-0 mb-4 text-[1.35rem] font-bold">“{heard}”</p>
          <div className="grid gap-3">
            <button className="btn btn-xl btn-pen" onClick={() => void ask(heard, 'voice')}><Icon name="check" />{t('askHeardRight')}</button>
            <button className="btn btn-xl" onClick={() => { setHeard(null); mic.start(); }}><Icon name="mic" />{t('askHeardWrong')}</button>
            <button className="btn btn-xl btn-plain" onClick={() => setHeard(null)}>{t('cancel')}</button>
          </div>
        </section>
      ) : (
        <>
          {mic.supported && (
            <button
              className={`btn btn-xl min-h-[104px] w-full text-[1.3rem] ${mic.state === 'listening' ? 'btn-help listening' : 'btn-pen'}`}
              disabled={busy}
              onClick={() => (mic.state === 'listening' ? mic.stop() : voiceOk ? mic.start() : setVoiceNotice(true))}
            >
              <Icon name={mic.state === 'listening' ? 'stop' : 'mic'} />
              <span aria-live="polite">{t(mic.state === 'listening' ? 'askListening' : 'askTapMic')}</span>
            </button>
          )}
          {micMessage && <p role="status" className="mt-3 rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink">{t(micMessage)}</p>}

          <form onSubmit={submit} className="mt-6">
            <label className="block font-bold" htmlFor="ask-text">{t('askType')}</label>
            <textarea id="ask-text" className="field mt-2 rounded-xl border-2 text-[1.1rem]" rows={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
            <button className="btn btn-xl mt-3 w-full" disabled={busy || !text.trim()}>{t('askSend')}</button>
          </form>

          <h2 className="mt-8 mb-3 text-[1.1rem]">{t('askReady')}</h2>
          <div className="grid gap-3">
            {READY.map((k) => <button key={k} className="btn btn-xl justify-start text-left" disabled={busy} onClick={() => void ask(t(k), 'text')}>{t(k)}</button>)}
          </div>
          <h2 className="mt-8 mb-3 text-[1.1rem]">{healthCopy.title}</h2>
          <div className="grid gap-3">{healthCopy.questions.map((q) => <button key={q} className="btn btn-xl justify-start text-left" disabled={busy} onClick={() => void ask(q, 'text')}>{q}</button>)}</div>
        </>
      )}

      {voiceNotice && (
        <PatientSheet title={t('voiceNoticeTitle')} lang={lang} backLabel={t('voiceNoticeNo')} onClose={() => setVoiceNotice(false)}>
          <p className="mt-0">{t('voiceNoticeBody')}</p>
          <div className="grid gap-3">
            <button className="btn btn-xl btn-pen" onClick={() => void allowVoice()}>{t('voiceNoticeYes')}</button>
          </div>
        </PatientSheet>
      )}
      {choosing && (
        <PatientSheet title={t('askWhichTask')} lang={lang} backLabel={t('goBack')} onClose={() => setChoosing(null)}>
          <div className="grid gap-3">
            {home.tasks.filter((x) => x.step === 'to_do' || x.step === 'arranged').map((x) => (
              <button key={x.id} className="btn btn-xl justify-start text-left" onClick={() => { setFlow({ flow: choosing, task: x }); setChoosing(null); }}>{x.title}</button>
            ))}
          </div>
        </PatientSheet>
      )}
      {flow && <TaskFlow {...flow} ctx={ctx} onClose={() => setFlow(null)} onSent={onSent} />}
      {urgent && (isSelfHarm(urgent)
        ? <CarePanel answer={urgent.answer} answerLang={urgent.answerLang} t={t} onClose={closeUrgent} />
        : <UrgentPanel t={t} onClose={closeUrgent} />)}
    </>
  );
}
