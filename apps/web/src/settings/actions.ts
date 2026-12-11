import { stableUuid } from '@flexhub/shared'
import { openEngine } from '../sync/runtime'
import { PRINT_HIDDEN, SETTING_KEYS, WORK_CENTERS } from './model'

const idFor = (key: string) => stableUuid(`setting:${key}`)

async function engine() {
  const e = await openEngine()
  if (!e) throw new Error('This browser cannot store data on the device.')
  return e
}

/** Saves one setting. Each has its own row, so two devices changing different ones both keep theirs. */
export async function saveSetting(key: string, value: number | boolean): Promise<void> {
  if (!SETTING_KEYS.includes(key)) throw new Error(`Unknown setting: ${key}`)
  await (await engine()).update('settings', await idFor(key), { key, value, deletedAt: null })
}

/** Saves the list of work centers. */
export async function saveCenters(list: readonly string[]): Promise<void> {
  await (await engine()).update('settings', await idFor(WORK_CENTERS), {
    key: WORK_CENTERS,
    value: [...list],
    deletedAt: null,
  })
}
/** Saves which work centers are left off the printed grid. */
export async function savePrintHidden(list: readonly string[]): Promise<void> {
  await (await engine()).update('settings', await idFor(PRINT_HIDDEN), {
    key: PRINT_HIDDEN,
    value: [...list],
    deletedAt: null,
  })
}
/** Puts every setting back to its default. */
export async function resetSettings(): Promise<void> {
  const e = await engine()
  for (const key of SETTING_KEYS) {
    const id = await idFor(key)
    if (await e.row('settings', id)) await e.remove('settings', id)
  }
}
