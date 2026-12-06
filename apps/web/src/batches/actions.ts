import { uuidv7 } from '@flexhub/shared'
import { openEngine } from '../sync/runtime'
import { dayIdFor } from '../team/actions'

async function engine() {
  const e = await openEngine()
  if (!e) throw new Error('This browser cannot store data on the device.')
  return e
}

export async function startBatch(date: string, shiftId: string, now = Date.now()): Promise<string> {
  const e = await engine()
  const dayId = await dayIdFor(date)
  if (!(await e.row('days', dayId))) await e.update('days', dayId, { date, deletedAt: null })
  const id = uuidv7()
  await e.update('batchEvents', id, {
    dayId,
    dayTmId: shiftId,
    startedAt: now,
    stoppedAt: null,
    deletedAt: null,
  })
  return id
}
/** Stops every running batch of one team member, so two devices that both started one agree. */
export async function stopBatches(ids: readonly string[], now = Date.now()): Promise<void> {
  const e = await engine()
  for (const id of ids) await e.update('batchEvents', id, { stoppedAt: now })
}
/** Undo for a stop: the batches are running again from their original start. */
export async function resumeBatches(ids: readonly string[]): Promise<void> {
  const e = await engine()
  for (const id of ids) await e.update('batchEvents', id, { stoppedAt: null })
}
/** For a timer started late or early. Positive moves the start later. */
export async function shiftStart(id: string, startedAt: number, deltaMs: number): Promise<void> {
  await (await engine()).update('batchEvents', id, { startedAt: startedAt + deltaMs })
}
export async function discardBatch(id: string): Promise<void> {
  await (await engine()).remove('batchEvents', id)
}
export async function restoreBatch(id: string): Promise<void> {
  await (await engine()).update('batchEvents', id, { deletedAt: null })
}
/** Corrects how long a finished batch took, for example when Stop was forgotten. The start stays. */
export async function setBatchMinutes(
  id: string,
  startedAt: number,
  minutes: number,
): Promise<void> {
  await (await engine()).update('batchEvents', id, { stoppedAt: startedAt + minutes * 60_000 })
}
