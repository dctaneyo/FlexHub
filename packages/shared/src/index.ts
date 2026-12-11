export const APP_NAME = 'FlexHub'

/** Response body of GET /health. */
export interface HealthResponse {
  status: 'ok'
  app: typeof APP_NAME
  /** Whether the database answered a trivial query. The server stays up either way. */
  db: 'up' | 'down'
}

export * from './gridImport'
export * from './gridPaste'
export * from './names'
export * from './schedule'
export * from './sync/connection'
export * from './sync/hlc'
export * from './sync/merge'
export * from './sync/protocol'
export * from './sync/uuid'
