import { compareHlc } from './hlc'

/**
 * Field-by-field "last write wins". Each field remembers the timestamp of the write that set it.
 * Merging keeps, for every field, the value with the later timestamp. That makes merging
 * order-independent and repeatable: apply the same writes in any order, any number of times,
 * and every device ends in the same state. Two people editing different fields both keep their edits.
 */
export interface RowState {
  fields: Record<string, unknown>
  clocks: Record<string, string>
}

export interface WireRow {
  id: string
  clocks: Record<string, string>
  [field: string]: unknown
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function mergeMutation(
  current: RowState | undefined,
  mutation: { fields: Record<string, unknown>; clock: string },
): { state: RowState; changed: boolean } {
  const fields = { ...(current?.fields ?? {}) }
  const clocks = { ...(current?.clocks ?? {}) }
  let changed = current === undefined
  for (const [name, value] of Object.entries(mutation.fields)) {
    const existing = clocks[name]
    if (existing !== undefined && compareHlc(mutation.clock, existing) <= 0) continue
    if (!same(fields[name], value) || existing !== mutation.clock) changed = true
    fields[name] = value
    clocks[name] = mutation.clock
  }
  return { state: { fields, clocks }, changed }
}

export function mergeStates(
  a: RowState | undefined,
  b: RowState,
): { state: RowState; changed: boolean } {
  if (!a) return { state: b, changed: true }
  const fields = { ...a.fields }
  const clocks = { ...a.clocks }
  let changed = false
  for (const [name, clock] of Object.entries(b.clocks)) {
    const existing = clocks[name]
    if (existing !== undefined && compareHlc(clock, existing) <= 0) continue
    fields[name] = b.fields[name]
    clocks[name] = clock
    changed = true
  }
  return { state: { fields, clocks }, changed }
}

export function stateOf(row: WireRow): RowState {
  const { id: _id, clocks, ...fields } = row
  return { fields, clocks }
}

export function wireOf(id: string, state: RowState): WireRow {
  return { ...state.fields, id, clocks: state.clocks }
}

/** A row is deleted when its `deletedAt` field holds a timestamp. Restoring sets it back to null. */
export const isDeleted = (fields: Record<string, unknown>): boolean => fields.deletedAt != null

/** The newest timestamp in a row, for keeping the local clock ahead of what it has seen. */
export function newestClock(clocks: Record<string, string>): string | undefined {
  let newest: string | undefined
  for (const clock of Object.values(clocks))
    if (!newest || compareHlc(clock, newest) > 0) newest = clock
  return newest
}
