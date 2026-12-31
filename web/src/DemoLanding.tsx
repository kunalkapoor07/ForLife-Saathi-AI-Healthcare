import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LANG_NAME, UI_LANGS, ui, type UiKey, type UiLang } from '../../shared/i18n.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import type { HelpReason, TaskState, TravelHow } from '../../shared/types.ts';
import { HELP, KIND, STATE, TRAVEL, travelText, WHY_LEFT } from './clinic/words.ts';
import { longDate, month, parts, weekday } from './lib/dates.ts';
import { Link } from './lib/router.tsx';
import { MarketingFooter, MarketingHeader } from './Landing.tsx';
import { DEMO } from './patient/demoWords.ts';
import { Leaf } from './ui/common.tsx';
import { Icon, type IconName } from './ui/icons.tsx';
import { ShowcaseLauncher } from './ui/ShowcaseLauncher.tsx';

type Status = 'todo' | 'previewed' | 'active' | 'completed';
const STATUS: Record<Status, string> = { todo: 'Not started', previewed: 'Previewed', active: 'In progress', completed: 'Completed' };

const steps = [
  { actor: 'Doctor', you: 'You are the doctor', heading: 'Check the draft, then approve', text: 'Saathi drafted two tasks from this note. Include or remove each one, then approve.' },
  { actor: 'Patient', you: 'You are now the patient, Farida Khan', heading: 'Farida needs help', text: 'Farida opens a link, with no app and no password. Try another language or text size. Then press “I need help” and choose travel.' },
  { actor: 'Coordinator', you: 'You are now the clinic coordinator', heading: 'Arrange the travel', text: 'The request is on the clinic’s list, with its reason and one next step. Press “Arrange travel” and save.' },
  { actor: 'Confirmation', you: 'You are the patient, then the clinic', heading: 'Done is not yet confirmed', text: 'It is 2 February and Farida has been to the eye check. Answer for Farida first, then confirm for the clinic.' },
  { actor: 'Result', you: 'You are looking back, as the clinic', heading: 'The clinic knows what happened', text: 'It is 5 February. Of all the tasks that have come due, how many does the clinic know the outcome of?' },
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

/** The action that completes each stage. The result has none of its own: it is complete once everything before it is. */
const didStep = (s: Story): boolean[] => [s.approved, s.helped, !!s.travel, s.confirmed];

/** The story a later stage needs, filled in for a preview. It is only shown and never counted. */
function upTo(step: number, s: Story): Story {
  return {
    ...s,
    eye: step > 0 || s.eye,
    approved: step > 0 || s.approved,
    helped: step > 1 || s.helped,
    travel: s.travel ?? (step > 2 ? 'clinic' : null),
  };
}

/** What the stage before has just handed over. */
function handover(step: number, s: Story): string | null {
  const kept = [s.eye, s.review].filter(Boolean).length;
  return [
    null,
    `The doctor approved ${kept === 1 ? '1 task' : `${kept} tasks`}. Only now can Farida see ${kept === 1 ? 'it' : 'them'}.`,
    'Farida pressed “I need help” and chose travel. Nobody had to phone to find that out.',
    s.travel && `The coordinator arranged the travel: ${TRAVEL[s.travel].replace(/^./, (c) => c.toLowerCase())}.`,
    'The clinic checked and confirmed the eye check.',
  ][step] ?? null;
}

/** What is still missing before a stage can be played for real. */
const MISSING = ['The doctor has not approved the tasks yet.', 'Farida has not asked for help yet.', 'The travel is not arranged yet.', 'The clinic has not confirmed the eye check yet.'] as const;

export function DemoLanding() {
  const [step, setStep] = useState(0);
  const [story, setStory] = useState(start);
  /** Set while a stage is opened before its turn. Whatever is pressed changes this copy, not the story. */
  const [trial, setTrial] = useState<Story | null>(null);
  const [seen, setSeen] = useState<ReadonlySet<number>>(new Set([0]));
  const [lang, setLang] = useState<UiLang>('en');
  const [size, setSize] = useState(0);
  const [said, setSaid] = useState('');
  const [round, setRound] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const tour = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const current = steps[step]!;

  useEffect(() => { document.title = 'Guided demo | ForLife Saathi'; }, []);
  // The page arrives after its address, so the browser cannot go to the place in it by itself.
  useEffect(() => { if (location.hash === '#demo-sandbox') document.getElementById('demo-sandbox')?.scrollIntoView(); }, []);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    // The step bar comes to the top, so that the step and the button it asks for are on the screen together.
    heading.current?.focus({ preventScroll: true });
    tour.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [step, round]);

  const did = didStep(story);
  const missing = did.indexOf(false); // -1 once everything has happened
  /** The stage that the story is waiting for. */
  const turn = missing === -1 ? LAST : missing;
  const statusOf = (index: number): Status => {
    if (index === LAST ? missing === -1 && seen.has(LAST) : did[index]) return 'completed';
    if (index === turn && (index === step || (index === 3 && story.done))) return 'active';
    return seen.has(index) ? 'previewed' : 'todo';
  };
  const completed = steps.filter((_, index) => statusOf(index) === 'completed').length;

  function goTo(index: number) {
    if (index === step) return;
    moved.current = true;
    setTrial(index > turn && index < LAST ? upTo(index, story) : null);
    setSeen((s) => new Set(s).add(index));
    setSaid('');
    setStep(index);
  }
  function restart() {
    moved.current = true;
    setStory(start);
    setTrial(null);
    setSeen(new Set([0]));
    setLang('en');
    setSize(0);
    setSaid('');
    setStep(0);
    setRound((n) => n + 1);
  }
  /** Records what the visitor did and says so. When that ends the step, the pressed button is gone, so focus goes to the way on. */
  function act(change: Partial<Story>, message: string, endsStep = true) {
    if (trial) setTrial({ ...trial, ...change });
    else setStory((s) => ({ ...s, ...change }));
    setSaid(trial ? `Preview only, not counted. ${message}` : message);
    if (endsStep) next.current?.focus();
  }

  const shown = trial ?? story;
  const ready = step < turn; // this stage is complete, so the next one is played for real
  const following = steps[step + 1];
  const incomplete = step === LAST && missing !== -1;
  const handed = !trial && !incomplete && handover(step, story);
  const patient = { lang, setLang, size, setSize };

  return (
    <div className="saathi-marketing">
      <MarketingHeader demo />
      <main className="sm-container sm-demo">
        <h1>Follow one task from note to result</h1>
        <p className="sm-lead">Five short steps, about 90 seconds. You play every part. The patient is invented and nothing is sent.</p>

        <div className="sm-tour" ref={tour}>
          <nav aria-label="Demo steps">
            <ol className="sm-tour-steps">
              {steps.map(({ actor }, index) => {
                const status = statusOf(index);
                return (
                  <li key={actor}>
                    <button type="button" aria-current={step === index ? 'step' : undefined} data-status={status} onClick={() => goTo(index)}>
                      <span className="sm-tour-dot" aria-hidden="true">{status === 'completed' ? <Icon name="check" size={18} /> : status === 'previewed' ? <Icon name="eye" size={18} /> : index + 1}</span>
                      <span className="sm-tour-name">{actor} <small>{STATUS[status]}</small></span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
          <section className="sm-tour-panel" aria-labelledby="tour-step-heading">
            <p className="sm-step-count"><span>Step {step + 1} of {steps.length}: {current.actor}</span> <span className="tag" data-tone={statusOf(step) === 'completed' ? 'done' : statusOf(step) === 'previewed' ? 'quiet' : 'plain'}>{STATUS[statusOf(step)]}</span> <span className="sm-step-total">{completed} of {steps.length} completed</span></p>
            <h2 ref={heading} id="tour-step-heading" tabIndex={-1}>{incomplete ? 'The clinic does not know yet' : current.heading}</h2>
            {handed && <p className="sm-handover"><Icon name="check" />{handed}</p>}
            {(trial || incomplete) && (
              <div className="banner sm-preview">
                <Icon name="eye" />
                <div>
                  <p><strong>{incomplete ? 'The story is not finished.' : 'This is a preview.'}</strong> {MISSING[turn]} {trial && 'What you press here is not counted.'}</p>
                </div>
                <button type="button" className="btn" onClick={() => goTo(turn)}>Go to {steps[turn]!.actor}</button>
              </div>
            )}
            <p className="sm-step-text"><strong>{current.you}.</strong> {current.text}</p>

            {step === 0 && <DoctorStep story={shown} setStory={setStory} act={act} />}
            {step === 1 && <PatientStep key={`${round} ${!trial}`} {...patient} story={shown} act={act} say={setSaid} />}
            {step === 2 && <CoordinatorStep key={`${round} ${!trial}`} story={shown} lang={lang} act={act} />}
            {step === 3 && <ConfirmStep {...patient} story={shown} act={act} />}
            {step === LAST && <ResultStep story={story} statusOf={statusOf} />}

            <div className="sm-tour-foot">
              <p role="status">{said}</p>
              <div>
                {(step > 0 || story.approved || seen.size > 1) && <button type="button" className="btn btn-plain min-h-12" onClick={restart}>Restart tour</button>}
                {step > 0 && <button type="button" className="btn min-h-12" onClick={() => goTo(step - 1)}><Icon name="back" /> Back</button>}
                {following && <button ref={next} type="button" className={`btn min-h-12 sm-tour-next ${ready ? 'btn-pen' : ''}`} onClick={() => goTo(step + 1)}>
                  {!ready && <Icon name="eye" />}{ready ? 'Next step' : 'Preview'}: {following.actor} <Icon name="next" />
                </button>}
                {step === LAST && !incomplete && <a className="btn btn-pen min-h-12" href="#demo-sandbox">Go to the sandbox <Icon name="next" /></a>}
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

/** Beside the screen: what reaches the clinic, why it matters and what comes next. */
function Context({ gets, why, next }: { gets: ReactNode; why: string; next: string }) {
  return (
    <dl className="sm-context">
      <div><dt><Icon name="clinic" />What the clinic receives</dt><dd>{gets}</dd></div>
      <div><dt><Icon name="help" />Why it matters</dt><dd>{why}</dd></div>
      <div><dt><Icon name="next" />What happens next</dt><dd>{next}</dd></div>
    </dl>
  );
}

function DoctorStep({ story, setStory, act }: { story: Story; setStory: (change: (s: Story) => Story) => void; act: Act }) {
  const drafts = [{ ...EYE, id: 'eye' as const }, { ...REVIEW, id: 'review' as const }];
  const kept = drafts.filter((d) => story[d.id]).length;
  const removed = drafts.length - kept;
  return (
    <div className="sm-draft">
      <div className="sm-draft-note">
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
        <p className="mb-0 text-soft">{story.approved ? 'Farida can see the approved tasks now.' : 'Farida sees nothing until you approve.'}</p>
      </div>
    </div>
  );
}

/** The patient's screen in a phone, with the product's own words. */
function Phone({ lang, setLang, size, setSize, children }: PatientView & { children: ReactNode }) {
  const t = (key: UiKey, vars?: Record<string, string>) => ui(lang, key, vars);
  return (
    <div className="sm-phone" lang={lang} data-size={size}>
      <div className="page-leaf">
        <p className="page-leaf-strip">{t('next')}</p>
        <div className="sm-phone-body">
          <p className="sm-phone-date"><span>{parts(EYE.due).d}</span> {month(EYE.due, lang)}, {weekday(EYE.due, lang)}</p>
          <h3>{EYE.task.title[lang]}</h3>
          {children}
        </div>
      </div>
      <div className="sm-phone-tools">
        <div className="segmented" role="group" aria-label={t('changeLanguage')}>
          {UI_LANGS.map((l) => <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)}>{LANG_NAME[l]}</button>)}
        </div>
        <div className="segmented" role="group" aria-label={t('textSize')}>
          {sizes.map(({ key, sign }, i) => <button key={key} type="button" aria-pressed={i === size} onClick={() => setSize(i)}><span aria-hidden="true">{sign}</span><span className="sr-only">{t(key)}</span></button>)}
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
          <p className="sm-phone-state" data-tone="help"><Icon name="help" size="1.4em" />{DEMO[lang].state_needs_help}</p>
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
      <div className="sm-beside">
        <Context
          gets={story.helped
            ? <><strong>Farida Khan, eye check.</strong> <span className="tag" data-tone="late">{STATE.needs_help.text}</span> Needs help to travel.</>
            : 'Nothing yet. The clinic only knows that the task was sent.'}
          why="Without an answer, the clinic would find out only after the date has passed. The reason tells staff what to fix."
          next={story.helped ? 'The request stands on the coordinator’s list under “Asked for help”.' : 'When Farida asks for help, a coordinator sees it with its reason.'}
        />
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

  return (
    <div className="sm-pair sm-pair-work">
      {arranged
        ? <WorkRow group="Coming up" tone="plain" state="arranged" reason={travelText({ status: 'arranged', how: arranged, on: TRAVEL_DAY })} />
        : <WorkRow group="Asked for help (1)" tone="late" state="needs_help" reason="Needs help to travel.">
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
          </WorkRow>}
      <div className="sm-beside">
        {arranged && <div className="sm-told">
          <h3>Farida now reads</h3>
          <p lang={lang}>{ui(lang, 'travelArranged', { date: longDate(TRAVEL_DAY, lang) })} {ui(lang, `travel_${arranged}`)}</p>
        </div>}
        <Context
          gets="A task with a name, a reason and a due date, in one list with every other follow-up."
          why="An eye check that is not reached is not done. Travel can be solved while there is still time."
          next={arranged ? 'The eye check is still open. Arranged is not the same as done.' : 'Once it is saved, Farida sees the day and how to get there.'}
        />
      </div>
    </div>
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

  const stage = story.confirmed ? 2 : story.done ? 1 : 0;

  return (
    <div className="sm-pair">
      <Phone {...view}>
        {story.done
          ? <p className="sm-phone-state" data-tone={story.confirmed ? 'done' : 'help'}><Icon name={story.confirmed ? 'check' : 'later'} size="1.4em" />{t(story.confirmed ? 'state_confirmed' : 'state_done_reported')}</p>
          : <div className="sm-phone-actions"><button type="button" className="btn btn-done" onClick={() => { answered.current = true; act({ done: true }, 'Farida says it is done. The clinic still sees “not confirmed”.', false); }}><Icon name="check" size="1.4em" />{t('iHaveDone')}</button></div>}
      </Phone>
      <div className="sm-beside">
        <h3>On the clinic’s list</h3>
        {story.confirmed
          ? <WorkRow group="Closed" tone="done" state="confirmed" reason="Checked by the clinic on 2 February." />
          : story.done
            ? <WorkRow group="Said done, not confirmed (1)" tone="late" state="done_reported" reason="The patient says this is done. Check and confirm.">
                <button ref={confirm} type="button" className="btn btn-done" onClick={() => act({ confirmed: true }, 'Confirmed. The clinic knows the outcome.')}>Confirm it was done</button>
              </WorkRow>
            : <WorkRow group="Coming up" tone="plain" state="arranged" reason="Due on Thursday, 4 February." />}
        <h3 className="sm-proof-title">Three different things</h3>
        <ol className="sm-proof">
          {proof.map(({ icon, title, detail }, index) => (
            <li key={title} aria-current={index === stage ? 'true' : undefined}>
              <Icon name={icon} size={22} />
              <p><strong>{title}</strong> {detail} {index === stage && <span className="tag">Now</span>}</p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

const proof: { icon: IconName; title: string; detail: string }[] = [
  { icon: 'bell', title: 'A reminder', detail: 'tells Farida the date. The clinic learns nothing from it.' },
  { icon: 'people', title: 'A patient’s answer', detail: 'says that it is done. That is a report, not proof.' },
  { icon: 'shield', title: 'A confirmation', detail: 'means that the clinic checked. Only this closes the task.' },
];

/** Says only what the visitor really did. A stage that was opened early counts as previewed, not done. */
function ResultStep({ story, statusOf }: { story: Story; statusOf: (index: number) => Status }) {
  const lines: { who: string; index: number; did: string | false; not: string }[] = [
    { who: 'Doctor', index: 0, did: story.approved && 'approved the eye check.', not: 'has not approved the eye check.' },
    { who: 'Patient', index: 1, did: story.helped && `asked for help: ${HELP.transport.toLowerCase()}.`, not: 'has not asked for help.' },
    { who: 'Coordinator', index: 2, did: !!story.travel && `arranged it. ${TRAVEL[story.travel]}.`, not: 'has not arranged the travel.' },
    { who: 'Patient', index: 3, did: story.done && 'said it was done.', not: 'has not said that it is done.' },
    { who: 'Clinic', index: 3, did: story.confirmed && 'confirmed it.', not: 'has not confirmed it.' },
  ];
  return (
    <div className="sm-result">
      <div>
        <p className="sm-result-number" data-open={!story.confirmed || undefined}>{story.approved ? `${story.confirmed ? 1 : 0} of 1` : '0 tasks'}</p>
        {story.confirmed
          ? <p><strong>Known outcome.</strong> The eye check was due on {longDate(EYE.due)}, and the clinic knows it was done.</p>
          : !story.approved
            ? <p><strong>Nothing to count.</strong> No task was approved, so Farida was never asked to do anything.</p>
            : story.done
              ? <p><strong>Clinic does not know yet.</strong> Farida said it was done, but nobody at the clinic has confirmed it.</p>
              : <p><strong>Clinic does not know yet.</strong> The eye check was due on {longDate(EYE.due)}, and there is no answer about whether it was done.</p>}
        {story.approved && story.review && <p>The follow-up visit is due on {longDate(REVIEW.due)}, so it does not count yet.</p>}
        {story.confirmed && <p>Without the last step, this task would be in “Clinic does not know yet”.</p>}
      </div>
      <div>
        <h3>What happened in your tour</h3>
        <ol>
          {lines.map(({ who, index, did, not }, i) => (
            <li key={i} data-did={!!did || undefined}>
              <Icon name={did ? 'check' : 'later'} />
              <span><strong>{who}</strong> {did || not} {!did && statusOf(index) === 'previewed' && <span className="tag" data-tone="quiet">Only previewed</span>}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
