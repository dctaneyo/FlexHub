import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { request } from '@playwright/test'

export const E2E_SETUP_CODE = 'e2e-setup-code-0123456789'
export const E2E_PIN = '246810'
export const MAIN_URL = 'http://127.0.0.1:4173'
export const FIRST_RUN_URL = 'http://127.0.0.1:4174'
export const STATE_FILE = 'e2e/.auth/state.json'

/**
 * Creates the account on the main test server and saves a signed-in session, so every spec
 * starts as a returning user. The first-run spec uses its own fresh server instead.
 */
export default async function globalSetup() {
  const api = await request.newContext({ baseURL: MAIN_URL })
  let response = await api.post('/api/auth/setup', {
    data: { setupCode: E2E_SETUP_CODE, pin: E2E_PIN },
  })
  // A server left running from an earlier run already has the account.
  if (response.status() === 409)
    response = await api.post('/api/auth/login', { data: { pin: E2E_PIN } })
  if (!response.ok())
    throw new Error(`Could not sign in for e2e: ${response.status()} ${await response.text()}`)

  const state = await api.storageState()
  state.origins = [{ origin: MAIN_URL, localStorage: [{ name: 'flexhub.signedIn', value: '1' }] }]
  mkdirSync(dirname(STATE_FILE), { recursive: true })
  writeFileSync(STATE_FILE, JSON.stringify(state))
  await api.dispose()
}
