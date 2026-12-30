import type { NoteKind } from './model'

/** The tags a word or phrase in a note can set. */
export type NoteTag = NoteKind | 'task' | 'pin'

export type NoteWords = Record<NoteTag, string[]>

/** In the order kinds are tried: praise that mentions training is praise. */
export const NOTE_TAGS: readonly NoteTag[] = ['recognition', 'training', 'coaching', 'task', 'pin']

export const TAG_LABEL: Record<NoteTag, string> = {
  recognition: 'Recognition',
  training: 'Training',
  coaching: 'Coaching',
  task: 'Task',
  pin: 'Pin',
}

export const USUAL_WORDS: NoteWords = {
  recognition: [
    'great',
    'awesome',
    'amazing',
    'excellent',
    'kudos',
    'shout out',
    'thank you',
    'thanks',
    'nice job',
    'good job',
    'nice work',
    'good work',
    'helped',
    'crushed it',
  ],
  training: [
    'train',
    'trained',
    'training',
    're-train',
    're-trained',
    're-training',
    'teach',
    'taught',
    'refresher',
    'show him how',
    'show her how',
    'show them how',
  ],
  coaching: ['coach', 'coached', 'coaching', 'late', 'slow', 'missed', 'behind'],
  task: ['to-do', 'follow up', 'remind me'],
  pin: [],
}

export const MAX_WORD_LENGTH = 40
const MAX_WORDS = 60

export const tidyWord = (typed: string): string =>
  typed.trim().replace(/\s+/g, ' ').toLocaleLowerCase()

/** The saved words, tidied. A tag with nothing saved keeps the usual ones; saved empty stays empty. */
export function resolveWords(saved: unknown): NoteWords {
  const from = typeof saved === 'object' && saved !== null ? (saved as Record<string, unknown>) : {}
  return Object.fromEntries(
    NOTE_TAGS.map((tag) => {
      const list = from[tag]
      if (!Array.isArray(list)) return [tag, [...USUAL_WORDS[tag]]]
      const words = list
        .filter((w): w is string => typeof w === 'string')
        .map(tidyWord)
        .filter((w) => w !== '' && w.length <= MAX_WORD_LENGTH)
      return [tag, [...new Set(words)].slice(0, MAX_WORDS)]
    }),
  ) as NoteWords
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Whether any of the words or phrases stands whole in the text, in any case. A space in a phrase
 * also matches a hyphen or nothing ("shout out", "shout-out", "shoutout"), and a hyphen may be
 * left out ("to-do", "todo").
 */
export function hasWord(text: string, words: readonly string[]): boolean {
  if (words.length === 0) return false
  const any = words
    .map((w) =>
      escapeRegExp(w)
        .replaceAll(' ', '[ -]?')
        .replaceAll('-', (m) => `${m}?`),
    )
    .join('|')
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${any})(?![\\p{L}\\p{N}])`, 'iu').test(text)
}
