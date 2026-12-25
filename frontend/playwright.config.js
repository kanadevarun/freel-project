import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E Configuration for LogisticsHQ MSC Commercial Schedules.
 * Validates real browser interactions, frontend-to-backend communication,
 * network inspection, and responsive viewports.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 45000,
  expect: {
    timeout: 10000,
  },
  fullyParallel: false, // Run deterministic sequential suites to protect test state
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [
    ['list'],
    ['html', { outputFolder: '../test-artifacts/playwright-report', open: 'never' }],
    ['json', { outputFile: '../test-artifacts/playwright-results.json' }],
  ],
  outputDir: '../test-artifacts/test-results',
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15000,
    navigationTimeout: 20000,
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
    // The shipping-line browser tests need the ocean screens, hidden by default in the air-first release.
    env: { VITE_FEATURE_OCEAN_CARRIERS: 'true' },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
});
