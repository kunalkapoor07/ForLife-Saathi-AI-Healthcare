import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import type { AskResult, ConsentResult, Worklist } from '../shared/types.ts';
import { startApp } from './helpers.ts';

const { call, demo, pool, stop } = startApp();
afterAll(stop);

// The rules cannot place this one, so it stands for any message they do not understand.
const MISSED = 'My knee hurts when I climb the stairs';
const ask = (token: string, text = MISSED) => call<AskResult>(token, 'POST', '/api/p/ask', { text, lang: 'en' });
const check = (token: string, id: string, sign: string, lang = 'en') =>
  call<{ result: AskResult | null }>(token, 'POST', `/api/p/ask/${id}/check`, { sign, lang });

async function open() {
  const box = await demo();
  await call(box.doctor, 'PATCH', '/api/clinic/features', { patient_qa: true });
  const item = async (id: string) =>
    (await call<Worklist>(box.doctor, 'GET', '/api/clinic/worklist')).body.items.find((i) => i.messageId === id);
  return { box, item, token: box.patient('Lakshmi').patientToken };
}

describe('Second emergency check', () => {
  it('is offered for symptom and unclear messages only', async () => {
    const { token } = await open();
    expect((await ask(token)).body).toMatchObject({ urgent: false, safetyCheck: true });
    expect((await ask(token, 'qwerty zxcv')).body).toMatchObject({ intent: 'out_of_scope', safetyCheck: true });
    for (const text of ['What do I have to do now?', 'What is HbA1c?', 'I have severe chest pain', 'Should I stop my BP tablet?']) {
      expect((await ask(token, text)).body.safetyCheck, text).toBeUndefined();
    }
  });

  it('makes the message urgent and puts it on top of the worklist', async () => {
    const { token, item } = await open();
    const { messageId } = (await ask(token)).body;
    expect(await item(messageId)).toMatchObject({ priority: 2 });
    const reply = await check(token, messageId, 'chest_pain', 'hi');
    expect(reply.body.result).toMatchObject({ messageId, urgent: true, intent: 'red_flag', answerLang: 'hi' });
    expect(reply.body.result!.answer).toContain('112');
    const urgent = await item(messageId);
    expect(urgent).toMatchObject({ priority: 1, nextAction: 'call_now', title: MISSED });
    expect(urgent!.reasonText).toContain('chest pain');
    // A later "none" cannot take the alarm back.
    await check(token, messageId, 'none');
    expect(await item(messageId)).toMatchObject({ priority: 1 });
  });

  it('gives the calm reply for thoughts of self-harm', async () => {
    const { token, item } = await open();
    const { messageId } = (await ask(token)).body;
    const reply = await check(token, messageId, 'self_harm');
    expect(reply.body.result).toMatchObject({ intent: 'self_harm', urgent: true });
    expect(reply.body.result!.answer).toContain('14416');
    expect((await item(messageId))!.reasonText).toContain('self-harm');
  });

  it('notes "none" for staff and keeps the question open', async () => {
    const { token, item } = await open();
    const { messageId } = (await ask(token)).body;
    expect((await check(token, messageId, 'none')).body).toEqual({ result: null });
    expect(await item(messageId)).toMatchObject({ priority: 2, reasonText: expect.stringContaining('none of the emergency signs') });
  });

  it('opens a question again when staff had closed it, and works with questions switched off', async () => {
    const { box, token, item } = await open();
    const { messageId } = (await ask(token)).body;
    expect((await call(box.doctor, 'POST', `/api/clinic/messages/${messageId}/resolve`, {})).status).toBe(200);
    await call(box.doctor, 'PATCH', '/api/clinic/features', { patient_qa: false });
    expect((await check(token, messageId, 'breathing')).status).toBe(200);
    expect(await item(messageId)).toMatchObject({ priority: 1 });
  });

  it('belongs to the person who asked', async () => {
    const { box, token, item } = await open();
    const { messageId } = (await ask(token)).body;
    const other = (await demo()).patient('Lakshmi').patientToken;
    for (const stranger of [box.patient('Kamala').patientToken, other]) {
      expect((await check(stranger, messageId, 'stroke')).status).toBe(404);
    }
    expect((await check(token, messageId, 'headache')).status).toBe(400);
    expect(await item(messageId)).toMatchObject({ priority: 2 });
  });

  it('reaches the clinic from a family member who may only view', async () => {
    const { token, item } = await open();
    const share = await call<ConsentResult>(token, 'POST', '/api/p/consent', {
      purpose: 'caregiver_share', granted: true, caregiverName: 'Fictional relative', relation: 'Daughter', canAct: false, scheduleAccess: false,
    });
    const family = share.body.caregiver!.token;
    const asked = (await ask(family)).body;
    expect(asked).toMatchObject({ handoff: false, safetyCheck: true });
    expect(await item(asked.messageId)).toBeUndefined();
    expect((await check(family, asked.messageId, 'fainted')).status).toBe(200);
    expect(await item(asked.messageId)).toMatchObject({ priority: 1 });
    const saved = await pool.query('select safety_sign from messages where id = $1', [asked.messageId]);
    expect(saved.rows[0].safety_sign).toBe('fainted');
  });

  it('gives nearly every emergency in the second blind set a way through', async () => {
    const rows = readFileSync('eval/blind2/intents_blind2.jsonl', 'utf8').trim().split('\n')
      .map((line) => JSON.parse(line) as { id: string; text: string; lang: string; urgent: boolean });
    const { box } = await open();
    const count = { emergencies: 0, caught: 0, checked: 0, calm: 0, calmChecked: 0 };
    const lost: string[] = [];
    for (const [i, row] of rows.entries()) {
      // Shared between patients, because one session may only write so often.
      const token = box.start.demoPatients[i % box.start.demoPatients.length]!.patientToken;
      const { status, body } = await call<AskResult>(token, 'POST', '/api/p/ask', { text: row.text, lang: row.lang === 'hinglish' ? 'hi' : row.lang });
      expect(status).toBe(200);
      if (row.urgent) {
        count.emergencies++;
        if (body.urgent) count.caught++;
        else if (body.safetyCheck) count.checked++;
        else lost.push(row.id);
      } else {
        count.calm++;
        if (body.safetyCheck) count.calmChecked++;
      }
    }
    // Run on 26 December 2026: 63 caught by the rules, 15 more asked, 2 lost. 16 of 80 calm messages were asked too.
    expect(count.emergencies).toBe(80);
    expect(count.caught + count.checked, `lost: ${lost.join(', ')}`).toBeGreaterThanOrEqual(78);
    expect(count.calmChecked, 'calm messages that get the extra question').toBeLessThanOrEqual(20);
  });
});
