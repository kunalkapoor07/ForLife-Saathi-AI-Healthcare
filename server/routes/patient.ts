import { Hono } from 'hono';
import * as z from 'zod';
import { ASK_KNOWLEDGE_TOPICS, LINK_DAYS, SAFETY_SIGNS } from '../../shared/types.ts';
import { homeOf, requireRole } from '../auth.ts';
import type { AppEnv, HomeSession, Services, Session } from '../context.ts';
import { one, withTx } from '../db.ts';
import { AppError, notFound } from '../errors.ts';
import { answerSafetyCheck, ask } from '../services/ask.ts';
import { addCaregiver, buildHome, changeCaregiver, homeTasks, renewCaregiverLink, revokeCaregivers, setVoiceConsent } from '../services/home.ts';
import { moveFromHome } from '../services/tasks.ts';
import { phoneSchema } from './accounts.ts';
import { check, idParam, readBody, zHelpReason, zLang, zNote, zUuid } from '../validate.ts';

function patientOf(session: Session): HomeSession {
  const home = homeOf(session);
  if (home.caregiver) throw new AppError('forbidden', 'Only the patient can decide who sees this plan.');
  return home;
}

/** What a patient or caregiver can do from their link. */
export function patientRoutes(services: Services) {
  const { pool } = services;
  const app = new Hono<AppEnv>();
  app.use('*', requireRole('patient', 'caregiver'));

  app.get('/home', async (c) => {
    const session = homeOf(c.get('session'));
    const lang = c.req.query('lang');
    return c.json(await buildHome(pool, session, lang ? check(zLang, lang) : session.language));
  });

  app.patch('/prefs', async (c) => {
    const session = homeOf(c.get('session'));
    const body = await readBody(c, z.strictObject({ language: zLang.optional(), textSize: z.enum(['normal', 'large', 'xlarge']).optional() }));
    // A caregiver changes their own screen, not the patient's.
    const [table, id] = session.caregiver ? ['caregivers', session.caregiver.id] : ['patients', session.patientId];
    const row = await one<{ language: string; text_size: string }>(
      pool,
      `update ${table} set language = coalesce($3, language), text_size = coalesce($4, text_size)
       where id = $1 and clinic_id = $2 returning language, text_size`,
      [id, session.clinicId, body.language ?? null, body.textSize ?? null],
    );
    return c.json({ language: row!.language, textSize: row!.text_size });
  });

  app.post('/tasks/:id/transition', async (c) => {
    const session = homeOf(c.get('session'));
    const id = idParam(c);
    const { to, ...options } = await readBody(c, z.strictObject({
      to: z.enum(['understood', 'arranged', 'needs_help', 'done_reported', 'done_elsewhere', 'declined', 'undo']),
      helpReason: zHelpReason.optional(),
      note: zNote.optional(),
    }));
    await withTx(pool, (tx) => moveFromHome(tx, session, id, to, options));
    const [task] = await homeTasks(pool, session, session.language, id);
    if (!task) throw notFound('This task');
    return c.json(task);
  });

  app.post('/ask', async (c) => {
    const body = await readBody(c, z.strictObject({
      text: z.string().trim().min(1, 'cannot be empty').max(1000, 'can be at most 1,000 characters'),
      lang: zLang, via: z.enum(['voice', 'text']).default('text'), taskId: zUuid.optional(),
      previousTopic: z.enum(ASK_KNOWLEDGE_TOPICS).optional(),
      previousMessageId: zUuid.optional(),
      previousQuestion: z.string().trim().min(1).max(1000).optional(),
    }));
    return c.json(await ask(services, homeOf(c.get('session')), body));
  });

  // No feature switch or consent check: this is how an emergency gets through.
  app.post('/ask/:id/check', async (c) => {
    const session = homeOf(c.get('session'));
    const id = idParam(c);
    const { sign, lang } = await readBody(c, z.strictObject({ sign: z.enum([...SAFETY_SIGNS, 'none']), lang: zLang }));
    return c.json({ result: await answerSafetyCheck(services, session, id, sign, lang) });
  });

  app.post('/consent', async (c) => {
    const session = homeOf(c.get('session'));
    const body = await readBody(c, z.strictObject({
      purpose: z.enum(['caregiver_share', 'voice']),
      granted: z.boolean(),
      caregiverId: zUuid.optional(),
      caregiverName: z.string().trim().min(1, 'cannot be empty').max(80, 'can be at most 80 characters').optional(),
      relation: z.string().trim().min(1, 'cannot be empty').max(40, 'can be at most 40 characters').optional(),
      canAct: z.boolean().default(false),
      scheduleAccess: z.boolean().default(false),
      phone: phoneSchema.optional(),
      linkDays: z.literal(LINK_DAYS).optional(),
    }));
    if (body.purpose === 'voice') return c.json(await withTx(pool, (tx) => setVoiceConsent(tx, session, body.granted)));

    patientOf(session);
    if (!body.granted) return c.json(await withTx(pool, (tx) => revokeCaregivers(tx, session, body.caregiverId)));
    const { caregiverName: name, relation } = body;
    if (!name || !relation) throw new AppError('bad_request', 'caregiverName and relation are needed.');
    return c.json(await withTx(pool, (tx) => addCaregiver(tx, session, { name, relation, canAct: body.canAct, scheduleAccess: body.scheduleAccess, phone: body.phone, linkDays: body.linkDays })), 201);
  });

  app.patch('/caregivers/:id', async (c) => {
    const session = patientOf(c.get('session'));
    const id = idParam(c);
    const rights = await readBody(c, z.strictObject({ canAct: z.boolean().optional(), scheduleAccess: z.boolean().optional(), phone: phoneSchema.nullable().optional() })
      .refine((b) => Object.values(b).some((v) => v !== undefined), 'Say what to change.'));
    return c.json(await withTx(pool, (tx) => changeCaregiver(tx, session, id, rights)));
  });

  app.post('/caregivers/:id/link', async (c) => {
    const session = patientOf(c.get('session'));
    const id = idParam(c);
    const { linkDays } = await readBody(c, z.strictObject({ linkDays: z.literal(LINK_DAYS).optional() }));
    return c.json(await withTx(pool, (tx) => renewCaregiverLink(tx, session, id, linkDays)), 201);
  });

  return app;
}
