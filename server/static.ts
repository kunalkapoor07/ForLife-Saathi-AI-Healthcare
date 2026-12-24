import { gunzipSync } from 'node:zlib';
import type { Context } from 'hono';
import { staticFiles, type StaticFile } from './embedded.ts';
import { AppError } from './errors.ts';

/** Pages of the single-page app. Anything else without a file is a 404. */
const SPA_ROUTES = /^\/(?:$|clinic(?:\/|$)|p(?:\/|$)|(?:about|admin|login|signup|recover|demo-login|demo)\/?$)/;

const decoded = new Map<string, Buffer>();

function bytesOf(path: string, file: StaticFile, wantGzip: boolean): Buffer {
  const key = `${wantGzip}:${path}`;
  let bytes = decoded.get(key);
  if (!bytes) {
    const stored = Buffer.from(file.base64, 'base64');
    bytes = file.gzip && !wantGzip ? gunzipSync(stored) : stored;
    decoded.set(key, bytes);
  }
  return bytes;
}

/** Serves the web app from memory. */
export function serveStatic(c: Context): Response {
  const asked = c.req.path;
  const path = Object.hasOwn(staticFiles, asked) && asked !== '/' ? asked : SPA_ROUTES.test(asked) ? '/index.html' : null;
  const file = path ? staticFiles[path] : undefined;
  if (!path || !file) throw new AppError('not_found', 'This page does not exist.');

  const headers = new Headers({
    'content-type': file.type,
    etag: file.etag,
    vary: 'accept-encoding',
    // Vite puts a content hash in every name under /assets, so those never change.
    'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  if (c.req.header('if-none-match')?.includes(file.etag)) return new Response(null, { status: 304, headers });
  const gzip = file.gzip && /\bgzip\b/.test(c.req.header('accept-encoding') ?? '');
  if (gzip) headers.set('content-encoding', 'gzip');
  return new Response(new Uint8Array(bytesOf(path, file, gzip)), { headers });
}
