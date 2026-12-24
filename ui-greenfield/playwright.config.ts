import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 45000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:43131',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'node scripts/build-brand.mjs && node scripts/build-covers.mjs && vite --host 127.0.0.1 --port 43131 --strictPort',
    url: 'http://127.0.0.1:43131',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
});
