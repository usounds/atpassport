import { defineConfig, devices } from '@playwright/test';

/**
 * See https://playwright.dev/docs/test-configuration.
 */
if (!process.env.E2E_TEST) {
  process.env.E2E_TEST = 'true';
}

const webServerCommand = process.env.E2E_COVERAGE === 'true'
  ? 'E2E_TEST=true E2E_COVERAGE=true pnpm exec next dev -p 3111 -H 0.0.0.0 --webpack'
  : process.env.E2E_PRODUCTION === 'true'
    // Use a local unreachable endpoint for the production OAuth regression test, which needs no database.
    ? 'E2E_TEST=true DYNAMODB_ENDPOINT=http://127.0.0.1:1 AWS_ACCESS_KEY_ID=e2e AWS_SECRET_ACCESS_KEY=e2e AWS_MAX_ATTEMPTS=1 pnpm exec next start -p 3111 -H 0.0.0.0'
    : 'E2E_TEST=true pnpm run dev --port 3111';

export default defineConfig({
  testDir: './e2e',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Use a single worker to avoid rate limiting in the backend (shared in-memory rate limiter) */
  workers: 1,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: process.env.CI
    ? [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]]
    : 'list',
  /* Shared settings for all the projects below. See https://playwright.dev/docs/test-use-options. */
  use: {
    /* Base URL to use in actions like `await page.goto('/')`. */
    baseURL: 'http://localhost:3111',

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
  },

  /* Configure projects for major browsers */
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },

    /* Test against mobile viewports. */
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
    },
    {
      name: 'Mobile Safari',
      use: { ...devices['iPhone 13'] },
    },
  ],

  /* Run your local dev server before starting the tests */
  webServer: {
    command: webServerCommand,
    url: 'http://localhost:3111',
    reuseExistingServer: false,
    timeout: 120 * 1000,
  },
});
