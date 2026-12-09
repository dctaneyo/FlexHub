export interface Suggestable {
  id: string
  gridName: string
  preferredName: string | null
  employeeId: string | null
  /** Where they usually work. Empty means Fulfillment. */
  homeCenter?: string | null
}

const normal = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ')

/** Someone already known by exactly this name, so typing it again adds them rather than a copy. */
export function sameName<T extends Suggestable>(
  name: string,
  people: readonly T[],
  onDay: ReadonlySet<string>,
): T | undefined {
  const wanted = normal(name)
  return people.find((p) => !onDay.has(p.id) && normal(p.gridName) === wanted)
}

/** The shift a quick-added team member gets: from now, for the usual 8.5 hours. */
export const QUICK_SHIFT_MIN = 8.5 * 60

/**
 * People you have added before whose name starts like what is typed, so a regular helper is picked
 * rather than made again. Matches the start of any word in the grid name or the nickname, and the
 * employee ID. Anyone already on the day is left out.
 */
export function suggestions<T extends Suggestable>(
  query: string,
  people: readonly T[],
  onDay: ReadonlySet<string>,
  limit = 5,
): T[] {
  const q = query.trim().toLowerCase()
  if (q === '') return []
  const words = (text: string | null) =>
    (text ?? '')
      .toLowerCase()
      .split(/[\s,]+/)
      .filter(Boolean)
  return people
    .filter((p) => !onDay.has(p.id))
    .filter(
      (p) =>
        [...words(p.gridName), ...words(p.preferredName)].some((w) => w.startsWith(q)) ||
        p.employeeId?.startsWith(q) ||
        p.gridName.toLowerCase().startsWith(q),
    )
    .sort((a, b) => a.gridName.localeCompare(b.gridName))
    .slice(0, limit)
}
