import { uuidv7 } from '@flexhub/shared'
import { useEffect, useMemo } from 'react'
import { openEngine } from '../../sync/runtime'
import { useRows } from '../../sync/useRows'

/** What was pasted into Import, kept for the account so any device can look at it again. */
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

/** Where the last few pastes were kept on one device, before they were kept for the account. */
const OLD_KEY = 'flexhub.imports'

/** Saves a paste for the account. It reaches the other devices on the next sync. */
export async function rememberImport(
  record: Omit<ImportRecord, 'id' | 'at'>,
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
  for (const r of old as Partial<ImportRecord>[]) {
    if (typeof r?.text !== 'string' || typeof r.at !== 'number' || typeof r.date !== 'string')
      continue
    await engine.update('imports', uuidv7(), {
      date: r.date,
      people: typeof r.people === 'number' ? r.people : 0,
      text: r.text,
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

/** Every paste for the account, newest first. */
export function useImports(): { records: ImportRecord[]; ready: boolean } {
  const { rows, ready } = useRows('imports')
  useEffect(() => {
    void moveDeviceImports()
  }, [])
  const records = useMemo(
    () =>
      rows
        .filter((r) => !r.fields.deletedAt && typeof r.fields.text === 'string')
        .map((r) => ({
          id: r.id,
          at: Number(r.fields.importedAt),
          date: String(r.fields.date),
          people: Number(r.fields.people),
          text: String(r.fields.text),
        }))
        .sort((a, b) => b.at - a.at),
    [rows],
  )
  return { records, ready }
}
