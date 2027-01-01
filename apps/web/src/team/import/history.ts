import { uuidv7 } from '@flexhub/shared'
import { useEffect, useState } from 'react'
import { openEngine } from '../../sync/runtime'

/**
 * What was pasted into Import, kept for the account so any device can look at it again. The list
 * holds only the summary: the text of a paste is thousands of characters and is read on its own,
 * when one is opened, so the list never carries every paste in memory.
 */
export interface ImportRecord {
  id: string
  /** When it was added to the day, in epoch milliseconds. */
  at: number
  /** The day it was added to. */
  date: string
  /** How many were added. */
  people: number
}

/** How many pastes are kept. Older ones are dropped, on every device. */
export const KEEP_IMPORTS = 60

/** Where the last few pastes were kept on one device, before they were kept for the account. */
const OLD_KEY = 'flexhub.imports'

/** Saves a paste for the account. It reaches the other devices on the next sync. */
export async function rememberImport(
  record: Omit<ImportRecord, 'id' | 'at'> & { text: string },
  now = Date.now(),
): Promise<void> {
  const engine = await openEngine()
  if (!engine) return
  await engine.update('imports', uuidv7(), {
    date: record.date,
    people: record.people,
    text: record.text,
    importedAt: now,
    deletedAt: null,
  })
  // Keep the list from growing without end: every paste is kept on every device.
  const rows = await engine.rows('imports')
  if (rows.length <= KEEP_IMPORTS) return
  const old = rows
    .sort((a, b) => Number(b.fields.importedAt ?? 0) - Number(a.fields.importedAt ?? 0))
    .slice(KEEP_IMPORTS)
  await engine.writeMany(
    old.map((r) => ({ table: 'imports' as const, id: r.id, fields: {}, remove: true })),
  )
}

/** Pastes kept on this device by an earlier version move to the account, once. */
export async function moveDeviceImports(): Promise<void> {
  let old: unknown
  try {
    old = JSON.parse(localStorage.getItem(OLD_KEY) ?? 'null')
  } catch {
    old = null
  }
  if (!Array.isArray(old) || old.length === 0) return
  const engine = await openEngine()
  if (!engine) return
  for (const r of old as Array<Partial<ImportRecord> & { text?: unknown }>) {
    if (typeof r?.text !== 'string' || typeof r.at !== 'number' || typeof r.date !== 'string')
      continue
    await engine.update('imports', uuidv7(), {
      date: r.date,
      people: typeof r.people === 'number' ? r.people : 0,
      text: r.text as string,
      importedAt: r.at,
      deletedAt: null,
    })
  }
  try {
    localStorage.removeItem(OLD_KEY)
  } catch {
    // Left behind; it is not read again.
  }
}

/** The text of one paste, exactly as it was pasted, or null if it is no longer kept. */
export async function importText(id: string): Promise<string | null> {
  const engine = await openEngine()
  const row = await engine?.row('imports', id)
  return typeof row?.fields.text === 'string' ? row.fields.text : null
}

/**
 * Every paste for the account, newest first, as summaries. Read when the list opens and again
 * whenever a paste is added or removed, rather than held open, so the texts are not kept in
 * memory for as long as the app is running.
 */
export function useImports(): { records: ImportRecord[]; ready: boolean } {
  const [state, setState] = useState<{ records: ImportRecord[]; ready: boolean }>({
    records: [],
    ready: false,
  })
  useEffect(() => {
    let live = true
    let off = () => {}
    const load = async () => {
      const engine = await openEngine()
      if (!engine) return live && setState({ records: [], ready: true })
      const records = (await engine.rows('imports'))
        .map((r) => ({
          id: r.id,
          at: Number(r.fields.importedAt),
          date: String(r.fields.date),
          people: Number(r.fields.people),
        }))
        .sort((a, b) => b.at - a.at)
      if (live) setState({ records, ready: true })
    }
    void moveDeviceImports()
      .then(load)
      .then(async () => {
        const engine = await openEngine()
        if (engine && live) off = engine.subscribe((tables) => tables.has('imports') && void load())
      })
    return () => {
      live = false
      off()
    }
  }, [])
  return state
}
