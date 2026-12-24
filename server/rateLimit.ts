import { createHmac } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import type { AppEnv, Services } from './context.ts';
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

/** The most rows one sandbox may hold, so a script cannot fill the database. */
export const CAPS = { plans: 100, reports: 100, messages: 300 } as const;

export async function isFull(db: Db, table: keyof typeof CAPS, clinicId: string): Promise<boolean> {
  const row = await one<{ n: number }>(db, `select count(*)::int as n from ${table} where clinic_id = $1`, [clinicId]);
  return row!.n >= CAPS[table];
}

export async function assertRoom(db: Db, table: keyof typeof CAPS, clinicId: string): Promise<void> {
  if (await isFull(db, table, clinicId)) {
    throw new AppError('rate_limited', `This demo clinic already has ${CAPS[table]} ${table}. Please start a new demo.`);
  }
}
