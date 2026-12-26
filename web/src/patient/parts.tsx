import type { ReactNode } from 'react';
import { LANG_NAME, UI_LANGS, ui } from '../../../shared/i18n.ts';
import type { Lang, TextSize } from '../../../shared/types.ts';
import { month, parts } from '../lib/dates.ts';
import type { ApiFailure } from '../lib/http.ts';
import { useSpeaker } from '../lib/speech.ts';
import { PrototypeLabel, Sheet } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import type { T } from './usePatient.ts';

/** On every patient and family screen. A plain phone link: it works with no AI, no login and no internet. */
export function EmergencyBar({ lang }: { lang: Lang }) {
  return (
    <nav lang={lang} aria-label={ui(lang, 'urgentCall112Sub')} className="flex items-stretch border-b-2 border-alarm bg-white font-bold" style={{ fontSize: 'min(1rem, 21px)' }}>
      <a href="tel:112" className="flex min-h-14 flex-1 items-center justify-center gap-2 px-3 text-alarm no-underline"><Icon name="phone" />{ui(lang, 'emergencyBar')}</a>
      <a href="tel:108" className="flex min-h-14 items-center border-l-2 border-alarm px-4 whitespace-nowrap text-alarm no-underline">{ui(lang, 'emergency108')}</a>
    </nav>
  );
}

/** Label and emergency line for the top of a page. The emergency line stays on screen while scrolling. */
export function PatientTop({ lang }: { lang: Lang }) {
  return <><PrototypeLabel lang={lang} /><div className="sticky top-0 z-10"><EmergencyBar lang={lang} /></div></>;
}

/** A sheet whose way back is always in view, however long the content or large the text. */
export function PatientSheet({ title, lang, backLabel, onClose, disabled, wide, children }: { title: string; lang: Lang; backLabel: string; onClose: () => void; disabled?: boolean; wide?: boolean; children: ReactNode }) {
  return (
    <Sheet title={title} onClose={onClose} wide={wide ?? false} top={<EmergencyBar lang={lang} />} footer={<button className="btn btn-xl w-full" disabled={disabled} onClick={onClose}>{backLabel}</button>}>
      {children}
    </Sheet>
  );
}

export function LanguageFirst({ current, onPick }: { current: Lang; onPick: (l: Lang) => void }) {
  return (
    <>
      <PatientTop lang={current} />
      <main className="mx-auto max-w-[520px] px-4 py-8">
        <h1 className="mt-0 mb-6">
          {UI_LANGS.map((l) => (
            <span key={l} lang={l} className="block text-[1.35rem]">{ui(l, 'chooseLanguage')}</span>
          ))}
        </h1>
        <div className="grid gap-4">
          {UI_LANGS.map((l) => (
            <button key={l} lang={l} className="btn btn-xl min-h-[92px] justify-between text-left text-[1.7rem]" onClick={() => onPick(l)}>
              {LANG_NAME[l]}
              <Icon name="next" />
            </button>
          ))}
        </div>
      </main>
    </>
  );
}

const SIZES: Array<{ v: TextSize; label: string; key: 'textSizeNormal' | 'textSizeLarge' | 'textSizeLargest'; px: number }> = [
  { v: 'normal', label: 'A', key: 'textSizeNormal', px: 18 },
  { v: 'large', label: 'A+', key: 'textSizeLarge', px: 21 },
  { v: 'xlarge', label: 'A++', key: 'textSizeLargest', px: 24 },
];
export function SizeControl({ size, onChange, t }: { size: TextSize; onChange: (s: TextSize) => void; t: T }) {
  return (
    <div role="group" aria-label={t('textSize')} className="flex overflow-hidden rounded-xl border-2 border-pen bg-white">
      {SIZES.map((s) => (
        <button
          key={s.v}
          aria-pressed={size === s.v}
          aria-label={`${s.label} ${t(s.key)}`}
          onClick={() => onChange(s.v)}
          className={`min-h-14 min-w-14 border-0 px-2 font-bold focus:outline-none focus:ring-2 focus:ring-black focus:ring-inset ${size === s.v ? 'bg-pen text-white' : 'bg-white text-pen'}`}
          style={{ fontSize: s.px }}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}

export function ListenButton({ text, lang, t, quiet, localOnly }: { text: string; lang: Lang; t: T; quiet?: boolean; localOnly?: boolean }) {
  const { state, speak, stop, dismiss } = useSpeaker(lang, localOnly);
  return (
    <>
      <button className={`btn btn-xl ${quiet ? '' : 'btn-pen'} w-full`} onClick={() => (state === 'speaking' ? stop() : void speak(text))}>
        <Icon name={state === 'speaking' ? 'stop' : 'speaker'} />
        {t(state === 'speaking' ? 'stopListening' : 'listen')}
      </button>
      {state === 'no-voice' && (
        <PatientSheet title={t('largeText')} lang={lang} backLabel={t('close')} onClose={dismiss} wide>
          <p role="status" className="mt-0 rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink">{t('noVoice')}</p>
          <p className="my-5 text-[1.5rem] leading-relaxed whitespace-pre-line">{text.split(/(?<=[.!?।])\s+/).join('\n')}</p>
        </PatientSheet>
      )}
    </>
  );
}

/** The big calendar leaf: "Next", the date, then the task. */
export function PageLeaf({ strip, late, dueOn, lang, dueText, more, children }: { strip: string; late: boolean; dueOn: string | null; lang: Lang; dueText: string; more: boolean; children: ReactNode }) {
  return (
    <section className="page-leaf" data-tone={late ? 'late' : 'plain'} data-more={more} aria-labelledby="leaf-title">
      <div className="page-leaf-strip text-[1.25rem] font-bold">{strip}</div>
      <div className="px-4 pt-3 pb-5">
        {dueOn && (
          <p className="m-0 flex flex-wrap items-center gap-x-4 border-b-2 border-line pb-2">
            <span aria-hidden="true" className="text-[4.2rem] leading-none font-bold text-pen tabular-nums">{parts(dueOn).d}</span>
            <span aria-hidden="true" className="text-[1.6rem] font-bold">{month(dueOn, lang)}</span>
            <span className="w-full pt-1 font-semibold">{dueText}</span>
          </p>
        )}
        {children}
      </div>
    </section>
  );
}

export function PatientError({ error, t, onRetry }: { error: ApiFailure; t: T; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-xl border-2 border-marigold-ink bg-marigold-wash p-4">
      <p className="m-0 text-[1.15rem] font-bold">{t(error.offline ? 'offline' : 'errorTitle')}</p>
      <p className="mt-1 mb-0">{t(error.offline ? 'offlineSub' : 'errorSub')}</p>
      {onRetry && <button className="btn btn-xl mt-3 w-full" onClick={onRetry}>{t('retry')}</button>}
    </div>
  );
}

/** `told` is false until the clinic has really received it, so the screen never says so too early. */
export function UrgentPanel({ t, onClose, told = true, closed = false }: { t: T; onClose: () => void; told?: boolean; closed?: boolean }) {
  return (
    <dialog
      ref={(d) => { if (d && !d.open) d.showModal(); }}
      role="alertdialog"
      aria-labelledby="urgent-title"
      aria-describedby="urgent-body"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="on-dark m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto border-0 bg-alarm p-0 text-white"
    >
      <div className="mx-auto flex min-h-full max-w-[560px] flex-col gap-4 px-5 py-6">
        <h1 id="urgent-title" className="m-0 flex items-center gap-3 text-[1.6rem]"><Icon name="alert" size="1.5em" />{t('urgentTitle')}</h1>
        <p id="urgent-body" className="m-0 text-[1.15rem]">{t('urgentBody')}</p>
        <a href="tel:112" className="flex min-h-[128px] items-center gap-4 rounded-2xl bg-white px-5 py-3 text-alarm no-underline">
          <Icon name="phone" size="2.6em" />
          <span><span className="block text-[2rem] leading-tight font-bold">{t('urgentCall112')}</span><span className="block text-ink">{t('urgentCall112Sub')}</span></span>
        </a>
        <a href="tel:108" className="flex min-h-[76px] items-center gap-4 rounded-2xl border-2 border-white px-5 py-3 text-white no-underline">
          <Icon name="phone" size="1.5em" />
          <span><span className="block text-[1.2rem] leading-tight font-bold">{t('urgentCall108')}</span><span className="block">{t('urgentCall108Sub')}</span></span>
        </a>
        {told && <p className={`m-0 ${closed ? 'text-[1.15rem] font-bold' : ''}`}>{t(closed ? 'urgentClosed' : 'urgentTold')}</p>}
        <button className="btn btn-xl mt-auto border-white bg-transparent text-white" onClick={onClose}>{t('urgentClose')}</button>
      </div>
    </dialog>
  );
}

/** For someone who says they may harm themselves. Quiet on purpose: no red, no alarm sign. The words are fixed and come from the server. */
export function CarePanel({ answer, answerLang, t, onClose, closed = false }: { answer: string; answerLang: Lang; t: T; onClose: () => void; closed?: boolean }) {
  return (
    <dialog
      ref={(d) => { if (d && !d.open) d.showModal(); }}
      aria-labelledby="care-title"
      aria-describedby="care-body"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto border-0 bg-wash p-0 text-ink"
    >
      <div className="mx-auto flex min-h-full max-w-[560px] flex-col gap-4 px-5 py-6">
        <h1 id="care-title" className="m-0 text-[1.6rem]">{t('careTitle')}</h1>
        <p id="care-body" lang={answerLang} className="m-0 text-[1.15rem]">{answer}</p>
        {closed && <p className="m-0 font-semibold">{t('careClosed')}</p>}
        {([['14416', 'careCall14416', 'careCall14416Sub'], ['112', 'urgentCall112', 'careCall112Sub']] as const).map(([n, k, sub]) => (
          <a key={n} href={`tel:${n}`} className="flex min-h-[104px] items-center gap-4 rounded-2xl border-2 border-pen bg-white px-5 py-3 text-pen no-underline">
            <Icon name="phone" size="2em" />
            <span><span className="block text-[1.5rem] leading-tight font-bold">{t(k)}</span><span className="block text-ink">{t(sub)}</span></span>
          </a>
        ))}
        <button className="btn btn-xl mt-auto" onClick={onClose}>{t('urgentClose')}</button>
      </div>
    </dialog>
  );
}
