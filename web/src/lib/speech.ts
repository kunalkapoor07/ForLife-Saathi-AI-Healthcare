import { useCallback, useEffect, useRef, useState } from 'react';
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
          if (mine === run.current && e.error !== 'interrupted' && e.error !== 'canceled') setState('no-voice');
        };
        if (i === pieces.length - 1) u.onend = () => mine === run.current && setState('idle');
        window.speechSynthesis.speak(u);
      });
    },
    [lang, localOnly],
  );

  useEffect(() => stop, [stop, lang, localOnly]);
  return { state, speak, stop, dismiss: () => setState('idle') };
}

/* ---------- Listening ---------- */

interface RecognitionResultEvent { results: ArrayLike<ArrayLike<{ transcript: string }>> }
interface Recognition {
  lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function useMic(lang: UiLang, onHeard: (text: string) => void) {
  const supported = !!recognitionCtor();
  const [state, setState] = useState<'idle' | 'listening' | 'failed' | 'blocked'>('idle');
  const ref = useRef<Recognition | null>(null);
  const heard = useRef(onHeard);
  heard.current = onHeard;

  const abort = useCallback(() => {
    const active = ref.current;
    ref.current = null;
    if (!active) return;
    active.onresult = null;
    active.onend = null;
    active.onerror = null;
    active.abort();
  }, []);

  const start = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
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
      if (text) { got = true; heard.current(text.slice(0, 1000)); }
    };
    r.onerror = (e) => {
      bad = true;
      setState(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'blocked' : 'failed');
    };
    r.onend = () => { if (!bad) setState(got ? 'idle' : 'failed'); };
    ref.current = r;
    try { r.start(); setState('listening'); } catch { setState('failed'); }
  }, [abort, lang]);

  const stop = useCallback(() => ref.current?.stop(), []);
  useEffect(() => { setState('idle'); return abort; }, [abort, lang]);
  return { supported, state, start, stop };
}
