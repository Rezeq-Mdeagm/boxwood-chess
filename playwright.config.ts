import { defineConfig, devices } from '@playwright/test'

/** Set CHROMIUM_PATH to use a browser that is already installed instead of Playwright's own. */
const executablePath = process.env['CHROMIUM_PATH']
// Software drawing lets the 3D tests run on machines without a graphics card.
const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
const launchOptions = { args, ...(executablePath ? { executablePath } : {}) }
const baseURL = process.env['BASE_URL'] ?? 'http://localhost:4173'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 8000 },
  fullyParallel: true,
  workers: process.env['CI'] ? 1 : 2,
  reporter: [['list']],
  use: { baseURL, launchOptions, trace: 'retain-on-failure' },
  projects: [
    {
      name: 'phone',
      use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, launchOptions },
    },
    { name: 'computer', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, launchOptions } },
  ],
  ...(process.env['BASE_URL']
    ? {}
    : { webServer: { command: 'npm run preview -- --port 4173 --strictPort', url: baseURL, reuseExistingServer: true } }),
})
