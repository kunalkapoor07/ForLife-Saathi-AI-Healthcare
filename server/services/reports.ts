import type pg from 'pg';
import type { ClinicReport, ImportWarning, Localized, ReportDraft, ReportKind, ReportValue, ReportWarning } from '../../shared/types.ts';
import { explainReport, parseReport } from '../ai/report.ts';
import { audit } from '../audit.ts';
import type { StaffSession } from '../context.ts';
import { many, one, type Db } from '../db.ts';
import { AppError, notFound } from '../errors.ts';
import { assertRoom } from '../rateLimit.ts';
import { assertPatient } from './plans.ts';
import { lockTask, moveTask } from './tasks.ts';

interface ReportRow {
  id: string;
  patient_id: string;
  task_id: string | null;
  kind: ReportKind;
  raw_text: string;
  parsed: ReportValue[];
  warnings: ReportWarning[];
  draft_explanation: Localized;
  status: 'draft' | 'released';
  explanation: Localized | null;
  note: string | null;
  created_at: Date;
  released_at: Date | null;
}

const toReport = (r: ReportRow): ClinicReport => ({
  id: r.id,
  taskId: r.task_id,
  kind: r.kind,
  text: r.raw_text,
  values: r.parsed,
  warnings: r.warnings,
  draftExplanation: r.draft_explanation,
  status: r.status,
  explanation: r.explanation,
  note: r.note,
  createdAt: r.created_at.toISOString(),
  releasedAt: r.released_at?.toISOString() ?? null,
});

export async function patientReports(db: Db, session: StaffSession, patientId: string): Promise<ClinicReport[]> {
  const rows = await many<ReportRow>(
    db, 'select * from reports where patient_id = $1 and clinic_id = $2 order by created_at desc, id', [patientId, session.clinicId],
  );
  return rows.map(toReport);
}

type ReportInput = { kind: ReportKind; text: string; manual: boolean; importWarnings: ImportWarning[] };

function readText(input: ReportInput) {
  const imported: ReportWarning[] = [...new Set(input.importWarnings)];
  if (input.manual) return { values: [], warnings: imported, draftExplanation: { en: '', hi: '', kn: '' } };
  const { values, warnings } = parseReport(input.text);
  return { values, warnings: [...imported, ...warnings], draftExplanation: explainReport(values) };
}

/** A released report is what the patient read, so it never changes. */
async function lockDraft(tx: pg.PoolClient, session: StaffSession, reportId: string): Promise<ReportRow> {
  const report = await one<ReportRow>(tx, 'select * from reports where id = $1 and clinic_id = $2 for update', [reportId, session.clinicId]);
  if (!report) throw notFound('This report');
  if (report.status === 'released') throw new AppError('conflict', 'This report was already released.');
  return report;
}

/** Stores a report as a draft. With `manual`, nothing is parsed and the doctor writes the text. */
export async function addReport(
  tx: pg.PoolClient, session: StaffSession, patientId: string,
  input: ReportInput & { taskId?: string | undefined },
): Promise<ReportDraft> {
  await assertPatient(tx, session, patientId);
  await assertRoom(tx, 'reports', session, patientId);
  if (input.taskId) {
    const task = await lockTask(tx, session, input.taskId);
    if (task.patient_id !== patientId) throw notFound('This task');
    if (task.kind !== 'test') throw new AppError('bad_request', 'taskId: only a test can have a report.');
    if (task.state !== 'report_received') await moveTask(tx, session, task, 'report_received');
  }
  const { values, warnings, draftExplanation } = readText(input);
  const row = await one<{ id: string }>(
    tx,
    `insert into reports (clinic_id, patient_id, task_id, kind, raw_text, parsed, warnings, draft_explanation, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
    [
      session.clinicId, patientId, input.taskId ?? null, input.kind, input.text,
      JSON.stringify(values), JSON.stringify(warnings), JSON.stringify(draftExplanation), session.now,
    ],
  );
  await audit(tx, session, 'report.add', { patientId, taskId: input.taskId ?? null }, { kind: input.kind, values: values.length, manual: input.manual });
  return { reportId: row!.id, values, draftExplanation, warnings };
}

/** Reads corrected text into the same draft. The old values and explanation are replaced. */
export async function correctReport(
  tx: pg.PoolClient, session: StaffSession, reportId: string, input: ReportInput,
): Promise<ReportDraft> {
  const report = await lockDraft(tx, session, reportId);
  const { values, warnings, draftExplanation } = readText(input);
  await one(
    tx,
    'update reports set kind = $3, raw_text = $4, parsed = $5, warnings = $6, draft_explanation = $7 where id = $1 and clinic_id = $2',
    [reportId, session.clinicId, input.kind, input.text, JSON.stringify(values), JSON.stringify(warnings), JSON.stringify(draftExplanation)],
  );
  await audit(tx, session, 'report.correct', { patientId: report.patient_id, taskId: report.task_id }, { kind: input.kind, values: values.length, manual: input.manual });
  return { reportId, values, draftExplanation, warnings };
}

/** Removes a draft. Its test stays "report received", so it still waits for a report on the worklist. */
export async function discardReport(tx: pg.PoolClient, session: StaffSession, reportId: string): Promise<void> {
  const report = await lockDraft(tx, session, reportId);
  await one(tx, 'delete from reports where id = $1 and clinic_id = $2', [reportId, session.clinicId]);
  await audit(tx, session, 'report.discard', { patientId: report.patient_id, taskId: report.task_id }, { kind: report.kind });
}

/** Only now can the patient read it. Reading it is also the doctor's review of the test. */
export async function releaseReport(
  tx: pg.PoolClient, session: StaffSession, reportId: string,
  input: { explanation: Localized; note?: string | undefined; reviewedText: string },
): Promise<ClinicReport> {
  const report = await lockDraft(tx, session, reportId);
  if (input.reviewedText !== report.raw_text) {
    throw new AppError('conflict', 'The report text was corrected after you opened it. Open the draft again and check the new values.');
  }
  const row = await one<ReportRow>(
    tx,
    `update reports set status = 'released', explanation = $2, note = $3, released_at = $4, released_by = $5 where id = $1 returning *`,
    [reportId, JSON.stringify(input.explanation), input.note || null, session.now, session.staffId],
  );
  const unchanged = (['en', 'hi', 'kn'] as const).every((l) => input.explanation[l] === report.draft_explanation[l]);
  await audit(tx, session, 'report.release', { patientId: report.patient_id, taskId: report.task_id }, { edited: !unchanged });
  if (report.task_id) {
    const task = await lockTask(tx, session, report.task_id);
    if (task.state === 'report_received') await moveTask(tx, session, task, 'reviewed');
  }
  return toReport(row!);
}
