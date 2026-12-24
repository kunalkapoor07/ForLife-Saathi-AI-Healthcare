import { serve } from '@hono/node-server';
import handler from './index.ts';

/** A plain Node server, for local work, Docker and any normal host. */
const port = Number(process.env.PORT) || 8787;
const server = serve({ fetch: handler.fetch, port }, () => console.log(JSON.stringify({ event: 'listening', port })));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
