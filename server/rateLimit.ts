import { createHmac } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import type { AppEnv, Services, Session } from './context.ts';
import { one, type Db } from './db.ts';
import { AppError } from './errors.ts';

export const LIMITS = {
  sandboxesPerIpPerHour: 10,
  /** For the whole demo, in case someone has many addresses. */
  sandboxesPerHour: 1000,
  writesPerMinute: 60,
  readsPerMinute: 300,
} as const;

/** Counts one use. Fixed window, stored in Postgres so it holds across instances. */
export async function takeToken(db: Db, key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const row = await one<{ count: number }>(
    db,
    `insert into rate_limits as r (key, window_start, count) values ($1, now(), 1)
     on conflict (key) do update set
       count = case when r.window_start < now() - make_interval(secs => $2) then 1 else r.count + 1 end,
       window_start = case when r.window_start < now() - make_interval(secs => $2) then now() else r.window_start end
     returning count`,
    [key, windowSeconds],
  );
  return row!.count <= limit;
}

/** A keyed hash, so stored values cannot be turned back into addresses. */
export function clientIpHash(c: Context, secret: string): string {
  // Our own proxy adds the last entry. Everything before it is whatever the caller sent.
  const forwarded = c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim();
  const ip = forwarded || c.req.header('x-real-ip') || 'unknown';
  return createHmac('sha256', secret).update(ip).digest('hex').slice(0, 32);
}

export function limitRequests(services: Services): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const reading = c.req.method === 'GET' || c.req.method === 'HEAD';
    const { sessionId } = c.get('session');
    const allowed = await takeToken(
      services.pool, `${reading ? 'read' : 'write'}:${sessionId}`, reading ? LIMITS.readsPerMinute : LIMITS.writesPerMinute, 60,
    );
    if (!allowed) throw new AppError('rate_limited', 'Too many requests in one minute. Please wait a little and try again.');
    await next();
  };
}

type Capped = 'plans' | 'reports' | 'messages';

/** The most rows one demo may hold, so a script cannot fill the database. */
export const DEMO_CAPS: Record<Capped, number> = { plans: 100, reports: 100, messages: 300 };

/**
 * The most a permanent clinic may add in one day in India. Nothing limits what it keeps.
 * Questions are counted for each patient, so one person cannot use up the clinic's day.
 */
export const DAILY_CAPS: Record<Capped, number> = { plans: 500, reports: 500, messages: 100 };

const isPermanent = async (db: Db, clinicId: string): Promise<boolean> =>
  (await one<{ persistent: boolean }>(db, 'select b.persistent from clinics c join sandboxes b on b.id = c.sandbox_id where c.id = $1', [clinicId]))!.persistent;

async function demoIsFull(db: Db, table: Capped, clinicId: string): Promise<boolean> {
  const row = await one<{ n: number }>(db, `select count(*)::int as n from ${table} where clinic_id = $1`, [clinicId]);
  return row!.n >= DEMO_CAPS[table];
}

export async function assertRoom(db: Db, table: Capped, session: Pick<Session, 'clinicId' | 'today'>, patientId: string): Promise<void> {
  const { clinicId, today } = session;
  if (!(await isPermanent(db, clinicId))) {
    if (await demoIsFull(db, table, clinicId)) {
      throw new AppError('rate_limited', `This demo clinic already has ${DEMO_CAPS[table]} ${table}. Please start a new demo.`);
    }
    return;
  }
  const questions = table === 'messages';
  const row = await one<{ n: number }>(
    db,
    `select count(*)::int as n from ${table}
     where clinic_id = $1 and ${questions ? 'patient_id = $3 and at' : '$3::uuid is not null and created_at'} >= $2::date::timestamp at time zone 'Asia/Kolkata'`,
    [clinicId, today, patientId],
  );
  if (row!.n < DAILY_CAPS[table]) return;
  throw new AppError('rate_limited', questions
    ? 'You have sent many questions today, so this one was not saved. Please phone the clinic. In an emergency, call 112.'
    : `This clinic has added ${DAILY_CAPS[table]} ${table} today, which is the daily limit. Please continue tomorrow.`);
}

/** An emergency is always saved. Only a full demo loses a made-up message for it; a real clinic never does. */
export async function makeRoomForUrgent(db: Db, clinicId: string): Promise<void> {
  if ((await isPermanent(db, clinicId)) || !(await demoIsFull(db, 'messages', clinicId))) return;
  await one(db, 'delete from messages where id = (select id from messages where clinic_id = $1 order by urgent, handoff, at limit 1)', [clinicId]);
}
