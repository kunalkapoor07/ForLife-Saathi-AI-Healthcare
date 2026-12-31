import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { LANG_NAME, UI_LANGS, ui } from '../../../shared/i18n.ts';
import type { Lang, PatientTask, TextSize } from '../../../shared/types.ts';
import { longDate, month, parts, weekday } from '../lib/dates.ts';
import type { ApiFailure } from '../lib/http.ts';
import { useSpeaker } from '../lib/speech.ts';
import { PrototypeLabel, Sheet } from '../ui/common.tsx';
import { Icon } from '../ui/icons.tsx';
import { Loading } from '../ui/skeletons.tsx';
import type { T } from './usePatient.ts';

/** On every patient and family screen. A plain phone link: it works with no AI, no login and no internet. */
export function EmergencyBar({ lang }: { lang: Lang }) {
  return (
    <nav lang={lang} aria-label={ui(lang, 'urgentCall112Sub')} className="patient-emergency">
      <a href="tel:112" className="patient-emergency-main"><Icon name="phone" size="1.1em" />{ui(lang, 'emergencyBar')}</a>
      <a href="tel:108" className="patient-emergency-other">{ui(lang, 'emergency108')}</a>
    </nav>
  );
}

const online = {
  watch: (changed: () => void) => {
    window.addEventListener('online', changed);
    window.addEventListener('offline', changed);
    return () => { window.removeEventListener('online', changed); window.removeEventListener('offline', changed); };
  },
  now: () => navigator.onLine,
};
const useOnline = () => useSyncExternalStore(online.watch, online.now);

/** Room for two columns. The order on the page changes with it, so that the keyboard follows what the eye sees. */
const twoColumns = window.matchMedia('(min-width: 1024px)');
const watchColumns = (changed: () => void) => { twoColumns.addEventListener('change', changed); return () => twoColumns.removeEventListener('change', changed); };
/** So little room that a visit above the task would push its answers off the first screen. */
const cramped = window.matchMedia('(max-height: 499px), (max-width: 340px)');
const watchCramped = (changed: () => void) => { cramped.addEventListener('change', changed); return () => cramped.removeEventListener('change', changed); };
export const useCramped = () => useSyncExternalStore(watchCramped, () => cramped.matches);
export const useTwoColumns = () => useSyncExternalStore(watchColumns, () => twoColumns.matches);

/** The page in grey while it loads, in the same columns as the page that follows. */
export function PageSkeleton({ label }: { label: string }) {
  return (
    <main className="patient-main mx-auto w-full flex-1 px-4 pt-3 pb-10">
      <h1 className="sr-only">ForLife Saathi</h1>
      <div aria-hidden="true" className="patient-head"><span className="bone h-14 w-full" /><span className="bone patient-skeleton-name" /></div>
      <ColumnsSkeleton label={label} />
    </main>
  );
}
export function ColumnsSkeleton({ label }: { label: string }) {
  return <div className="patient-cols"><Loading label={label} shape="task" /><div aria-hidden="true" className="patient-skeleton-side"><span className="bone h-28 w-full" /><span className="bone h-[28rem] w-full" /></div></div>;
}

/** Label and emergency line for the top of a page. The emergency line stays on screen while scrolling, and so does "no internet". */
export function PatientTop({ lang }: { lang: Lang }) {
  const connected = useOnline();
  return <><PrototypeLabel lang={lang} fontSize="clamp(13px, 0.65rem, 14px)" /><div className="sticky top-0 z-10">
    <EmergencyBar lang={lang} />
    <div role="status" lang={lang}>{!connected && <p className="patient-offline"><Icon name="offline" size="1.3em" />{ui(lang, 'offline')}</p>}</div>
  </div></>;
}

/** An open sheet covers the "no internet" line at the top, and account pages have none. An error there says so itself. */
export const NoTopLine = createContext(false);

/** A sheet whose way back is always in view, however long the content or large the text. */
export function PatientSheet({ title, lang, backLabel, onClose, disabled, wide, answersAtOnce, children }: { title: string; lang: Lang; backLabel: string; onClose: () => void; disabled?: boolean; wide?: boolean; answersAtOnce?: boolean; children: ReactNode }) {
  // The next question opens in the same sheet. The button that led to it is gone, so the reader starts at its title.
  const content = useRef<HTMLDivElement>(null);
  const shown = useRef(title);
  useEffect(() => {
    if (shown.current === title) return;
    shown.current = title;
    const heading = content.current?.closest('dialog')?.querySelector<HTMLElement>('h2');
    heading?.focus();
    heading?.scrollIntoView({ block: 'nearest' });
  }, [title]);
  return (
    <Sheet title={title} onClose={onClose} wide={wide ?? false} answersAtOnce={answersAtOnce ?? false} top={<EmergencyBar lang={lang} />} footer={<button className="btn btn-xl w-full" disabled={disabled} onClick={onClose}>{backLabel}</button>}>
      <NoTopLine value><div ref={content}>{children}</div></NoTopLine>
    </Sheet>
  );
}

export function LanguageFirst({ current, onPick }: { current: Lang; onPick: (l: Lang) => void }) {
  return (
    <>
      <PatientTop lang={current} />
      <main className="patient-plain-page mx-auto w-full max-w-[520px] px-4 py-6">
        <h1 className="mt-0 mb-5">
          {UI_LANGS.map((l) => (
            <span key={l} lang={l} className="block text-[1.35rem]">{ui(l, 'chooseLanguage')}</span>
          ))}
        </h1>
        <div className="grid gap-4">
          {UI_LANGS.map((l) => (
            <button key={l} lang={l} className="btn btn-xl min-h-[92px] justify-between px-5 text-left text-[1.7rem]" onClick={() => onPick(l)}>
              {LANG_NAME[l]}
              <Icon name="next" />
            </button>
          ))}
        </div>
      </main>
    </>
  );
}

/** When the plan could not be loaded in the new language, the one before it is still here. */
export function LanguageBack({ lang, label, onPick }: { lang: Lang; label: string; onPick: (l: Lang) => void }) {
  return <button className="btn btn-xl mt-3 w-full" onClick={() => onPick(lang)}><Icon name="globe" /><span className="sr-only">{label}: </span><span lang={lang}>{LANG_NAME[lang]}</span></button>;
}

const SIZES: Array<{ v: TextSize; label: string; key: 'textSizeNormal' | 'textSizeLarge' | 'textSizeLargest'; px: number }> = [
  { v: 'normal', label: 'A', key: 'textSizeNormal', px: 18 },
  { v: 'large', label: 'A+', key: 'textSizeLarge', px: 21 },
  { v: 'xlarge', label: 'A++', key: 'textSizeLargest', px: 24 },
];
export function SizeControl({ size, onChange, t }: { size: TextSize; onChange: (s: TextSize) => void; t: T }) {
  return (
    <div role="group" aria-label={t('textSize')} className="patient-sizes">
      {SIZES.map((s) => (
        <button key={s.v} aria-pressed={size === s.v} aria-label={`${s.label} ${t(s.key)}`} onClick={() => onChange(s.v)} style={{ fontSize: s.px }}>
          {s.label}
        </button>
      ))}
    </div>
  );
}

/** The top of every page. Home shows language and size. Inner pages put the way back first, and keep the sizes one tap away. */
export function PageControls({ lang, size, onSize, onLanguage, onBack, t }: {
  lang: Lang; size: TextSize; onSize: (s: TextSize) => void; onLanguage: () => void; onBack?: (() => void) | undefined; t: T;
}) {
  const [sizes, setSizes] = useState(false);
  return (
    <div className="patient-access-controls">
      {onBack && <button className="btn patient-control patient-back" onClick={onBack}><Icon name="back" size="1.3em" />{t('back')}</button>}
      <button className="btn patient-control patient-language" onClick={onLanguage}>
        <Icon name="globe" size="1.3em" /><span className="sr-only">{t('changeLanguage')}: </span>{LANG_NAME[lang]}
      </button>
      {onBack && <button className="btn patient-control" aria-expanded={sizes} onClick={() => setSizes(!sizes)}>
        <span className="sr-only">{t('textSize')}: </span>{SIZES.find((s) => s.v === size)!.label}
      </button>}
      {(!onBack || sizes) && <SizeControl size={size} onChange={onSize} t={t} />}
    </div>
  );
}

const LOCALE = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' };
/** "10:00 am", "सुबह 10:00", "ಬೆಳಗ್ಗೆ 10:00". The part of the day comes first where people say it first. */
export function clockTime(at: Date, lang: Lang) {
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALE[lang], { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata', ...options });
  if (lang === 'en') return format({}).format(at);
  const pieces = format({ dayPeriod: 'short' }).formatToParts(at);
  const piece = (type: string) => pieces.find((x) => x.type === type)?.value;
  const part = piece('dayPeriod');
  return part ? `${part} ${piece('hour')}:${piece('minute')}` : format({}).format(at);
}
export const slotTime = (slot: string, lang: Lang) => clockTime(new Date(`2024-01-01T${slot}:00+05:30`), lang);
export const visitDate = (day: string, slot: string, lang: Lang) => `${longDate(day, lang)}, ${slotTime(slot, lang)}`;

/** A small calendar leaf that grows with the text. Always beside the same date in words, so it is hidden from screen readers. */
export function DayLeaf({ day, lang, tone = 'plain' }: { day: string; lang: Lang; tone?: 'plain' | 'late' | 'past' }) {
  return (
    <span aria-hidden="true" className="patient-leaf" data-tone={tone}>
      <span className="patient-leaf-month">{month(day, lang)}</span>
      <span className="patient-leaf-day">{parts(day).d}</span>
    </span>
  );
}
/** The leaf shows the date, so on screen only the weekday and the time are left to say. */
export function VisitTime({ day, slot, lang }: { day: string; slot: string; lang: Lang }) {
  return <time dateTime={`${day}T${slot}`} className="block text-[1.1rem] font-bold">
    {weekday(day, lang)}<span className="sr-only">, {longDate(day, lang)} {parts(day).y}</span>, <span className="whitespace-nowrap">{slotTime(slot, lang)}</span>
  </time>;
}

const NOT_YET = { en: 'Not yet', hi: 'अभी नहीं', kn: 'ಇನ್ನೂ ಇಲ್ಲ' };
/**
 * Said by the patient, seen by the doctor, confirmed by the clinic: three different things.
 * A step nobody had to take is left out, so a finished task never shows a gap. "You understood" is for the patient alone.
 */
export function StepList({ task, lang, label, family = false }: { task: PatientTask; lang: Lang; label: string; family?: boolean }) {
  const said = task.steps.some((x) => x.key === 'done_reported' && x.done);
  const steps = task.steps.filter((x) => x.key === 'understood' ? x.done && !said && !family : x.key === 'arranged' ? x.done : true);
  return (
    <ol className="patient-steps" aria-label={label}>
      {steps.map((x) => (
        <li key={x.key} data-done={x.done || undefined}>
          <span aria-hidden="true" className="patient-step-mark">{x.done && <Icon name="check" size="0.8em" />}</span>
          <span>{x.label}{!x.done && <span className="patient-step-wait"><span className="sr-only">: </span>{NOT_YET[lang]}</span>}</span>
        </li>
      ))}
    </ol>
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

/** The next task: the date, what to do and until when. The same card on the first page and in the care plan. */
export function TaskCard({ label, title, id, late, dueOn, lang, dueText, leaf, children }: {
  label: string; title: ReactNode; id: string; late: boolean; dueOn: string | null; lang: Lang; dueText: string; leaf?: boolean; children: ReactNode;
}) {
  return (
    <section className={`patient-next-card ${leaf ? 'patient-plan-card' : ''}`} data-late={late || undefined} aria-labelledby={id}>
      <div className="patient-next-head">
        {dueOn && <DayLeaf day={dueOn} lang={lang} tone={late ? 'late' : 'plain'} />}
        <div>
          <p className="patient-next-label">{label}</p>
          <h2 id={id} className="patient-next-title">{title}</h2>
          {dueText && <p className="patient-next-due">{dueText}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

export function PatientError({ error, t, onRetry, typed }: { error: ApiFailure; t: T; onRetry?: () => void; typed?: boolean }) {
  // The line at the top of the page already says that there is no internet.
  const covered = useContext(NoTopLine);
  const offline = !useOnline();
  // Where a page could not be read, nothing was typed, so only a form says that the words are still there.
  const reading = error.offline && !!onRetry && !typed;
  const saidAbove = offline && !covered && error.offline && !reading;
  return (
    <div role="alert" className="patient-alert">
      {!saidAbove && <p className="m-0 text-[1.1rem] font-bold">{t(error.offline ? 'offline' : 'errorTitle')}</p>}
      {!reading && <p className="m-0">{t(error.offline ? 'offlineSub' : 'errorSub')}</p>}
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
      className="full-screen on-dark m-0 max-h-none max-w-none overflow-y-auto border-0 bg-alarm p-0 text-white"
    >
      <div className="mx-auto flex min-h-full max-w-[560px] flex-col gap-4 px-5 py-6">
        <h1 id="urgent-title" className="m-0 flex items-center gap-3 text-[1.6rem]"><Icon name="alert" size="1.5em" />{t('urgentTitle')}</h1>
        <p id="urgent-body" className="m-0 text-[1.15rem]">{t('urgentBody')}</p>
        <a href="tel:112" className="flex min-h-[128px] items-center gap-4 rounded-xl bg-white px-5 py-3 text-alarm no-underline">
          <Icon name="phone" size="2.6em" />
          <span><span className="block text-[2rem] leading-tight font-bold">{t('urgentCall112')}</span><span className="block text-ink">{t('urgentCall112Sub')}</span></span>
        </a>
        <a href="tel:108" className="flex min-h-[76px] items-center gap-4 rounded-xl border-2 border-white px-5 py-3 text-white no-underline">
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
      className="full-screen m-0 max-h-none max-w-none overflow-y-auto border-0 bg-wash p-0 text-ink"
    >
      <div className="mx-auto flex min-h-full max-w-[560px] flex-col gap-4 px-5 py-6">
        <h1 id="care-title" className="m-0 text-[1.6rem]">{t('careTitle')}</h1>
        <p id="care-body" lang={answerLang} className="m-0 text-[1.15rem]">{answer}</p>
        {closed && <p className="m-0 font-semibold">{t('careClosed')}</p>}
        {([['14416', 'careCall14416', 'careCall14416Sub'], ['112', 'urgentCall112', 'careCall112Sub']] as const).map(([n, k, sub]) => (
          <a key={n} href={`tel:${n}`} className="flex min-h-[104px] items-center gap-4 rounded-xl border-2 border-pen bg-white px-5 py-3 text-pen no-underline">
            <Icon name="phone" size="2em" />
            <span><span className="block text-[1.5rem] leading-tight font-bold">{t(k)}</span><span className="block text-ink">{t(sub)}</span></span>
          </a>
        ))}
        <button className="btn btn-xl mt-auto" onClick={onClose}>{t('urgentClose')}</button>
      </div>
    </dialog>
  );
}
