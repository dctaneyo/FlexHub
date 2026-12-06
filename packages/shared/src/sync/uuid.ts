const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID.test(value)

/**
 * A UUID that starts with the time it was made, so new ids sort after old ones. Devices can make
 * them with no server round trip, which is what lets everything be created offline.
 */
export function uuidv7(now: number = Date.now(), random?: Uint8Array): string {
  const bytes = random ?? crypto.getRandomValues(new Uint8Array(10))
  const b = new Uint8Array(16)
  // 48-bit millisecond timestamp
  const high = Math.floor(now / 2 ** 16)
  b[0] = (high / 2 ** 16) & 0xff
  b[1] = (high / 2 ** 8) & 0xff
  b[2] = high & 0xff
  b[3] = (now / 2 ** 16) & 0xff
  b[4] = (now / 2 ** 8) & 0xff
  b[5] = now & 0xff
  b.set(bytes.subarray(0, 10), 6)
  b[6] = ((b[6] as number) & 0x0f) | 0x70
  b[8] = ((b[8] as number) & 0x3f) | 0x80
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** A short random id for a device: 8 lowercase letters and digits. */
export function deviceId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return [...bytes].map((x) => (x % 36).toString(36)).join('')
}

/**
 * The same id for the same text, on every device. Used where two devices could otherwise create
 * the same thing at once while offline: the schedule day for a date, a person with an employee ID.
 * Both devices then write to one row and the merge settles it.
 */
export async function stableUuid(text: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)),
  )
  const b = digest.slice(0, 16)
  b[6] = ((b[6] as number) & 0x0f) | 0x80
  b[8] = ((b[8] as number) & 0x3f) | 0x80
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
