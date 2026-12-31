import { defineConfig } from '@playwright/test';

/**
 * Runs against a server that is already up (API + built web app), for example `npm start`.
 * Each test file starts one sandbox, which stays inside the server's limit of ten an hour.
 * A failed test makes Playwright start a new worker and one more sandbox, so use a fresh local database for repeated runs.
 */
export default defineConfig({
  testDir: '.',
  snapshotPathTemplate: '{testDir}/visual/{arg}-{platform}{ext}',
  outputDir: '../../test-results',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_URL ?? 'http://127.0.0.1:8787',
    viewport: { width: 1280, height: 900 },
    ...(process.env.E2E_CHROME ? { launchOptions: { executablePath: process.env.E2E_CHROME } } : {}),
    trace: 'retain-on-failure',
  },
});
