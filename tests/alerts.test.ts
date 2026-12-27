import { createPublicKey, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Acceptance, AlertSettings, AskResult, OpenAlert, OpenAlerts, Worklist } from '../shared/types.ts';
import type { Services } from '../server/context.ts';
import { isPushEndpoint, vapidHeader, type PushResult } from '../server/push.ts';
import { alertSecond, checkAlert, clinicIsClosed } from '../server/services/alerts.ts';
import { startApp, type Sandbox } from './helpers.ts';

const rung: string[] = [];
const planned: { messageId: string; seconds: number }[] = [];
const work: Promise<void>[] = [];
let answer: PushResult = 'sent';
let queueWorks = true;
const alerts = {
  push: async (_key: unknown, endpoint: string) => { rung.push(endpoint.split('/').at(-1)!); return answer; },
  background: (p: Promise<void>) => { work.push(p); },
  checkLater: async (messageId: string, seconds: number) => { if (!queueWorks) throw new Error('no queue'); planned.push({ messageId, seconds }); },
};
const { pool, call, demo, stop } = startApp(null, alerts);
const services = { pool, alerts } as unknown as Services;
afterAll(stop);
beforeEach(() => { rung.length = planned.length = 0; answer = 'sent'; queueWorks = true; });
const accept = (token: string, messageId: string) => call<{ accepted: Acceptance; error?: { message: string } }>(token, 'POST', `/api/clinic/alerts/${messageId}/accept`, {});
const settle = async () => { await Promise.all(work.splice(0)); };

const at = '/api/clinic';
const CHEST = 'I have chest pain right now';
const NO_HOURS = { hours: null, closedDays: [] as string[] };
const device = (name: string) => `https://fcm.googleapis.com/fcm/send/${name}`;

/** Doctor, coordinator and a second doctor, each with alerts on. */
async function clinic({ closed = false } = {}) {
  const box = await demo();
  const id = (await pool.query('select id from clinics where sandbox_id = $1', [box.start.sandboxId])).rows[0].id as string;
  const today = (await call(box.doctor, 'GET', '/api/me')).body.today as string;
  // The demo has opening hours, and this test must not depend on the time of day.
  await call(box.doctor, 'PUT', `${at}/operations/schedule`, { ...NO_HOURS, closedDays: closed ? [today] : [] });
  const tag = box.start.sandboxId.slice(0, 8);
  for (const role of ['doctor', 'coordinator'] as const) {
    expect((await call(box[role], 'POST', `${at}/alert-devices`, { endpoint: device(`${role}-${tag}`) })).status).toBe(201);
  }
  const { staff } = (await call<AlertSettings>(box.doctor, 'GET', `${at}/alert-settings`)).body;
  const person = (role: string) => staff.find((s) => s.role === role && s.ready)!.id;
  const save = (afterHoursId: string | null, secondId: string | null, waitMinutes = 10) => call(box.doctor, 'PUT', `${at}/alert-settings`, { afterHoursId, secondId, waitMinutes });
  const ask = async (text = CHEST, name = 'Farida') => {
    const r = await call<AskResult>(box.patient(name).patientToken, 'POST', '/api/p/ask', { text, lang: 'en', via: 'text' });
    await settle();
    return r.body;
  };
  const open = async () => (await call<{ alerts: OpenAlert[] }>(box.coordinator, 'GET', `${at}/alerts`)).body.alerts;
  const wait = (messageId: string, minutes: number) => pool.query('update urgent_alerts set raised_at = now() - make_interval(mins => $2) where message_id = $1', [messageId, minutes]);
  return { box, id, tag, person, save, ask, open, wait };
}
const check = (box: Sandbox, messageId: string, sign: string) => call(box.patient('Farida').patientToken, 'POST', `/api/p/ask/${messageId}/check`, { sign, lang: 'en' });

describe('who is rung', () => {
  it('rings everyone with alerts on during clinic hours, and plans the second alert', async () => {
    const { tag, ask, save } = await clinic();
    await save(null, null, 15);
    const reply = await ask();
    expect(rung.sort()).toEqual([`coordinator-${tag}`, `doctor-${tag}`]);
    expect(planned).toEqual([{ messageId: reply.messageId, seconds: 900 }]);
    expect(reply.clinicClosed).toBeUndefined();
  });

  it('rings only the named person after hours, and tells the patient the clinic is closed', async () => {
    const { tag, ask, save, person } = await clinic({ closed: true });
    await save(person('coordinator'), person('doctor'));
    expect((await ask()).clinicClosed).toBe(true);
    expect(rung).toEqual([`coordinator-${tag}`]);
  });

  it('rings everyone when the named person has no browser with alerts on', async () => {
    const { box, tag, ask, save, person } = await clinic({ closed: true });
    await save(person('coordinator'), null);
    await call(box.coordinator, 'POST', `${at}/alert-devices/remove`, { endpoint: device(`coordinator-${tag}`) });
    await ask();
    expect(rung).toEqual([`doctor-${tag}`]);
  });

  it('stays quiet for an ordinary question', async () => {
    const { ask, open } = await clinic();
    await ask('Can I take my tablet after food?');
    expect(rung).toEqual([]);
    expect(await open()).toEqual([]);
  });

  it('rings a patient’s first messages only, and still lists every one', async () => {
    const { ask, open } = await clinic();
    for (let i = 0; i < 8; i++) await ask();
    expect(rung).toHaveLength(12);
    expect(await open()).toHaveLength(8);
  });
});

describe('the second person', () => {
  it('is still rung when someone opened the message and left without accepting it', async () => {
    const { box, tag, ask, open, save, person, wait } = await clinic();
    await save(null, person('doctor'));
    const { messageId } = await ask();
    expect((await call(box.coordinator, 'POST', `${at}/alerts/${messageId}/open`, {})).status).toBe(200);
    rung.length = 0;
    await wait(messageId, 10);
    await checkAlert(services, messageId);
    expect(rung).toEqual([`doctor-${tag}`]);
    expect((await open()).map((a) => a.messageId)).toEqual([messageId]);
  });

  it('is rung once when nobody opens the message in time', async () => {
    const { tag, ask, save, person, wait } = await clinic();
    await save(null, person('doctor'));
    const { messageId } = await ask();
    rung.length = 0;
    await checkAlert(services, messageId);
    expect(rung).toEqual([]);
    await wait(messageId, 10);
    await Promise.all([checkAlert(services, messageId), checkAlert(services, messageId)]);
    expect(rung).toEqual([`doctor-${tag}`]);
  });

  it('is not rung when someone accepted or closed the message', async () => {
    const { box, ask, open, wait } = await clinic();
    const first = await ask();
    const second = await ask();
    expect((await open()).map((a) => a.messageId)).toEqual([first.messageId, second.messageId]);
    expect((await accept(box.coordinator, first.messageId)).status).toBe(200);
    await call(box.coordinator, 'POST', `${at}/messages/${second.messageId}/resolve`, {});
    expect(await open()).toEqual([]);
    rung.length = 0;
    for (const m of [first, second]) { await wait(m.messageId, 30); await checkAlert(services, m.messageId); }
    expect(rung).toEqual([]);
  });

  it('hears at once when the later check cannot be planned', async () => {
    const { tag, ask, save, person } = await clinic();
    await save(null, person('doctor'));
    queueWorks = false;
    await ask();
    expect(rung.sort()).toEqual([`coordinator-${tag}`, `doctor-${tag}`, `doctor-${tag}`]);
  });

  it('is rung by an open staff screen if the check was missed', async () => {
    const { ask, open, wait } = await clinic();
    const { messageId } = await ask();
    await wait(messageId, 30);
    rung.length = 0;
    expect((await open())[0]!.late).toBe(true);
    await settle();
    expect(rung).toHaveLength(2);
    await open();
    await settle();
    expect(rung).toHaveLength(2);
  });
});

describe('"I’ll handle this"', () => {
  const item = async (box: Sandbox, messageId: string) =>
    (await call<Worklist>(box.doctor, 'GET', `${at}/worklist`)).body.items.find((i) => i.messageId === messageId);
  const give = (token: string, messageId: string, ownerId: string, nextOn: string) => call(token, 'POST', `${at}/work/step`, { key: `message:${messageId}`, ownerId, nextOn });
  const audits = async (id: string, action: string) => (await pool.query('select actor_name from audit_log where clinic_id = $1 and action = $2', [id, action])).rowCount;

  it('gives the message to one of two people who press at the same moment, and tells the other who has it', async () => {
    const { box, id, ask } = await clinic();
    const { messageId } = await ask();
    const replies = await Promise.all([accept(box.doctor, messageId), accept(box.coordinator, messageId)]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
    const won = replies.find((r) => r.status === 200)!.body.accepted;
    expect(replies.find((r) => r.status === 409)!.body.error!.message).toBe(`${won.by.name} is already handling this.`);
    expect(await item(box, messageId)).toMatchObject({ accepted: { by: won.by }, owner: { id: won.by.id }, reason: 'red_flag_message' });
    expect(await audits(id, 'alert.accepted')).toBe(1);
  });

  it('may be pressed twice by the same person, also from an old tab', async () => {
    const { box, id, ask } = await clinic();
    const { messageId } = await ask();
    const first = await accept(box.doctor, messageId);
    const again = await Promise.all([accept(box.doctor, messageId), accept(box.doctor, messageId)]);
    for (const r of again) expect(r).toMatchObject({ status: 200, body: first.body });
    expect(await audits(id, 'alert.accepted')).toBe(1);
    await call(box.coordinator, 'POST', `${at}/messages/${messageId}/resolve`, {});
    const late = await accept(box.doctor, messageId);
    expect(late.status).toBe(409);
    expect(late.body.error!.message).toMatch(/has already closed this message/);
  });

  it('stops the second alert, and leaves the message on the list until it is closed', async () => {
    const { box, ask, open, wait } = await clinic();
    const { messageId } = await ask();
    await accept(box.coordinator, messageId);
    rung.length = 0;
    await wait(messageId, 60);
    for (let i = 0; i < 3; i++) await checkAlert(services, messageId);
    expect(await open()).toEqual([]);
    await settle();
    expect(rung).toEqual([]);
    expect(await item(box, messageId)).toBeDefined();
  });

  it('is not the same as looking, naming an owner or logging a call', async () => {
    const { box, tag, ask, open, save, person, wait } = await clinic();
    await save(null, person('doctor'));
    const { messageId } = await ask();
    const today = (await call(box.doctor, 'GET', '/api/me')).body.today as string;
    await call(box.coordinator, 'POST', `${at}/alerts/${messageId}/open`, {});
    expect((await give(box.coordinator, messageId, person('coordinator'), today)).body).toEqual({ ok: true });
    const task = (await box.detail('Farida')).tasks.find((t) => ['approved', 'understood', 'arranged', 'needs_help'].includes(t.state))!;
    expect((await call(box.coordinator, 'POST', `${at}/tasks/${task.id}/contact`, { channel: 'call', outcome: 'no_answer' })).status).toBeLessThan(300);
    const waiting = await item(box, messageId);
    expect(waiting!.owner!.id).toBe(person('coordinator'));
    expect(waiting!.accepted).toBeUndefined();
    rung.length = 0;
    await wait(messageId, 10);
    // The queue may deliver the same check more than once.
    await Promise.all([checkAlert(services, messageId), checkAlert(services, messageId)]);
    await checkAlert(services, messageId);
    expect(rung).toEqual([`doctor-${tag}`]);
    expect((await open())[0]).toMatchObject({ messageId, late: true, openedBy: expect.any(String) });
  });

  it('keeps the first person responsible until a colleague accepts the handover', async () => {
    const { box, ask, person, wait } = await clinic();
    const { messageId } = await ask();
    const today = (await call(box.doctor, 'GET', '/api/me')).body.today as string;
    await accept(box.coordinator, messageId);
    expect((await give(box.coordinator, messageId, person('doctor'), today)).body).toEqual({ ok: true, offered: true });
    expect(await item(box, messageId)).toMatchObject({ owner: { id: person('coordinator') }, accepted: { by: { id: person('coordinator') }, offeredTo: { id: person('doctor') } } });
    const offers = async (token: string) => (await call<OpenAlerts>(token, 'GET', `${at}/alerts`)).body.offers;
    expect(await offers(box.doctor)).toEqual([{ messageId, from: expect.any(String) }]);
    expect(await offers(box.coordinator)).toEqual([]);
    expect((await accept(box.doctor, messageId)).body.accepted.by.id).toBe(person('doctor'));
    const taken = await item(box, messageId);
    expect(taken).toMatchObject({ owner: { id: person('doctor') }, accepted: { by: { id: person('doctor') } } });
    expect(taken!.accepted!.offeredTo).toBeUndefined();
    expect((await accept(box.coordinator, messageId)).status).toBe(409);
    rung.length = 0;
    await wait(messageId, 30);
    await checkAlert(services, messageId);
    expect(rung).toEqual([]);
  });

  it('starts again when the patient taps a new sign', async () => {
    const { box, ask, open } = await clinic();
    const { messageId } = await ask();
    await accept(box.doctor, messageId);
    expect(await open()).toEqual([]);
    rung.length = 0;
    await check(box, messageId, 'breathing');
    await settle();
    expect(rung).toHaveLength(2);
    expect(await open()).toHaveLength(1);
    expect((await accept(box.coordinator, messageId)).status).toBe(200);
  });

  it('does not count someone who no longer works at the clinic', async () => {
    const { box, id, ask, open, person } = await clinic();
    const { messageId } = await ask();
    await accept(box.doctor, messageId);
    const name = `left_${id.slice(0, 8)}`;
    await pool.query(`insert into accounts (sandbox_id, clinic_id, staff_id, role, username, password_hash, recovery_hash, name, phone, disabled_at)
      values ($1, $2, $3, 'doctor', $4, 'x', $4, 'Fictional doctor', '+910000000003', now())`, [box.start.sandboxId, id, person('doctor'), name]);
    expect(await open()).toHaveLength(1);
    expect((await accept(box.coordinator, messageId)).status).toBe(200);
  });

  it('is only for urgent messages of this clinic, and only for staff', async () => {
    const mine = await clinic();
    const other = await clinic();
    const { messageId } = await mine.ask();
    const ordinary = await mine.ask('Can I take my tablet after food?');
    expect((await accept(other.box.doctor, messageId)).status).toBe(404);
    expect((await accept(mine.box.doctor, ordinary.messageId)).status).toBe(404);
    expect((await accept(mine.box.patient('Farida').patientToken, messageId)).status).toBe(403);
    expect(await mine.open()).toHaveLength(1);
  });

  it('works for an urgent message from before alerts existed', async () => {
    const { box, ask, open } = await clinic();
    const { messageId } = await ask();
    await pool.query('delete from urgent_alerts where message_id = $1', [messageId]);
    expect((await accept(box.doctor, messageId)).status).toBe(200);
    expect((await item(box, messageId))!.accepted).toBeDefined();
    expect(await open()).toEqual([]);
  });

  it('says how many browsers can be rung', async () => {
    const { box, tag } = await clinic();
    const receivers = async () => (await call<OpenAlerts>(box.doctor, 'GET', `${at}/alerts`)).body.receivers;
    expect(await receivers()).toBe(2);
    for (const role of ['doctor', 'coordinator'] as const) await call(box[role], 'POST', `${at}/alert-devices/remove`, { endpoint: device(`${role}-${tag}`) });
    expect(await receivers()).toBe(0);
  });
});

describe('the buttons after an unclear message', () => {
  it('ring for a new sign, and not again for the same one', async () => {
    const { box, ask, open } = await clinic();
    const { messageId } = await ask('My knee hurts when I climb the stairs');
    expect(rung).toEqual([]);
    await check(box, messageId, 'breathing');
    await check(box, messageId, 'breathing');
    await settle();
    expect(rung).toHaveLength(2);
    await call(box.doctor, 'POST', `${at}/alerts/${messageId}/open`, {});
    await check(box, messageId, 'chest_pain');
    await settle();
    expect(rung).toHaveLength(4);
    expect(await open()).toHaveLength(1);
  });
});

describe('devices and settings', () => {
  it('forgets a browser that no longer accepts alerts', async () => {
    const { id, ask } = await clinic();
    answer = 'gone';
    await ask();
    expect((await pool.query('select 1 from alert_devices where clinic_id = $1', [id])).rowCount).toBe(0);
  });

  it('accepts only the browsers’ own push services', async () => {
    const { box } = await clinic();
    for (const endpoint of ['https://example.com/x', 'http://fcm.googleapis.com/x', 'https://169.254.169.254/', 'https://fcm.googleapis.com.example.com/x', 'https://fcm.googleapis.com:8080/x', 'https://a@fcm.googleapis.com/x', 'nonsense']) {
      expect(isPushEndpoint(endpoint)).toBe(false);
      expect((await call(box.doctor, 'POST', `${at}/alert-devices`, { endpoint })).status).toBe(400);
    }
    for (const endpoint of ['https://web.push.apple.com/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://wns2-pn1p.notify.windows.com/w/?token=a']) expect(isPushEndpoint(endpoint)).toBe(true);
  });

  it('keeps clinics and patients apart', async () => {
    const mine = await clinic();
    const other = await clinic();
    const { messageId } = await mine.ask();
    expect(rung.every((name) => name.endsWith(mine.tag))).toBe(true);
    await call(other.box.doctor, 'POST', `${at}/alerts/${messageId}/open`, {});
    expect(await mine.open()).toHaveLength(1);
    expect((await mine.save(other.person('doctor'), null)).status).toBe(404);
    expect((await call(other.box.doctor, 'POST', `${at}/alert-devices/test`, { endpoint: device(`doctor-${mine.tag}`) })).status).toBe(404);
    expect((await call(mine.box.patient('Farida').patientToken, 'GET', `${at}/alerts`)).status).toBe(403);
  });

  it('refuses one person for both places', async () => {
    const { save, person } = await clinic();
    expect((await save(person('doctor'), person('doctor'))).status).toBe(400);
  });
});

describe('what leaves the server', () => {
  it('is a signed, empty request that names no one', () => {
    const jwk = { kty: 'EC', crv: 'P-256', x: 'f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU', y: 'x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0', d: 'jpsQnnGQmL-YBIffH1136cspYG6-0iY7X1fCE9-E9LI' };
    const header = vapidHeader({ publicKey: 'PUB', privateJwk: jwk }, device('secret-address'), 'https://saathi.test', 1000);
    const [, token] = /^vapid t=(\S+), k=PUB$/.exec(header)!;
    const [head, body, signature] = token!.split('.') as [string, string, string];
    expect(JSON.parse(Buffer.from(body, 'base64url').toString())).toEqual({ aud: 'https://fcm.googleapis.com', exp: 44200, sub: 'https://saathi.test' });
    const { d: _, ...pub } = jwk;
    expect(verify('sha256', Buffer.from(`${head}.${body}`), { key: createPublicKey({ key: pub, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true);
  });

  it('uses the same topic in the code and in vercel.json', () => {
    const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
    const { topic } = config.functions['api/alert-check.mjs'].experimentalTriggers[0];
    expect(readFileSync(new URL('../server/alertHost.ts', import.meta.url), 'utf8')).toContain(`TOPIC = '${topic}'`);
  });
});

describe('closed or open', () => {
  it('follows the hours in India', async () => {
    const { box, id } = await clinic();
    await call(box.doctor, 'PUT', `${at}/operations/schedule`, { hours: { days: [1, 2, 3, 4, 5, 6], opens: '09:00', closes: '18:00' }, closedDays: [] });
    const closed = (iso: string) => clinicIsClosed(pool, id, new Date(iso));
    expect(await closed('2027-01-04T03:29:00Z')).toBe(true); // Monday 08:59
    expect(await closed('2027-01-04T03:30:00Z')).toBe(false); // 09:00
    expect(await closed('2027-01-04T12:29:00Z')).toBe(false); // 17:59
    expect(await closed('2027-01-04T12:30:00Z')).toBe(true); // 18:00
    expect(await closed('2027-01-03T06:30:00Z')).toBe(true); // Sunday
  });
  it('counts as open when no hours are set', async () => {
    const { box, id } = await clinic();
    await call(box.doctor, 'PUT', `${at}/operations/schedule`, NO_HOURS);
    expect(await clinicIsClosed(pool, id, new Date('2027-01-03T20:00:00Z'))).toBe(false);
  });
});

it('does nothing for a message that has no alert', async () => {
  await alertSecond(services, '00000000-0000-4000-8000-000000000000');
  expect(rung).toEqual([]);
});
