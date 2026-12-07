import { defineConfig } from '@playwright/test'
import { E2E_SETUP_CODE, STATE_FILE } from './e2e/global-setup'

const mainPort = 4173
const firstRunPort = 4174

const phone = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
}

// Every server starts with an empty in-memory database, so each run is the same from the top.
const server = (port: number) => ({
  command: 'pnpm --filter @flexhub/server start',
  cwd: '../..',
  url: `http://127.0.0.1:${port}/health`,
  env: { PORT: String(port), SETUP_CODE: E2E_SETUP_CODE },
  reuseExistingServer: false,
  timeout: 30_000,
})

// Runs against the production build served by the real server, in your installed Chrome.
// Build first: `pnpm build` (the root `pnpm test:e2e` script does this for you).
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // A busy machine can make the first page load slow. Give assertions room, and retry once;
  // a test that only passes on retry is reported as "flaky", never hidden.
  expect: { timeout: 10_000 },
  retries: 1,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: `http://127.0.0.1:${mainPort}`,
    channel: 'chrome',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Most specs start as a returning user who has already signed in.
    storageState: STATE_FILE,
    // Most specs test the app itself, not the offline layer. The service worker shows a one-time
    // "works without a connection" toast on first install, which would land on top of whatever
    // those specs measure. pwa.spec.ts turns the service worker back on.
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'phone-light',
      testIgnore: /first-run\.spec\.ts/,
      use: { ...phone, colorScheme: 'light' },
    },
    {
      name: 'phone-dark',
      testIgnore: /first-run\.spec\.ts/,
      use: { ...phone, colorScheme: 'dark' },
    },
    {
      name: 'tablet-light',
      testIgnore: /first-run\.spec\.ts/,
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
      testMatch: /(shell|pwa|desktop)\.spec\.ts/,
      use: { viewport: { width: 1280, height: 800 }, colorScheme: 'light' },
    },
    {
      // A brand-new device on a brand-new server: the true first run, signed out.
      name: 'first-run',
      testMatch: /first-run\.spec\.ts/,
      use: {
        ...phone,
        colorScheme: 'light',
        baseURL: `http://127.0.0.1:${firstRunPort}`,
        storageState: { cookies: [], origins: [] },
      },
    },
  ],
  webServer: [server(mainPort), server(firstRunPort)],
})
