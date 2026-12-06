import { defineConfig } from '@playwright/test'

const port = 4173

// Runs against the production build served by the real server, in your installed Chrome.
// Build first: `pnpm build` (the root `pnpm test:e2e` script does this for you).
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    channel: 'chrome',
    trace: 'retain-on-failure',
    // Most specs test the app itself, not the offline layer. The service worker shows a one-time
    // "works without a connection" toast on first install, which would land on top of whatever
    // those specs measure. pwa.spec.ts turns the service worker back on.
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'phone-light',
      use: {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        colorScheme: 'light',
      },
    },
    {
      name: 'phone-dark',
      use: {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        colorScheme: 'dark',
      },
    },
    {
      name: 'tablet-light',
      use: {
        viewport: { width: 820, height: 1180 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        colorScheme: 'light',
      },
    },
    {
      // A desktop browser with a mouse. The touch-only specs are left out.
      name: 'desktop-light',
      testMatch: /(shell|pwa)\.spec\.ts/,
      use: {
        viewport: { width: 1280, height: 800 },
        colorScheme: 'light',
      },
    },
  ],
  webServer: {
    command: 'pnpm --filter @flexhub/server start',
    cwd: '../..',
    url: `http://127.0.0.1:${port}/health`,
    env: { PORT: String(port) },
    reuseExistingServer: true,
    timeout: 30_000,
  },
})
