import { defineConfig } from '@playwright/test';

const baseURL = (process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3100').replace(/\/$/, '');
const port = Number(new URL(baseURL).port || 3100);

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results-full',
  testMatch: 'full-stack.spec.ts',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  retries: 0,
  workers: 1,
  use: {
    baseURL,
    actionTimeout: 15_000,
    navigationTimeout: 25_000,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    launchOptions: {
      args: ['--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'],
    },
  },
  webServer: {
    command: `node e2e/support/full-server.mjs ${port}`,
    url: `${baseURL}/healthz`,
    timeout: 300_000,
    reuseExistingServer: true,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
