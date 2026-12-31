import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SPEECH_LANG, type UiLang } from '../../../shared/i18n.ts';

/* ---------- Reading aloud ---------- */

function pickVoice(lang: UiLang, localOnly: boolean): SpeechSynthesisVoice | undefined {
  const want = SPEECH_LANG[lang].toLowerCase();
  const voices = window.speechSynthesis?.getVoices() ?? [];
  const norm = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-');
  return (
    voices.find((v) => norm(v) === want && v.localService) ??
    voices.find((v) => norm(v).split('-')[0] === lang && v.localService) ??
    (localOnly ? undefined : voices.find((v) => norm(v) === want) ?? voices.find((v) => norm(v).split('-')[0] === lang))
  );
}

/** Voices load late in Chrome, so wait a little before deciding there is none. */
function waitForVoice(lang: UiLang, localOnly: boolean, ms = 1500): Promise<SpeechSynthesisVoice | undefined> {
  const now = pickVoice(lang, localOnly);
  if (now || !window.speechSynthesis) return Promise.resolve(now);
  return new Promise((resolve) => {
    const finish = () => {
      window.speechSynthesis.removeEventListener('voiceschanged', check);
      clearTimeout(timer);
      resolve(pickVoice(lang, localOnly));
    };
    const check = () => pickVoice(lang, localOnly) && finish();
    const timer = setTimeout(finish, ms);
    window.speechSynthesis.addEventListener('voiceschanged', check);
  });
}

export function useSpeaker(lang: UiLang, localOnly = false) {
  const [state, setState] = useState<'idle' | 'speaking' | 'no-voice'>('idle');
  const run = useRef(0);

  const stop = useCallback(() => {
    run.current++;
    window.speechSynthesis?.cancel();
    setState('idle');
  }, []);

  const speak = useCallback(
    async (text: string) => {
      const mine = ++run.current;
      const voice = await waitForVoice(lang, localOnly);
      if (mine !== run.current) return;
      if (!voice) return setState('no-voice');
      window.speechSynthesis.cancel();
      // Sentence by sentence: Chrome stops long utterances after about 15 seconds.
      const pieces = text.split(/(?<=[.!?।])\s+/).filter((s) => s.trim());
      setState('speaking');
      pieces.forEach((piece, i) => {
        const u = new SpeechSynthesisUtterance(piece);
        u.voice = voice;
        u.lang = voice.lang;
        u.rate = 0.85;
        u.onerror = (e) => {
          if (mine !== run.current) return;
          // Another answer, or the microphone, took over. This button must not go on saying "Stop".
          setState(e.error === 'interrupted' || e.error === 'canceled' ? 'idle' : 'no-voice');
        };
        if (i === pieces.length - 1) u.onend = () => mine === run.current && setState('idle');
        window.speechSynthesis.speak(u);
      });
    },
    [lang, localOnly],
  );

  useEffect(() => {
    // Some browsers go on speaking after the page is gone.
    window.addEventListener('pagehide', stop);
    return () => { window.removeEventListener('pagehide', stop); stop(); };
  }, [stop, lang, localOnly]);
  return { state, speak, stop, dismiss: () => setState('idle') };
}

/* ---------- Listening ---------- */

interface RecognitionResultEvent { results: ArrayLike<ArrayLike<{ transcript: string }>> }
interface Recognition {
  lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onspeechend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function useMic(lang: UiLang, onHeard: (text: string) => void, scope: string, enabled: boolean) {
  const supported = !!recognitionCtor();
  const [state, setState] = useState<'idle' | 'listening' | 'working' | 'failed' | 'blocked' | 'unavailable'>('idle');
  const ref = useRef<Recognition | null>(null);
  // A delayed consent reply must never start recording after the viewer left.
  const activeScope = useRef<string | null>(null);
  const heard = useRef(onHeard);
  heard.current = onHeard;

  const abort = useCallback(() => {
    const active = ref.current;
    ref.current = null;
    if (!active) return;
    active.onresult = null;
    active.onend = null;
    active.onerror = null;
    active.onspeechend = null;
    try { active.abort(); } catch { /* some browsers already ended recognition */ }
  }, []);

  const cancel = useCallback(() => { abort(); setState('idle'); }, [abort]);

  const start = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor || !enabled || activeScope.current !== scope || document.visibilityState !== 'visible') return;
    abort();
    const r = new Ctor();
    let got = false;
    let bad = false;
    r.lang = SPEECH_LANG[lang];
    r.interimResults = false;
    r.maxAlternatives = 1;
    r.continuous = false;
    r.onresult = (e) => {
      const text = e.results[0]?.[0]?.transcript?.trim();
      if (ref.current === r && text) { got = true; heard.current(text.slice(0, 1000)); }
    };
    r.onerror = (e) => {
      if (ref.current !== r) return;
      bad = true;
      setState(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'blocked'
        // No microphone, or no recognition for this language. Speaking again would not help.
        : e.error === 'audio-capture' || e.error === 'language-not-supported' ? 'unavailable' : 'failed');
    };
    // The person has stopped speaking and the browser is turning it into words.
    r.onspeechend = () => { if (ref.current === r && !bad) setState('working'); };
    r.onend = () => {
      if (ref.current !== r) return;
      ref.current = null;
      if (!bad) setState(got ? 'idle' : 'failed');
    };
    ref.current = r;
    window.speechSynthesis?.cancel(); // or it would hear itself
    try { r.start(); setState('listening'); } catch { abort(); setState('failed'); }
  }, [abort, enabled, lang, scope]);

  /** Finish early and keep what was said. `cancel` throws it away. */
  const stop = useCallback(() => {
    if (!ref.current) return;
    setState('working');
    try { ref.current.stop(); } catch { cancel(); }
  }, [cancel]);
  useLayoutEffect(() => {
    activeScope.current = enabled ? scope : null;
    setState('idle');
    const hidden = () => { if (document.visibilityState !== 'visible') cancel(); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', cancel);
    return () => {
      activeScope.current = null;
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', cancel);
      abort();
    };
  }, [abort, cancel, enabled, lang, scope]);
  return { supported, state, start, stop, cancel };
}
