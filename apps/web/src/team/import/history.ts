/** What was pasted into Import, kept on this device so it can be looked at again. */
export interface ImportRecord {
  id: string
  /** When it was added to the day, in epoch milliseconds. */
  at: number
  /** The day it was added to. */
  date: string
  /** How many were added. */
  people: number
  /** The text, exactly as it was pasted. */
  text: string
}
const KEY = 'flexhub.imports'
const KEEP = 8
const MAX_CHARS = 1_500_000
export function readImports(): ImportRecord[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (r): r is ImportRecord =>
        typeof r === 'object' &&
        r !== null &&
        typeof (r as ImportRecord).text === 'string' &&
        typeof (r as ImportRecord).at === 'number' &&
        typeof (r as ImportRecord).date === 'string',
    )
  } catch {
    return []
  }
}
/** Keeps the last few. If the device is full, the oldest go first, and failing that it is not kept. */
export function rememberImport(record: Omit<ImportRecord, 'id' | 'at'>, now = Date.now()): void {
  const next = [{ ...record, id: String(now), at: now }, ...readImports()].slice(0, KEEP)
  while (next.length > 1 && next.reduce((n, r) => n + r.text.length, 0) > MAX_CHARS) next.pop()
  for (let keep = next.length; keep > 0; keep--) {
    try {
      localStorage.setItem(KEY, JSON.stringify(next.slice(0, keep)))
      return
    } catch {
      // Full: try with fewer.
    }
  }
}
