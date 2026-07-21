import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 60000, // 60 seconds per test
  expect: { timeout: 10000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // The stage server drops connections intermittently (ERR_CONNECTION_TIMED_OUT,
  // ERR_NETWORK_CHANGED, transient dsp_appError). Retry so a transient drop
  // self-recovers instead of failing the run. Override with RETRIES=0 to debug.
  retries: process.env.RETRIES !== undefined ? Number(process.env.RETRIES) : 2,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['html'],
    ['list'],
  ],
  use: {
    baseURL: 'https://chas-stage.collegehouses.upenn.edu/chasdatahub-demo/',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    // Bound every action so a missing modal/button fails in ~25s instead of
    // hanging until the (long) per-test timeout. Individual calls can still pass
    // a shorter timeout.
    actionTimeout: 25000,
  },
  webServer: undefined,
  projects: [
    {
      name: 'setup',
      testMatch: /.*setup\.spec\.js/,
      use: {
        headless: false,
        storageState: undefined,
      },
    },
    {
      name: 'chromium',
      testIgnore: /.*setup\.spec\.js/,
      use: {
        headless: false,
        storageState: 'auth.json',
      },
    },
  ],
});