import type { TableName } from '@flexhub/shared'
import { useEffect, useState } from 'react'
import type { StoredRow } from './db'
import { openEngine } from './runtime'

/** The live rows of one table (deleted ones left out). Updates when this or another device edits. */
export function useRows(table: TableName): { rows: StoredRow[]; ready: boolean } {
  const [state, setState] = useState<{ rows: StoredRow[]; ready: boolean }>({
    rows: [],
    ready: false,
  })
  useEffect(() => {
    let active = true
    let off = () => {}
    void openEngine().then((engine) => {
      if (!active) return
      // No local storage in this browser: nothing will ever load, so stop waiting.
      if (!engine) return setState({ rows: [], ready: true })
      const load = async () => {
        const rows = await engine.rows(table)
        if (active) setState({ rows, ready: true })
      }
      off = engine.subscribe((changed) => {
        if (changed.has(table)) void load()
      })
      void load()
    })
    return () => {
      active = false
      off()
    }
  }, [table])
  return state
}
