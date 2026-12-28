import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Me } from '../shared/types.ts';
import { requireSession } from './auth.ts';
import { MODEL_VERSION } from './ai/classifier.ts';
import type { AppEnv, Services } from './context.ts';
import { errorCode, migrate, one, withTx } from './db.ts';
import { version } from './embedded.ts';
import { AppError } from './errors.ts';
import { log } from './log.ts';
import { clientIpHash, LIMITS, limitRequests, takeToken } from './rateLimit.ts';
import { accountRoutes } from './routes/accounts.ts';
import { workspaceRoutes, operationsRoutes, patientOperationsRoutes } from './routes/operations.ts';
import { clinicRoutes } from './routes/clinic.ts';
import { patientRoutes } from './routes/patient.ts';
import { patientAccessRoutes } from './routes/patientAccess.ts';
import { createSandbox } from './seed.ts';
import { serveStatic } from './static.ts';
import { MAX_BODY_BYTES, readBody } from './validate.ts';
import * as z from 'zod';

const CSP = [
  "default-src 'none'", "script-src 'self'", "worker-src 'self'", "style-src 'self'", "font-src 'self'", "img-src 'self' data:",
  "connect-src 'self'", "manifest-src 'self'", "media-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

const OCR_WORKER = /^\/assets\/worker\.min-[\w-]+\.js$/u;
const OCR_WORKER_CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'";

const HEADERS: Record<string, string> = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  // Links carry a token in the fragment. Fragments are never sent, and this keeps the path private too.
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'microphone=(self), camera=(), geolocation=(), payment=()',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
};

export function createApp(services: Services) {
  const { pool, config } = services;
  const app = new Hono<AppEnv>();

  // Run the schema once per instance. A failure is retried on the next request.
  let ready: Promise<void> | null = null;
  const ensureReady = () => (ready ??= migrate(pool, config.upgradeDatabase).catch((error) => {
    ready = null;
    log('db_not_ready', { code: errorCode(error) });
    throw error;
  }));

  app.use('*', async (c, next) => {
    const started = performance.now();
    c.set('requestId', randomUUID());
    await next();
    for (const [name, value] of Object.entries(HEADERS)) c.header(name, value);
    c.header('content-security-policy', OCR_WORKER.test(c.req.path) ? OCR_WORKER_CSP : CSP);
    c.header('x-request-id', c.get('requestId'));
    const api = c.req.path.startsWith('/api/');
    if (api || c.req.path === '/healthz') c.header('cache-control', 'no-store');
    // The route pattern, not the URL: ids stay out of the log.
    if (api) log('request', { id: c.get('requestId'), method: c.req.method, route: routeOf(c.req.path), status: c.res.status, ms: Math.round(performance.now() - started) });
  });

  app.onError((error, c) => {
    if (error instanceof AppError) return c.json(error.toJSON(), error.status);
    log('error', { id: c.get('requestId'), route: routeOf(c.req.path), code: errorCode(error) });
    return c.json(new AppError('internal', 'Something went wrong on our side. Please try again.').toJSON(), 500);
  });

  app.get('/healthz', async (c) => {
    const db = await ensureReady().then(() => one(pool, 'select 1')).then(() => true, () => false);
    return c.json({ ok: db, db, version, llm: config.llm !== null }, db ? 200 : 503);
  });

  app.use('/api/*', bodyLimit({
    maxSize: MAX_BODY_BYTES,
    onError: () => {
      throw new AppError('too_large', 'This text is too long. The limit is 64 KB.');
    },
  }));
  app.use('/api/*', async (_c, next) => {
    await ensureReady();
    await next();
  });

  app.post('/api/demo/start', async (c) => {
    const body=await readBody(c,z.strictObject({showcase:z.boolean().optional()}));
    const ip = clientIpHash(c, config.secret);
    const allowed =
      (await takeToken(pool, `demo:${ip}`, LIMITS.sandboxesPerIpPerHour, 3600)) &&
      (await takeToken(pool, 'demo:all', LIMITS.sandboxesPerHour, 3600));
    if (!allowed) throw new AppError('rate_limited', 'Too many demos were started from here. Please try again in an hour.');
    // Clean up here, so the demo needs no scheduled job.
    await pool.query('delete from sandboxes where not persistent and expires_at < now()');
    await pool.query(`delete from rate_limits where window_start < now() - interval '1 day'`);
    return c.json(await withTx(pool, (tx) => createSandbox(tx, ip, body.showcase)), 201);
  });

  app.route('/api/accounts',accountRoutes(services));
  app.route('/api/workspace', workspaceRoutes(services));
  app.use('/api/*', requireSession(services));
  app.use('/api/*', limitRequests(services));

  app.get('/api/me', (c) => {
    const s = c.get('session');
    const me: Me = {
      role: s.role,
      clinic: { id: s.clinicId, name: s.clinicName, phone: s.clinicPhone, features: s.features },
      ...('staffId' in s
        ? { user: { id: s.staffId, name: s.name } }
        : { patient: { id: s.patientId, name: s.patientName, language: s.language, textSize: s.textSize } }),
      ...(s.features.patient_qa ? { patientQaTrial: true as const } : {}),
      mode: {
        llm: config.llm !== null,
        freeText: config.llm?.freeText === true,
        ...(config.llm?.generalAnswers ? { generalAnswers: true } : {}),
        ...(config.llm ? { provider: config.llm.provider } : {}),
        engine: config.llm ? `llm:${config.llm.provider}` : `rules (classifier ${MODEL_VERSION})`,
      },
      today: s.today,
      expiresAt: s.expiresAt.toISOString(),
    };
    return c.json(me);
  });

  app.route('/api/clinic/operations', operationsRoutes(services));
  app.route('/api/clinic/access', patientAccessRoutes(services));
  app.route('/api/p/operations', patientOperationsRoutes(services));
  app.route('/api/clinic', clinicRoutes(services));
  app.route('/api/p', patientRoutes(services));
  app.all('/api/*', () => {
    throw new AppError('not_found', 'There is no such address in the API.');
  });
  app.get('*', serveStatic);
  return app;
}

/** "/api/clinic/tasks/3f2.../transition" -> "/api/clinic/tasks/:id/transition" */
const routeOf = (path: string): string => path.replace(/\/[0-9a-f-]{36}(?=\/|$)/gi, '/:id').slice(0, 80);
