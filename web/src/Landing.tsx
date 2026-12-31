import { useEffect, useRef, useState, type RefObject } from 'react';
import { LANG_NAME, UI_LANGS, ui, type UiKey, type UiLang } from '../../shared/i18n.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import { longDate, month, parts, weekday } from './lib/dates.ts';
import { Link } from './lib/router.tsx';
import { useSpeaker } from './lib/speech.ts';
import { PrototypeLabel, Wordmark } from './ui/common.tsx';
import { Icon, type IconName } from './ui/icons.tsx';
import { ShowcaseLauncher } from './ui/ShowcaseLauncher.tsx';
import './saathi-marketing.css';

export function MarketingHeader({ demo = false }: { demo?: boolean }) {
  return (
    <>
      <PrototypeLabel />
      <header className="sm-header">
        <div className="sm-container sm-header-inner">
          <Wordmark />
          <nav aria-label="Main">
            <Link to="/demo" className="sm-link sm-from-tablet" aria-current={demo ? 'page' : undefined}>Guided demo</Link>
            <Link to="/login" className="sm-link">Sign in</Link>
            <Link to="/signup" className="btn">Create account</Link>
          </nav>
        </div>
      </header>
    </>
  );
}

export function MarketingFooter() {
  return (
    <footer className="sm-container sm-footer">
      <p>Independent assignment prototype by Kunal Kapoor. Not a ForLife product. All people and data are invented. Not for medical use.</p>
      <Link to="/about" className="sm-link">About Saathi</Link>
    </footer>
  );
}

const task = TEMPLATES.hba1c_test;
/** The note is from 5 January, so "after 3 months" is this day. */
const DUE = '2027-04-05';

const TRAVEL_DAY = '2027-04-02';
const CONFIRMED_ON = '2027-04-03';

type Answer = 'waiting' | 'help' | 'arranged' | 'done' | 'confirmed';
/** Which of the four stages the story is waiting for. */
const TURN: Record<Answer, 'patient' | 'help' | 'clinic' | null> = { waiting: 'patient', help: 'help', arranged: 'patient', done: 'clinic', confirmed: null };

/** One line of a doctor's note, followed until the clinic has confirmed it. The visitor answers for the patient and the clinic. */
function Thread() {
  const [lang, setLang] = useState<UiLang>('en');
  const [answer, setAnswer] = useState<Answer>('waiting');
  const [helped, setHelped] = useState(false);
  const [said, setSaid] = useState('');
  const patient = useRef<HTMLHeadingElement>(null);
  const help = useRef<HTMLHeadingElement>(null);
  const clinic = useRef<HTMLHeadingElement>(null);
  const t = (key: UiKey, vars?: Record<string, string>) => ui(lang, key, vars);
  const turn = TURN[answer];

  /** The pressed button is gone afterwards, so focus goes to the stage where the story continues. */
  function move(to: Answer, message: string, next: RefObject<HTMLHeadingElement | null>) {
    setAnswer(to);
    if (to === 'help') setHelped(true);
    if (to === 'waiting') setHelped(false);
    setSaid(message);
    next.current?.focus({ preventScroll: true });
    const box = next.current?.getBoundingClientRect();
    if (box && (box.top < 0 || box.bottom > window.innerHeight * 0.7)) next.current?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  return (
    <>
      <p className="sm-thread-lead">Try it. Answer for the patient, then act for the clinic.</p>
      <ol className="sm-thread">
        <li className="sm-thread-note">
          <h3>The doctor recommends</h3>
          <p><mark>Repeat HbA1c after 3 months.</mark> <span>Walk daily.</span></p>
        </li>
        <li>
          <h3>The doctor approves the task</h3>
          <div className="sm-big-leaf">
            <span className="sm-big-leaf-month">{month(DUE)}</span>
            <span className="sm-big-leaf-day">{parts(DUE).d}</span>
            <span>{weekday(DUE)}</span>
          </div>
          <p className="sm-thread-task">{task.title.en}</p>
          <p>Saathi drafts it from the note. The patient sees nothing before the doctor says yes.</p>
        </li>
        <li data-turn={turn === 'patient' || undefined}>
          <h3 ref={patient} tabIndex={-1}>The patient answers</h3>
          <div className="segmented" role="group" aria-label="Patient’s language">
            {UI_LANGS.map((l) => <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)}>{LANG_NAME[l]}</button>)}
          </div>
          <div className="sm-answer" lang={lang}>
            <p className="sm-answer-title">{task.title[lang]}</p>
            <p>{t('by', { date: longDate(DUE, lang) })}</p>
            {answer === 'arranged' && <p className="sm-answer-state" data-tone="plain">{t('travelArranged', { date: longDate(TRAVEL_DAY, lang) })} {t('travel_clinic')}</p>}
            {(answer === 'waiting' || answer === 'arranged') && <button type="button" className="btn btn-done" onClick={() => move('done', 'The patient says it is done. The clinic has not confirmed it yet.', clinic)}><Icon name="check" size={22} />{t('iHaveDone')}</button>}
            {answer === 'waiting' && <button type="button" className="btn btn-help" onClick={() => move('help', 'The patient cannot travel. The clinic has been asked for help.', help)}><Icon name="help" size={22} />{t('iNeedHelp')}</button>}
            {answer === 'help' && <p className="sm-answer-state" data-tone="help"><Icon name="help" size={22} />{t('state_needs_help')}</p>}
            {answer === 'done' && <p className="sm-answer-state" data-tone="help"><Icon name="later" size={22} />{t('state_done_reported')}</p>}
            {answer === 'confirmed' && <p className="sm-answer-state" data-tone="done"><Icon name="check" size={22} />{t('state_confirmed')}</p>}
          </div>
        </li>
        <li data-turn={turn === 'help' || undefined}>
          <h3 ref={help} tabIndex={-1}>Someone helps</h3>
          {!helped && <p className="sm-thread-state"><span className="tag" data-tone="quiet">{answer === 'waiting' ? 'No request yet' : 'Not needed this time'}</span></p>}
          {answer === 'help' && <>
            <p className="sm-thread-state"><span className="tag" data-tone="late">Needs help to travel</span></p>
            <button type="button" className="btn btn-pen min-h-12" onClick={() => move('arranged', 'Travel is arranged. The patient can see it.', patient)}><Icon name="bus" />Arrange travel</button>
          </>}
          {helped && answer !== 'help' && <p className="sm-thread-state"><span className="tag" data-tone="done"><Icon name="check" size={16} />Travel arranged for {longDate(TRAVEL_DAY)}</span></p>}
          <p>“I need help” reaches the clinic with its reason: travel, cost, fear, or nobody to come along. If the patient agrees, family can help too.</p>
        </li>
        <li className="sm-thread-end" data-turn={turn === 'clinic' || undefined}>
          <h3 ref={clinic} tabIndex={-1}>The clinic confirms it</h3>
          {(answer === 'waiting' || answer === 'help' || answer === 'arranged') && <p className="sm-thread-state"><span className="tag" data-tone="quiet">Not done yet</span></p>}
          {answer === 'done' && <>
            <p className="sm-thread-state"><span className="tag" data-tone="late">Patient says done, not confirmed</span></p>
            <button type="button" className="btn btn-done min-h-12" onClick={() => move('confirmed', 'Confirmed. The clinic knows this test was done.', clinic)}>Report is read, confirm</button>
          </>}
          {answer === 'confirmed' && <div className="sm-big-leaf" data-tone="done">
            <span className="sm-big-leaf-month">{month(CONFIRMED_ON)}</span>
            <span className="sm-big-leaf-day">{parts(CONFIRMED_ON).d}</span>
            <span><Icon name="check" />Confirmed</span>
          </div>}
          <p>“Done” from the patient is a report, not proof. Staff get the test report and the doctor reads it. Only then does the clinic close the task.</p>
        </li>
      </ol>
      <div className="sm-thread-foot">
        <Link to="/demo" className="btn btn-pen min-h-12">Follow a task yourself <Icon name="next" /></Link>
        {answer !== 'waiting' && <button type="button" className="btn min-h-12" onClick={() => move('waiting', 'Back to the start.', patient)}>Start again</button>}
        <p role="status">{said}</p>
      </div>
    </>
  );
}

const sizes: { key: UiKey; sign: string }[] = [{ key: 'textSizeNormal', sign: 'A' }, { key: 'textSizeLarge', sign: 'A+' }, { key: 'textSizeLargest', sign: 'A++' }];

/** The patient's own controls, working: language, text size, reading aloud and what family may do. */
function Reach() {
  const [lang, setLang] = useState<UiLang>('en');
  const [size, setSize] = useState(1);
  const [canAct, setCanAct] = useState(false);
  const speaker = useSpeaker(lang);
  const t = (key: UiKey, vars?: Record<string, string>) => ui(lang, key, vars);
  const text = `${task.title[lang]}${lang === 'hi' ? '।' : '.'} ${task.what[lang]}`;
  const speaking = speaker.state === 'speaking';
  return (
    <div className="sm-reach-try">
      <div>
        <h3>Read it or hear it</h3>
        <p>Three languages, three text sizes and a voice, if the phone has one for that language.</p>
        <div className="sm-phone" lang={lang} data-size={size}>
          <div className="sm-phone-tools">
            <div className="segmented" role="group" aria-label={t('changeLanguage')}>
              {UI_LANGS.map((l) => <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)}>{LANG_NAME[l]}</button>)}
            </div>
            <div className="segmented" role="group" aria-label={t('textSize')}>
              {sizes.map(({ key, sign }, i) => <button key={key} type="button" aria-pressed={i === size} onClick={() => setSize(i)}><span aria-hidden="true">{sign}</span><span className="sr-only">{t(key)}</span></button>)}
            </div>
          </div>
          <div className="page-leaf">
            <p className="page-leaf-strip">{t('by', { date: longDate(DUE, lang) })}</p>
            <div className="sm-phone-body">
              <h4>{task.title[lang]}</h4>
              <p>{task.what[lang]}</p>
              <div className="sm-phone-actions">
                <button type="button" className="btn" onClick={() => speaking ? speaker.stop() : void speaker.speak(text)}><Icon name={speaking ? 'stop' : 'speaker'} size="1.4em" />{t(speaking ? 'stopListening' : 'listen')}</button>
              </div>
              <div role="status">{speaker.state === 'no-voice' && <p>{t('noVoice')}</p>}</div>
            </div>
          </div>
        </div>
      </div>
      <div>
        <h3>Family can help, if the patient agrees</h3>
        <p>One person, chosen by the patient, who can stop it at any time. Change what that person may do.</p>
        <div className="sm-family" lang={lang}>
          <p className="sm-family-title"><Icon name="people" size={24} />{t('familyTitle')}</p>
          <p>{t('familyWhatSee')}</p>
          <label><input type="checkbox" checked={canAct} onChange={(e) => setCanAct(e.target.checked)} />{t('familyCanAct')}</label>
        </div>
        <div className="sm-family-sees">
          <h4>The family member then reads</h4>
          <p lang={lang} aria-live="polite">{canAct ? t('careCanAct') : t('careViewOnly', { name: 'Farida Khan' })}</p>
        </div>
      </div>
    </div>
  );
}

const reach: [icon: IconName, title: string, detail: string][] = [
  ['globe', 'A link', 'The plan opens in the browser, with no password.'],
  ['print', 'A printed card', 'Tasks and dates in large type, with the clinic’s number.'],
  ['phone', 'A phone call', 'Staff read the plan from a script and record the answers.'],
];

export function Landing() {
  useEffect(() => { document.title = 'ForLife Saathi | Care that stays with you'; }, []);
  // The Hindi and Kannada letters are five times the size of the photo and sit below the first screen, so they come after it.
  const [settled, setSettled] = useState(document.readyState === 'complete');
  useEffect(() => {
    const done = () => setSettled(true);
    if (document.readyState === 'complete') { done(); return; }
    window.addEventListener('load', done);
    return () => window.removeEventListener('load', done);
  }, []);
  return (
    <div className="saathi-marketing" data-settled={settled || undefined}>
      <MarketingHeader />
      <main>
        <section className="sm-hero" aria-labelledby="landing-title">
          <div className="sm-container sm-hero-inner">
            <div className="sm-hero-copy">
              <h1 id="landing-title">Care that stays <br />with you.</h1>
              <p className="sm-lead">After a visit, a doctor’s advice often goes unfinished, and the clinic cannot tell which. Saathi follows each task until the clinic confirms it.</p>
              <ShowcaseLauncher />
              <Link to="/demo" className="sm-link sm-tour-link"><Icon name="later" size={22} />Or take the 90-second tour</Link>
              <p className="sm-hero-note">Invented patients. No account needed.</p>
            </div>
            <img src="/care-hero.webp" srcSet="/images/care-hero-800.webp 800w, /care-hero.webp 1050w" sizes="(min-width: 2200px) 900px, (min-width: 1024px) min(48vw, 670px), calc(100vw - 32px)" alt="A doctor and an older patient look at a tablet together" width="1050" height="788" fetchPriority="high" />
          </div>
        </section>

        <section className="sm-band sm-band-white" aria-labelledby="thread-title">
          <div className="sm-container">
            <h2 id="thread-title">One line in a note, followed to the end</h2>
            <Thread />
          </div>
        </section>

        <section className="sm-band sm-band-pen on-dark" aria-labelledby="screens-title">
          <div className="sm-container">
            <h2 id="screens-title">What each side sees</h2>
            <p className="sm-lead">The real screens, with invented patients.</p>
            <div className="sm-screens">
              <figure>
                <picture>
                  <source media="(max-width: 639px)" srcSet="/images/clinic-overview-phone.webp" width="780" height="1200" />
                  <img src="/images/clinic-overview.webp" width="1200" height="860" loading="lazy" alt="Clinic overview: patients to follow up, most urgent first, with a button for the next step" />
                </picture>
                <figcaption><strong>The clinic</strong> gets one list, most urgent first. Each line says why it is there and what to do next.</figcaption>
              </figure>
              <figure>
                <img src="/images/patient-home.webp" width="780" height="1200" loading="lazy" alt="Patient home on a phone: the next task, with buttons for I have done this and I need help" />
                <figcaption><strong>The patient</strong> gets the next task.</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section className="sm-container sm-reach" aria-labelledby="reach-title">
          <h2 id="reach-title">Easy to read, hear and share</h2>
          <Reach />
          <h3 className="sm-reach-more">No app to install. No smartphone needed.</h3>
          <dl>
            {reach.map(([icon, title, detail]) => <div key={title}><dt><Icon name={icon} size={22} />{title}</dt><dd>{detail}</dd></div>)}
          </dl>
        </section>

        <section className="sm-container sm-honest" aria-labelledby="honest-title">
          <h2 id="honest-title">What to know before you trust it</h2>
          <div>
            <p><strong>A doctor approves every plan.</strong> Saathi does not diagnose, prescribe or change a medicine.</p>
            <p><strong>It is not an emergency service.</strong> If a message has emergency words it knows, fixed rules answer before any AI and say to call 112. They can miss some.</p>
            <p><strong>It is not clinically validated.</strong> No patient or clinic has used it. This is an independent assignment with invented data, not a ForLife product.</p>
            <p><strong>The problem still needs testing.</strong> In one study in Punjab, 49 of the 206 “overdue” patients reached by phone had in fact visited. We found no figure for private clinics.</p>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
