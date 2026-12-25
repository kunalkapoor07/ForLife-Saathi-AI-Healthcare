import { randomUUID } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import { startApp } from './helpers.ts';

const { call, stop } = startApp();
afterAll(stop);

it('keeps fictional reminder outcomes out of persistent workspaces', async () => {
  const account = await call(null, 'POST', '/api/accounts/register-clinic', {
    username: `clinic_${randomUUID().slice(0, 8)}`,
    password: 'Demo password 42!',
  }, { 'x-forwarded-for': randomUUID() });
  expect(account.status).toBe(201);

  const directory = await call(account.body.token, 'GET', '/api/workspace/clinics');
  expect(directory.status).toBe(200);
  const clinic = await call(account.body.token, 'POST', `/api/accounts/admin/clinic/${directory.body.clinics[0].id}/open`, {});
  expect(clinic.status).toBe(200);

  const result = await call(clinic.body.sessions.coordinator, 'POST', `/api/clinic/operations/reminders/${randomUUID()}/simulate`, { outcome: 'stop' });
  expect(result.status).toBe(403);
  expect(result.body.error.message).toBe('Reminder simulation is available only in demo workspaces.');
});
