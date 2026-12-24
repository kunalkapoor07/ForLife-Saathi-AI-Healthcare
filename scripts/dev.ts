/** Runs the API (8787) and the web app (Vite) together. Ctrl+C stops both. */
import { spawn } from 'node:child_process';

const children = ['dev:api', 'dev:web'].map((script) => spawn('npm', ['run', script], { stdio: 'inherit', shell: process.platform === 'win32' }));
const stop = () => children.forEach((child) => child.kill('SIGTERM'));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const child of children) child.on('exit', (code) => {
  stop();
  process.exitCode = code ?? 0;
});
