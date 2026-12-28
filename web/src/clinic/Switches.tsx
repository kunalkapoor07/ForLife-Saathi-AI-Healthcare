import type { FeatureKey } from '../../../shared/types.ts';
import { useAction } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { useClinic } from './ctx.tsx';

const FEATURES: Array<{ key: FeatureKey; name: string; does: string; not: string; off: string; trial?: string }> = [
  {
    key: 'plan_drafter', name: 'Plan drafter',
    does: 'Reads the consultation note and lists the tests, vaccines and visits it finds, each beside the sentence it came from.',
    not: 'Does not touch medicines or doses, does not add anything the note does not say, and does not send anything. The doctor approves every task.',
    off: 'You add tasks from a list by hand.',
  },
  {
    key: 'report_explainer', name: 'Report explainer',
    does: 'Reads values from a pasted report, compares each with the range printed on that report, and drafts a short explanation in English, Hindi and Kannada.',
    not: 'Does not say what a result means, does not name a condition and does not advise treatment. The patient sees nothing until the doctor releases it.',
    off: 'The doctor writes the explanation by hand.',
  },
  {
    key: 'patient_qa', name: 'Patient questions',
    does: 'Lets patients ask about their own approved tasks by voice or text: what, when, how to prepare, and how to get help.',
    not: 'Does not answer questions about medicines, symptoms or results. Those go to your list. It looks for emergency words and shows 112, but it can miss them.',
    trial: 'Keep this off in a pilot until a clinician has tested it. In our own tests it missed some emergency messages. The “Emergency? Call 112” line is on every patient screen and does not depend on this switch.',
    off: 'Patients see their tasks, a button to call the clinic and a button to ask for a call back.',
  },
];

export function Switches() {
  const { api, me, role, refreshMe, say } = useClinic();
  const act = useAction();
  return (
    <>
      <h1 className="m-0 text-3xl">AI switches</h1>
      <p className="mt-1 max-w-[70ch]">Each one works alone. Turn on only what you want. The task list, the patient page, phone calls and the printed card work with all three off.</p>
      <p className="max-w-[80ch] rounded-lg bg-wash px-4 py-3">
        {me.mode.llm ? `An AI model is connected (${me.mode.provider ?? 'provider not named'}). ${me.mode.freeText ? 'Demo workspaces may send it notes and typed questions. If it does not answer, fixed rules take over.' : me.mode.generalAnswers ? 'In demo workspaces it answers general questions that name no person, such as “what is a cell?”. Patients see that AI wrote the answer. Notes and personal questions are not sent to it.' : 'In demo workspaces it may choose which approved health passage to show. Notes and other questions are not sent to it.'}` : 'No outside AI model is connected in this demo. Drafting uses fixed rules, and questions are sorted by a small classifier that runs on our own server.'}
      </p>
      {role !== 'doctor' && <p><strong>Only the doctor can change these.</strong></p>}
      {act.error && <ErrorNote error={act.error} title="The switch did not change" />}
      <ul className="m-0 mt-5 list-none border-t-2 border-pen bg-white p-0">
        {FEATURES.map((f) => {
          const on = me.clinic.features[f.key];
          return (
            <li key={f.key} className="grid gap-x-8 gap-y-3 border-b border-line px-4 py-5 md:grid-cols-[200px_1fr]">
              <div>
                <h2 id={`f-${f.key}`} className="mt-0 mb-3 text-xl">{f.name}{f.trial && <span className="tag ml-2 align-middle" data-tone="late">Trial</span>}</h2>
                <button
                  role="switch" aria-checked={on} aria-labelledby={`f-${f.key}`} disabled={role !== 'doctor' || act.busy}
                  className="flex min-h-11 items-center gap-3 border-0 bg-transparent p-0 text-lg font-bold"
                  onClick={() => void act.run(async () => { await api.features({ [f.key]: !on }); await refreshMe(); say(`${f.name} is ${on ? 'off' : 'on'}.`); })}
                >
                  <span aria-hidden="true" className={`relative block h-8 w-14 rounded-full border-2 ${on ? 'border-leaf bg-leaf' : 'border-edge bg-white'}`}><span className={`absolute top-1 block size-5 rounded-full ${on ? 'right-1 bg-white' : 'left-1 bg-edge'}`} /></span>
                  {on ? 'On' : 'Off'}
                </button>
              </div>
              <dl className="m-0 grid gap-2">
                {f.trial && <div className="rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink"><dt className="font-bold">Before you turn it on</dt><dd className="m-0">{f.trial}</dd></div>}
                <div><dt className="font-bold">What it does</dt><dd className="m-0">{f.does}</dd></div>
                <div><dt className="font-bold">What it does not do</dt><dd className="m-0">{f.not}</dd></div>
                <div><dt className="font-bold">When it is off</dt><dd className="m-0">{f.off}</dd></div>
              </dl>
            </li>
          );
        })}
      </ul>
    </>
  );
}
