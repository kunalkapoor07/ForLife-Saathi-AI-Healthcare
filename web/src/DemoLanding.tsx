import { useEffect, useRef, useState } from 'react';
import { LANG_NAME, UI_LANGS, ui, type UiLang } from '../../shared/i18n.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import { Link } from './lib/router.tsx';
import { MarketingHeader } from './Landing.tsx';
import { Icon, type IconName } from './ui/icons.tsx';
import { ShowcaseLauncher } from './ui/ShowcaseLauncher.tsx';

const tourSteps = [
  { id: 'plan', label: 'Care plan', icon: 'file', heading: 'Review the care plan', description: 'Saathi identifies follow-up tasks in a consultation note. The doctor checks the original wording and approves the plan before it reaches the patient.' },
  { id: 'patient', label: 'Patient portal', icon: 'people', heading: 'See what the patient sees', description: 'Try the same plan in English, Hindi or Kannada. Patients can use large text, listen to instructions and tell the clinic when they need help.' },
  { id: 'assistant', label: 'Ask Saathi', icon: 'mic', heading: 'Ask a question about the plan', description: 'Patients can ask by voice or text. This scripted example shows how a reply points back to the care plan.' },
  { id: 'reminders', label: 'Reminders', icon: 'bell', heading: 'Preview a reminder', description: 'See a sample reminder for the follow-up. This step simulates sending it and uses fictional details.' },
  { id: 'analytics', label: 'Clinic analytics', icon: 'overview', heading: 'Close the follow-up', description: 'The clinic confirms completed tasks. See how that confirmation updates the clinic’s follow-up counts.' },
] as const satisfies ReadonlyArray<{ id: string; label: string; icon: IconName; heading: string; description: string }>;

type StepId = typeof tourSteps[number]['id'];
const task = TEMPLATES.follow_up_visit;

export function DemoLanding() {
  const [step, setStep] = useState(0);
  const [lang, setLang] = useState<UiLang>('en');
  const [revealed, setRevealed] = useState<Partial<Record<StepId, boolean>>>({});
  const [complete, setComplete] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const shouldFocus = useRef(false);
  const current = tourSteps[step]!;

  useEffect(() => { document.title = 'Guided demo | ForLife Saathi'; }, []);
  useEffect(() => {
    if (!shouldFocus.current) return;
    shouldFocus.current = false;
    heading.current?.focus();
  }, [step, complete]);

  function changeStep(index: number) {
    if (index === step && !complete) return;
    shouldFocus.current = true;
    setStep(index);
    setComplete(false);
  }

  function finish() {
    shouldFocus.current = true;
    setComplete(true);
  }

  function restart() {
    setLang('en');
    setRevealed({});
    changeStep(0);
  }

  function reveal() {
    setRevealed((previous) => ({ ...previous, [current.id]: true }));
  }

  return (
    <div className="saathi-marketing sm-demo">
      <MarketingHeader demo />
      <main className="sm-container sm-demo-main">
        <div className="sm-tour-intro">
          <p className="sm-kicker"><Icon name="later" size={18} /> Guided demo · About 90 seconds</p>
          <h1>Follow a care plan from clinic to patient.</h1>
          <p>Walk through a fictional follow-up at your own pace, from the doctor’s first note to the clinic’s final confirmation.</p>
        </div>

        <div className="sm-tour">
          <nav className="sm-tour-steps" aria-label="Demo steps">
            <ol>
              {tourSteps.map(({ id, label, icon }, index) => (
                <li key={id}>
                  <button type="button" aria-current={!complete && step === index ? 'step' : undefined} onClick={() => changeStep(index)}>
                    <Icon name={icon} /><span>{label}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <section className="sm-tour-panel" aria-labelledby="tour-step-heading">
            {complete ? (
              <div className="sm-tour-completion">
                <span className="sm-feature-icon"><Icon name="check" size={26} /></span>
                <h2 ref={heading} id="tour-step-heading" tabIndex={-1}>Tour complete</h2>
                <p>Open the full clinic or patient sandbox to try the workflow with sample records.</p>
                <div className="sm-actions">
                  <a className="sm-button sm-button-primary" href="#demo-sandbox">Go to the sandbox <Icon name="next" /></a>
                  <button type="button" className="sm-button" onClick={restart}>Restart tour</button>
                </div>
              </div>
            ) : (
              <>
                <p className="sm-step-count">Step {step + 1} of {tourSteps.length}</p>
                <h2 ref={heading} id="tour-step-heading" tabIndex={-1}>{current.heading}</h2>
                <p className="sm-step-description">{current.description}</p>
                <StepExample step={current.id} lang={lang} setLang={setLang} revealed={Boolean(revealed[current.id])} reveal={reveal} />
                <div className="sm-tour-controls">
                  {step > 0 && <button type="button" className="sm-button" onClick={() => changeStep(step - 1)}><Icon name="back" /> Back</button>}
                  <button type="button" className="sm-button sm-button-primary" onClick={step === tourSteps.length - 1 ? finish : () => changeStep(step + 1)}>
                    {step === tourSteps.length - 1 ? 'Finish tour' : 'Next step'} <Icon name="next" />
                  </button>
                </div>
              </>
            )}
          </section>
        </div>

        <section className="sm-sandbox" id="demo-sandbox" aria-labelledby="sandbox-title">
          <div>
            <h2 id="sandbox-title">Explore the full sandbox</h2>
            <p>Try the clinic workspace or patient portal with fictional records. Your demo workspace expires after 24 hours. Please use fictional information only.</p>
          </div>
          <div>
            <ShowcaseLauncher onDemoPage patientLanguage={lang} />
            <Link to="/admin" className="sm-text-link sm-sandbox-admin">Multi-clinic workspace</Link>
          </div>
        </section>
      </main>
    </div>
  );
}

function StepExample({ step, lang, setLang, revealed, reveal }: {
  step: StepId;
  lang: UiLang;
  setLang: (lang: UiLang) => void;
  revealed: boolean;
  reveal: () => void;
}) {
  if (step === 'patient') {
    return (
      <div className="sm-example">
        <div className="sm-language-controls" role="group" aria-label="Example language">
          {UI_LANGS.map((language) => (
            <button key={language} type="button" lang={language} aria-pressed={lang === language} onClick={() => setLang(language)}>{LANG_NAME[language]}</button>
          ))}
        </div>
        <div className="sm-example-card" lang={lang}>
          <strong>{task.title[lang]}</strong>
          <p>{task.what[lang]}</p>
          <button type="button" className="sm-button" onClick={reveal} disabled={revealed}><Icon name="help" /> {ui(lang, 'iNeedHelp')}</button>
        </div>
        <div className="sm-example-result" role="status">{revealed && 'Sample response recorded for the clinic.'}</div>
      </div>
    );
  }

  const examples = {
    plan: {
      label: 'Fictional consultation note',
      sample: '“Please book a follow-up visit for Farida next Tuesday.”',
      action: 'Approve sample care plan',
      result: 'Example follow-up visit approved for Farida.',
    },
    assistant: {
      label: 'Example patient question',
      sample: '“When did my clinic ask me to come back?”',
      action: 'Show example answer',
      result: 'Your care plan asks you to book a follow-up visit for next Tuesday. Source: fictional care plan.',
    },
    reminders: {
      label: 'Simulated patient reminder',
      sample: '“Farida, this is a reminder to book your follow-up visit for next Tuesday.”',
      action: 'Run sample reminder',
      result: 'Simulation complete. No message was sent.',
    },
    analytics: {
      label: 'Fictional follow-up summary',
      sample: '3 open tasks · 7 confirmed',
      action: 'Confirm sample task',
      result: '2 open tasks · 8 confirmed',
    },
  };
  const example = examples[step];

  return (
    <div className="sm-example">
      <div className="sm-example-card">
        <span className="sm-preview-label">{example.label}</span>
        <p>{example.sample}</p>
        <button type="button" className="sm-button" onClick={reveal} disabled={revealed}>{example.action} <Icon name="next" /></button>
      </div>
      <div className="sm-example-result" role="status">{revealed && example.result}</div>
    </div>
  );
}
