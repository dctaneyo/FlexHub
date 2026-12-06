export type ConnectionState = 'connecting' | 'connected' | 'offline'

/** The slice of the browser WebSocket API the monitor uses (also satisfied by test fakes). */
export interface SocketLike {
  send: (data: string) => void
  onmessage: ((event: { data: unknown }) => void) | null
  onclose: (() => void) | null
  onerror: (() => void) | null
  close: () => void
}

export interface ConnectionMonitorOptions {
  url: string
  createSocket?: (url: string) => SocketLike
  /** First retry delay in ms. Doubles on every failed attempt up to `maxDelayMs`. */
  baseDelayMs?: number
  maxDelayMs?: number
  /** Every message except the server's greeting. */
  onMessage?: (data: string) => void
  /** The server greeted us: the connection is usable. Fires on every (re)connect. */
  onConnected?: (hello: { version?: string }) => void
}

/**
 * Tracks whether the app can reach the server over its WebSocket, reconnecting with
 * exponential backoff. "Connected" means the server greeted us, not merely that the
 * socket opened. Task 7 replaces this with the full sync connection.
 */
export class ConnectionMonitor {
  private current: ConnectionState = 'connecting'
  private readonly listeners = new Set<() => void>()
  private socket: SocketLike | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private attempts = 0
  private running = false

  private readonly url: string
  private readonly createSocket: (url: string) => SocketLike
  private readonly baseDelayMs: number
  private readonly maxDelayMs: number
  private readonly onMessage?: (data: string) => void
  private readonly onConnected?: (hello: { version?: string }) => void

  constructor(options: ConnectionMonitorOptions) {
    this.url = options.url
    this.createSocket = options.createSocket ?? ((url) => new WebSocket(url) as SocketLike)
    this.baseDelayMs = options.baseDelayMs ?? 1000
    this.maxDelayMs = options.maxDelayMs ?? 15000
    this.onMessage = options.onMessage
    this.onConnected = options.onConnected
  }

  getState = (): ConnectionState => this.current

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  start() {
    if (this.running) return
    this.running = true
    this.connect()
  }

  stop() {
    this.running = false
    this.clearTimer()
    this.detachSocket()
  }

  /** The browser says the device lost its connection. Show it now instead of waiting for a timeout. */
  goOffline() {
    if (!this.running) return
    this.clearTimer()
    this.detachSocket()
    this.setState('offline')
    this.scheduleRetry()
  }

  /** Send a message. False when there is no live connection, so the caller can keep it queued. */
  send(data: string): boolean {
    if (this.current !== 'connected' || !this.socket) return false
    try {
      this.socket.send(data)
      return true
    } catch {
      return false
    }
  }

  /** Drop the current connection and start a new one now, even if it looks connected. */
  reconnect() {
    if (!this.running) return
    this.clearTimer()
    this.detachSocket()
    this.connect()
  }

  /** Reconnect immediately, e.g. when the browser reports it is back online. */
  retryNow() {
    if (!this.running || this.current === 'connected') return
    this.clearTimer()
    this.detachSocket()
    this.connect()
  }

  private connect() {
    this.setState('connecting')
    const socket = this.createSocket(this.url)
    this.socket = socket
    socket.onmessage = (event) => {
      if (this.socket !== socket) return
      const hello = parseHello(event.data)
      if (hello) {
        this.attempts = 0
        this.setState('connected')
        this.onConnected?.(hello)
      } else if (typeof event.data === 'string') {
        this.onMessage?.(event.data)
      }
    }
    const lost = () => {
      if (this.socket !== socket) return
      this.detachSocket()
      this.setState('offline')
      this.scheduleRetry()
    }
    socket.onclose = lost
    socket.onerror = lost
  }

  private scheduleRetry() {
    if (!this.running) return
    const delay = Math.min(this.baseDelayMs * 2 ** this.attempts, this.maxDelayMs)
    this.attempts += 1
    this.timer = setTimeout(() => {
      this.timer = null
      if (this.running) this.connect()
    }, delay)
  }

  private detachSocket() {
    const socket = this.socket
    this.socket = null
    if (!socket) return
    socket.onmessage = null
    socket.onclose = null
    socket.onerror = null
    try {
      socket.close()
    } catch {
      // already closed
    }
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  private setState(next: ConnectionState) {
    if (next === this.current) return
    this.current = next
    for (const listener of this.listeners) listener()
  }
}

function parseHello(data: unknown): { version?: string } | null {
  if (typeof data !== 'string') return null
  try {
    const value = JSON.parse(data) as { type?: unknown; version?: unknown }
    if (value.type !== 'hello') return null
    return typeof value.version === 'string' ? { version: value.version } : {}
  } catch {
    return null
  }
}
