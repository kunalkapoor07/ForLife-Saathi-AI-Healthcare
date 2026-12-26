import type { ClinicFollowUp } from '../../../shared/types.ts';
import { call } from '../lib/http.ts';
import { useLoad } from '../lib/useLoad.ts';
import { ErrorNote } from '../ui/common.tsx';
import { WeekTable } from './WeekTable.tsx';

/** For the workspace admin: which clinics keep up, from work done and not from sign-ins. Counts only. */
export function ClinicsFollowUp({ token }: { token: string }) {
  const { data, error, reload } = useLoad(() => call<{ clinics: ClinicFollowUp[] }>('GET', '/api/workspace/review', token), [token]);
  if (error && !data) return <ErrorNote error={error} onRetry={() => void reload()} title="Clinic follow-up could not load" />;
  if (!data?.clinics.length) return null;
  const clinics = [...data.clinics].sort((a, b) => Number(b.drifting) - Number(a.drifting));
  return (
    <section aria-labelledby="follow-up">
      <h2 id="follow-up">How clinics keep up</h2>
      <p className="mt-0 text-soft">Counts only, with no patient names. A clinic below target three weeks in a row needs a visit, not a message.</p>
      {clinics.map((c) => (
        <details key={c.id} className="mb-3 rounded-xl border border-line bg-white p-4" open={c.drifting}>
          <summary className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1"><strong>{c.name}</strong><span>{c.open} open, {c.stuck} stuck</span>{c.drifting && <span className="tag" data-tone="late">Visit this clinic</span>}</summary>
          <div className="mt-3"><WeekTable weeks={c.weeks} name={c.name} /></div>
        </details>
      ))}
    </section>
  );
}
