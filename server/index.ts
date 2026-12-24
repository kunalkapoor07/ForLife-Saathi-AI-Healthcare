import { createApp } from './app.ts';
import { readConfig } from './config.ts';
import { createPool } from './db.ts';

/** The function that serverless hosts call. One pool per instance. */
const config = readConfig();
const app = createApp({ config, pool: createPool(config.databaseUrl) });

export default { fetch: (request: Request): Response | Promise<Response> => app.fetch(request) };
