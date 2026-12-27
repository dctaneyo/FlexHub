/**
 * Reads the daily grid as it comes when copied from Target's page and pasted as plain text.
 *
 * The text is a run of headers and people. A person is one line:
 *   Won, Lancelot (1761) *TL12p-830p (8.00)
 * the name, the 4-digit ID, an optional * for a split shift, badges that run straight into the start
 * time, the shift, and the paid hours. Everything else is a header: a department with its count
 * glued on ("Fulfillment56"), then groups and roles under it. Times are minutes from midnight, and a
 * shift that ends at or before it starts ends the next day, so its end is past 1440.
 */
export const CENTER_SEPARATOR = ' › '
export interface PasteRow {
  /** The store's work center, "Specialty › Tech" for one inside another. */
  center: string
  /** "Last, First", tidied. */
  gridName: string
  employeeId: string
  /** TL, SE, ODTM, m, and anything else on the grid, plus TSS and APS for Asset Protection. */
  badges: string[]
  isTl: boolean
  startMin: number
  endMin: number
  /** The grid marked it with a * : one of two or more shifts they work that day. */
  split: boolean
  /** Lines that could not be placed in a known work center, and similar things to look at. */
  warnings: string[]
}
export interface PasteResult {
  rows: PasteRow[]
  /** Problems with the paste as a whole. */
  notes: string[]
  /** What each department header said and how many lines were read under it. */
  counts: Array<{ department: string; expected: number; read: number }>
}
interface Where {
  center: string
  badges?: string[]
}
const sub = (top: string, name: string) => `${top}${CENTER_SEPARATOR}${name}`
/** Every work center this reader can name, so the list people pick from can always hold them. */
export const PASTE_CENTERS: readonly string[] = [
  'Fulfillment',
  'AP',
  'Market',
  'Food Service',
  sub('Food Service', 'Starbucks'),
  sub('Food Service', 'Target Cafe'),
  'General Merchandise',
  sub('General Merchandise', 'Presentation'),
  sub('General Merchandise', 'Receiving'),
  'Inbound',
  'Property Management',
  'Service and Engagement',
  sub('Service and Engagement', 'Cash Office'),
  sub('Service and Engagement', 'Checkout Advocate'),
  sub('Service and Engagement', 'Front of Store Attendant'),
  sub('Service and Engagement', 'Order Pickup'),
  sub('Service and Engagement', 'Service Advocate'),
  sub('Service and Engagement', 'Team Leaders'),
  'Specialty',
  sub('Specialty', 'Style'),
  sub('Specialty', 'Beauty'),
  sub('Specialty', 'Beauty Studio'),
  sub('Specialty', 'Tech'),
  sub('Specialty', 'Visual Merchandiser'),
  'Closing',
  'HR',
]
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
/**
 * Where a person is, from the department they are under and the header just above them. The grid's
 * own names are not the store's: Food and Beverage is Market, Store Leadership is Closing, Support is
 * HR, and Inbound sits inside General Merchandise on the grid but is a center of its own here.
 */
export function placeOnGrid(department: string, header: string): Where | null {
  const d = norm(department)
  const h = norm(header)
  switch (d) {
    case 'ap':
    case 'asset protection':
      if (h === 'aps') return { center: 'AP', badges: ['APS'] }
      if (h === 'target security specialist') return { center: 'AP', badges: ['TSS'] }
      return { center: 'AP' }
    case 'food and beverage':
      return { center: 'Market' }
    case 'food service':
      if (h === 'starbucks') return { center: sub('Food Service', 'Starbucks') }
      if (h === 'target cafe') return { center: sub('Food Service', 'Target Cafe') }
      return { center: 'Food Service' }
    case 'fulfillment':
      return { center: 'Fulfillment' }
    case 'general merchandise':
      if (h === 'inbound') return { center: 'Inbound' }
      if (h === 'receive - reverse') return { center: sub('General Merchandise', 'Receiving') }
      if (h === 'presentation') return { center: sub('General Merchandise', 'Presentation') }
      return { center: 'General Merchandise' }
    case 'property management':
      return { center: 'Property Management' }
    case 'service and engagement': {
      const top = 'Service and Engagement'
      if (h === 'cash office') return { center: sub(top, 'Cash Office') }
      if (h === 'checkout advocate') return { center: sub(top, 'Checkout Advocate') }
      if (h === 'front of store attendant') return { center: sub(top, 'Front of Store Attendant') }
      if (h === 'order pickup') return { center: sub(top, 'Order Pickup') }
      if (h === 'service advocate') return { center: sub(top, 'Service Advocate') }
      if (h === 'service and engagement tl') return { center: sub(top, 'Team Leaders') }
      return { center: top }
    }
    case 'specialty sales':
    case 'specialty': {
      for (const name of ['Style', 'Beauty Studio', 'Beauty', 'Tech', 'Visual Merchandiser'])
        if (h === norm(name)) return { center: sub('Specialty', name) }
      return { center: 'Specialty' }
    }
    case 'store leadership':
      return { center: 'Closing' }
    case 'support':
      return h === 'human resources' ? { center: 'HR' } : null
    default:
      return null
  }
}
const KNOWN_BADGES = ['ODTM', 'TL', 'SE', 'm']
/** "mSE" is m and SE: the grid runs them together. Anything else is kept as written. */
export function splitBadges(text: string): string[] {
  const out: string[] = []
  let rest = text.trim()
  while (rest !== '') {
    const known = KNOWN_BADGES.find((k) => rest.startsWith(k))
    if (known) {
      out.push(known)
      rest = rest.slice(known.length)
      continue
    }
    // Something custom: up to the next badge we know, or the end.
    let end = 1
    while (end < rest.length && !KNOWN_BADGES.some((k) => rest.slice(end).startsWith(k))) end++
    out.push(rest.slice(0, end))
    rest = rest.slice(end)
  }
  return out
}
/** 6a, 230p, 1215a: minutes from midnight, or null when it is not a time. */
export function parseGridTime(digits: string, half: string): number | null {
  const n = digits.length
  if (n < 1 || n > 4) return null
  const hour = n <= 2 ? Number(digits) : Number(digits.slice(0, n - 2))
  const minute = n <= 2 ? 0 : Number(digits.slice(n - 2))
  if (hour < 1 || hour > 12 || minute > 59) return null
  const pm = half.toLowerCase() === 'p'
  return ((hour % 12) + (pm ? 12 : 0)) * 60 + minute
}
const cap = (word: string) =>
  word === '' ? word : word[0]?.toUpperCase() + word.slice(1).toLowerCase()
const capWords = (text: string) => text.replace(/[^\s'-]+/g, cap)
/**
 * The name as "Last, First". Each half is tidied on its own: one that comes all in capitals or all
 * in lowercase is capitalized, and one that is already mixed ("McNeil", "JaKaiya") is left alone. A
 * first name of two letters or fewer that came in capitals (RJ, TJ) is initials and stays in them.
 */
export function tidyName(raw: string): string {
  const name = raw.replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim()
  const [last = '', ...rest] = name.split(/,\s*/)
  const half = (text: string, first: boolean) => {
    const letters = text.replace(/[^A-Za-z]/g, '')
    if (letters === '' || (letters !== letters.toUpperCase() && letters !== letters.toLowerCase()))
      return text
    const upper = letters === letters.toUpperCase()
    return text
      .split(' ')
      .map((word) =>
        first && upper && word.replace(/[^A-Za-z]/g, '').length <= 2 ? word : capWords(word),
      )
      .join(' ')
  }
  const firstName = rest.join(', ')
  return firstName === '' ? half(last, false) : `${half(last, false)}, ${half(firstName, true)}`
}
const PERSON =
  /^(.+?)\s*\((\d{4})\)\s*(\*)?\s*([A-Za-z]*)\s*(\d{1,4})\s*([ap])\s*-\s*(\d{1,4})\s*([ap])\b/i
/** A department header is a name with its count glued on: "Fulfillment56". */
const DEPARTMENT = /^(.*[^\d\s])\s*(\d+)$/
/** A person's name and ID, with the badges after it if there are any, and no shift yet. */
const NAME_AND_ID = /\(\d{4}\)\s*\*?\s*[A-Za-z]*\s*$/
const SHIFT_START = /^[A-Za-z]*\s*\d{1,4}\s*[ap]\s*-/i
const BADGES_ONLY = /^[A-Za-z]{1,14}$/
/** The hours on a line of their own, "(8.00)". */
const HOURS_ONLY = /^\(\d+(\.\d+)?\)$/
const COUNT_ONLY = /^\d{1,3}$/
const HAS_ID = /\(\d{4}\)/
/**
 * Copying from a page does not always give the lines the same way. A department's count can come
 * on a line of its own ("AP", then "2"), and a person's name, badges and shift can each come on a
 * line of their own. This puts them back the way the grid reads: "AP2", and a person on one line.
 */
function joinCells(lines: readonly string[]): string[] {
  const out: string[] = []
  for (const line of lines) {
    const last = out[out.length - 1]
    if (HOURS_ONLY.test(line)) continue
    if (
      COUNT_ONLY.test(line) &&
      last !== undefined &&
      !HAS_ID.test(last) &&
      !/\d$/.test(last) &&
      !/\(\d+\.\d\d\)\s*$/.test(last)
    ) {
      out[out.length - 1] = `${last}${line}`
      continue
    }
    if (
      last !== undefined &&
      NAME_AND_ID.test(last) &&
      (SHIFT_START.test(line) || BADGES_ONLY.test(line))
    ) {
      out[out.length - 1] = `${last} ${line}`
      continue
    }
    out.push(line)
  }
  return out
}
/** The departments the grid names, for when the counts that mark them are not in the paste. */
const DEPARTMENTS = new Set([
  'ap',
  'asset protection',
  'food and beverage',
  'food service',
  'fulfillment',
  'general merchandise',
  'property management',
  'service and engagement',
  'specialty sales',
  'store leadership',
  'support',
])
export function parseGridPaste(text: string): PasteResult {
  const rows: PasteRow[] = []
  const notes: string[] = []
  const counts: PasteResult['counts'] = []
  let department: string | null = null
  let header = ''
  let skipping = false
  const lines = text
    .replace(/\u00a0/g, ' ')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '')
  const joined = joinCells(lines)
  const counted = joined.some((l) => !PERSON.test(l) && !/\)\s*$/.test(l) && DEPARTMENT.test(l))
  for (const line of joined) {
    const match = PERSON.exec(line)
    if (match) {
      if (skipping) continue
      const [, rawName = '', id = '', star, badgeText = '', s, sh, e, eh] = match
      const current = department ? counts.find((c) => c.department === department) : undefined
      if (current) current.read++
      const startMin = parseGridTime(s ?? '', sh ?? '')
      let endMin = parseGridTime(e ?? '', eh ?? '')
      if (startMin === null || endMin === null) {
        notes.push(`Could not read the times on: ${line}`)
        continue
      }
      if (endMin <= startMin) endMin += 1440
      const where = department ? placeOnGrid(department, header) : null
      const warnings: string[] = []
      let center: string
      if (where) center = where.center
      else {
        center = department
          ? header && norm(header) !== norm(department)
            ? `${department}${CENTER_SEPARATOR}${header}`
            : department
          : 'Unplaced'
        warnings.push(`New work center: ${center}`)
      }
      const badges = [...new Set([...splitBadges(badgeText), ...(where?.badges ?? [])])]
      rows.push({
        center,
        gridName: tidyName(rawName),
        employeeId: id,
        badges,
        isTl: badges.includes('TL'),
        startMin,
        endMin,
        split: star === '*',
        warnings,
      })
      continue
    }
    if (/\(\d{4}\)/.test(line)) {
      notes.push(`Could not read: ${line}`)
      continue
    }
    // The training line is a header glued to times and hours, with no one on it.
    if (/\(\d+\.\d\d\)\s*$/.test(line)) {
      // Counted by its department, even though it is not a team member.
      const current = department ? counts.find((c) => c.department === department) : undefined
      if (current) current.read++
      continue
    }
    const dept = DEPARTMENT.exec(line)
    if (dept) {
      department = (dept[1] ?? '').trim()
      header = department
      skipping = norm(department) === 'training'
      counts.push({ department, expected: Number(dept[2]), read: 0 })
      continue
    }
    // With no counts in the paste, a department is told by its name.
    if (!counted && DEPARTMENTS.has(norm(line)) && norm(line) !== norm(department ?? '')) {
      department = line
      header = line
      skipping = false
      continue
    }
    // Training is not team members: nothing under it is read.
    if (norm(line) === 'training') {
      skipping = true
      continue
    }
    header = line
  }
  for (const c of counts) {
    if (norm(c.department) !== 'training' && c.expected !== c.read)
      notes.push(`The grid says ${c.department} has ${c.expected} but ${c.read} were read.`)
  }
  for (const r of rows) for (const w of r.warnings) if (!notes.includes(w)) notes.push(w)
  return { rows, notes, counts }
}
const top = (center: string) => center.split(CENTER_SEPARATOR)[0] ?? center
/**
 * People marked * work more than one shift that day. Shifts that run into each other inside one
 * work center are one shift, started at the first and ended at the last, in the center they spend
 * the most time in. Shifts in different centers, or with a gap between them, stay separate, so each
 * is planned on its own hours.
 */
export function mergeSplits(rows: readonly PasteRow[]): PasteRow[] {
  const out: PasteRow[] = []
  const byId = new Map<string, PasteRow[]>()
  for (const r of rows) {
    if (!r.split) {
      out.push(r)
      continue
    }
    byId.set(r.employeeId, [...(byId.get(r.employeeId) ?? []), r])
  }
  for (const group of byId.values()) {
    const sorted = [...group].sort((a, b) => a.startMin - b.startMin)
    let run: PasteRow[] = []
    const flush = () => {
      if (run.length === 0) return
      const longest = run.reduce((a, b) => (b.endMin - b.startMin > a.endMin - a.startMin ? b : a))
      out.push({
        ...longest,
        startMin: Math.min(...run.map((r) => r.startMin)),
        endMin: Math.max(...run.map((r) => r.endMin)),
        badges: [...new Set(run.flatMap((r) => r.badges))],
        isTl: run.some((r) => r.isTl),
        warnings: [...new Set(run.flatMap((r) => r.warnings))],
      })
      run = []
    }
    for (const seg of sorted) {
      const last = run[run.length - 1]
      if (last && !(top(last.center) === top(seg.center) && seg.startMin <= last.endMin)) flush()
      run.push(seg)
    }
    flush()
  }
  return out.sort((a, b) => a.startMin - b.startMin || a.gridName.localeCompare(b.gridName))
}
