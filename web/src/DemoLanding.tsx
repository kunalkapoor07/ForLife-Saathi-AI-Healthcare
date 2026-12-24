import { useEffect, useState } from 'react';
import { LANG_NAME, MONTHS, UI_LANGS, ui, type UiLang } from '../../shared/i18n.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import { addDays, longDate, parts, weekday } from './lib/dates.ts';
import { go, Link } from './lib/router.tsx';
import { openShowcase } from './lib/session.ts';
import { useAction } from './lib/useLoad.ts';
import { ErrorNote, PrototypeLabel, Wordmark } from './ui/common.tsx';
import { Icon } from './ui/icons.tsx';

const istToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const STEPS = [
  ['The doctor approves', 'Paste the consultation note. Tests, vaccines and visits are listed, each beside the sentence it came from. Medicines are left alone. Nothing goes out until the doctor approves it.'],
  ['The patient answers', 'By link, by phone call or on paper, in English, Hindi or Kannada. The link has large text and a Listen button, with no app and no password. They answer: done, I need help, or not now.'],
  ['The clinic closes it', 'Anything late, stuck or unanswered comes to one list, with the reason and the next step. A task is finished only when the clinic confirms it.'],
] as const;

export function DemoLanding() {
  const [lang, setLang] = useState<UiLang>('hi');
  const [which, setWhich] = useState<'clinic' | 'patient' | null>(null);
  const act = useAction();
  useEffect(() => { document.title = 'ForLife Saathi (prototype)'; }, []);
  const due = addDays(istToday(), 7);
  const task = TEMPLATES.flu_vaccine;

  const open = (side: 'clinic' | 'patient') => {
    setWhich(side);
    void act.run(async () => {
      const d = await openShowcase();
      if (side === 'clinic') return go('/clinic');
      const p = d.demoPatients.find((x) => x.language === 'hi') ?? d.demoPatients[0];
      if (p) go(`/p?showcase=1#t=${p.patientToken}`);
    });
  };

  return (
    <div className="min-h-dvh">
      <PrototypeLabel />
      <header className="mx-auto flex max-w-[1120px] items-center justify-between gap-4 px-5 pt-4">
        <Wordmark />
        <Link to="/about" className="flex min-h-10 items-center text-right font-semibold">What it cannot do</Link>
      </header>
      <main className="mx-auto max-w-[1120px] px-5 pb-16">
        <div className="grid items-center gap-x-14 gap-y-10 pt-8 lg:grid-cols-[1fr_400px] lg:pt-12">
          <div>
            <h1 className="m-0 max-w-[17ch] text-[2.4rem] leading-[1.08] font-bold tracking-[-0.01em] md:text-[3.5rem]">What the doctor asked for, followed until it is done.</h1>
            <p className="mt-5 mb-7 max-w-[54ch] text-xl">Saathi turns a doctor’s note into a short plan that a patient over 60 can read or hear in their own language, and shows the clinic every task that is not finished.</p>
            <div className="flex flex-wrap gap-3">
              <Link to="/admin" className="btn btn-pen min-h-14 px-6 text-lg">Multi-clinic workspace</Link>
              <Link to="/login" className="btn min-h-14 px-6 text-lg">Sign in</Link>
              <Link to="/signup" className="btn min-h-14 px-6 text-lg">Create account</Link>
              <button className="btn btn-pen min-h-14 px-6 text-lg" disabled={act.busy} onClick={() => open('clinic')}>{act.busy && which === 'clinic' ? 'Opening…' : 'Open the clinic view'}</button>
              <button className="btn min-h-14 border-2 border-pen px-6 text-lg text-pen" disabled={act.busy} onClick={() => open('patient')}>{act.busy && which === 'patient' ? 'Opening…' : 'Open a patient view'}</button>
            </div>
            {act.error && <ErrorNote error={act.error} title="The demo could not start" {...(which ? { onRetry: () => open(which) } : {})} />}
            <p className="mt-5 mb-0 flex max-w-[54ch] items-start gap-2"><Icon name="alert" size={22} /><span><strong>Do not enter real patient information.</strong> You get your own copy with made-up patients. It stops working after 24 hours.</span></p>
          </div>

          <figure className="m-0">
            <div className="flex justify-end gap-1 pb-5" role="group" aria-label="Show the example in">
              {UI_LANGS.map((l) => <button key={l} lang={l} aria-pressed={lang === l} onClick={() => setLang(l)} className={`btn ${lang === l ? 'border-pen bg-pen text-white' : ''}`}>{LANG_NAME[l]}</button>)}
            </div>
            <div className="page-leaf" data-more="true" lang={lang}>
              <div className="page-leaf-strip text-xl font-bold">{ui(lang, 'next')}</div>
              <div className="px-5 pt-3 pb-5">
                <p className="m-0 flex items-center gap-4 border-b-2 border-line pb-2">
                  <span aria-hidden="true" className="text-[5.5rem] leading-none font-bold text-pen tabular-nums">{parts(due).d}</span>
                  <span aria-hidden="true" className="text-lg"><span className="block text-2xl font-bold">{MONTHS[lang][parts(due).m - 1]}</span>{weekday(due, lang)}</span>
                  <span className="sr-only">{longDate(due, lang)}, {weekday(due, lang)}</span>
                </p>
                <p className="mt-4 mb-2 text-2xl font-bold">{task.title[lang]}</p>
                <p className="m-0 text-lg">{task.what[lang]}</p>
                <div className="mt-4 grid gap-2 font-semibold">
                  <span className="flex items-center gap-2 rounded-xl bg-leaf px-4 py-3 text-white"><Icon name="check" />{ui(lang, 'iHaveDone')}</span>
                  <span className="flex items-center gap-2 rounded-xl bg-marigold px-4 py-3"><Icon name="help" />{ui(lang, 'iNeedHelp')}</span>
                </div>
              </div>
            </div>
            <figcaption className="mt-7 text-soft">The doctor wrote “Flu vaccine this week”. This is what the patient sees.</figcaption>
          </figure>
        </div>

        <h2 className="mt-16 mb-4 text-2xl">How it works</h2>
        <ol className="m-0 grid list-none gap-x-10 gap-y-6 p-0 md:grid-cols-3">
          {STEPS.map(([h, p], i) => (
            <li key={h} className="border-t-4 border-pen pt-3">
              <h3 className="mt-0 mb-1 text-xl">{i + 1}. {h}</h3>
              <p className="m-0">{p}</p>
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}
