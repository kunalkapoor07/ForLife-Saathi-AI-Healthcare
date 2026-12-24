import { useCallback, useEffect, useRef, useState } from 'react';
import { SPEECH_LANG, type UiLang } from '../../../shared/i18n.ts';

/* ---------- Reading aloud ---------- */

function pickVoice(lang: UiLang): SpeechSynthesisVoice | undefined {
  const want = SPEECH_LANG[lang].toLowerCase();
  const voices = window.speechSynthesis?.getVoices() ?? [];
  const norm = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-');
  return (
    voices.find((v) => norm(v) === want && v.localService) ??
    voices.find((v) => norm(v) === want) ??
    voices.find((v) => norm(v).split('-')[0] === lang)
  );
}

/** Voices load late in Chrome, so wait a little before deciding there is none. */
function waitForVoice(lang: UiLang, ms = 1500): Promise<SpeechSynthesisVoice | undefined> {
  const now = pickVoice(lang);
  if (now || !window.speechSynthesis) return Promise.resolve(now);
  return new Promise((resolve) => {
    const finish = () => {
      window.speechSynthesis.removeEventListener('voiceschanged', check);
      clearTimeout(timer);
      resolve(pickVoice(lang));
    };
    const check = () => pickVoice(lang) && finish();
    const timer = setTimeout(finish, ms);
    window.speechSynthesis.addEventListener('voiceschanged', check);
  });
}

export function useSpeaker(lang: UiLang) {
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
      const voice = await waitForVoice(lang);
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
    [lang],
  );

  useEffect(() => stop, [stop, lang]);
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

  const start = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    ref.current?.abort();
    const r = new Ctor();
    let got = false;
    let bad = false;
    r.lang = SPEECH_LANG[lang];
    r.interimResults = false;
    r.maxAlternatives = 1;
    r.continuous = false;
    r.onresult = (e) => {
      const text = e.results[0]?.[0]?.transcript?.trim();
      if (text) { got = true; heard.current(text); }
    };
    r.onerror = (e) => {
      bad = true;
      setState(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'blocked' : 'failed');
    };
    r.onend = () => { if (!bad) setState(got ? 'idle' : 'failed'); };
    ref.current = r;
    try { r.start(); setState('listening'); } catch { setState('failed'); }
  }, [lang]);

  const stop = useCallback(() => ref.current?.stop(), []);
  useEffect(() => () => { const r = ref.current; if (r) { r.onend = null; r.onerror = null; r.abort(); } }, []);
  return { supported, state, start, stop };
}
