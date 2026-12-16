import { defineConfig, devices } from '@playwright/test';

/**
 * Serves the fixture on loopback, so the same command works on the host and
 * inside the container: localhost is local to whatever process starts the server.
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.FIXTURE_ORIGIN ?? 'http://localhost:8080',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // A fuzzer must notice a hung control instead of waiting forever for it.
    actionTimeout: 3_000,
    navigationTimeout: 5_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node scripts/fixture-server.mjs',
    url: process.env.FIXTURE_ORIGIN ?? 'http://localhost:8080',
    reuseExistingServer: !process.env.CI,
  },
});
