import { alertHost, queueHandler } from './alertHost.ts';
import { createApp } from './app.ts';
import { readConfig } from './config.ts';
import type { Services } from './context.ts';
import { createPool } from './db.ts';
import { checkAlert } from './services/alerts.ts';

/** The function that serverless hosts call. One pool per instance. */
const config = readConfig();
const services: Services = { config, pool: createPool(config.databaseUrl) };
const check = (messageId: string) => checkAlert(services, messageId);
services.alerts = alertHost(check);
const app = createApp(services);

/** Started by the host's queue, see api/alert-check.mjs. */
export const alertCheck = queueHandler(check);

export default { fetch: (request: Request): Response | Promise<Response> => app.fetch(request) };
