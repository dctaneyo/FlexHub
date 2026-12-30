import { type Candidate, detectNote } from './detect'
import { MAX_DEPTH, type Note, type NoteKind, POSITION_STEP } from './model'
import type { NoteWords } from './words'

export interface Tags {
  people: string[]
  kind: NoteKind | null
  isTask: boolean
  pinned: boolean
}

/** What has happened to a line since the cursor went into it. */
export interface Session {
  id: string
  /** The words and tags as they were then. */
  base: Tags & { body: string }
  /** People and tags picked or removed by hand. */
  added: string[]
  removed: string[]
  picks: { kind?: NoteKind | null; isTask?: boolean; pinned?: boolean }
}

export const startSession = (line: Note): Session => ({
  id: line.id,
  base: {
    body: line.body,
    people: line.people,
    kind: line.kind,
    isTask: line.isTask,
    pinned: line.pinned,
  },
  added: [],
  removed: [],
  picks: {},
})

/**
 * The tags of a line being typed. Words written since the cursor went in can add tags; they never
 * change one already there, and one taken off by hand stays off. A name that is rubbed out takes
 * its person with it. Worked out from the start each time, so half a word leaves nothing behind.
 */
export function deriveTags(
  session: Session,
  text: string,
  candidates: readonly Candidate[],
  words: NoteWords,
): Tags {
  const { base, added, removed, picks } = session
  const before = detectNote(base.body, candidates, words)
  const now = detectNote(text, candidates, words)
  const had = new Set(before.settled.map((c) => c.id))
  const has = new Set(now.settled.map((c) => c.id))
  const people = [
    ...base.people.filter((id) => !(had.has(id) && !has.has(id))),
    ...[...has].filter((id) => !had.has(id)),
    ...added,
  ]
  return {
    people: [...new Set(people)].filter((id) => !removed.includes(id)),
    kind:
      picks.kind !== undefined
        ? picks.kind
        : (base.kind ?? (now.kind !== before.kind ? now.kind : null)),
    isTask: picks.isTask ?? (base.isTask || (now.task && !before.task)),
    pinned: picks.pinned ?? (base.pinned || (now.pin && !before.pin)),
  }
}

/** Who to ask about: names that could be more than one person, with none of them tagged yet. */
export function questions(
  text: string,
  people: readonly string[],
  candidates: readonly Candidate[],
  words: NoteWords,
): Candidate[] {
  const open = detectNote(text, candidates, words).either.filter(
    (group) => !group.some((c) => people.includes(c.id)),
  )
  return [...new Map(open.flat().map((c) => [c.id, c])).values()]
}

/**
 * A place between two lines, either of which may be missing. Null when there is no room left and
 * the day has to be numbered again.
 */
export function positionBetween(
  above: number | undefined,
  below: number | undefined,
  now: number,
): number | null {
  if (below === undefined)
    return Math.max((above ?? 0) + POSITION_STEP, Math.floor(now) * POSITION_STEP)
  if (above === undefined) return below - POSITION_STEP * POSITION_STEP
  return below - above < 2 ? null : Math.floor((above + below) / 2)
}

/** The line at `index` and everything indented under it. */
export function withChildren<T extends { depth: number }>(lines: readonly T[], index: number): T[] {
  const top = lines[index]
  if (!top) return []
  let end = index + 1
  while (end < lines.length && (lines[end] as T).depth > top.depth) end++
  return lines.slice(index, end)
}

/** A line can go one deeper than the line above it, and no deeper than MAX_DEPTH. */
export function canIndent(lines: readonly { depth: number }[], index: number, by: 1 | -1): boolean {
  const line = lines[index]
  if (!line) return false
  if (by < 0) return line.depth > 0
  const above = lines[index - 1]
  return !!above && line.depth <= above.depth && line.depth < MAX_DEPTH
}
