import type { ClinicReport, ReportValue } from '../../../shared/types.ts';

/** This many reports fit beside each other. */
const SHOWN = 4;
export interface ResultRow { key: string; name: string; unit: string | null; values: (ReportValue | undefined)[] }

/** One row for each test that was measured more than once, newest report last. A different unit is a different row, because the numbers cannot be compared. */
export function resultRows(reports: ClinicReport[]): { days: { id: string; on: string }[]; rows: ResultRow[] } {
  // Only what the doctor has released: a draft may still hold a number that was misread.
  const checked = reports.filter((r) => r.status === 'released' && r.values.length > 0).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const id = (v: ReportValue) => `${v.key}|${v.unit ?? ''}`;
  const count = new Map<string, number>();
  for (const report of checked) for (const key of new Set(report.values.map(id))) count.set(key, (count.get(key) ?? 0) + 1);
  const repeated = checked.filter((r) => r.values.some((v) => count.get(id(v))! > 1)).slice(-SHOWN);
  const rows = new Map<string, ResultRow>();
  repeated.forEach((report, at) => {
    for (const v of report.values) {
      if (count.get(id(v))! < 2) continue;
      const row = rows.get(id(v)) ?? { key: id(v), name: v.name, unit: v.unit, values: repeated.map(() => undefined) };
      row.values[at] ??= v;
      rows.set(row.key, row);
    }
  });
  return {
    days: repeated.map((r) => ({ id: r.id, on: new Date(r.createdAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) })),
    rows: [...rows.values()].filter((row) => row.values.filter(Boolean).length > 1),
  };
}
