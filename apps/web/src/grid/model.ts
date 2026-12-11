import { CENTER_SEPARATOR } from '@flexhub/shared'
import { centerName, isOwned, SEPARATOR, topCenter } from '../team/centers'
import type { Member } from '../team/roster'

export interface GridEntry {
  id: string
  /** "Last, First", as on the grid. */
  name: string
  badges: string[]
  /** Trained in Fulfillment while working in another center. */
  trained: boolean
  startMin: number
  endMin: number
}
/** The people in one work center, or in one sub-center of it (`sub` null is the center itself). */
export interface GridGroup {
  /** The full name, as it is kept in the list and in what is hidden: "Specialty › Tech". */
  key: string
  sub: string | null
  entries: GridEntry[]
}
export interface GridSection {
  center: string
  count: number
  groups: GridGroup[]
}
/** One line of the choices for what to print. */
export interface PrintChoice {
  center: string
  count: number
  leaves: Array<{ key: string; label: string; count: number }>
}
const leafOf = (center: string) => center.split(SEPARATOR).slice(1).join(SEPARATOR) || null
/** The order work centers are listed in: the list in Settings, then any the list does not have. */
function orderOf(list: readonly string[]) {
  const index = new Map(list.map((c, i) => [c, i]))
  return (key: string) => {
    const own = index.get(key)
    if (own !== undefined) return own
    const top = index.get(key.split(CENTER_SEPARATOR)[0] ?? key)
    return (top ?? list.length) + 0.5
  }
}
const entryOf = (m: Member): GridEntry => ({
  id: m.id,
  name: m.gridName,
  // The team lead badge first, once.
  badges: [...new Set([...(m.isTl ? ['TL'] : []), ...m.badges])],
  trained: m.trained === true && !isOwned(m.workCenter),
  startMin: m.startMin,
  endMin: m.endMin,
})
/** Everyone working, by work center. People who called out are not working, so they are left off. */
function working(members: readonly Member[]) {
  return members.filter((m) => !m.callOut)
}
const byKey = (members: readonly Member[]) => {
  const groups = new Map<string, Member[]>()
  for (const m of working(members)) {
    const key = centerName(m.workCenter)
    groups.set(key, [...(groups.get(key) ?? []), m])
  }
  return groups
}
/** The work centers on the day with how many are in each, for choosing what to print. */
export function printChoices(members: readonly Member[], list: readonly string[]): PrintChoice[] {
  const order = orderOf(list)
  const tops = new Map<string, PrintChoice>()
  for (const [key, people] of [...byKey(members).entries()].sort(
    ([a], [b]) => order(a) - order(b),
  )) {
    const top = topCenter(key)
    const choice = tops.get(top) ?? { center: top, count: 0, leaves: [] }
    choice.count += people.length
    choice.leaves.push({ key, label: leafOf(key) ?? top, count: people.length })
    tops.set(top, choice)
  }
  return [...tops.values()]
}
/** What goes on the page: each work center that is not hidden, its people in shift order. */
export function buildSections(
  members: readonly Member[],
  list: readonly string[],
  hidden: ReadonlySet<string>,
): GridSection[] {
  const order = orderOf(list)
  const sections = new Map<string, GridSection>()
  for (const [key, people] of [...byKey(members).entries()].sort(
    ([a], [b]) => order(a) - order(b),
  )) {
    if (hidden.has(key)) continue
    const entries = people
      .map(entryOf)
      .sort((a, b) => a.startMin - b.startMin || a.name.localeCompare(b.name))
    const top = topCenter(key)
    const section = sections.get(top) ?? { center: top, count: 0, groups: [] }
    section.count += entries.length
    section.groups.push({ key, sub: leafOf(key), entries })
    sections.set(top, section)
  }
  return [...sections.values()].map((s) => ({
    ...s,
    // The center's own people before its sub-centers.
    groups: [...s.groups].sort((a, b) => Number(b.sub === null) - Number(a.sub === null)),
  }))
}
/** Hours in the shift, the meal included: 8.5, 5, 5.25. */
export function shiftHours(startMin: number, endMin: number): string {
  return String(Math.round(((endMin - startMin) / 60) * 100) / 100)
}
