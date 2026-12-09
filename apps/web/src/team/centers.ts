/**
 * Work centers. Only Fulfillment's breaks and meals are ours to schedule; people from any other
 * center can still be timed for batches and are shown on the Floor.
 *
 * A center is a plain name. A center inside another is written "Parent › Child", so the list stays
 * flat and a name still means the same thing if it is shown on its own.
 */
export const OWNED_CENTER = 'Fulfillment'
export const SEPARATOR = ' › '
export const MAX_CENTER_LENGTH = 40
export const MAX_CENTERS = 60
export const DEFAULT_CENTERS: readonly string[] = [
  OWNED_CENTER,
  'Market',
  'Inbound',
  'General Merchandising',
  `General Merchandising${SEPARATOR}Presentation`,
  'Specialty',
  `Specialty${SEPARATOR}Beauty`,
  `Specialty${SEPARATOR}Beauty Studio`,
  `Specialty${SEPARATOR}Tech`,
  `Specialty${SEPARATOR}Style`,
  `Specialty${SEPARATOR}VM`,
]
/** A stored center, where empty means Fulfillment. */
export type Center = string | null
/** Whether their breaks and meals are ours to schedule. */
export const isOwned = (center: Center | undefined): boolean =>
  center == null || center === '' || center === OWNED_CENTER
/** What the stored value says in words. */
export const centerName = (center: Center | undefined): string =>
  center == null || center === '' ? OWNED_CENTER : center
/** What is stored for a chosen center: Fulfillment is left empty, so existing rows already mean it. */
export const toStored = (center: Center | undefined): Center =>
  isOwned(center) ? null : (center as string)
/** The center a sub-center sits in, or the center itself: "Specialty › Tech" is in "Specialty". */
export const topCenter = (center: Center | undefined): string =>
  centerName(center).split(SEPARATOR)[0] as string
/** The short name of a center within its parent: "Tech" for "Specialty › Tech". */
export const leafName = (center: Center | undefined): string =>
  centerName(center).split(SEPARATOR).slice(-1)[0] as string
/**
 * The list of centers to choose from. Anything saved that is not a short piece of text is dropped,
 * Fulfillment is always first, and with nothing saved the usual list is used.
 */
export function resolveCenters(saved: unknown): string[] {
  if (!Array.isArray(saved)) return [...DEFAULT_CENTERS]
  const seen = new Set<string>([OWNED_CENTER])
  const out = [OWNED_CENTER]
  for (const item of saved) {
    if (typeof item !== 'string') continue
    const name = item.trim().replace(/\s+/g, ' ')
    if (name === '' || name.length > MAX_CENTER_LENGTH * 2 || seen.has(name)) continue
    seen.add(name)
    out.push(name)
    if (out.length >= MAX_CENTERS) break
  }
  return out
}
const LAST_KEY = 'flexhub.lastCenter'
/** The center chosen last time someone new was added, for the next one. */
export function readLastCenter(): Center {
  try {
    const v = localStorage.getItem(LAST_KEY)
    return v && v !== OWNED_CENTER ? v : null
  } catch {
    return null
  }
}
export function writeLastCenter(center: Center): void {
  try {
    localStorage.setItem(LAST_KEY, centerName(center))
  } catch {
    // Not remembered: the picker starts on Fulfillment next time.
  }
}
/** The choices for a picker: the list, plus a center someone already has that is no longer on it. */
export function centerOptions(
  list: readonly string[],
  extra: ReadonlyArray<Center | undefined> = [],
): Array<{ value: string; label: string }> {
  const names = [...list]
  for (const e of extra) if (!isOwned(e) && !names.includes(e as string)) names.push(e as string)
  return names.map((value) => ({ value, label: value }))
}
/**
 * Adds a center to the list, or says why not. A name that is already there, or is too long, is
 * refused rather than quietly changed.
 */
export function addCenter(
  list: readonly string[],
  input: string,
): { list: string[] } | { error: string } {
  // A plain > is easier to type than ›, so either puts a center inside another.
  const name = input
    .replace(/\s*[>›]\s*/g, SEPARATOR)
    .trim()
    .replace(/\s+/g, ' ')
  if (name === '') return { error: 'Enter a name.' }
  if (name.length > MAX_CENTER_LENGTH * 2) return { error: 'That name is too long.' }
  if (list.some((c) => c.toLowerCase() === name.toLowerCase()))
    return { error: 'That one is already on the list.' }
  if (list.length >= MAX_CENTERS) return { error: 'The list is full.' }
  return { list: [...list, name] }
}
/** The list without one center. Fulfillment stays, and so does anything inside the one removed. */
export const removeCenter = (list: readonly string[], name: string): string[] =>
  list.filter((c) => c === OWNED_CENTER || c !== name)
/**
 * The top-level centers among those on a day, Fulfillment first, each with how many are in it. Used
 * for the filter on Team, which is only worth showing when there is more than one.
 */
export function centersOnDay(
  members: ReadonlyArray<{ workCenter?: Center }>,
): Array<{ name: string; count: number }> {
  const counts = new Map<string, number>()
  for (const m of members) {
    const top = topCenter(m.workCenter)
    counts.set(top, (counts.get(top) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort(
      (a, b) =>
        Number(b.name === OWNED_CENTER) - Number(a.name === OWNED_CENTER) ||
        a.name.localeCompare(b.name),
    )
}
/** Whether someone is in a top-level center, counting its sub-centers. */
export const inCenter = (m: { workCenter?: Center }, top: string): boolean =>
  topCenter(m.workCenter) === top
