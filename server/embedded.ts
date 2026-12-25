/**
 * Files the server needs at run time.
 *
 * In development they are read from disk. For production, scripts/build.ts
 * replaces this whole module with one that has the same exports and the file
 * contents inside it, so dist/index.mjs needs no file system.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export interface StaticFile {
  type: string;
  /** Gzip bytes, base64. Files that do not shrink are stored as they are. */
  base64: string;
  gzip: boolean;
  etag: string;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export const version = 'dev';
export const schemaSql = readFileSync(here('./schema.sql'), 'utf8');

/** URL path -> file, for everything Vite wrote to web/dist. */
export function readStaticFiles(root: string): Record<string, StaticFile> {
  if (!existsSync(root)) return {};
  const files: Record<string, StaticFile> = {};
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || entry.name.endsWith('.map')) continue;
    const path = join(entry.parentPath, entry.name);
    const raw = readFileSync(path);
    const zipped = gzipSync(raw, { level: 9 });
    const gzip = zipped.length < raw.length * 0.95;
    files['/' + relative(root, path).split('\\').join('/')] = {
      type: MIME[extname(entry.name)] ?? 'application/octet-stream',
      base64: (gzip ? zipped : raw).toString('base64'),
      gzip,
      etag: `"${createHash('sha256').update(raw).digest('base64url').slice(0, 20)}"`,
    };
  }
  return files;
}

export const staticFiles: Record<string, StaticFile> = readStaticFiles(here('../web/dist'));
