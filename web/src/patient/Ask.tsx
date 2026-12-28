import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import type { UiKey } from '../../../shared/i18n.ts';
import { EDUCATION_QUESTIONS, isEducationFollowup } from '../../../server/ai/knowledge.ts';
import type { AskEvidence, AskKnowledgeTopic, AskResult, PatientTask, SafetyAnswer } from '../../../shared/types.ts';
import { ApiFailure } from '../lib/http.ts';
import { useMic } from '../lib/speech.ts';
import { keepUnsent, unsent } from '../lib/unsent.ts';
import { toFailure } from '../lib/useLoad.ts';
import { Icon } from '../ui/icons.tsx';
import { CarePanel, ListenButton, PatientError, PatientSheet, UrgentPanel } from './parts.tsx';
import { SafetyCheck, careWords } from './SafetyCheck.tsx';
import { TaskFlow, type Flow, type Notice } from './TaskActions.tsx';
import type { PatientCtx } from './usePatient.ts';

const HEALTH_PROMPTS = {
  en: { title: 'Common health questions', more: 'Tell me more', source: 'Source', history: 'Earlier in this chat', newChat: 'Start a new chat', edit: 'Edit what I said', questions: ['What is fever?', 'What is blood pressure?', 'What is diabetes?', 'What is HbA1c?', 'What is dehydration?'] },
  hi: { title: 'सामान्य स्वास्थ्य के सवाल', more: 'और बताइए', source: 'स्रोत', history: 'इस बातचीत के पिछले सवाल', newChat: 'नई बातचीत शुरू करें', edit: 'मेरी कही बात बदलें', questions: ['बुखार क्या है?', 'रक्तचाप क्या है?', 'मधुमेह क्या है?', 'HbA1c क्या है?', 'निर्जलीकरण क्या है?'] },
  kn: { title: 'ಸಾಮಾನ್ಯ ಆರೋಗ್ಯ ಪ್ರಶ್ನೆಗಳು', more: 'ಇನ್ನಷ್ಟು ಹೇಳಿ', source: 'ಮೂಲ', history: 'ಈ ಸಂಭಾಷಣೆಯ ಹಿಂದಿನ ಪ್ರಶ್ನೆಗಳು', newChat: 'ಹೊಸ ಸಂಭಾಷಣೆ ಆರಂಭಿಸಿ', edit: 'ನಾನು ಹೇಳಿದ್ದನ್ನು ತಿದ್ದಿ', questions: ['ಜ್ವರ ಎಂದರೇನು?', 'ರಕ್ತದೊತ್ತಡ ಎಂದರೇನು?', 'ಮಧುಮೇಹ ಎಂದರೇನು?', 'HbA1c ಎಂದರೇನು?', 'ನಿರ್ಜಲೀಕರಣ ಎಂದರೇನು?'] },
} as const;

const RECORD_PROMPTS = {
  en: { care: 'Doctor-approved care plan', reports: 'Doctor-released report', appointments: 'Booked appointment', next: 'When is my next appointment?', report: 'Read my latest report', history: 'Recent answers stay in this open tab. Clear them with “Start a new chat”.' },
  hi: { care: 'डॉक्टर की मंज़ूर देखभाल योजना', reports: 'डॉक्टर की साझा की गई रिपोर्ट', appointments: 'बुक की गई अपॉइंटमेंट', next: 'मेरी अगली अपॉइंटमेंट कब है?', report: 'मेरी रिपोर्ट पढ़िए', history: 'हाल के जवाब इस खुले टैब में रहते हैं। हटाने के लिए “नई बातचीत शुरू करें” चुनें।' },
  kn: { care: 'ವೈದ್ಯರು ಅನುಮೋದಿಸಿದ ಆರೈಕೆ ಯೋಜನೆ', reports: 'ವೈದ್ಯರು ಹಂಚಿಕೊಂಡ ವರದಿ', appointments: 'ನಿಗದಿತ ಭೇಟಿ', next: 'ನನ್ನ ಮುಂದಿನ ಭೇಟಿ ಯಾವಾಗ?', report: 'ನನ್ನ ವರದಿಯನ್ನು ಓದಿ', history: 'ಇತ್ತೀಚಿನ ಉತ್ತರಗಳು ಈ ತೆರೆದ ಟ್ಯಾಬ್‌ನಲ್ಲಿ ಉಳಿಯುತ್ತವೆ. ಅಳಿಸಲು “ಹೊಸ ಸಂಭಾಷಣೆ ಆರಂಭಿಸಿ” ಆಯ್ಕೆಮಾಡಿ.' },
} as const;

const READY: UiKey[] = ['q_task_list', 'q_when', 'q_prepare'];
const READY_LATER: UiKey[] = ['q_why', 'q_transport', 'q_report'];
const MORE_QUESTIONS = { en: 'More questions', hi: 'और सवाल', kn: 'ಇನ್ನಷ್ಟು ಪ್ರಶ್ನೆಗಳು' };
const CLINIC_PROMPTS = {
  en: ['When is the clinic open?', 'Can someone come with me?'],
  hi: ['क्लिनिक कब खुलता है?', 'क्या कोई मेरे साथ आ सकता है?'],
  kn: ['ಕ್ಲಿನಿಕ್ ಯಾವಾಗ ತೆರೆಯುತ್ತದೆ?', 'ಯಾರಾದರೂ ನನ್ನ ಜೊತೆ ಬರಬಹುದೇ?'],
};
const MORE_IN_SOURCE = {
  en: 'Open the source for more on this topic, or ask a different question.',
  hi: 'इस विषय पर और जानने के लिए स्रोत खोलें या कोई दूसरा सवाल पूछें।',
  kn: 'ಈ ವಿಷಯದ ಬಗ್ಗೆ ಇನ್ನಷ್ಟು ತಿಳಿಯಲು ಮೂಲವನ್ನು ತೆರೆಯಿರಿ ಅಥವಾ ಬೇರೆ ಪ್ರಶ್ನೆ ಕೇಳಿ.',
};
type Question = { q: string; via: 'voice' | 'text'; taskId?: string; previousTopic?: AskKnowledgeTopic; previousMessageId?: string; previousQuestion?: string };
type Turn = { question: Question; result: AskResult };
type Destination = Exclude<AskEvidence['kind'], 'health_reference'>;

// Remember up to six turns in the open tab's memory. Tokens and answers never go
// in localStorage or sessionStorage, and a new viewer clears the previous chat.
const HISTORY_LIFETIME = 30 * 60 * 1000;
let chat: { scope: string; turns: Turn[]; timer: ReturnType<typeof setTimeout> } | undefined;
function clearTurns() {
  clearTimeout(chat?.timer);
  chat = undefined;
}
/** A question typed but not sent yet lives as long as the chat does. */
const DRAFT = 'question';
let draftTimer: ReturnType<typeof setTimeout> | undefined;
const draftOf = (scope: string) => {
  const draft = unsent<{ scope: string; text: string }>(DRAFT);
  return draft?.scope === scope ? draft.text : '';
};
function rememberDraft(scope: string, text: string) {
  clearTimeout(draftTimer);
  keepUnsent(DRAFT, text.trim() ? { scope, text } : null);
  if (text.trim()) draftTimer = setTimeout(() => keepUnsent(DRAFT, null), HISTORY_LIFETIME);
}
export function clearChat() {
  clearTurns();
  keepUnsent(DRAFT, null);
}

function rememberChat(scope: string, turns: Turn[]) {
  clearTurns();
  if (turns.length > 0) chat = { scope, turns, timer: setTimeout(clearTurns, HISTORY_LIFETIME) };
}

/** Self-harm gets the calm panel. The number is a second check: only the fixed self-harm reply names Tele-MANAS. */
const isSelfHarm = (r: AskResult) => r.intent === 'self_harm' || r.answer.includes('14416');
// Private or unknown provenance must stay on-device, including an empty evidence list.
const playLocally = (r: AskResult) => !(r.evidence?.length && r.evidence.every((source) => source.kind === 'health_reference'));

export function Ask({ ctx, focusTask, onSent, onOpenRecord }: {
  ctx: PatientCtx; focusTask?: PatientTask; onSent: (n: Notice) => void; onOpenRecord?: (destination: Destination, recordId?: string) => void;
}) {
  const { api, t, lang, home, reload } = ctx;
  const scope = `${home.role}:${ctx.token}`;
  const [text, setText] = useState(() => draftOf(scope));
  const [heard, setHeard] = useState<string | null>(null);
  const [asked, setAsked] = useState<Question | null>(null);
  const [turns, setTurns] = useState<Turn[]>(() => chat?.scope === scope ? chat.turns : []);
  const [error, setError] = useState<ApiFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const [moreQuestions, setMoreQuestions] = useState(false);
  const [sourceHint, setSourceHint] = useState(false);
  const [urgent, setUrgent] = useState<AskResult | null>(null);
  /** A sign the patient tapped, until the clinic has it. `failed` keeps a way to send it again. */
  const [tapped, setTapped] = useState<{ messageId: string; sign: SafetyAnswer; open: boolean; failed: boolean } | null>(null);
  const [voiceNotice, setVoiceNotice] = useState(false);
  const [voiceOk, setVoiceOk] = useState(home.consents.voice);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [revokePending, setRevokePending] = useState(false);
  const [voiceMessage, setVoiceMessage] = useState<UiKey | null>(null);
  const voiceRequest = useRef<object | null>(null);
  const [flow, setFlow] = useState<{ flow: Flow; task: PatientTask; preset?: 'transport' | 'cost' } | null>(null);
  const [choosing, setChoosing] = useState<Flow | null>(null);
  const mic = useMic(lang, setHeard, scope, home.qaEnabled);
  const answerRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const panelOpen = useRef(false);
  const healthCopy = HEALTH_PROMPTS[lang];
  const recordCopy = RECORD_PROMPTS[lang];
  const latest = turns.at(-1);
  const result = latest?.result;
  const previousTopic = result && !result.handoff && !result.urgent ? result.knowledge?.topic : undefined;

  useEffect(() => {
    setVoiceOk(home.consents.voice);
    if (!home.consents.voice) { mic.cancel(); setHeard(null); }
  }, [ctx.token, home.consents.voice, mic.cancel]);
  // Invalidate consent replies on teardown or a new viewer/language. The mic
  // lifecycle also checks its current scope before starting or reporting audio.
  useLayoutEffect(() => {
    voiceRequest.current = null;
    setVoiceBusy(false);
    setRevokePending(false);
    setVoiceMessage(null);
    return () => { voiceRequest.current = null; };
  }, [scope, lang, home.qaEnabled]);
  useEffect(() => {
    setSourceHint(false);
    if (chat && chat.scope !== scope) clearChat();
    setTurns(chat?.turns ?? []);
    setAsked(null);
    setBusy(false);
    setError(null);
    setText(draftOf(scope));
    setHeard(null);
    setUrgent(null);
    setTapped(null);
    return () => { request.current?.abort(); request.current = null; };
  }, [scope, lang]);

  useEffect(() => rememberDraft(scope, text), [scope, text]);
  useEffect(() => { if (result && !result.urgent) answerRef.current?.focus(); }, [result]);

  async function send(question: Question) {
    if (request.current) return;
    mic.cancel();
    setSourceHint(false);
    const current = new AbortController();
    request.current = current;
    const { q, via, ...context } = question;
    setAsked(question);
    setHeard(null);
    setBusy(true);
    setError(null);
    try {
      const r = await api.ask(q, lang, via, context);
      if (current.signal.aborted) return;
      if (r.urgent) setUrgent(r);
      const history = chat?.scope === scope ? chat.turns : [];
      const next = [...history.slice(-5), { question, result: r }];
      rememberChat(scope, next);
      setTurns(next);
      if (via === 'text') setText((draft) => draft.trim() === q ? '' : draft);
    } catch (e) {
      if (current.signal.aborted) return;
      const failure = toFailure(e);
      // The clinic turned questions off while this page was open. Loading again shows what is still possible.
      if (failure.code === 'feature_off') await reload();
      else setError(failure);
    } finally {
      if (request.current === current) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  function ask(q: string, via: 'voice' | 'text') {
    if (!request.current && previousTopic && result?.knowledge?.detail && isEducationFollowup(q)) {
      setSourceHint(true);
      setHeard(null);
      if (via === 'text') setText('');
      return;
    }
    const taskId = focusTask?.id;
    const previousMessageId = result?.answerSource.type === 'approved_plan' && !result.handoff ? result.messageId : undefined;
    // After a general answer, "what are its symptoms?" needs to know what "its" means.
    const previousQuestion = latest && result && !result.handoff && !result.urgent && (result.knowledge || result.answerSource.type === 'ai_general') ? latest.question.q : undefined;
    return send({ q, via, ...(previousQuestion ? { previousQuestion } : {}), ...(taskId ? { taskId } : {}), ...(previousTopic ? { previousTopic } : {}), ...(previousMessageId ? { previousMessageId } : {}) });
  }

  function newChat() {
    mic.cancel();
    clearChat();
    setTurns([]);
    setSourceHint(false);
    setAsked(null);
    setError(null);
    setHeard(null);
    setText('');
    requestAnimationFrame(() => composerRef.current?.focus());
  }
  function changeTurn(messageId: string, change: (r: AskResult) => AskResult) {
    if (chat?.scope !== scope) return;
    const next = chat.turns.map((turn) => turn.result.messageId === messageId ? { ...turn, result: change(turn.result) } : turn);
    rememberChat(scope, next);
    setTurns(next);
  }
  /** The emergency screen opens at once. It does not wait for the network. */
  async function answerCheck(messageId: string, sign: SafetyAnswer) {
    if (sign === 'none') {
      changeTurn(messageId, ({ safetyCheck: _, ...rest }) => rest);
      // Only a note for staff, so a failure changes nothing for the patient.
      await api.safetyCheck(messageId, sign, lang).catch(() => undefined);
      return;
    }
    panelOpen.current = true;
    setTapped({ messageId, sign, open: true, failed: false });
    try {
      const { result: reply } = await api.safetyCheck(messageId, sign, lang);
      if (!reply) return;
      // Closed already: the person has seen the number, so it does not open again.
      if (panelOpen.current) setUrgent(reply);
      setTapped(null);
      changeTurn(messageId, () => reply);
    } catch {
      setTapped((now) => now?.messageId === messageId ? { ...now, failed: true } : now);
    }
  }
  const closeTapped = () => { panelOpen.current = false; setTapped((now) => now && { ...now, open: false }); };
  const closeUrgent = () => { setUrgent(null); void reload(); };
  const submit = (e: FormEvent) => { e.preventDefault(); if (text.trim()) void ask(text.trim(), 'text'); };
  async function allowVoice() {
    if (voiceRequest.current) return;
    setVoiceNotice(false);
    setVoiceBusy(true);
    setVoiceMessage(null);
    const pending = {};
    voiceRequest.current = pending;
    try {
      await api.voiceConsent(true);
      if (voiceRequest.current !== pending) return;
      setVoiceOk(true);
      setRevokePending(false);
      mic.start();
    } catch (e) {
      if (voiceRequest.current === pending) { setAsked(null); setError(toFailure(e)); }
    } finally {
      if (voiceRequest.current === pending) { voiceRequest.current = null; setVoiceBusy(false); }
    }
  }
  async function revokeVoice() {
    if (voiceRequest.current) return;
    // Stop locally immediately even if the consent API is unavailable. Never
    // report successful withdrawal until the server acknowledges it.
    mic.cancel();
    setHeard(null);
    setVoiceOk(false);
    setVoiceBusy(true);
    setRevokePending(true);
    setVoiceMessage(null);
    const pending = {};
    voiceRequest.current = pending;
    try {
      await api.voiceConsent(false);
      if (voiceRequest.current !== pending) return;
      setRevokePending(false);
      setVoiceMessage('voiceRevoked');
      void reload();
    } catch {
      if (voiceRequest.current === pending) setVoiceMessage('voiceRevokeFailed');
    } finally {
      if (voiceRequest.current === pending) { voiceRequest.current = null; setVoiceBusy(false); }
    }
  }

  const action = result?.suggestedAction;
  const citation = (reply: AskResult) => {
    const sources = reply.evidence ?? (reply.knowledge ? [{ kind: 'health_reference' as const, ...reply.knowledge }] : []);
    if (sources.length === 0) return null;
    return <ul aria-label={healthCopy.source} className="mt-0 mb-3 list-none p-0 text-base">
      {sources.map((source) => {
        if (source.kind === 'health_reference') {
          return <li key={source.url}><strong>{healthCopy.source}{' '}</strong><a className="inline-block min-h-11 py-2 underline text-pen" href={source.url} hrefLang="en" target="_blank" rel="noreferrer" lang="en">{source.name}</a></li>;
        }
        const label = <><span>{source.kind === 'care' ? t('askFromPlan') : recordCopy[source.kind]}</span>{source.label ? ` · ${source.label}` : ''}{source.date ? <> · <time dateTime={source.date}>{new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone: 'Asia/Kolkata' }).format(new Date(source.date))}</time></> : ''}</>;
        return <li key={source.recordId ?? source.kind}><strong>{healthCopy.source}{' '}</strong>{onOpenRecord ?
          <button className="min-h-11 text-left text-pen underline" onClick={() => onOpenRecord(source.kind, source.recordId)}>{label}</button> : label}</li>;
      })}
    </ul>;
  };
  function startAction() {
    if (action?.type !== 'transition') return;
    const task = home.tasks.find((x) => x.id === action.taskId);
    const f: Flow = action.to === 'needs_help' ? 'help' : action.to === 'done_elsewhere' ? 'elsewhere' : action.to === 'arranged' ? 'arranged' : 'done';
    const preset = action.helpReason === 'transport' || action.helpReason === 'cost' ? { preset: action.helpReason } : {};
    if (task) setFlow({ flow: f, task, ...preset });
    else setChoosing(f);
  }

  const micMessage = !mic.supported ? 'askNoMic' : mic.state === 'failed' ? 'askMicFailed' : mic.state === 'blocked' ? 'askMicBlocked' : null;

  return (
    <>
      <h1 className="mt-5 mb-1 text-[1.5rem]">{t('askTitle')} <span className="tag align-middle text-[1rem]" data-tone="late">{t('trial')}</span></h1>
      <p className="mt-0 mb-3">{t('askSub')}</p>
      <p className="mt-0 mb-5 rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink">{t('trialNote')}</p>
      {(voiceOk || revokePending) && <button type="button" className="btn btn-xl mb-3 w-full" disabled={voiceBusy} onClick={() => void revokeVoice()}>{t(revokePending ? 'voiceRetryRevoke' : 'voiceRevoke')}</button>}
      {voiceMessage && <p role="status" className="mb-3 rounded-lg bg-wash p-3 text-ink">{t(voiceMessage)}</p>}

      <div aria-live="polite">
        {busy && <p className="rounded-xl bg-wash p-4 font-semibold">{t('askThinking')}…</p>}
      </div>
      {error && <div className="mb-5"><PatientError error={error} t={t} {...(asked ? { onRetry: () => void send(asked) } : {})} /></div>}

      {turns.length > 1 && <details className="mb-4 rounded-xl border border-line bg-white px-4 py-2">
        <summary className="min-h-11 cursor-pointer py-2 font-semibold">{healthCopy.history}</summary>
        <p className="mt-0 text-soft">{recordCopy.history}</p>
        <ol className="m-0 list-none p-0">
          {turns.slice(0, -1).map(({ question, result: reply }) => <li key={reply.messageId} className="border-t border-line py-3 break-words">
            <p className="m-0 font-semibold">“{question.q}”</p>
            <p className="mt-2 whitespace-pre-line" lang={reply.answerLang}>{reply.answer}</p>
            {citation(reply)}
            <ListenButton key={reply.messageId} text={reply.answer} lang={reply.answerLang} t={t} quiet localOnly={playLocally(reply)} />
          </li>)}
        </ol>
      </details>}

      {latest && result && (
        <div ref={answerRef} tabIndex={-1} className="mb-6 rounded-2xl border-2 border-pen bg-white p-4 outline-none break-words">
          <p className="mt-0 mb-3 text-soft">“{latest.question.q}”</p>
          {tapped?.failed && !tapped.open && <div className="mb-4"><PatientError error={new ApiFailure('offline', '', 0)} t={t} onRetry={() => void answerCheck(tapped.messageId, tapped.sign)} /></div>}
          {result.safetyCheck && <SafetyCheck lang={lang} onAnswer={(sign) => void answerCheck(result.messageId, sign)} />}
          <p className="mt-0 mb-3 text-[1.2rem] font-semibold whitespace-pre-line" lang={result.answerLang}>{result.answer}</p>
          {citation(result)}
          {result.handoff && result.answerSource.type === 'ai_general' && (
            <p className="mb-4 rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink">{t('askFromAi')}</p>
          )}
          {result.handoff ? (
            <p className="mb-4 rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink">{t(result.clinicClosed ? 'askHandoffClosed' : 'askHandoff')}</p>
          ) : result.answerSource.type === 'ai_general' ? (
            <p className="mb-4 rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink">{t('askFromAi')}</p>
          ) : !result.evidence && !result.knowledge && result.answerSource.type !== 'none' && (
            <p className="mb-4 flex items-center gap-2 text-leaf"><Icon name="check" />{t(result.answerSource.type === 'approved_plan' ? 'askFromPlan' : 'askFixed')}</p>
          )}
          <div className="grid gap-3">
            {action?.type === 'transition' && (
              <button className={`btn btn-xl ${action.to === 'needs_help' ? 'btn-help' : 'btn-done'}`} disabled={busy} onClick={startAction}>
                {t(action.to === 'needs_help' ? (action.helpReason === 'feel_fine' ? 'confirmTell' : 'askActionHelp') : 'askActionDone')}
              </button>
            )}
            {(result.handoff || action?.type === 'call_clinic') && home.clinic.phone.trim() && (
              <a className="btn btn-xl btn-pen" href={`tel:${home.clinic.phone}`}><Icon name="phone" />{t('callClinic')}</a>
            )}
            {previousTopic && !result.knowledge?.detail && <button className="btn btn-xl" disabled={busy} onClick={() => void ask(EDUCATION_QUESTIONS[previousTopic][lang], 'text')}>{EDUCATION_QUESTIONS[previousTopic][lang]}</button>}
            {sourceHint && <p role="status">{MORE_IN_SOURCE[lang]}</p>}
            <ListenButton key={result.messageId} text={result.answer} lang={result.answerLang} t={t} quiet localOnly={playLocally(result)} />
            <button className="btn btn-xl btn-plain" type="button" disabled={busy} onClick={newChat}>{healthCopy.newChat}</button>
          </div>
        </div>
      )}

      {heard !== null ? (
        <section className="rounded-2xl border-2 border-pen bg-wash p-4" aria-live="polite">
          <h2 className="mt-0 mb-2 text-[1.1rem]">{t('askHeard')}</h2>
          <p className="mt-0 mb-4 text-[1.35rem] font-bold">“{heard}”</p>
          <div className="grid gap-3">
            <button className="btn btn-xl btn-pen" onClick={() => void ask(heard, 'voice')}><Icon name="check" />{t('askHeardRight')}</button>
            <button className="btn btn-xl" onClick={() => { setText(heard.slice(0, 1000)); setHeard(null); requestAnimationFrame(() => composerRef.current?.focus()); }}>{healthCopy.edit}</button>
            <button className="btn btn-xl" onClick={() => { setHeard(null); if (voiceOk && !revokePending) mic.start(); }}><Icon name="mic" />{t('askHeardWrong')}</button>
            <button className="btn btn-xl btn-plain" onClick={() => setHeard(null)}>{t('cancel')}</button>
          </div>
        </section>
      ) : (
        <>
          {mic.supported && (
            <button
              className={`btn btn-xl min-h-[104px] w-full text-[1.3rem] ${mic.state === 'listening' ? 'btn-help listening' : 'btn-pen'}`}
              disabled={busy || voiceBusy || revokePending}
              onClick={() => (mic.state === 'listening' ? mic.stop() : voiceOk ? mic.start() : setVoiceNotice(true))}
            >
              <Icon name={mic.state === 'listening' ? 'stop' : 'mic'} />
              <span aria-live="polite">{t(mic.state === 'listening' ? 'askListening' : 'askTapMic')}</span>
            </button>
          )}
          {micMessage && <p role="status" className="mt-3 rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink">{t(micMessage)}</p>}

          <form onSubmit={submit} className="mt-6">
            <label className="block font-bold" htmlFor="ask-text">{t('askType')}</label>
            <textarea ref={composerRef} id="ask-text" className="field mt-2 rounded-xl border-2 text-[1.1rem]" rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
            <button className="btn btn-xl mt-3 w-full" disabled={busy || !text.trim()}>{t('askSend')}</button>
          </form>

          <h2 className="mt-8 mb-3 text-[1.1rem]">{t('askReady')}</h2>
          <div className="grid gap-3">
            {READY.map((k) => <button key={k} className="btn btn-xl justify-start text-left" disabled={busy} onClick={() => void ask(t(k), 'text')}>{t(k)}</button>)}
            {(home.role === 'patient' || home.viewer?.scheduleAccess) &&
              <button className="btn btn-xl justify-start text-left" disabled={busy} onClick={() => void ask(recordCopy.next, 'text')}>{recordCopy.next}</button>
            }
            {!moreQuestions && <button className="btn btn-xl btn-plain" aria-expanded={false} onClick={() => setMoreQuestions(true)}>{MORE_QUESTIONS[lang]}<Icon name="next" /></button>}
            {moreQuestions && <>
              {READY_LATER.map((k) => <button key={k} className="btn btn-xl justify-start text-left" disabled={busy} onClick={() => void ask(t(k), 'text')}>{t(k)}</button>)}
              {home.role === 'patient' && <button className="btn btn-xl justify-start text-left" disabled={busy} onClick={() => void ask(recordCopy.report, 'text')}>{recordCopy.report}</button>}
              {CLINIC_PROMPTS[lang].map((q) => <button key={q} className="btn btn-xl justify-start text-left" disabled={busy} onClick={() => void ask(q, 'text')}>{q}</button>)}
            </>}
          </div>
          {moreQuestions && <>
          <h2 className="mt-8 mb-3 text-[1.1rem]">{healthCopy.title}</h2>
          <div className="grid gap-3">{healthCopy.questions.map((q) => <button key={q} className="btn btn-xl justify-start text-left" disabled={busy} onClick={() => void ask(q, 'text')}>{q}</button>)}</div>
          </>}
        </>
      )}

      {voiceNotice && (
        <PatientSheet title={t('voiceNoticeTitle')} lang={lang} backLabel={t('voiceNoticeNo')} onClose={() => setVoiceNotice(false)}>
          <p className="mt-0">{t('voiceNoticeBody')}</p>
          <div className="grid gap-3">
            <button className="btn btn-xl btn-pen" disabled={voiceBusy} onClick={() => void allowVoice()}>{t('voiceNoticeYes')}</button>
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
      {tapped?.open && !urgent && (tapped.sign === 'self_harm'
        ? <CarePanel answer={careWords(lang)} answerLang={lang} t={t} onClose={closeTapped} />
        : <UrgentPanel t={t} told={false} onClose={closeTapped} />)}
      {urgent && (isSelfHarm(urgent)
        ? <CarePanel answer={urgent.answer} answerLang={urgent.answerLang} t={t} closed={urgent.clinicClosed === true} onClose={closeUrgent} />
        : <UrgentPanel t={t} closed={urgent.clinicClosed === true} onClose={closeUrgent} />)}
    </>
  );
}
