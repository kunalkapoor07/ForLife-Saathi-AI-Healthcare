import type { ClinicReport } from '../../../shared/types.ts';
import { longDate, parts } from '../lib/dates.ts';
import { resultRows } from '../lib/results.ts';

/** The numbers beside each other, and nothing more. What they mean is for the doctor. */
export function ResultsOverTime({ reports }: { reports: ClinicReport[] }) {
  const { days, rows } = resultRows(reports);
  if (rows.length === 0) return null;
  const years = new Set(days.map((d) => parts(d.on).y)).size > 1;
  return (
    <section aria-labelledby="results" className="mb-4">
      <h3 id="results" className="mt-0 mb-1 text-lg">Results over time</h3>
      <div className="clinic-results overflow-x-auto" tabIndex={0} role="region" aria-labelledby="results">
        <table>
          <thead><tr><th scope="col">Test</th>{days.map((d) => <th key={d.id} scope="col">{longDate(d.on)}{years ? ` ${parts(d.on).y}` : ''}</th>)}</tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.name}{row.unit && <span>{row.unit}</span>}</th>
                {row.values.map((v, at) => <td key={days[at]!.id}>{v ? <>{v.comparator}{v.value}</> : <><span aria-hidden="true">–</span><span className="sr-only">Not measured</span></>}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 mb-0 text-sm text-soft">From reports the doctor released. The date is the day the report was added here, not the day of the test.</p>
    </section>
  );
}
