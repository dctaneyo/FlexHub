import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConnectionMonitor, type SocketLike } from './connection'

class FakeSocket implements SocketLike {
  sent: string[] = []
  send = (data: string) => {
    this.sent.push(data)
  }
  onmessage: SocketLike['onmessage'] = null
  onclose: SocketLike['onclose'] = null
  onerror: SocketLike['onerror'] = null
  closed = false
  close = () => {
    this.closed = true
  }
  greet() {
    this.onmessage?.({ data: JSON.stringify({ type: 'hello' }) })
  }
  drop() {
    this.onclose?.()
  }
}

function setup() {
  const sockets: FakeSocket[] = []
  const monitor = new ConnectionMonitor({
    url: 'ws://test/ws',
    createSocket: () => {
      const socket = new FakeSocket()
      sockets.push(socket)
      return socket
    },
    baseDelayMs: 1000,
    maxDelayMs: 4000,
  })
  return { monitor, sockets }
}

describe('ConnectionMonitor', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts as connecting and becomes connected only after the server greets', () => {
    const { monitor, sockets } = setup()
    monitor.start()
    expect(monitor.getState()).toBe('connecting')
    sockets[0]?.greet()
    expect(monitor.getState()).toBe('connected')
  })

  it('ignores messages that are not the greeting', () => {
    const { monitor, sockets } = setup()
    monitor.start()
    sockets[0]?.onmessage?.({ data: 'garbage' })
    sockets[0]?.onmessage?.({ data: JSON.stringify({ type: 'echo', payload: 'x' }) })
    expect(monitor.getState()).toBe('connecting')
  })

  it('goes offline when the socket drops and reconnects after the backoff delay', () => {
    const { monitor, sockets } = setup()
    monitor.start()
    sockets[0]?.greet()
    sockets[0]?.drop()
    expect(monitor.getState()).toBe('offline')
    expect(sockets).toHaveLength(1)

    vi.advanceTimersByTime(999)
    expect(sockets).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(sockets).toHaveLength(2)
    expect(monitor.getState()).toBe('connecting')
    sockets[1]?.greet()
    expect(monitor.getState()).toBe('connected')
  })

  it('doubles the delay on repeated failures, caps it, and resets after success', () => {
    const { monitor, sockets } = setup()
    monitor.start()

    sockets[0]?.drop() // wait 1000
    vi.advanceTimersByTime(1000)
    sockets[1]?.drop() // wait 2000
    vi.advanceTimersByTime(1999)
    expect(sockets).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(sockets).toHaveLength(3)

    sockets[2]?.drop() // wait 4000 (cap)
    vi.advanceTimersByTime(4000)
    sockets[3]?.drop() // still 4000
    vi.advanceTimersByTime(3999)
    expect(sockets).toHaveLength(4)
    vi.advanceTimersByTime(1)
    expect(sockets).toHaveLength(5)

    sockets[4]?.greet()
    sockets[4]?.drop() // back to 1000 after a successful connection
    vi.advanceTimersByTime(1000)
    expect(sockets).toHaveLength(6)
  })

  it('retryNow reconnects immediately instead of waiting out the backoff', () => {
    const { monitor, sockets } = setup()
    monitor.start()
    sockets[0]?.drop()
    monitor.retryNow()
    expect(sockets).toHaveLength(2)
    vi.advanceTimersByTime(10_000)
    expect(sockets).toHaveLength(2)
  })

  it('retryNow does nothing while connected', () => {
    const { monitor, sockets } = setup()
    monitor.start()
    sockets[0]?.greet()
    monitor.retryNow()
    expect(sockets).toHaveLength(1)
  })

  it('stop closes the socket and prevents further reconnects', () => {
    const { monitor, sockets } = setup()
    monitor.start()
    sockets[0]?.drop()
    monitor.stop()
    vi.advanceTimersByTime(60_000)
    expect(sockets).toHaveLength(1)

    const { monitor: other, sockets: otherSockets } = setup()
    other.start()
    other.stop()
    expect(otherSockets[0]?.closed).toBe(true)
  })

  it('goOffline marks offline at once, drops the socket, and still reconnects later', () => {
    const { monitor, sockets } = setup()
    monitor.start()
    sockets[0]?.greet()
    expect(monitor.getState()).toBe('connected')
    monitor.goOffline()
    expect(monitor.getState()).toBe('offline')
    expect(sockets[0]?.closed).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(sockets).toHaveLength(2)
  })

  it('goOffline before start does nothing', () => {
    const { monitor, sockets } = setup()
    monitor.goOffline()
    expect(monitor.getState()).toBe('connecting')
    expect(sockets).toHaveLength(0)
  })

  it('ignores events from a socket that has been replaced', () => {
    const { monitor, sockets } = setup()
    monitor.start()
    monitor.retryNow()
    expect(sockets).toHaveLength(2)
    sockets[0]?.drop()
    expect(monitor.getState()).toBe('connecting')
  })

  it('notifies subscribers only when the state changes', () => {
    const { monitor, sockets } = setup()
    const listener = vi.fn()
    monitor.subscribe(listener)
    monitor.start()
    sockets[0]?.greet()
    sockets[0]?.greet()
    expect(listener).toHaveBeenCalledTimes(1)
    sockets[0]?.drop()
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('passes other messages on, and tells you each time the connection is usable', () => {
    const messages: string[] = []
    let connected = 0
    const sockets: FakeSocket[] = []
    const monitor = new ConnectionMonitor({
      url: 'ws://test/ws',
      createSocket: () => {
        const socket = new FakeSocket()
        sockets.push(socket)
        return socket
      },
      onMessage: (data) => messages.push(data),
      onConnected: () => {
        connected += 1
      },
    })
    monitor.start()
    sockets[0]?.greet()
    sockets[0]?.onmessage?.({ data: '{"type":"pong"}' })
    expect(messages).toEqual(['{"type":"pong"}'])
    expect(connected).toBe(1)
    sockets[0]?.drop()
    vi.advanceTimersByTime(1000)
    sockets[1]?.greet()
    expect(connected).toBe(2)
  })

  it('sends only while connected', () => {
    const { monitor, sockets } = setup()
    monitor.start()
    expect(monitor.send('early')).toBe(false)
    sockets[0]?.greet()
    expect(monitor.send('hello')).toBe(true)
    expect(sockets[0]?.sent).toEqual(['hello'])
    sockets[0]?.drop()
    expect(monitor.send('late')).toBe(false)
  })

  it('reconnect replaces a connection that looks fine but is dead', () => {
    const { monitor, sockets } = setup()
    monitor.start()
    sockets[0]?.greet()
    monitor.reconnect()
    expect(sockets).toHaveLength(2)
    expect(sockets[0]?.closed).toBe(true)
    expect(monitor.getState()).toBe('connecting')
  })
})
