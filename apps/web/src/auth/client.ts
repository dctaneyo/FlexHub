/** Set once this device has signed in, so the app opens with no connection afterward. */
export const SIGNED_IN_KEY = 'flexhub.signedIn'

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>

export type StatusResult =
  | { kind: 'known'; setupRequired: boolean; setupAvailable: boolean; signedIn: boolean }
  /** No answer, or a server error. Says nothing about whether the device is signed in. */
  | { kind: 'unreachable' }

export type SignInResult =
  | { kind: 'signed-in' }
  | { kind: 'wrong-pin'; triesLeft: number }
  | { kind: 'locked'; retryAfterSeconds: number }
  | { kind: 'setup-required' }
  | { kind: 'unreachable' }
  | { kind: 'failed' }

export type SetupResult =
  | SignInResult
  | { kind: 'bad-code' }
  | { kind: 'already-set-up' }
  | { kind: 'setup-disabled' }

export interface AuthClientOptions {
  fetch?: typeof fetch
  storage?: Storage
}

interface Reply {
  status: number
  body: Record<string, unknown>
}

/** Talks to /api/auth. Every method resolves; none throws, so screens only handle outcomes. */
export function createAuthClient(options: AuthClientOptions = {}) {
  const send = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  const storage = options.storage ?? localStorage

  const remember = () => {
    try {
      storage.setItem(SIGNED_IN_KEY, '1')
    } catch {
      // Private mode can block storage. Sign-in still works for this visit.
    }
  }
  const forget = () => {
    try {
      storage.removeItem(SIGNED_IN_KEY)
    } catch {
      // nothing to forget
    }
  }
  const remembered = () => {
    try {
      return storage.getItem(SIGNED_IN_KEY) === '1'
    } catch {
      return false
    }
  }

  async function call(path: string, init: RequestInit = {}): Promise<Reply | null> {
    try {
      const response = await send(`/api/auth/${path}`, {
        credentials: 'same-origin',
        cache: 'no-store',
        ...init,
      })
      let body: Record<string, unknown> = {}
      try {
        body = (await response.json()) as Record<string, unknown>
      } catch {
        // 204 and error pages have no JSON body
      }
      return { status: response.status, body }
    } catch {
      return null
    }
  }

  const post = (path: string, payload: unknown) =>
    call(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })

  function signInOutcome(reply: Reply | null): SignInResult {
    if (!reply) return { kind: 'unreachable' }
    const { status, body } = reply
    if (status === 200 || status === 201) {
      remember()
      return { kind: 'signed-in' }
    }
    if (status === 401 && body.error === 'wrong-pin') {
      return { kind: 'wrong-pin', triesLeft: Number(body.triesLeft ?? 0) }
    }
    if (status === 429)
      return { kind: 'locked', retryAfterSeconds: Number(body.retryAfterSeconds ?? 60) }
    if (status === 409 && body.error === 'setup-required') return { kind: 'setup-required' }
    return { kind: 'failed' }
  }

  return {
    remembered,
    forget,

    async status(): Promise<StatusResult> {
      const reply = await call('status')
      if (reply?.status !== 200) return { kind: 'unreachable' }
      const { setupRequired, setupAvailable, signedIn } = reply.body as Record<string, boolean>
      if (signedIn) remember()
      else forget()
      return {
        kind: 'known',
        setupRequired: !!setupRequired,
        setupAvailable: !!setupAvailable,
        signedIn: !!signedIn,
      }
    },

    async login(pin: string): Promise<SignInResult> {
      return signInOutcome(await post('login', { pin }))
    },

    async setup(setupCode: string, pin: string): Promise<SetupResult> {
      const reply = await post('setup', { setupCode, pin })
      if (reply?.status === 403 && reply.body.error === 'bad-code') return { kind: 'bad-code' }
      if (reply?.status === 409 && reply.body.error === 'already-set-up')
        return { kind: 'already-set-up' }
      if (reply?.status === 503 && reply.body.error === 'setup-disabled')
        return { kind: 'setup-disabled' }
      return signInOutcome(reply)
    },

    async logout(): Promise<void> {
      forget()
      await post('logout', {})
    },
  }
}

export type AuthClient = ReturnType<typeof createAuthClient>

/** "1 second", "5 minutes", "2 hours": a wait in words a person can act on. */
export function formatWait(seconds: number): string {
  const s = Math.max(1, Math.ceil(seconds))
  if (s < 60) return `${s} ${s === 1 ? 'second' : 'seconds'}`
  if (s < 3600) {
    const m = Math.ceil(s / 60)
    return `${m} ${m === 1 ? 'minute' : 'minutes'}`
  }
  const h = Math.ceil(s / 3600)
  return `${h} ${h === 1 ? 'hour' : 'hours'}`
}
