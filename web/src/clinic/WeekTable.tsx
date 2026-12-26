import type { ClinicWeek } from '../../../shared/types.ts';
import { longDate } from '../lib/dates.ts';

const RESULT: Record<ClinicWeek['result'], { text: string; tone: 'done' | 'late' | 'quiet' }> = {
  running: { text: 'Still running', tone: 'quiet' },
  kept: { text: 'On target', tone: 'done' },
  missed: { text: 'Below target', tone: 'late' },
  closed: { text: 'Clinic closed', tone: 'quiet' },
};

/** Used by the clinic and by the workspace admin, so both read the same numbers. */
export function WeekTable({ weeks, name }: { weeks: ClinicWeek[]; name: string }) {
  return (
    <>
      <div className="sheet overflow-x-auto" tabIndex={0} role="region" aria-label={`Weeks for ${name}`}>
        <table className="w-full min-w-[520px] border-collapse text-left">
          <thead><tr className="border-b border-line">{['Week from', 'Patients recommended', 'Cleared in two working days', 'Result'].map((h) => <th key={h} scope="col" className="p-3 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {weeks.map((w) => (
              <tr key={w.from} className="border-b border-line last:border-b-0">
                <th scope="row" className="p-3 font-normal">{longDate(w.from)}</th>
                <td className="p-3 tabular-nums">{w.recommended}</td>
                <td className="p-3 tabular-nums">{w.due ? `${w.onTime} of ${w.due}` : 'None due'}</td>
                <td className="p-3"><span className="tag" data-tone={RESULT[w.result].tone}>{RESULT[w.result].text}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="mt-2"><summary className="inline-flex min-h-11 items-center font-semibold text-pen">How a week is counted</summary>
        <p className="mt-0 max-w-[75ch]">A week is on target when the doctor approved a plan for at least one patient, and at least 80% of the items due for action were cleared within two working days. Items are help requests, late tasks, tasks said to be done, reports to read, questions, call backs and missed visits. Cleared means the outcome is known, or a named person has a next step with a date. Sign-ins do not count. Working days come from the clinic’s hours, or Monday to Saturday if none are set.</p>
      </details>
    </>
  );
}
