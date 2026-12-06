/**
 * Hybrid logical clock. Every write gets a timestamp that sorts correctly as plain text and
 * never goes backwards on a device, even if its wall clock does. Two writes to the same field
 * are resolved by comparing their timestamps: the later one wins, on every device.
 *
 * Format: 13-digit milliseconds, 5-digit counter, device id. For example
 * `1795000000000-00001-ab12cd34`.
 */
export interface Hlc {
  wall: number
  counter: number
  node: string
}

const PATTERN = /^(\d{13})-(\d{5})-([a-z0-9]{1,16})$/

export const formatHlc = ({ wall, counter, node }: Hlc): string =>
  `${String(wall).padStart(13, '0')}-${String(counter).padStart(5, '0')}-${node}`

export function parseHlc(text: string): Hlc | null {
  const match = PATTERN.exec(text)
  if (!match) return null
  return { wall: Number(match[1]), counter: Number(match[2]), node: match[3] as string }
}

export const compareHlc = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

export interface HlcClockOptions {
  /** This device's id: 1 to 16 lowercase letters and digits. */
  node: string
  now?: () => number
  /** The last timestamp this device issued, restored after a restart. */
  last?: string
}

export class HlcClock {
  private wall = 0
  private counter = 0
  private readonly node: string
  private readonly now: () => number

  constructor(options: HlcClockOptions) {
    if (!/^[a-z0-9]{1,16}$/.test(options.node)) throw new Error('Invalid clock node id')
    this.node = options.node
    this.now = options.now ?? Date.now
    const restored = options.last ? parseHlc(options.last) : null
    if (restored) {
      this.wall = restored.wall
      this.counter = restored.counter
    }
  }

  /** A new timestamp for a write made on this device. */
  next(): string {
    const now = this.now()
    if (now > this.wall) {
      this.wall = now
      this.counter = 0
    } else {
      this.counter += 1
      if (this.counter > 99_999) {
        this.wall += 1
        this.counter = 0
      }
    }
    return this.last()
  }

  /** Learn from a timestamp seen on another device, so later local writes sort after it. */
  observe(remote: string): void {
    const parsed = parseHlc(remote)
    if (!parsed) return
    if (parsed.wall > this.wall) {
      this.wall = parsed.wall
      this.counter = parsed.counter
    } else if (parsed.wall === this.wall) {
      this.counter = Math.max(this.counter, parsed.counter)
    }
  }

  last(): string {
    return formatHlc({ wall: this.wall, counter: this.counter, node: this.node })
  }
}
