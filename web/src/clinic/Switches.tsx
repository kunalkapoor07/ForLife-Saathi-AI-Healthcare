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
      <h2 className="mt-8 mb-1 text-xl">AI switches</h2>
      <p className="mt-0 mb-2 max-w-[75ch]"><strong>AI never sends a plan or a report. A doctor approves every task and every report before a patient sees it.</strong> Each switch works alone. The task list, the patient page, phone calls and the printed card work with all three off.</p>
      <p className="mt-0 max-w-[75ch] text-soft">
        {me.mode.llm ? `An AI model is connected (${me.mode.provider ?? 'provider not named'}). ${me.mode.freeText ? 'Demo workspaces may send it notes and typed questions. If it does not answer, fixed rules take over.' : me.mode.generalAnswers ? 'In demo workspaces it answers general questions that name no person, such as “what is a cell?”. Patients see that AI wrote the answer. Notes and personal questions are not sent to it.' : 'In demo workspaces it may choose which approved health passage to show. Notes and other questions are not sent to it.'}` : 'No outside AI model is connected in this demo. Drafting uses fixed rules, and questions are sorted by a small classifier that runs on our own server.'}
      </p>
      {role !== 'doctor' && <p><strong>Only the doctor can change these.</strong></p>}
      {act.error && <ErrorNote error={act.error} title="The switch did not change" />}
      <ul className="clinic-rows mt-4">
        {FEATURES.map((f) => {
          const on = me.clinic.features[f.key];
          return (
            <li key={f.key}>
              <div className="flex flex-wrap items-center justify-between gap-x-4">
                <h3 id={`f-${f.key}`} className="m-0 text-lg">{f.name}</h3>
                <button
                  role="switch" aria-checked={on} aria-labelledby={`f-${f.key}`} disabled={role !== 'doctor' || act.busy}
                  className="flex min-h-11 items-center gap-3 border-0 bg-transparent p-0 font-bold"
                  onClick={() => void act.run(async () => { await api.features({ [f.key]: !on }); await refreshMe(); say(`${f.name} is ${on ? 'off' : 'on'}.`); })}
                >
                  {on ? 'On' : 'Off'}
                  <span aria-hidden="true" className={`relative block h-8 w-14 rounded-full border-2 ${on ? 'border-leaf bg-leaf' : 'border-edge bg-white'}`}><span className={`absolute top-1 block size-5 rounded-full ${on ? 'right-1 bg-white' : 'left-1 bg-edge'}`} /></span>
                </button>
              </div>
              <p className="mt-0 mb-1 max-w-[80ch]">{f.does}</p>
              <p className="m-0 max-w-[80ch] text-soft">{f.not}</p>
              <p className="mt-1 mb-0 max-w-[80ch] text-soft"><strong>When it is off:</strong> {f.off}</p>
              {f.trial && <p className="mt-2 mb-0 max-w-[80ch] rounded-lg bg-marigold-wash px-3 py-2 text-marigold-ink"><strong>Trial.</strong> {f.trial}</p>}
            </li>
          );
        })}
      </ul>
    </>
  );
}
