import { useMemo } from 'react'
import { useRows } from '../sync/useRows'
import { type AppSettings, DEFAULT_SETTINGS, resolveSettings, savedValues } from './model'

/** The settings in force, kept current as this or another device changes them. */
export function useSettings(): {
  settings: AppSettings
  saved: Record<string, unknown>
  ready: boolean
} {
  const rows = useRows('settings')
  return useMemo(() => {
    const saved = savedValues(rows.rows)
    return {
      settings: rows.ready ? resolveSettings(saved) : DEFAULT_SETTINGS,
      saved,
      ready: rows.ready,
    }
  }, [rows.rows, rows.ready])
}
