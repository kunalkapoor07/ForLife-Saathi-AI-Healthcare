import { useEffect } from 'react';
import { Link } from './lib/router.tsx';
import { Wordmark } from './ui/common.tsx';
import { Icon, type IconName } from './ui/icons.tsx';
import { ShowcaseLauncher } from './ui/ShowcaseLauncher.tsx';
import './saathi-marketing.css';

export function MarketingHeader({ demo = false }: { demo?: boolean }) {
  return (
    <header className="sm-header">
      <div className="sm-container sm-header-inner">
        <Wordmark />
        <nav aria-label="Main">
          {demo ? <Link to="/about" className="sm-text-link">About Saathi</Link>
            : <Link to="/demo" className="sm-text-link">Guided demo</Link>}
          <Link to="/login" className="sm-text-link">Sign in</Link>
          <Link to="/signup" className="sm-button sm-header-join">Create account</Link>
        </nav>
      </div>
    </header>
  );
}

const steps: { icon: IconName; title: string; detail: string }[] = [
  { icon: 'file', title: 'Doctor’s note', detail: 'The doctor writes the visit note as usual.' },
  { icon: 'check', title: 'Approved plan', detail: 'Tasks are drafted from the note and approved by the doctor.' },
  { icon: 'people', title: 'Patient follows', detail: 'One task at a time, in the patient’s language, on a link or a card.' },
  { icon: 'calendar', title: 'Clinic confirms', detail: 'The clinic sees what is done, what is late and who needs a call.' },
];

const features: { icon: IconName; title: string; detail: string }[] = [
  { icon: 'file', title: 'Doctor-approved plans', detail: 'Review tasks from consultation notes before sharing them with patients.' },
  { icon: 'bell', title: 'Follow-up in one place', detail: 'See overdue tasks, help requests and upcoming visits in the clinic workspace.' },
  { icon: 'mic', title: 'Ask Saathi', detail: 'Patients can ask about their care plan by voice or text and see what the answer draws on.' },
];

export function Landing() {
  useEffect(() => { document.title = 'ForLife Saathi | Care made simpler'; }, []);
  return (
    <div className="saathi-marketing">
      <MarketingHeader />
      <main className="sm-container sm-landing-main">
        <section className="sm-hero" aria-labelledby="landing-title">
          <div className="sm-hero-copy">
            <p className="sm-kicker"><Icon name="clinic" size={18} /> Care coordination for clinics and older adults</p>
            <h1 id="landing-title">Care that stays with you.</h1>
            <p className="sm-intro">Keep care plans, appointments and follow-ups together. Give patients clear next steps in a language they’re comfortable using.</p>
            <ShowcaseLauncher />
            <p className="sm-hero-note">Explore with fictional records. No account needed.</p>
          </div>
          <figure className="sm-hero-visual">
            <img src="/care-hero.webp" alt="An older adult and her doctor reviewing care together" width="720" height="560" fetchPriority="high" />
            <figcaption className="sm-photo-caption">
              <span className="sm-feature-icon"><Icon name="check" size={24} /></span>
              <div><strong>Care plan ready</strong><span>Example of a clinic update</span></div>
            </figcaption>
          </figure>
        </section>

        <section className="sm-steps" aria-labelledby="steps-title">
          <div className="sm-section-heading">
            <div>
              <h2 id="steps-title">From the doctor’s note to a confirmed visit.</h2>
              <p>Four steps. Nothing reaches the patient until a doctor has approved it.</p>
            </div>
          </div>
          <ol className="sm-step-list">
            {steps.map(({ icon, title, detail }, i) => (
              <li className="sm-step" key={title}>
                <div className="sm-step-top">
                  <span className="sm-step-number" aria-hidden="true">{i + 1}</span>
                  <span className="sm-feature-icon"><Icon name={icon} size={22} /></span>
                </div>
                <h3>{title}</h3>
                <p>{detail}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="sm-workspaces" aria-labelledby="workspace-title">
          <div className="sm-section-heading">
            <div>
              <h2 id="workspace-title">One care plan, two views.</h2>
              <p>See what each side needs for the next step in care.</p>
            </div>
            <Link to="/demo" className="sm-button">Take the 90-second tour <Icon name="next" /></Link>
          </div>
          <div className="sm-workspace-grid">
            <article className="sm-workspace">
              <div className="sm-workspace-title"><Icon name="overview" size={24} /><h3>Clinic workspace</h3></div>
              <p>One card for each patient, most urgent first, with one clear next step.</p>
              <figure className="sm-shot">
                <img src="/images/clinic-overview.webp" width="1200" height="860" loading="lazy" alt="Saathi clinic overview: a list of patients to follow up, with a button for the next step on each card" />
                <figcaption>The real screen, with invented patients.</figcaption>
              </figure>
            </article>
            <article className="sm-workspace sm-workspace-patient">
              <div className="sm-workspace-title"><Icon name="people" size={24} /><h3>Patient portal</h3></div>
              <p>The next task first, with two large answers: done, or help needed.</p>
              <figure className="sm-shot sm-shot-phone">
                <img src="/images/patient-home.webp" width="780" height="1800" loading="lazy" alt="Saathi patient home on a phone: the next care task with buttons for I have done this and I need help" />
                <figcaption>The real screen, with an invented patient.</figcaption>
              </figure>
            </article>
          </div>
        </section>

        <section className="sm-feature-grid" aria-label="Saathi features">
          {features.map(({ icon, title, detail }) => (
            <article className="sm-feature" key={title}>
              <span className="sm-feature-icon"><Icon name={icon} size={22} /></span>
              <h2>{title}</h2>
              <p>{detail}</p>
            </article>
          ))}
        </section>

        <section className="sm-access" aria-labelledby="access-title">
          <div className="sm-access-copy">
            <h2 id="access-title">Made to be read easily.</h2>
            <p>Large text, plain words and one task at a time. Patients can read the plan in English, Hindi or Kannada, have it read aloud, or print it as a card.</p>
            <ul className="sm-check-list">
              <li><Icon name="check" size={20} /> Large text and high-contrast colours</li>
              <li><Icon name="check" size={20} /> Keyboard and screen-reader friendly</li>
              <li><Icon name="check" size={20} /> No smartphone? A printed card or a call from the clinic</li>
            </ul>
          </div>
          <div className="sm-language-panel" aria-label="Language examples">
            <p lang="en">Your eye check is on Monday at 10 am. Please bring your glasses.</p>
            <p lang="hi">आपकी आँखों की जाँच सोमवार सुबह 10 बजे है। अपना चश्मा साथ लाएँ।</p>
            <p lang="kn">ನಿಮ್ಮ ಕಣ್ಣಿನ ತಪಾಸಣೆ ಸೋಮವಾರ ಬೆಳಿಗ್ಗೆ 10 ಗಂಟೆಗೆ ಇದೆ. ನಿಮ್ಮ ಕನ್ನಡಕ ತನ್ನಿ.</p>
          </div>
        </section>

        <section className="sm-safety" aria-labelledby="safety-title">
          <span className="sm-feature-icon"><Icon name="file" size={24} /></span>
          <div>
            <h2 id="safety-title">A doctor approves every plan.</h2>
            <p>Saathi drafts tasks from a consultation note. The doctor checks them against the note before the patient sees anything. If a question to Saathi contains emergency words it knows, fixed rules answer before any AI and tell the patient to call 112. Saathi is not an emergency service.</p>
          </div>
        </section>

        <section className="sm-final-cta" aria-labelledby="cta-title">
          <h2 id="cta-title">See it with fictional records.</h2>
          <p>Take the 90-second tour, or create an account for your clinic.</p>
          <div className="sm-actions">
            <Link to="/demo" className="sm-button sm-button-primary">Take the 90-second tour <Icon name="next" /></Link>
            <Link to="/signup" className="sm-button">Create an account</Link>
          </div>
        </section>
      </main>
      <footer className="sm-container sm-footer">
        <span>Independent assignment prototype by Kunal Kapoor. Not a ForLife product. All people and data are invented. Not for medical use.</span>
        <Link to="/about" className="sm-text-link">About Saathi</Link>
      </footer>
    </div>
  );
}
