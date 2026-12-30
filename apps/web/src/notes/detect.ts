import type { NoteKind } from './model'
import { hasWord, type NoteWords, USUAL_WORDS } from './words'

/** Someone a note can be about. */
export interface Candidate {
  id: string
  /** What is shown: "Alex M." */
  label: string
  /** The names they go by in speech: preferred name and first name. */
  names: string[]
  last: string
  /** 0: ours today. 1: elsewhere in the store today. 2: not on today, found only by typing @. */
  tier: 0 | 1 | 2
}

export interface Detected {
  /** Who the words name. One is picked for you; more than one is asked about. */
  people: Candidate[]
  /** A name that is also a word ("Will", "May") where it could be either: asked, never picked. */
  unsure: Candidate[]
  /** Named beyond doubt: one person goes by that name, or the last name settles it. */
  settled: Candidate[]
  /** Each name in the words that could be more than one person, or a person or a plain word. */
  either: Candidate[][]
  kind: NoteKind | null
  task: boolean
  pin: boolean
}

/** Names that are everyday words, so "will restock" is not about Will. */
const ALSO_WORDS = new Set(
  (
    'will may mark grace hope chase bill art joy faith sunny summer rose angel king rich bud drew ' +
    'grant frank guy sky major destiny miracle precious honey love young'
  ).split(' '),
)

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const fold = (text: string) => text.toLocaleLowerCase()

/** Every place a name stands as a whole word, and whether it was written with "@". */
function places(text: string, name: string) {
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(@?)(${escapeRegExp(name)})(?![\\p{L}\\p{N}])`, 'giu')
  return [...text.matchAll(re)].map((m) => ({
    at: m.index,
    end: m.index + m[0].length,
    tagged: m[1] === '@',
    written: m[2] as string,
  }))
}

/** "Alex M" or "Alex Moreno" narrows two Alexes to one. */
function lastNameFollows(text: string, end: number, last: string): boolean {
  if (!last) return false
  const next = /^\s+([\p{L}'-]+)/u.exec(text.slice(end))?.[1]
  if (!next) return false
  return next.length === 1 ? fold(last).startsWith(fold(next)) : fold(next) === fold(last)
}

/** Reads who, what kind and whether it is a task out of what was typed. */
export function detectNote(
  text: string,
  candidates: readonly Candidate[],
  words: NoteWords = USUAL_WORDS,
): Detected {
  // Each spot in the text where a name starts, with everyone who goes by it.
  const spots = new Map<number, { who: Candidate; sure: boolean; narrowed: boolean }[]>()
  for (const who of candidates) {
    for (const name of new Set(who.names.filter(Boolean).map(fold))) {
      for (const p of places(text, name)) {
        if (who.tier === 2 && !p.tagged) continue
        let sure = true
        if (ALSO_WORDS.has(name) && !p.tagged) {
          const capital = p.written[0] !== p.written[0]?.toLocaleLowerCase()
          if (!capital) continue
          // The keyboard capitalizes the first word of a sentence, so there it could be either.
          sure = !/(^|[.!?\n])\s*$/.test(text.slice(0, p.at))
        }
        const list = spots.get(p.at) ?? []
        if (!list.some((x) => x.who.id === who.id))
          list.push({ who, sure, narrowed: lastNameFollows(text, p.end, who.last) })
        spots.set(p.at, list)
      }
    }
  }
  const people = new Map<string, Candidate>()
  const unsure = new Map<string, Candidate>()
  const settled = new Map<string, Candidate>()
  const either: Candidate[][] = []
  // In the order they were written, so tags read as the line does.
  for (const [, list] of [...spots].sort(([a], [b]) => a - b)) {
    const named = list.some((x) => x.narrowed) ? list.filter((x) => x.narrowed) : list
    // Someone of ours is meant before someone elsewhere in the store with the same name.
    const closest = Math.min(...named.map((x) => x.who.tier))
    for (const x of named)
      if (x.who.tier === closest) (x.sure ? people : unsure).set(x.who.id, x.who)
    const winners = named.filter((x) => x.who.tier === closest)
    const [only] = winners
    if (winners.length === 1 && only?.sure) settled.set(only.who.id, only.who)
    else either.push(winners.map((x) => x.who))
  }
  for (const id of people.keys()) unsure.delete(id)
  return {
    people: [...people.values()],
    unsure: [...unsure.values()],
    settled: [...settled.values()],
    // A name already settled elsewhere in the words ("alex m") is not asked about again.
    either: either.filter((group) => !group.some((c) => settled.has(c.id))),
    kind:
      (['recognition', 'training', 'coaching'] as const).find((k) => hasWord(text, words[k])) ??
      null,
    task: hasWord(text, words.task),
    pin: hasWord(text, words.pin),
  }
}

/** The note as it is kept: without the "@" before a name or a "todo" marker at either end. */
export function cleanBody(text: string): string {
  const body = text
    .replace(/(?<![\p{L}\p{N}])@(?=\p{L})/gu, '')
    .replace(/^\s*to-?do\b[:\s-]*/i, '')
    .replace(/[\s,-]+to-?do\s*$/i, '')
    .trim()
  return body.charAt(0).toLocaleUpperCase() + body.slice(1)
}

/** The "@ab" being typed at the end, or null. */
export const atQuery = (text: string): string | null =>
  /(?:^|\s)@([\p{L}'-]*)$/u.exec(text)?.[1] ?? null

/** Who an "@ab" could mean, ours first. */
export function suggest(query: string, candidates: readonly Candidate[]): Candidate[] {
  const q = fold(query)
  return candidates
    .filter((c) => [c.label, c.last, ...c.names].some((n) => fold(n).startsWith(q)))
    .sort((a, b) => a.tier - b.tier)
    .slice(0, 12)
}
