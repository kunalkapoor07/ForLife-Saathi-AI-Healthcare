import { afterAll, expect, it } from 'vitest';
import type { Metrics } from '../shared/types.ts';
import { addDays } from '../server/domain/dates.ts';
import { startApp } from './helpers.ts';

const { call, demo, stop } = startApp();
afterAll(stop);

it('shares schedules only with explicit patient consent and revokes access immediately', async () => {
  const workspace = await demo();
  const patient = workspace.patient('Farida');
  const base = '/api/p/operations';
  const today = (await call(workspace.doctor, 'GET', '/api/me')).body.today;
  const booking = await call(workspace.doctor, 'POST', '/api/clinic/operations/appointments', { patientId: patient.id, day: addDays(today, 1), slot: '10:00', purpose: 'follow_up' });
  expect(booking.status).toBe(201);
  const addFamily = (name: string, scheduleAccess: boolean) => call(patient.patientToken, 'POST', '/api/p/consent', {
    purpose: 'caregiver_share', granted: true, caregiverName: name, relation: 'daughter', scheduleAccess,
  });
  const limited = (await addFamily('Care plan only', false)).body.caregiver;
  const viewer = (await addFamily('Schedule viewer', true)).body.caregiver;

  expect((await call(limited.token, 'GET', base + '/appointments')).status).toBe(403);
  expect((await call(limited.token, 'GET', base + '/reminders')).status).toBe(403);
  const schedule = await call(viewer.token, 'GET', base + '/appointments');
  expect(schedule.status).toBe(200);
  expect(schedule.body.appointments).toHaveLength(1);
  expect(await workspace.home(viewer.token)).toMatchObject({ viewer: { scheduleAccess: true }, reports: [], canAct: false });
  expect((await call(viewer.token, 'GET', base + '/reminders')).status).toBe(200);
  expect((await call(viewer.token, 'POST', base + '/callback', {})).status).toBe(403);
  expect((await call(viewer.token, 'PUT', base + '/preferences', { consent: true, window: 'morning' })).status).toBe(403);

  expect((await call(patient.patientToken, 'POST', '/api/p/consent', { purpose: 'caregiver_share', granted: false, caregiverId: viewer.id })).status).toBe(200);
  expect((await call(viewer.token, 'GET', base + '/appointments')).status).toBe(401);
});

it('validates metrics dates and uses only the signed-in clinic’s selected period', async () => {
  const workspace = await demo();
  const patient = workspace.patient('Farida');
  const { today } = (await call(workspace.doctor, 'GET', '/api/me')).body;
  const start = addDays(today, -4);
  expect((await call(workspace.doctor, 'GET', `/api/clinic/metrics?from=${addDays(today, -99)}&to=${today}`)).status).toBe(400);
  expect((await call(workspace.doctor, 'GET', '/api/clinic/metrics?from=2026-02-31')).status).toBe(400);
  expect((await call(patient.patientToken, 'GET', '/api/clinic/metrics')).status).toBe(403);
  const result = await call<Metrics>(workspace.doctor, 'GET', `/api/clinic/metrics?from=${start}&to=${today}`);
  expect(result.status).toBe(200);
  expect(result.body.window).toEqual({ from: start, to: today });
  expect(result.body.operations.appointments).toMatchObject({ booked: 0, noShow: 0 });
  expect(result.body.operations.completion.every(day => day.date >= start && day.date <= today && day.confirmed <= day.due)).toBe(true);
  expect(JSON.stringify(result.body.operations)).not.toContain(patient.name);
});
