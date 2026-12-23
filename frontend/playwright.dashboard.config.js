import { defineConfig, devices } from '@playwright/test';

/**
 * Dashboard regression suite.
 *
 * Every finished dashboard section is checked twice:
 *   demo  – http://localhost:5173, signed in with "1-Click Review Access" (sample data in the browser)
 *   live  – http://localhost:5174, VITE_DEMO_MODE=false, real Go backend on :8080 (dev token, org 2)
 *
 * Run:  npm run test:dashboard            (both)
 *       npm run test:dashboard -- --project=demo
 * The live project needs the backend running (cd backend && go run ./cmd/server).
 */
export default defineConfig({
  testDir: './e2e/dashboard',
  timeout: 60000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: '../test-artifacts/dashboard-report', open: 'never' }]],
  outputDir: '../test-artifacts/dashboard-results',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 15000,
    navigationTimeout: 20000,
  },
  webServer: [
    { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: true, timeout: 60000 },
    {
      command: 'VITE_DEMO_MODE=false npx vite --port 5174 --strictPort',
      url: 'http://localhost:5174',
      reuseExistingServer: true,
      timeout: 60000,
    },
  ],
  projects: [
    {
      name: 'demo',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, baseURL: 'http://localhost:5173' },
      metadata: { mode: 'demo' },
    },
    {
      name: 'live',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, baseURL: 'http://localhost:5174' },
      metadata: { mode: 'live' },
    },
  ],
});
