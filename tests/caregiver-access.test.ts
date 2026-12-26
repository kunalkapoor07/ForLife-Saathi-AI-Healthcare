import { afterAll, describe, expect, it } from 'vitest';
import type { AskResult, Caregiver, ConsentResult, Lang } from '../shared/types.ts';
import { addDays } from '../server/domain/dates.ts';
import { startApp } from './helpers.ts';

const { call, demo, pool, stop } = startApp();
afterAll(stop);

async function family(rights: { canAct?: boolean; scheduleAccess?: boolean } = {}) {
  const box = await demo();
  const patient = box.patient('Farida');
  const shared = await call<ConsentResult>(patient.patientToken, 'POST', '/api/p/consent', {
    purpose: 'caregiver_share', granted: true, caregiverName: 'Fictional relative', relation: 'son', ...rights,
  });
  expect(shared.status).toBe(201);
  const { today } = (await call(box.doctor, 'GET', '/api/me')).body;
  return { box, patient, token: patient.patientToken, link: shared.body.caregiver!, today: today as string };
}

/** Everything a family link can ask for, with a body that is otherwise valid. */
const requests = (taskId: string): Array<[string, string, unknown?]> => [
  ['GET', '/api/me'],
  ['GET', '/api/p/home'],
  ['GET', '/api/p/operations/appointments'],
  ['GET', '/api/p/operations/reminders'],
  ['GET', '/api/p/operations/preferences'],
  ['PUT', '/api/p/operations/preferences', { consent: true, window: 'morning' }],
  ['POST', '/api/p/operations/callback', {}],
  ['POST', '/api/p/ask', { text: 'What do I have to do?', lang: 'en' }],
  ['PATCH', '/api/p/prefs', { language: 'hi' }],
  ['POST', `/api/p/tasks/${taskId}/transition`, { to: 'arranged' }],
  ['POST', '/api/p/consent', { purpose: 'voice', granted: true }],
];
const statuses = async (token: string, taskId: string) =>
  Promise.all(requests(taskId).map(async ([method, path, body]) => (await call(token, method, path, body)).status));

describe('family access', () => {
  it('is view only unless the patient says otherwise, and the server refuses every change', async () => {
    const { box, token, link, patient } = await family();
    const home = await box.home(link.token);
    expect(home).toMatchObject({ canAct: false, reports: [], caregivers: [], viewer: { scheduleAccess: false } });
    expect(home.tasks.length).toBeGreaterThan(0);
    expect(home.tasks.every((task) => task.allowed.length === 0)).toBe(true);
    const task = home.tasks[0]!.id;
    for (const to of ['understood', 'arranged', 'needs_help', 'done_reported', 'done_elsewhere', 'declined', 'undo']) {
      expect((await call(link.token, 'POST', `/api/p/tasks/${task}/transition`, { to })).status).toBe(403);
    }
    expect((await call(link.token, 'POST', '/api/p/operations/callback', {})).status).toBe(403);
    // Neither can they widen their own access, or read the clinic's side.
    expect((await call(link.token, 'PATCH', `/api/p/caregivers/${link.id}`, { canAct: true })).status).toBe(403);
    expect((await call(link.token, 'POST', `/api/p/caregivers/${link.id}/link`, {})).status).toBe(403);
    expect((await call(link.token, 'GET', `/api/clinic/patients/${patient.id}`)).status).toBe(403);
    expect((await box.home(token)).caregivers.find((c) => c.id === link.id)).toMatchObject({ canAct: false, scheduleAccess: false });
  });

  it('lets the patient give and take back each right, on the link that is already open', async () => {
    const { box, token, link } = await family();
    const change = (rights: object) => call<Caregiver>(token, 'PATCH', `/api/p/caregivers/${link.id}`, rights);
    const visits = async () => (await call(link.token, 'GET', '/api/p/operations/appointments')).status;

    expect((await change({ canAct: true })).body).toMatchObject({ canAct: true, scheduleAccess: false });
    const task = (await box.home(link.token)).tasks.find((x) => x.allowed.includes('arranged'))!;
    expect((await call(link.token, 'POST', `/api/p/tasks/${task.id}/transition`, { to: 'arranged' })).status).toBe(200);
    expect(await visits()).toBe(403);

    expect((await change({ scheduleAccess: true })).body).toMatchObject({ canAct: true, scheduleAccess: true });
    expect(await visits()).toBe(200);

    await change({ canAct: false, scheduleAccess: false });
    expect(await visits()).toBe(403);
    expect((await call(link.token, 'POST', `/api/p/tasks/${task.id}/transition`, { to: 'needs_help' })).status).toBe(403);
    expect((await box.home(link.token)).canAct).toBe(false);

    expect((await change({})).status).toBe(400);
    expect((await change({ canAct: true, name: 'x' })).status).toBe(400);
    expect((await box.detail('Farida')).audit.filter((a) => a.action === 'consent.change')).toHaveLength(3);
  });

  it('shuts every address at once when the patient stops sharing', async () => {
    const { box, token, link } = await family({ canAct: true, scheduleAccess: true });
    const task = (await box.home(link.token)).tasks.find((x) => x.allowed.includes('arranged'))!.id;
    const before = await statuses(link.token, task);
    expect(before.filter((status) => status === 401)).toEqual([]);
    expect(before.filter((status) => status === 200)).toHaveLength(10); // all but reminder consent, which is the patient's

    await call(token, 'POST', '/api/p/consent', { purpose: 'caregiver_share', granted: false, caregiverId: link.id });
    expect(new Set(await statuses(link.token, task))).toEqual(new Set([401]));
    expect((await call(token, 'PATCH', `/api/p/caregivers/${link.id}`, { canAct: true })).status).toBe(404);
    expect((await call(token, 'POST', `/api/p/caregivers/${link.id}/link`, {})).status).toBe(404);
    expect((await call(token, 'GET', '/api/p/home')).status).toBe(200);
  });

  it('stops every earlier link when a new one is made', async () => {
    const { box, token, link } = await family({ scheduleAccess: true });
    const renewed = await call<NonNullable<ConsentResult['caregiver']>>(token, 'POST', `/api/p/caregivers/${link.id}/link`, {});
    expect(renewed.status).toBe(201);
    expect((await call(link.token, 'GET', '/api/p/home')).status).toBe(401);
    expect(await box.home(renewed.body.token)).toMatchObject({ canAct: false, viewer: { scheduleAccess: true } });
    const listed = (await box.home(token)).caregivers.find((c) => c.id === link.id)!;
    expect(listed.linkExpiresAt).toBe(renewed.body.expiresAt);
    await pool.query("update sessions set expires_at = now() - interval '1 minute' where caregiver_id = $1", [link.id]);
    expect((await call(renewed.body.token, 'GET', '/api/p/home')).status).toBe(401);
    expect((await box.home(token)).caregivers.find((c) => c.id === link.id)!.linkExpiresAt).toBeNull();
  });

  it('lets a link work for 7 or 30 days in a real clinic, but never longer than a demo', async () => {
    const { box, token, link } = await family();
    const renew = (body: object) => call<NonNullable<ConsentResult['caregiver']>>(token, 'POST', `/api/p/caregivers/${link.id}/link`, body);
    const days = (at: string) => (Date.parse(at) - Date.now()) / 86_400_000;
    expect(days((await renew({ linkDays: 30 })).body.expiresAt)).toBeLessThanOrEqual(1);
    await pool.query("update sandboxes set persistent = true, expires_at = now() + interval '1 year' where id = $1", [box.start.sandboxId]);
    for (const linkDays of [7, 30]) expect(days((await renew({ linkDays })).body.expiresAt)).toBeCloseTo(linkDays, 1);
    // A page opened before the choice existed keeps the shorter link.
    expect(days((await renew({})).body.expiresAt)).toBeCloseTo(1, 1);
    expect((await renew({ linkDays: 365 })).status).toBe(400);
    // Stopping still ends a long link at once.
    const long = (await renew({ linkDays: 30 })).body.token;
    await call(token, 'POST', '/api/p/consent', { purpose: 'caregiver_share', granted: false, caregiverId: link.id });
    expect((await call(long, 'GET', '/api/p/home')).status).toBe(401);
  });

  it('keeps one patient away from another patient’s family', async () => {
    const { box, link } = await family();
    const other = box.patient('Lakshmi').patientToken;
    expect((await call(other, 'PATCH', `/api/p/caregivers/${link.id}`, { canAct: true })).status).toBe(404);
    expect((await call(other, 'POST', `/api/p/caregivers/${link.id}/link`, {})).status).toBe(404);
    const outside = (await demo()).patient('Farida').patientToken;
    expect((await call(outside, 'PATCH', `/api/p/caregivers/${link.id}`, { canAct: true })).status).toBe(404);
  });

  it('answers family in every language with only what was shared', async () => {
    const words: Record<Lang, { report: string; visit: string; denied: string; help: string }> = {
      en: { report: 'Read my latest report', visit: 'When is my next appointment?', denied: 'You do not have permission', help: 'I cannot travel. Who can help?' },
      hi: { report: 'मेरी रिपोर्ट पढ़िए', visit: 'मेरी अगली अपॉइंटमेंट कब है?', denied: 'अनुमति नहीं', help: 'मैं जा नहीं सकता। कौन मदद करेगा?' },
      kn: { report: 'ನನ್ನ ವರದಿಯನ್ನು ಓದಿ', visit: 'ನನ್ನ ಮುಂದಿನ ಭೇಟಿ ಯಾವಾಗ?', denied: 'ಅನುಮತಿ ಇಲ್ಲ', help: 'ನನಗೆ ಹೋಗಲು ಆಗುವುದಿಲ್ಲ. ಯಾರು ಸಹಾಯ ಮಾಡುತ್ತಾರೆ?' },
    };
    const { box, patient, token, link, today } = await family();
    await call(box.doctor, 'POST', '/api/clinic/operations/appointments', { patientId: patient.id, day: addDays(today, 2), slot: '10:00', purpose: 'consultation' });
    const ask = async (lang: Lang, text: string) => (await call<AskResult>(link.token, 'POST', '/api/p/ask', { text, lang })).body;
    for (const lang of ['en', 'hi', 'kn'] as const) {
      const w = words[lang];
      expect((await ask(lang, w.report)).answer).toContain(w.denied);
      expect((await ask(lang, w.visit)).answer).toContain(w.denied);
      const help = await ask(lang, w.help);
      expect(help.handoff).toBe(false);
      expect(help.suggestedAction?.type).not.toBe('transition');
    }
    await call(token, 'PATCH', `/api/p/caregivers/${link.id}`, { scheduleAccess: true });
    for (const lang of ['en', 'hi', 'kn'] as const) {
      expect((await ask(lang, words[lang].visit)).evidence?.[0]?.kind).toBe('appointments');
      expect((await ask(lang, words[lang].report)).answer).toContain(words[lang].denied);
    }
  });
});
