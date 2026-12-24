/**
 * Bundles everything into one file that needs no file system:
 *
 *   dist/index.mjs   server, SQL schema, model weights and the web app.
 *                    `export default { fetch }`, for serverless hosts.
 *   dist/node.mjs    a small Node server around it, for `npm start` and Docker.
 *
 * With --release the bundle is also copied to release/ with its SHA-256, so a
 * host can load it from the repository by a pinned URL and check it.
 *
 * Run `npm run build` to build the web app first.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'esbuild';
import { readStaticFiles } from '../server/embedded.ts';

const path = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const files = readStaticFiles(path('web/dist'));
if (!files['/index.html']) {
  console.error('web/dist/index.html is missing. Run "npm run build", or "npm run build:web" first.');
  process.exit(1);
}
const schemaSql = readFileSync(path('server/schema.sql'), 'utf8');
const pkg = JSON.parse(readFileSync(path('package.json'), 'utf8')) as { version: string };
// The version changes when any source or web file does, and only then.
const sources = ['server', 'shared'].flatMap((dir) =>
  readdirSync(path(dir), { recursive: true, encoding: 'utf8' }).filter((f) => /\.(?:ts|sql|json)$/.test(f)).sort().map((f) => readFileSync(path(`${dir}/${f}`))));
const hash = createHash('sha256').update(JSON.stringify(files));
for (const source of sources) hash.update(source);
const digest = hash.digest('hex').slice(0, 8);

/** Swaps server/embedded.ts for a module with the same exports and the contents inside. */
const embed: Plugin = {
  name: 'embed',
  setup(b) {
    b.onLoad({ filter: /server[\\/]embedded\.ts$/ }, () => ({
      loader: 'js',
      contents: [
        `export const version = ${JSON.stringify(`${pkg.version}+${digest}`)};`,
        `export const schemaSql = ${JSON.stringify(schemaSql)};`,
        `export const staticFiles = ${JSON.stringify(files)};`,
      ].join('\n'),
    }));
  },
};

rmSync(path('dist'), { recursive: true, force: true });
const result = await build({
  entryPoints: [path('server/index.ts')],
  outfile: path('dist/index.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  minify: true,
  keepNames: true,
  legalComments: 'none',
  plugins: [embed],
  external: ['pg-native', 'cloudflare:sockets'],
  // pg is CommonJS and calls require() for Node modules.
  banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
  metafile: true,
});
await build({
  entryPoints: [path('server/node.ts')],
  outfile: path('dist/node.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  plugins: [{ name: 'use-bundle', setup: (b) => void b.onResolve({ filter: /^\.\/index\.ts$/ }, () => ({ path: './index.mjs', external: true })) }],
});

const kb = (n: number) => `${Math.round(n / 1024)} KB`;
const web = Object.values(files).reduce((n, f) => n + f.base64.length, 0);
const size = Object.values(result.metafile.outputs)[0]!.bytes;
console.log(`dist/index.mjs ${kb(size)} (web app ${kb(web)} of it, ${Object.keys(files).length} files)`);

if (process.argv.includes('--release')) {
  if (!existsSync(path('release'))) mkdirSync(path('release'));
  copyFileSync(path('dist/index.mjs'), path('release/index.mjs'));
  const sha = createHash('sha256').update(readFileSync(path('release/index.mjs'))).digest('hex');
  writeFileSync(path('release/index.mjs.sha256'), `${sha}  index.mjs\n`);
  console.log(`release/index.mjs sha256 ${sha}`);
}
