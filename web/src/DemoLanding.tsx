import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LANG_NAME, UI_LANGS, ui, type UiKey, type UiLang } from '../../shared/i18n.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import type { HelpReason, TaskState, TravelHow } from '../../shared/types.ts';
import { HELP, KIND, STATE, TRAVEL, travelText, WHY_LEFT } from './clinic/words.ts';
import { longDate, month, parts, weekday } from './lib/dates.ts';
import { Link } from './lib/router.tsx';
import { MarketingFooter, MarketingHeader } from './Landing.tsx';
import { Leaf } from './ui/common.tsx';
import { Icon } from './ui/icons.tsx';
import { ShowcaseLauncher } from './ui/ShowcaseLauncher.tsx';

const steps = [
  { actor: 'Doctor', heading: 'Check the draft, then approve', text: 'Saathi drafted two tasks from this note. Include or remove each one, then approve. Farida sees nothing before that.' },
  { actor: 'Patient', heading: 'Farida needs help', text: 'Farida opens a link, with no app and no password. Try another language or text size. Then press “I need help” and choose travel.' },
  { actor: 'Coordinator', heading: 'Arrange the travel', text: 'The request is on the clinic’s list, with its reason and one next step.' },
  { actor: 'Confirm', heading: 'Done is not yet confirmed', text: 'It is 2 February and Farida has been to the eye check. Answer for Farida first, then confirm for the clinic.' },
  { actor: 'Result', heading: 'The clinic knows what happened', text: 'It is 5 February. Of all the tasks that have come due, how many does the clinic know the outcome of?' },
] as const;
const LAST = steps.length - 1;

/** The visit is on 5 January 2027. The dates below are what the drafter makes of this note on that day. */
const EYE = { task: TEMPLATES.eye_check, due: '2027-02-04', quote: 'Eye check within 1 month' };
const REVIEW = { task: TEMPLATES.follow_up_visit, due: '2027-04-05', quote: 'Review after 3 months with reports' };
const MEDICINE = 'Continue Metformin 500 mg twice daily after food';
const TRAVEL_DAY = '2027-02-02';

const reasons = ['transport', 'cost', 'fear', 'not_clear', 'alone', 'other'] as const satisfies readonly HelpReason[];
const travelWays = ['clinic', 'family', 'taxi', 'home_visit'] as const satisfies readonly TravelHow[];
const sizes: { key: UiKey; sign: string }[] = [{ key: 'textSizeNormal', sign: 'A' }, { key: 'textSizeLarge', sign: 'A+' }, { key: 'textSizeLargest', sign: 'A++' }];

interface Story { eye: boolean; review: boolean; approved: boolean; helped: boolean; travel: TravelHow | null; done: boolean; confirmed: boolean }
const start: Story = { eye: true, review: true, approved: false, helped: false, travel: null, done: false, confirmed: false };

/** Moving ahead without pressing the button of a step does that step, so the story never contradicts itself. */
function upTo(step: number, s: Story): Story {
  return {
    ...s,
    eye: step > 0 || s.eye,
    approved: step > 0 || s.approved,
    helped: step > 1 || s.helped,
    travel: s.travel ?? (step > 2 ? 'clinic' : null),
    done: step > 3 || s.done,
    confirmed: step > 3 || s.confirmed,
  };
}

export function DemoLanding() {
  const [step, setStep] = useState(0);
  const [story, setStory] = useState(start);
  const [lang, setLang] = useState<UiLang>('en');
  const [size, setSize] = useState(0);
  const [said, setSaid] = useState('');
  const [round, setRound] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const moved = useRef(false);
  const current = steps[step]!;

  useEffect(() => { document.title = 'Guided demo | ForLife Saathi'; }, []);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    heading.current?.focus();
  }, [step, round]);

  function goTo(index: number) {
    if (index === step) return;
    moved.current = true;
    setStory((s) => upTo(index, s));
    setSaid('');
    setStep(index);
  }
  function restart() {
    moved.current = true;
    setStory(start);
    setLang('en');
    setSize(0);
    setSaid('');
    setStep(0);
    setRound((n) => n + 1);
  }
  /** Records what the visitor did and says so. When that ends the step, the pressed button is gone, so focus goes to the way on. */
  function act(change: Partial<Story>, message: string, endsStep = true) {
    setStory((s) => ({ ...s, ...change }));
    setSaid(message);
    if (endsStep) next.current?.focus();
  }

  const finished = [story.approved, story.helped, !!story.travel, story.confirmed, true][step]!;
  const patient = { lang, setLang, size, setSize };

  return (
    <div className="saathi-marketing">
      <MarketingHeader demo />
      <main className="sm-container sm-demo">
        <h1>Follow one task from note to result</h1>
        <p className="sm-lead">Five short steps, about 90 seconds. You play every part. The patient is invented and nothing is sent.</p>

        <div className="sm-tour">
          <nav aria-label="Demo steps">
            <ol className="sm-tour-steps">
              {steps.map(({ actor }, index) => (
                <li key={actor}>
                  <button type="button" aria-current={step === index ? 'step' : undefined} data-past={index < step || undefined} onClick={() => goTo(index)}>
                    <span aria-hidden="true">{index < step ? <Icon name="check" size={16} /> : index + 1}</span>{actor}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
          <section className="sm-tour-panel" aria-labelledby="tour-step-heading">
            <p className="sm-step-count">Step {step + 1} of {steps.length}</p>
            <h2 ref={heading} id="tour-step-heading" tabIndex={-1}>{current.heading}</h2>
            <p className="sm-step-text">{current.text}</p>

            {step === 0 && <DoctorStep story={story} setStory={setStory} act={act} />}
            {step === 1 && <PatientStep key={round} {...patient} story={story} act={act} say={setSaid} />}
            {step === 2 && <CoordinatorStep story={story} lang={lang} act={act} />}
            {step === 3 && <ConfirmStep {...patient} story={story} act={act} />}
            {step === 4 && <ResultStep story={story} restart={restart} />}

            <div className="sm-tour-foot">
              <p role="status">{said}</p>
              <div>
                {step > 0 && <button type="button" className="btn min-h-12" onClick={() => goTo(step - 1)}><Icon name="back" /> Back</button>}
                {step < LAST && <button ref={next} type="button" className={`btn min-h-12 ${finished ? 'btn-pen' : ''}`} onClick={() => goTo(step + 1)}>Next step <Icon name="next" /></button>}
              </div>
            </div>
          </section>
        </div>

        <section className="sm-sandbox" id="demo-sandbox" aria-labelledby="sandbox-title">
          <h2 id="sandbox-title">Now try the real product</h2>
          <p>A sandbox of your own with eight invented patients. It is deleted after 24 hours. Please do not type real patient details.</p>
          <ShowcaseLauncher onDemoPage patientLanguage={lang} />
          <Link to="/admin" className="sm-link">Multi-clinic workspace</Link>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}

type Act = (change: Partial<Story>, message: string, endsStep?: boolean) => void;
interface PatientView { lang: UiLang; setLang: (lang: UiLang) => void; size: number; setSize: (size: number) => void }

function DoctorStep({ story, setStory, act }: { story: Story; setStory: (change: (s: Story) => Story) => void; act: Act }) {
  const drafts = [{ ...EYE, id: 'eye' as const }, { ...REVIEW, id: 'review' as const }];
  const kept = drafts.filter((d) => story[d.id]).length;
  const removed = drafts.length - kept;
  return (
    <div className="sm-draft">
      <div>
        <h3>Your note</h3>
        <p className="sm-note"><span className="note-left">{MEDICINE}</span>. <mark>{EYE.quote}<sup>1</sup></mark>. <mark>{REVIEW.quote}<sup>2</sup></mark>.</p>
        <h3>Not turned into tasks (1)</h3>
        <p className="m-0"><span className="note-left">{MEDICINE}</span></p>
        <p className="mt-1 mb-0">{WHY_LEFT.medicine_left_to_prescription}</p>
      </div>
      <div>
        <h3>Tasks for Farida Khan (2)</h3>
        <ul className="sm-drafts">
          {drafts.map(({ id, task, due, quote }, i) => (
            <li key={id} data-removed={!story[id] || undefined}>
              <Leaf date={due} />
              <div>
                <h4>{i + 1}. {task.title.en}</h4>
                <p>{KIND[task.kind]}, due {longDate(due)}</p>
                <p className="text-soft">From your note: “{quote}”</p>
              </div>
              <div role="group" aria-label={task.title.en}>
                <button type="button" className="btn" aria-pressed={story[id]} disabled={story.approved} onClick={() => setStory((s) => ({ ...s, [id]: true }))}>{story[id] && <Icon name="check" size={16} />}{story[id] ? 'Included' : 'Include'}</button>
                <button type="button" className="btn" aria-pressed={!story[id]} disabled={story.approved} onClick={() => setStory((s) => ({ ...s, [id]: false }))}>{story[id] ? 'Remove' : 'Removed'}</button>
              </div>
            </li>
          ))}
        </ul>
        <div className="sm-do">
          {story.approved ? <p className="sm-settled"><Icon name="check" />Approved by the doctor</p> : <>
            <button type="button" className="btn btn-done min-h-12 px-5" disabled={!story.eye}
              onClick={() => act({ approved: true }, `Approved. Farida can now see ${kept === 1 ? '1 task' : `${kept} tasks`}.`)}>
              Approve {kept} {kept === 1 ? 'task' : 'tasks'}{removed > 0 && `, remove ${removed}`}
            </button>
            {!story.eye && <span>Include the eye check to go on. The rest of the tour follows it.</span>}
          </>}
        </div>
      </div>
    </div>
  );
}

/** The patient's screen in a phone, with the product's own words. */
function Phone({ lang, setLang, size, setSize, children }: PatientView & { children: ReactNode }) {
  const t = (key: UiKey, vars?: Record<string, string>) => ui(lang, key, vars);
  return (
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
        <p className="page-leaf-strip">{t('next')}</p>
        <div className="sm-phone-body">
          <p className="sm-phone-date"><span>{parts(EYE.due).d}</span> {month(EYE.due, lang)}, {weekday(EYE.due, lang)}</p>
          <h3>{EYE.task.title[lang]}</h3>
          {children}
        </div>
      </div>
    </div>
  );
}

function PatientStep({ story, act, say, ...view }: PatientView & { story: Story; act: Act; say: (message: string) => void }) {
  const [choosing, setChoosing] = useState(false);
  const [asked, setAsked] = useState(false);
  const question = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (choosing) question.current?.focus({ preventScroll: true }); }, [choosing]);
  const { lang } = view;
  const t = (key: UiKey) => ui(lang, key);

  return (
    <div className="sm-patient">
      <Phone {...view}>
        {story.helped ? <>
          <p className="sm-phone-state" data-tone="help"><Icon name="help" size="1.4em" />{t('state_needs_help')}</p>
        </> : choosing ? <>
          <h4 ref={question} tabIndex={-1}>{t('helpTitle')}</h4>
          <div className="sm-phone-actions">
            {reasons.map((r) => <button key={r} type="button" className="btn" onClick={() => r === 'transport'
              ? act({ helped: true }, 'The clinic has been told that Farida cannot travel there.')
              : say(`The clinic would see “${HELP[r]}”. This story follows travel, so choose “${t('help_transport')}”.`)}>{t(`help_${r}`)}</button>)}
          </div>
        </> : <>
          <p>{EYE.task.what[lang]}</p>
          <div className="sm-phone-actions">
            <button type="button" className="btn btn-done" onClick={() => say(`Not yet: Farida has no way to get there. Press “${t('iNeedHelp')}”.`)}><Icon name="check" size="1.4em" />{t('iHaveDone')}</button>
            <button type="button" className="btn btn-help" onClick={() => { setChoosing(true); say(''); }}><Icon name="help" size="1.4em" />{t('iNeedHelp')}</button>
          </div>
        </>}
      </Phone>
      <div className="sm-ask">
        <h3>A question, if there is one</h3>
        <p>Farida can also ask by voice or by typing. The answer uses the approved plan and says so.</p>
        <button type="button" className="btn" lang={lang} aria-expanded={asked} onClick={() => setAsked(true)}><Icon name="mic" />{t('q_prepare')}</button>
        <div aria-live="polite" lang={lang}>
          {asked && <div className="sm-reply">
            <p>{EYE.task.title[lang]}{lang === 'hi' ? '।' : '.'} {EYE.task.prepare.map((line) => line[lang]).join(' ')}</p>
            <p className="tag"><Icon name="file" size={16} />{t('askFromPlan')}</p>
          </div>}
        </div>
      </div>
    </div>
  );
}

/** One follow-up as it stands on the clinic's list. */
function WorkRow({ group, tone, state, reason, children }: { group: string; tone: 'late' | 'plain' | 'done'; state?: TaskState; reason: string; children?: ReactNode }) {
  return (
    <div className="sm-work" data-tone={tone}>
      <h3>{group}</h3>
      <div>
        <p className="sm-work-person"><strong>Farida Khan</strong> <span>66 years, lives with family</span></p>
        <div className="sm-work-item">
          <Leaf date={EYE.due} tone={tone === 'done' ? 'done' : 'plain'} />
          <div>
            <h4>{EYE.task.title.en}</h4>
            {state && <p><span className="tag" data-tone={STATE[state].tone}>{STATE[state].text}</span></p>}
            <p>{reason}</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

function CoordinatorStep({ story, lang, act }: { story: Story; lang: UiLang; act: Act }) {
  const [open, setOpen] = useState(false);
  const [how, setHow] = useState<TravelHow>('clinic');
  const field = useRef<HTMLSelectElement>(null);
  useEffect(() => { if (open) field.current?.focus(); }, [open]);
  const arranged = story.travel;

  return arranged ? (
    <div className="sm-pair">
      <WorkRow group="Coming up" tone="plain" state="arranged" reason={travelText({ status: 'arranged', how: arranged, on: TRAVEL_DAY })} />
      <div className="sm-told">
        <h3>Farida now reads</h3>
        <p lang={lang}>{ui(lang, 'travelArranged', { date: longDate(TRAVEL_DAY, lang) })} {ui(lang, `travel_${arranged}`)}</p>
      </div>
    </div>
  ) : (
    <WorkRow group="Asked for help (1)" tone="late" reason="Needs help to travel.">
      {open ? (
        <form className="sm-travel" onSubmit={(e) => { e.preventDefault(); act({ travel: how }, `Travel arranged for ${longDate(TRAVEL_DAY)}. The patient can see it.`); }}>
          <label>How will they get there?
            <select ref={field} className="field" value={how} onChange={(e) => setHow(e.target.value as TravelHow)}>
              {travelWays.map((way) => <option key={way} value={way}>{TRAVEL[way]}</option>)}
            </select>
          </label>
          <button className="btn btn-pen">Save</button>
          <p>Saathi keeps track. It does not book a vehicle.</p>
        </form>
      ) : <button type="button" className="btn btn-pen" onClick={() => setOpen(true)}>Arrange travel</button>}
    </WorkRow>
  );
}

function ConfirmStep({ story, act, ...view }: PatientView & { story: Story; act: Act }) {
  const confirm = useRef<HTMLButtonElement>(null);
  const answered = useRef(false);
  useEffect(() => {
    if (!story.done || !answered.current) return;
    answered.current = false;
    confirm.current?.focus();
  }, [story.done]);
  const t = (key: UiKey) => ui(view.lang, key);

  return (
    <div className="sm-pair">
      <Phone {...view}>
        {story.done
          ? <p className="sm-phone-state" data-tone={story.confirmed ? 'done' : 'help'}><Icon name={story.confirmed ? 'check' : 'later'} size="1.4em" />{t(story.confirmed ? 'state_confirmed' : 'state_done_reported')}</p>
          : <div className="sm-phone-actions"><button type="button" className="btn btn-done" onClick={() => { answered.current = true; act({ done: true }, 'Farida says it is done. The clinic still sees “not confirmed”.', false); }}><Icon name="check" size="1.4em" />{t('iHaveDone')}</button></div>}
      </Phone>
      {story.confirmed
        ? <WorkRow group="Closed" tone="done" state="confirmed" reason="Checked by the clinic on 2 February." />
        : story.done
          ? <WorkRow group="Said done, not confirmed (1)" tone="late" state="done_reported" reason="The patient says this is done. Check and confirm.">
              <button ref={confirm} type="button" className="btn btn-done" onClick={() => act({ confirmed: true }, 'Confirmed. The clinic knows the outcome.')}>Confirm it was done</button>
            </WorkRow>
          : <WorkRow group="Coming up" tone="plain" state="arranged" reason="Due on Thursday, 4 February." />}
    </div>
  );
}

function ResultStep({ story, restart }: { story: Story; restart: () => void }) {
  return (
    <div className="sm-result">
      <div>
        <p className="sm-result-number">1 of 1</p>
        <p><strong>Known outcome.</strong> The eye check was due on {longDate(EYE.due)}, and the clinic knows it was done.</p>
        {story.review && <p>The follow-up visit is due on {longDate(REVIEW.due)}, so it does not count yet.</p>}
        <p>Without the last step, this task would be in “Clinic does not know yet”.</p>
      </div>
      <div>
        <h3>What the clinic can look back on</h3>
        <ol>
          <li><strong>Doctor</strong> approved the eye check.</li>
          <li><strong>Patient</strong> asked for help: {HELP.transport.toLowerCase()}.</li>
          <li><strong>Coordinator</strong> arranged it. {TRAVEL[story.travel ?? 'clinic']}.</li>
          <li><strong>Patient</strong> said it was done.</li>
          <li><strong>Clinic</strong> confirmed it.</li>
        </ol>
        <div className="flex flex-wrap gap-3">
          <a className="btn btn-pen min-h-12" href="#demo-sandbox">Go to the sandbox <Icon name="next" /></a>
          <button type="button" className="btn min-h-12" onClick={restart}>Restart tour</button>
        </div>
      </div>
    </div>
  );
}
