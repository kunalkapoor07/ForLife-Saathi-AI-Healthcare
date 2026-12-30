import type { ClinicWeek } from '../../../shared/types.ts';
import { longDate } from '../lib/dates.ts';

const RESULT: Record<ClinicWeek['result'], { text: string; tone: 'done' | 'late' | 'quiet' }> = {
  running: { text: 'Still running', tone: 'quiet' },
  kept: { text: 'On target', tone: 'done' },
  missed: { text: 'Below target', tone: 'late' },
  closed: { text: 'Clinic closed', tone: 'quiet' },
};

/** The column heading, repeated beside the value where the header row does not fit. */
const Small = ({ children }: { children: string }) => <span aria-hidden="true" className="text-soft sm:hidden">{children}</span>;

/** Used by the clinic and by the workspace admin, so both read the same numbers. */
export function WeekTable({ weeks, name }: { weeks: ClinicWeek[]; name: string }) {
  return (
    <>
      {/* On a phone each week becomes a small block. The roles keep it a table for screen readers when the display changes. */}
      <table role="table" aria-label={`Weeks for ${name}`} className="sheet block w-full border-separate border-spacing-0 text-left sm:table">
        <thead role="rowgroup" className="sr-only sm:not-sr-only sm:table-header-group"><tr role="row" className="block sm:table-row">{['Week from', 'Patients recommended', 'Cleared in two working days', 'Result'].map((h) => <th key={h} role="columnheader" scope="col" className="block w-px overflow-hidden sm:table-cell sm:w-auto sm:p-3 sm:font-semibold">{h}</th>)}</tr></thead>
        <tbody role="rowgroup" className="block sm:table-row-group">
          {weeks.map((w) => (
            <tr key={w.from} role="row" className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-t border-hair p-3 first:border-t-0 sm:table-row sm:p-0 sm:[&>*]:border-t sm:[&>*]:border-hair sm:[&>*]:p-3">
              <th role="rowheader" scope="row" className="font-semibold sm:font-normal">{longDate(w.from)}</th>
              <td role="cell" className="col-span-2 row-start-2 tabular-nums"><Small>Patients recommended: </Small>{w.recommended}</td>
              <td role="cell" className="col-span-2 row-start-3 tabular-nums"><Small>Cleared in two working days: </Small>{w.due ? `${w.onTime} of ${w.due}` : 'None due'}</td>
              <td role="cell" className="col-start-2 row-start-1"><span className="tag" data-tone={RESULT[w.result].tone}>{RESULT[w.result].text}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="mt-2"><summary className="inline-flex min-h-11 items-center font-semibold text-pen">How a week is counted</summary>
        <p className="mt-0 max-w-[75ch]">A week is on target when the doctor approved a plan for at least one patient, and at least 80% of the items due for action were cleared within two working days. Items are help requests, late tasks, tasks said to be done, reports to read, questions, call backs and missed visits. Cleared means the outcome is known, or a named person has a next step with a date. Sign-ins do not count. Working days come from the clinic’s hours, or Monday to Saturday if none are set.</p>
      </details>
    </>
  );
}
