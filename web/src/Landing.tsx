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

        <section className="sm-feature-grid" aria-label="Saathi features">
          {features.map(({ icon, title, detail }) => (
            <article className="sm-feature" key={title}>
              <span className="sm-feature-icon"><Icon name={icon} size={22} /></span>
              <h2>{title}</h2>
              <p>{detail}</p>
            </article>
          ))}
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
              <p>Prioritize follow-ups and keep the clinic team up to date.</p>
              <div className="sm-preview-card">
                <p className="sm-preview-label">Example follow-up queue</p>
                <ul className="sm-preview-list">
                  <li><span><Icon name="alert" /> Farida Khan</span><strong data-tone="attention">Needs help</strong></li>
                  <li><span><Icon name="calendar" /> Lakshmi Rao</span><strong>Visit tomorrow</strong></li>
                  <li><span><Icon name="check" /> Savitri Devi</span><strong>Confirmed</strong></li>
                </ul>
              </div>
            </article>
            <article className="sm-workspace sm-workspace-patient">
              <div className="sm-workspace-title"><Icon name="people" size={24} /><h3>Patient portal</h3></div>
              <p>Read your plan, get reminders and check your next appointment.</p>
              <div className="sm-preview-card">
                <p className="sm-preview-label">Example patient home</p>
                <p className="sm-preview-greeting">Hello, Farida Khan</p>
                <div className="sm-preview-tiles">
                  <span><Icon name="list" /> My care plan</span>
                  <span><Icon name="calendar" /> Appointments</span>
                </div>
                <div className="sm-language-line"><Icon name="globe" /> English <span lang="hi">हिन्दी</span> <span lang="kn">ಕನ್ನಡ</span></div>
              </div>
            </article>
          </div>
        </section>
      </main>
      <footer className="sm-container sm-footer">
        <span>Independent assignment prototype. Use fictional health information only.</span>
        <Link to="/about" className="sm-text-link">About Saathi</Link>
      </footer>
    </div>
  );
}
