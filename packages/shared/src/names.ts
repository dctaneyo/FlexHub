export interface NamedPerson {
  id: string
  /** As on the grid: "Last, First Middle". Added-by-hand names may be "First Last". */
  gridName: string
  /** The nickname the team member goes by. Empty or missing means use the first name. */
  preferredName?: string | null
  employeeId?: string | null
}

const clean = (text: string | null | undefined) => (text ?? '').trim().replace(/\s+/g, ' ')

/** Splits a name into first name and last name, from either "Last, First" or "First Last". */
export function splitName(gridName: string): { first: string; last: string } {
  const name = clean(gridName)
  const comma = name.indexOf(',')
  if (comma >= 0) {
    const first =
      name
        .slice(comma + 1)
        .trim()
        .split(' ')[0] ?? ''
    return { first, last: name.slice(0, comma).trim() }
  }
  const parts = name.split(' ')
  return { first: parts[0] ?? '', last: parts.length > 1 ? (parts.at(-1) as string) : '' }
}

const baseName = (p: NamedPerson) => clean(p.preferredName) || splitName(p.gridName).first
const key = (text: string) => text.toLocaleLowerCase()

/**
 * The name shown for a team member: the preferred name, else the first name. When two people on
 * the same day would show the same name, each gets the first letter of the last name ("Jay D."),
 * then more letters if that is still the same, then the employee ID as the last resort, or "(no ID)"
 * for someone who has none.
 * `roster` is everyone on the day, team leads included.
 */
export function displayName(person: NamedPerson, roster: readonly NamedPerson[]): string {
  const base = baseName(person)
  const group = new Map<string, NamedPerson>([[person.id, person]])
  for (const other of roster) if (key(baseName(other)) === key(base)) group.set(other.id, other)
  const people = [...group.values()]
  if (people.length < 2) return base
  const last = (p: NamedPerson) => splitName(p.gridName).last
  const longest = Math.max(...people.map((p) => last(p).length))
  for (let length = 1; length <= longest; length++) {
    const prefix = (p: NamedPerson) => last(p).slice(0, length).toLocaleLowerCase()
    const mine = prefix(person)
    if (people.every((other) => other.id === person.id || prefix(other) !== mine)) {
      return label(base, last(person), length)
    }
  }
  // The ID tells them apart. Someone with no ID says so, rather than showing a code of ours.
  const id = clean(person.employeeId)
  return `${label(base, last(person), longest)} ${id ? `#${id}` : '(no ID)'}`
}

function label(base: string, last: string, length: number): string {
  if (last.length === 0) return base
  const shown = last.slice(0, length)
  const initial = shown.charAt(0).toLocaleUpperCase() + shown.slice(1)
  return `${base} ${initial}${shown.length < last.length ? '.' : ''}`
}
