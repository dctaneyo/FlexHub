export const APP_NAME = 'FlexHub'

/** Response body of GET /health. */
export interface HealthResponse {
  status: 'ok'
  app: typeof APP_NAME
  /** Whether the database answered a trivial query. The server stays up either way. */
  db: 'up' | 'down'
}

/** Messages the client sends over /ws. Task 7 replaces this with the real sync protocol. */
export type ClientMessage = { type: 'echo'; payload: string }

/** Messages the server sends over /ws. */
export type ServerMessage = { type: 'hello' } | { type: 'echo'; payload: string }

export function parseClientMessage(raw: string): ClientMessage | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null) return null
  const { type, payload } = value as { type?: unknown; payload?: unknown }
  if (type === 'echo' && typeof payload === 'string') return { type, payload }
  return null
}
