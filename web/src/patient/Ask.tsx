import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import type { UiKey } from '../../../shared/i18n.ts';
import { EDUCATION_QUESTIONS, isEducationFollowup } from '../../../server/ai/knowledge.ts';
import { LANG_NAME } from '../../../shared/i18n.ts';
import type { AskEvidence, AskKnowledgeTopic, AskResult, Lang, PatientTask, SafetyAnswer, TemplateKey } from '../../../shared/types.ts';
import { ApiFailure } from '../lib/http.ts';
import { useMic } from '../lib/speech.ts';
import { keepUnsent, unsent } from '../lib/unsent.ts';
import { toFailure } from '../lib/useLoad.ts';
import { Icon } from '../ui/icons.tsx';
import { CarePanel, ListenButton, PatientError, PatientSheet, UrgentPanel } from './parts.tsx';
import { SafetyCheck, careWords } from './SafetyCheck.tsx';
import { TaskFlow, type Flow, type Notice } from './TaskActions.tsx';
import type { PatientCtx } from './usePatient.ts';
import './ask.css';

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

const MORE_QUESTIONS = { en: 'More questions', hi: 'और सवाल', kn: 'ಇನ್ನಷ್ಟು ಪ್ರಶ್ನೆಗಳು' };
const CLINIC_PROMPT = {
  en: 'When is the clinic open?',
  hi: 'क्लिनिक कब खुलता है?',
  kn: 'ಕ್ಲಿನಿಕ್ ಯಾವಾಗ ತೆರೆಯುತ್ತದೆ?',
};
/** A reviewed question about the test that is on the plan. HbA1c is in the common questions already, so its place there moves up. */
const TASK_TOPIC: Partial<Record<TemplateKey, AskKnowledgeTopic>> = {
  hba1c_test: 'hba1c', bp_check: 'blood_pressure', flu_vaccine: 'vaccination', pneumococcal_vaccine: 'vaccination', shingles_vaccine: 'vaccination',
  lipid_test: 'cholesterol', kidney_test: 'kidney_test', cbc_test: 'cbc', thyroid_test: 'thyroid_test', urine_acr_test: 'urine_acr',
  ecg_test: 'ecg', bone_density_test: 'bone_density', fasting_sugar_test: 'blood_sugar', eye_check: 'eye_check', foot_check: 'foot_check',
};
const IN_ENGLISH = { hi: 'अंग्रेज़ी में', kn: 'ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ' };
const MORE_IN_SOURCE = {
  en: 'Open the source for more on this topic, or ask a different question.',
  hi: 'इस विषय पर और जानने के लिए स्रोत खोलें या कोई दूसरा सवाल पूछें।',
  kn: 'ಈ ವಿಷಯದ ಬಗ್ಗೆ ಇನ್ನಷ್ಟು ತಿಳಿಯಲು ಮೂಲವನ್ನು ತೆರೆಯಿರಿ ಅಥವಾ ಬೇರೆ ಪ್ರಶ್ನೆ ಕೇಳಿ.',
};
type Question = { q: string; via: 'voice' | 'text'; taskId?: string; previousTopic?: AskKnowledgeTopic; previousMessageId?: string; previousQuestion?: string };
/** `lang` is the language of the whole screen when it was asked. */
type Turn = { question: Question; result: AskResult; lang: Lang };
/** `gone`: nobody is left to read the answer. `stopped`: the person no longer waits, but an emergency still has to reach them. */
type Waiting = { gone: boolean; stopped: boolean };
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
  const request = useRef<Waiting | null>(null);
  const inFlight = useRef(new Set<Waiting>());
  const [stopped, setStopped] = useState(false);
  const reviewRef = useRef<HTMLElement>(null);
  const listenRef = useRef<HTMLDivElement>(null);
  const micRef = useRef<HTMLButtonElement>(null);
  const panelOpen = useRef(false);
  const healthCopy = HEALTH_PROMPTS[lang];
  const recordCopy = RECORD_PROMPTS[lang];
  // Answers from before a change of language stay in the history. The page itself is in one language only.
  const latest = turns.at(-1)?.lang === lang ? turns.at(-1) : undefined;
  const earlier = latest ? turns.slice(0, -1) : turns;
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
    setStopped(false);
    setText(draftOf(scope));
    setHeard(null);
    setUrgent(null);
    setTapped(null);
    const waiting = inFlight.current;
    return () => { for (const one of waiting) one.gone = true; waiting.clear(); request.current = null; };
  }, [scope, lang]);

  useEffect(() => rememberDraft(scope, text), [scope, text]);
  // An answer taller than the screen must show its beginning. Focus alone would show its end.
  useEffect(() => {
    if (!result || result.urgent) return;
    answerRef.current?.focus({ preventScroll: true });
    answerRef.current?.scrollIntoView({ block: 'start' });
  }, [result]);
  // The button that was pressed gives way to another panel, so the keyboard and the screen reader go along.
  const micOn = mic.state === 'listening' || mic.state === 'working';
  const wasOn = useRef(false);
  useEffect(() => {
    if (heard !== null) reviewRef.current?.focus();
    else if (micOn) { if (!wasOn.current) listenRef.current?.focus(); }
    else if (wasOn.current && document.activeElement === document.body) micRef.current?.focus();
    wasOn.current = micOn;
  }, [micOn, heard]);

  async function send(question: Question) {
    if (request.current) return;
    mic.cancel();
    setSourceHint(false);
    setStopped(false);
    const current: Waiting = { gone: false, stopped: false };
    request.current = current;
    inFlight.current.add(current);
    const { q, via, ...context } = question;
    setAsked(question);
    setHeard(null);
    setBusy(true);
    setError(null);
    try {
      const r = await api.ask(q, lang, via, context);
      if (current.gone || (current.stopped && !r.urgent)) return;
      if (r.urgent) setUrgent(r);
      const history = chat?.scope === scope ? chat.turns : [];
      const next = [...history.slice(-5), { question, result: r, lang }];
      rememberChat(scope, next);
      setTurns(next);
      setText((draft) => draft.trim() === q ? '' : draft);
    } catch (e) {
      if (current.gone || current.stopped) return;
      setText((draft) => draft.trim() ? draft : q);
      const failure = toFailure(e);
      // The clinic turned questions off while this page was open. Loading again shows what is still possible.
      if (failure.code === 'feature_off') await reload();
      else setError(failure);
    } finally {
      inFlight.current.delete(current);
      if (request.current === current) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  /** Stop waiting. The question goes back into the box. It may have been sent already, and the page says so. */
  function stopWaiting() {
    if (!request.current || !asked) return;
    request.current.stopped = true;
    request.current = null;
    setBusy(false);
    setStopped(true);
    setText((draft) => draft.trim() ? draft : asked.q);
    requestAnimationFrame(() => composerRef.current?.focus());
  }

  /** `about` is the task a suggested question belongs to. It must not be read as a follow-up to an answer about another task. */
  function ask(q: string, via: 'voice' | 'text', about?: PatientTask) {
    if (!request.current && previousTopic && result?.knowledge?.detail && isEducationFollowup(q)) {
      setSourceHint(true);
      setHeard(null);
      if (via === 'text') setText('');
      return;
    }
    const taskId = focusTask?.id;
    const previousMessageId = !about && result?.answerSource.type === 'approved_plan' && !result.handoff ? result.messageId : undefined;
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
    setStopped(false);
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
          return <li key={source.url}><strong>{healthCopy.source}{' '}</strong><a className="inline-block min-h-11 py-2 underline text-pen" href={source.url} hrefLang="en" target="_blank" rel="noreferrer" lang="en">{source.name}</a>{lang !== 'en' && ` (${IN_ENGLISH[lang]})`}</li>;
        }
        const label = <><span>{source.kind === 'care' ? t('askFromPlan') : recordCopy[source.kind]}</span>{source.label ? ` · ${source.label}` : ''}{source.date ? <> · <time dateTime={source.date}>{new Intl.DateTimeFormat(`${lang}-IN`, { dateStyle: 'long', timeZone: 'Asia/Kolkata' }).format(new Date(source.date))}</time></> : ''}</>;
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

  const micMessage = !mic.supported || mic.state === 'unavailable' ? 'askNoMic' : mic.state === 'failed' ? 'askMicFailed' : mic.state === 'blocked' ? 'askMicBlocked' : null;

  const voiceControls = <>
    {(voiceOk || revokePending) && <button type="button" className={`btn btn-xl w-full ${revokePending ? '' : 'btn-plain patient-small-action'}`} disabled={voiceBusy} onClick={() => void revokeVoice()}>{t(revokePending ? 'voiceRetryRevoke' : 'voiceRevoke')}</button>}
    {voiceMessage && <p role="status" className="m-0 rounded-lg bg-wash p-3 text-ink">{t(voiceMessage)}</p>}
  </>;

  /** Where the words come from, before the words themselves: the person's own record, general reading, or AI. */
  const origin = (reply: AskResult) => {
    if (reply.answerSource.type === 'ai_general') return <p className="ask-origin" data-from="ai"><Icon name="alert" />{t('askFromAi')}</p>;
    const own = reply.evidence?.some((x) => x.kind !== 'health_reference') || (!reply.evidence?.length && reply.answerSource.type === 'approved_plan');
    const general = reply.evidence?.some((x) => x.kind === 'health_reference') || !!reply.knowledge;
    return <>
      {own && <p className="ask-origin" data-from="own"><Icon name="check" />{t('askOwn')}</p>}
      {general && <p className="ask-origin" data-from="general"><Icon name="file" />{t('askGeneral')}</p>}
    </>;
  };

  const suggestion = (q: string, about?: PatientTask) => <button key={q} className="patient-row" disabled={busy} onClick={() => void ask(q, 'text', about)}><span>{q}</span></button>;
  // Only questions that the reviewed rules answer without the clinic, and only about what this person has.
  const topic = focusTask && TASK_TOPIC[focusTask.templateKey];
  const topicQuestion = topic === 'hba1c' ? healthCopy.questions[3] : topic && EDUCATION_QUESTIONS[topic][lang];
  const canSeeSchedule = home.role === 'patient' || home.viewer?.scheduleAccess;
  const suggestions = <div className="ask-ready">
    <h2 className="patient-section">{t('askReady')}</h2>
    {focusTask && <section aria-labelledby="ask-about" className="patient-list mb-4">
      <h3 id="ask-about" className="ask-about">{t('askAbout', { task: focusTask.title })}</h3>
      {suggestion(t('q_when'), focusTask)}
      {focusTask.prepare.length > 0 && suggestion(t('q_prepare'), focusTask)}
      {topicQuestion && suggestion(topicQuestion, focusTask)}
      {/* In Hindi the rules read this one as "I feel fine, do I need it?" and pass it to the clinic. */}
      {moreQuestions && <>{lang !== 'hi' && suggestion(t('q_why'), focusTask)}{suggestion(t('q_transport'), focusTask)}</>}
    </section>}
    <div className="patient-list">
      {suggestion(t('q_task_list'))}
      {canSeeSchedule && suggestion(recordCopy.next)}
      {moreQuestions && <>
        {home.role === 'patient' && (home.reports.length > 0 ? suggestion(recordCopy.report) : suggestion(t('q_report')))}
        {suggestion(CLINIC_PROMPT[lang])}
      </>}
    </div>
    {!moreQuestions && <button className="btn btn-xl btn-plain mt-2 w-full" aria-expanded={false} onClick={() => setMoreQuestions(true)}>{MORE_QUESTIONS[lang]}<Icon name="next" /></button>}
    {moreQuestions && <>
      <h2 className="patient-section">{healthCopy.title}</h2>
      <div className="patient-list">{healthCopy.questions.filter((q) => q !== topicQuestion).map((q) => suggestion(q))}</div>
    </>}
  </div>;

  return (
    <div className="ask">
      <header className="ask-head">
        <h1 className="patient-title">{t('askTitle')} <span className="patient-trial align-middle">{t('trial')}</span></h1>
        <p className="mt-0 mb-3">{t('askSub')}</p>
        <p className="m-0 rounded-lg bg-marigold-wash px-4 py-3 text-marigold-ink">{t('trialNote')}</p>
      </header>

      <div className="ask-talk">
      {earlier.length > 0 && <details className="patient-fold">
        <summary>{healthCopy.history}</summary>
        <div className="patient-fold-body">
        <p className="mt-0 text-soft">{recordCopy.history}</p>
        <ol className="m-0 list-none p-0">
          {earlier.map(({ question, result: reply, lang: spoken }) => <li key={reply.messageId} className="border-t border-hair py-4 break-words">
            {spoken !== lang && <p className="m-0 text-[0.9rem] text-soft" lang={spoken}>{LANG_NAME[spoken]}</p>}
            <p className="m-0 font-semibold" lang={spoken}>“{question.q}”</p>
            <p className="mt-2 whitespace-pre-line" lang={reply.answerLang}>{reply.answer}</p>
            {origin(reply)}
            {citation(reply)}
            <ListenButton key={reply.messageId} text={reply.answer} lang={reply.answerLang} t={t} quiet localOnly={playLocally(reply)} />
          </li>)}
        </ol>
        </div>
      </details>}

      {latest && result && (
        <div ref={answerRef} tabIndex={-1} className="ask-turn">
          <p className="ask-question">“{latest.question.q}”</p>
          <div className="patient-card">
          {tapped?.failed && !tapped.open && <div className="mb-4"><PatientError error={new ApiFailure('offline', '', 0)} t={t} onRetry={() => void answerCheck(tapped.messageId, tapped.sign)} /></div>}
          {result.safetyCheck && <SafetyCheck lang={lang} onAnswer={(sign) => void answerCheck(result.messageId, sign)} />}
          {origin(result)}
          <p className="mt-0 mb-3 text-[1.15rem] whitespace-pre-line" lang={result.answerLang}>{result.answer}</p>
          {citation(result)}
          {result.handoff ? (
            <p className="mb-4 rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink">{t(result.clinicClosed ? 'askHandoffClosed' : 'askHandoff')}</p>
          ) : !result.evidence && !result.knowledge && (result.answerSource.type === 'approved_plan' || result.answerSource.type === 'fixed_template') && (
            <p className="mb-4 flex items-center gap-2 text-leaf"><Icon name="check" />{t(result.answerSource.type === 'approved_plan' ? 'askFromPlan' : 'askFixed')}</p>
          )}
          <div className="ask-actions">
            {action?.type === 'transition' && (
              <button className={`btn btn-xl ask-wide ${action.to === 'needs_help' ? 'btn-help' : 'btn-done'}`} disabled={busy} onClick={startAction}>
                {t(action.to === 'needs_help' ? (action.helpReason === 'feel_fine' ? 'confirmTell' : 'askActionHelp') : 'askActionDone')}
              </button>
            )}
            {(result.handoff || action?.type === 'call_clinic') && home.clinic.phone.trim() && (
              <a className="btn btn-xl btn-pen ask-wide" href={`tel:${home.clinic.phone}`}><Icon name="phone" />{t('callClinic')}</a>
            )}
            {previousTopic && !result.knowledge?.detail && EDUCATION_QUESTIONS[previousTopic][lang] !== topicQuestion && <button className="btn btn-xl ask-wide" disabled={busy} onClick={() => void ask(EDUCATION_QUESTIONS[previousTopic][lang], 'text')}>{EDUCATION_QUESTIONS[previousTopic][lang]}</button>}
            {sourceHint && <p role="status" className="ask-wide m-0">{MORE_IN_SOURCE[lang]}</p>}
            <ListenButton key={result.messageId} text={result.answer} lang={result.answerLang} t={t} quiet localOnly={playLocally(result)} />
            <button className="btn btn-xl btn-plain" type="button" disabled={busy} onClick={newChat}>{healthCopy.newChat}</button>
          </div>
          </div>
        </div>
      )}

      {busy && asked && <div className="ask-turn">
        <p className="ask-question">“{asked.q}”</p>
      </div>}
      <div className={busy || stopped ? 'ask-status' : 'sr-only'}>
        {/* Always here, so that a screen reader hears each change. */}
        <p role="status" className="m-0">{busy ? `${t('askThinking')}…` : stopped ? t('askStopped') : ''}</p>
        {busy && <button type="button" className="btn btn-xl" onClick={stopWaiting}><Icon name="stop" />{t('askStopMic')}</button>}
      </div>
      {error && <PatientError typed error={error} t={t} {...(asked ? { onRetry: () => void send(asked) } : {})} />}

      {heard !== null ? (
        <section ref={reviewRef} tabIndex={-1} aria-labelledby="ask-heard" className="patient-card ask-composer">
          <h2 id="ask-heard" className="m-0 text-[1.1rem]">{t('askHeard')}</h2>
          <p className="m-0 text-[1.35rem] font-bold break-words">“{heard}”</p>
          <div className="ask-actions">
            <button className="btn btn-xl btn-pen" onClick={() => void ask(heard, 'voice')}><Icon name="check" />{t('askHeardRight')}</button>
            <button className="btn btn-xl" onClick={() => { setText(heard.slice(0, 1000)); setHeard(null); requestAnimationFrame(() => composerRef.current?.focus()); }}>{healthCopy.edit}</button>
            <button className="btn btn-xl" onClick={() => { setHeard(null); if (voiceOk && !revokePending) mic.start(); }}><Icon name="mic" />{t('askHeardWrong')}</button>
            <button className="btn btn-xl btn-plain" onClick={() => { setHeard(null); requestAnimationFrame(() => micRef.current?.focus()); }}>{t('cancel')}</button>
          </div>
          {voiceControls}
        </section>
      ) : (
        <div className="patient-card ask-composer">
          <div className="ask-input">
            <form onSubmit={submit}>
              <label className="block font-bold" htmlFor="ask-text">{t(mic.supported ? 'askType' : 'askTypeOnly')}</label>
              <textarea ref={composerRef} id="ask-text" className="field" rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
              {!micOn && <button className={`btn btn-xl ${text.trim() ? 'btn-pen' : ''}`} disabled={busy || !text.trim()}>{t('askSend')}</button>}
            </form>
            {mic.supported && !micOn && (
              <button ref={micRef} type="button" className={`btn btn-xl ${text.trim() ? '' : 'btn-pen'}`} disabled={busy || voiceBusy || revokePending} onClick={() => (voiceOk ? mic.start() : setVoiceNotice(true))}>
                <Icon name="mic" />{t('askTapMic')}
              </button>
            )}
            {micOn && <div ref={listenRef} tabIndex={-1} className="ask-listening" data-state={mic.state}>
              <p role="status" className="m-0 flex items-center gap-3 text-[1.15rem] font-bold"><span className={`ask-mic ${mic.state === 'listening' ? 'listening' : ''}`}><Icon name="mic" size="1.5em" /></span>{t(mic.state === 'listening' ? 'askListening' : 'askWorking')}</p>
              <div className="ask-actions">
                {mic.state === 'listening' && <button type="button" className="btn btn-xl btn-pen" onClick={mic.stop}><Icon name="stop" />{t('askStopMic')}</button>}
                <button type="button" className="btn btn-xl" onClick={mic.cancel}><Icon name="close" />{t('cancel')}</button>
              </div>
            </div>}
          </div>
          {micMessage && <p role="status" className="m-0 rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink">{t(micMessage)}{mic.state === 'blocked' && <> {t('askMicAllow')}</>}</p>}
          {voiceControls}
        </div>
      )}
      </div>

      {suggestions}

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
    </div>
  );
}
