import { useEffect, useState } from 'react';
import { LANG_NAME, UI_LANGS, ui, type UiLang } from '../../shared/i18n.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import { longDate, month, parts, weekday } from './lib/dates.ts';
import { Link } from './lib/router.tsx';
import { Wordmark } from './ui/common.tsx';
import { Icon } from './ui/icons.tsx';
import { ShowcaseLauncher } from './ui/ShowcaseLauncher.tsx';
import './saathi-marketing.css';

export function MarketingHeader({ demo = false }: { demo?: boolean }) {
  return (
    <header className="sm-header">
      <div className="sm-container sm-header-inner">
        <Wordmark />
        <nav aria-label="Main">
          {!demo && <Link to="/demo" className="sm-link sm-from-tablet">Guided demo</Link>}
          <Link to="/login" className="sm-link">Sign in</Link>
          <Link to="/signup" className="btn">Create account</Link>
        </nav>
      </div>
    </header>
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

/** One line of a doctor's note, followed until the clinic has confirmed it. */
function Thread() {
  const [lang, setLang] = useState<UiLang>('en');
  return (
    <ol className="sm-thread">
      <li className="sm-thread-note">
        <h3>The doctor writes a note</h3>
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
      <li>
        <h3>The patient answers</h3>
        <div className="segmented" role="group" aria-label="Patient’s language">
          {UI_LANGS.map((l) => <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)}>{LANG_NAME[l]}</button>)}
        </div>
        <div className="sm-answer" lang={lang}>
          <p className="sm-answer-title">{task.title[lang]}</p>
          <p>{ui(lang, 'by', { date: longDate(DUE, lang) })}</p>
          <span className="sm-answer-done"><Icon name="check" size={22} />{ui(lang, 'iHaveDone')}</span>
          <span className="sm-answer-help"><Icon name="help" size={22} />{ui(lang, 'iNeedHelp')}</span>
        </div>
        <p>A call for help goes to the clinic with its reason, such as travel or cost.</p>
      </li>
      <li className="sm-thread-end">
        <h3>The clinic confirms it</h3>
        <p className="sm-thread-end-states"><span className="tag" data-tone="late">Patient says done, not confirmed</span></p>
        <p>“Done” from the patient is a report, not proof. Staff get the test report and the doctor reads it. Only then does the clinic close the task.</p>
        <div className="sm-big-leaf" data-tone="done">
          <span className="sm-big-leaf-month">{month(DUE)}</span>
          <span className="sm-big-leaf-day">{parts(DUE).d}</span>
          <span><Icon name="check" />Confirmed</span>
        </div>
      </li>
    </ol>
  );
}

const reach: [title: string, detail: string][] = [
  ['Large text', 'Three text sizes, strong contrast and one task at a time.'],
  ['Read aloud', 'The phone reads the task out, if it has a voice for that language.'],
  ['A printed card', 'Tasks and dates in large type, with the clinic’s number.'],
  ['A phone call', 'Staff read the plan from a script and record the answers.'],
  ['Family', 'If the patient agrees, one person they trust can see the tasks. The patient can stop it at any time.'],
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
          <div className="sm-hero-copy">
            <h1 id="landing-title">Care that stays with you.</h1>
            <p className="sm-lead">After a visit, a doctor’s advice (a test, a vaccine, a review) often goes unfinished, and the clinic cannot tell which. Saathi follows each task until the clinic confirms it.</p>
            <ShowcaseLauncher />
            <Link to="/demo" className="sm-link">Or take the 90-second tour</Link>
          </div>
          <img src="/care-hero.webp" srcSet="/images/care-hero-800.webp 800w, /care-hero.webp 1050w" sizes="(min-width: 900px) 54vw, 100vw" alt="A doctor and an older patient look at a tablet together" width="1050" height="788" fetchPriority="high" />
        </section>

        <section className="sm-band sm-band-white" aria-labelledby="thread-title">
          <div className="sm-container">
            <h2 id="thread-title">One line in a note, followed to the end</h2>
            <Thread />
            <Link to="/demo" className="btn min-h-12">Follow a task yourself <Icon name="next" /></Link>
          </div>
        </section>

        <section className="sm-band sm-band-pen on-dark" aria-labelledby="screens-title">
          <div className="sm-container">
            <h2 id="screens-title">What each side sees</h2>
            <div className="sm-screens">
              <figure>
                <img src="/images/clinic-overview.webp" width="1200" height="860" loading="lazy" alt="Clinic overview: patients to follow up, most urgent first, with a button for the next step" />
                <figcaption><strong>The clinic</strong> gets one list, most urgent first. Each line says why it is there and what to do next. The real screen, with invented patients.</figcaption>
              </figure>
              <figure>
                <img src="/images/patient-home.webp" width="780" height="1800" loading="lazy" alt="Patient home on a phone: the next task, with buttons for I have done this and I need help" />
                <figcaption><strong>The patient</strong> gets the next task. The real screen, with an invented patient.</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section className="sm-container sm-reach" aria-labelledby="reach-title">
          <div>
            <h2 id="reach-title">It works without a smartphone</h2>
            <p className="sm-lead">There is no app to install. A plan can travel by link, on paper or in a phone call.</p>
            <div className="sm-voices">
              {UI_LANGS.map((l) => <p key={l} lang={l}>{task.why[l]}</p>)}
            </div>
          </div>
          <dl>
            {reach.map(([title, detail]) => <div key={title}><dt>{title}</dt><dd>{detail}</dd></div>)}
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
