import { afterAll, expect, it } from 'vitest';
import type { PatientDetail, ReportDraft } from '../shared/types.ts';
import { startApp } from './helpers.ts';

const { call, demo, stop } = startApp();
afterAll(stop);

const explanation = { en: 'Synthetic.', hi: 'काल्पनिक।', kn: 'ಕಾಲ್ಪನಿಕ.' };
const GOOD = 'HbA1c 7.2 % Reference range 4.0 - 5.6';

async function draftWithTypo() {
  const box = await demo();
  await call(box.doctor, 'PATCH', '/api/clinic/features', { report_explainer: true });
  const { id, patientToken } = box.patient('Lakshmi');
  const draft = await call<ReportDraft>(box.doctor, 'POST', `/api/clinic/patients/${id}/reports`, { kind: 'other', text: 'HbAlc 7.2 % Reference range 4.0 - 5.6' });
  expect(draft.body).toMatchObject({ values: [], warnings: ['no_values_found'] });
  const reports = async () => (await call<PatientDetail>(box.doctor, 'GET', `/api/clinic/patients/${id}`)).body.reports;
  return { box, patientToken, url: `/api/clinic/reports/${draft.body.reportId}`, reportId: draft.body.reportId, reports };
}

it('reads corrected text into the same draft, and the patient still sees nothing', async () => {
  const { box, patientToken, url, reportId, reports } = await draftWithTypo();
  const before = (await reports()).length;
  const fixed = await call<ReportDraft>(box.coordinator, 'PUT', url, { kind: 'hba1c', text: GOOD });
  expect(fixed.status).toBe(200);
  expect(fixed.body).toMatchObject({ reportId, warnings: [], values: [{ key: 'hba1c', value: 7.2, flag: 'above' }] });
  const saved = await reports();
  expect(saved).toHaveLength(before);
  expect(saved.find((r) => r.id === reportId)).toMatchObject({ kind: 'hba1c', text: GOOD, status: 'draft', values: [{ value: 7.2 }] });
  expect((await box.home(patientToken)).reports.some((r) => r.id === reportId)).toBe(false);
});

it('stops a doctor releasing text that was corrected after they opened it', async () => {
  const { box, url } = await draftWithTypo();
  await call(box.coordinator, 'PUT', url, { kind: 'hba1c', text: GOOD });
  const stale = await call(box.doctor, 'POST', `${url}/release`, { explanation, checked: true, reviewedText: 'HbAlc 7.2 % Reference range 4.0 - 5.6' });
  expect(stale.status).toBe(409);
  expect((await call(box.doctor, 'POST', `${url}/release`, { explanation, checked: true, reviewedText: GOOD })).status).toBe(200);
});

it('discards a draft but never changes a released report', async () => {
  const first = await draftWithTypo();
  expect((await call(first.box.doctor, 'DELETE', first.url)).status).toBe(200);
  expect((await first.reports()).some((r) => r.id === first.reportId)).toBe(false);
  expect((await call(first.box.doctor, 'DELETE', first.url)).status).toBe(404);

  const second = await draftWithTypo();
  await call(second.box.doctor, 'POST', `${second.url}/release`, { explanation, checked: true, reviewedText: 'HbAlc 7.2 % Reference range 4.0 - 5.6' });
  expect((await call(second.box.doctor, 'PUT', second.url, { kind: 'hba1c', text: GOOD })).status).toBe(409);
  expect((await call(second.box.doctor, 'DELETE', second.url)).status).toBe(409);
  expect((await second.reports()).find((r) => r.id === second.reportId)).toMatchObject({ status: 'released' });
});

it('releases only when the doctor confirms the check against the saved text', async () => {
  const { box, url, reportId, reports } = await draftWithTypo();
  const text = 'HbAlc 7.2 % Reference range 4.0 - 5.6';
  for (const body of [{ explanation }, { explanation, reviewedText: text }, { explanation, checked: false, reviewedText: text }, { explanation, checked: true }]) {
    expect((await call(box.doctor, 'POST', `${url}/release`, body)).status, JSON.stringify(body)).toBe(400);
  }
  expect((await reports()).find((r) => r.id === reportId)).toMatchObject({ status: 'draft' });
  expect((await call(box.coordinator, 'POST', `${url}/release`, { explanation, checked: true, reviewedText: text })).status).toBe(403);
});

it('keeps a scan warning on the draft until the text no longer comes from the scan', async () => {
  const { box, url, reportId, reports } = await draftWithTypo();
  const saved = async () => (await reports()).find((r) => r.id === reportId)!.warnings;
  await call(box.coordinator, 'PUT', url, { kind: 'hba1c', text: GOOD, importWarnings: ['scan_unclear', 'text_cut_off'] });
  expect(await saved()).toEqual(['scan_unclear', 'text_cut_off']);
  await call(box.coordinator, 'PUT', url, { kind: 'hba1c', text: GOOD, manual: true, importWarnings: ['read_from_scan'] });
  expect(await saved()).toEqual(['read_from_scan']);
  await call(box.coordinator, 'PUT', url, { kind: 'hba1c', text: GOOD });
  expect(await saved()).toEqual([]);
  expect((await call(box.coordinator, 'PUT', url, { kind: 'hba1c', text: GOOD, importWarnings: ['made_up'] })).status).toBe(400);
});
