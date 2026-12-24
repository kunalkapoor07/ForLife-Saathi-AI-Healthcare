import type pg from 'pg';
import type { AskResult, Intent, Lang } from '../../shared/types.ts';
import { answerFor } from '../ai/answers.ts';
import { classifyIntent } from '../ai/intent.ts';
import { pickIntent } from '../ai/llm/tasks.ts';
import { checkRedFlags } from '../ai/redflags.ts';
import { audit } from '../audit.ts';
import type { HomeSession, Services } from '../context.ts';
import { one, withTx } from '../db.ts';
import { AppError } from '../errors.ts';
import { assertRoom, isFull } from '../rateLimit.ts';
import { hasVoiceConsent, homeTasks, releasedReports } from './home.ts';

/** Answers one question. Never changes a task. */
export async function ask(
  services: Services, session: HomeSession, input: { text: string; lang: Lang; via: 'voice' | 'text'; taskId?: string | undefined },
): Promise<AskResult> {
  const { pool } = services;
  const flags = checkRedFlags(input.text);

  // An emergency is answered even when the feature is off or consent is missing.
  if (!flags.urgent) {
    if (!session.features.patient_qa) {
      throw new AppError('feature_off', 'Questions are switched off for this clinic. Please call the clinic.');
    }
    if (input.via === 'voice' && !(await hasVoiceConsent(pool, session))) {
      throw new AppError('consent_required', 'Please allow voice first.');
    }
  }

  const result = classifyIntent(input.text);
  let { intent, confidence } = result;
  let engine = 'rules';
  if (result.decidedBy === 'abstained' && services.config.llm) {
    const picked = await pickIntent(services, input.text);
    if (picked) {
      intent = picked;
      confidence = 0.6;
      engine = `llm:${services.config.llm.provider}`;
    }
  }

  const [tasks, reports] = await Promise.all([homeTasks(pool, session, input.lang), releasedReports(pool, session, input.lang)]);
  const answer = answerFor(intent, input.text, {
    lang: input.lang, phone: session.clinicPhone, tasks, reports, currentTaskId: input.taskId, abstained: result.decidedBy === 'abstained' && engine === 'rules',
  });
  const known = tasks.find((t) => t.id === input.taskId)?.id ?? answer.answerSource.taskId ?? null;
  const messageId = await withTx(pool, (tx) => saveMessage(tx, session, { ...input, taskId: known, intent, confidence, engine, ...answer }));

  return { messageId, intent, confidence: Math.round(confidence * 100) / 100, answerLang: input.lang, engine, ...answer };
}

/** Keeps the words only when a person at the clinic has to answer them. */
async function saveMessage(
  tx: pg.PoolClient,
  session: HomeSession,
  m: { text: string; lang: Lang; via: string; taskId: string | null; intent: Intent; confidence: number; engine: string; handoff: boolean; urgent: boolean },
): Promise<string> {
  if (m.urgent) {
    // An emergency always gets its answer and its place on the worklist.
    if (await isFull(tx, 'messages', session.clinicId)) {
      await one(tx, 'delete from messages where id = (select id from messages where clinic_id = $1 order by urgent, handoff, at limit 1)', [session.clinicId]);
    }
  } else {
    await assertRoom(tx, 'messages', session.clinicId);
  }
  const row = await one<{ id: string }>(
    tx,
    `insert into messages (clinic_id, patient_id, caregiver_id, task_id, body, lang, via, intent, confidence, engine, handoff, urgent, at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id`,
    [
      session.clinicId, session.patientId, session.caregiver?.id ?? null, m.taskId, m.handoff || m.urgent ? m.text : null,
      m.lang, m.via, m.intent, m.confidence, m.engine, m.handoff, m.urgent, session.now,
    ],
  );
  if (m.handoff || m.urgent) {
    await audit(tx, session, m.urgent ? 'question.urgent' : 'question.handoff', { patientId: session.patientId, taskId: m.taskId }, { intent: m.intent });
  }
  return row!.id;
}
