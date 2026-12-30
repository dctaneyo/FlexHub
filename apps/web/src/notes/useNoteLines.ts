import { uuidv7 } from '@flexhub/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useToast } from '../design/Toast'
import { type LineFields, type LineWrite, restoreNote, writeLines } from './actions'
import { atQuery, type Candidate, cleanBody } from './detect'
import {
  canIndent,
  deriveTags,
  positionBetween,
  type Session,
  startSession,
  withChildren,
} from './lines'
import { type Note, type NoteKind, notesForDay, POSITION_STEP } from './model'
import type { NoteWords } from './words'

/** What this screen has changed and the stored rows may not show yet. */
interface Local {
  /** Set for a line made here, so it can show before it is stored. */
  made?: Note
  fields: LineFields
  /** Changes not yet written. */
  dirty: LineFields
  stored: boolean
  gone?: boolean
  /** The removal has been written. */
  removed?: boolean
  version: number
}

/** How long typing may sit before it is written. */
const PAUSE_MS = 400
/** How long a written change is still laid over the rows, while they are read again. */
const SETTLE_MS = 2000

export interface NoteLinesArgs {
  date: string
  dayId: string | null
  notes: readonly Note[]
  candidates: readonly Candidate[]
  words: NoteWords
}

/**
 * The notes as a page of lines you type into: Return starts the next one, Backspace at the start
 * takes things back, and each line's tags follow its words. Changes show at once and are written
 * behind, so the keyboard never waits.
 */
export function useNoteLines(args: NoteLinesArgs) {
  const { date, dayId, notes, candidates, words } = args
  const { toast } = useToast()
  const [, setTick] = useState(0)
  const redraw = useCallback(() => setTick((n) => n + 1), [])
  const local = useRef(new Map<string, Local>())
  const session = useRef<Session | null>(null)
  const [focusId, setFocusId] = useState<string | null>(null)
  const [at, setAt] = useState<string | null>(null)
  /** Tasks checked off here stay in view, struck through, until you leave. */
  const checked = useRef(new Set<string>())
  const fields = useRef(new Map<string, HTMLTextAreaElement>())
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined)
  const chain = useRef(Promise.resolve())
  // Handlers read the latest of everything, including changes made a moment ago.
  const latest = useRef(args)
  latest.current = args

  const lines = () => {
    const byId = new Map(latest.current.notes.map((n) => [n.id, n]))
    for (const [id, l] of local.current) {
      const base = byId.get(id) ?? l.made
      if (l.gone) byId.delete(id)
      else if (base) byId.set(id, { ...base, ...l.fields })
    }
    const all = [...byId.values()]
    return notesForDay(all, latest.current.dayId, latest.current.date, checked.current)
  }
  const lineOf = (id: string) => {
    const { carried, today } = lines()
    return today.find((n) => n.id === id) ?? carried.find((n) => n.id === id)
  }

  const localOf = (id: string): Local => {
    let l = local.current.get(id)
    if (!l) {
      l = { fields: {}, dirty: {}, stored: true, version: 0 }
      local.current.set(id, l)
    }
    return l
  }

  /** Writes everything waiting, in order. */
  const flush = () => {
    clearTimeout(pause.current)
    const writes: LineWrite[] = []
    const sent: { id: string; version: number }[] = []
    /** Put back what was waiting, should the write fail. */
    const undo: (() => void)[] = []
    for (const [id, l] of local.current) {
      if (l.gone) {
        if (!l.stored || l.removed) continue
        l.removed = true
        undo.push(() => {
          l.removed = false
        })
        writes.push({ id, remove: true })
      } else if (!l.stored) {
        const made = { ...(l.made as Note), ...l.fields }
        // An empty line is not a note yet.
        if (made.body.trim() === '') continue
        writes.push({ id, create: made })
        l.stored = true
        undo.push(() => {
          l.stored = false
        })
      } else if (Object.keys(l.dirty).length > 0) {
        const waiting = l.dirty
        writes.push({ id, change: waiting })
        undo.push(() => {
          l.dirty = { ...waiting, ...l.dirty }
        })
      } else continue
      l.dirty = {}
      sent.push({ id, version: l.version })
    }
    if (writes.length === 0) return chain.current
    chain.current = chain.current
      .then(() => writeLines(writes))
      .then(() => {
        setTimeout(() => {
          for (const { id, version } of sent)
            if (local.current.get(id)?.version === version && session.current?.id !== id)
              local.current.delete(id)
          redraw()
        }, SETTLE_MS)
      })
      .catch(() => {
        // Kept to go with the next write.
        for (const put of undo) put()
        toast({ message: 'Not saved. Check the line and try again.' })
      })
    return chain.current
  }

  const change = (id: string, next: LineFields, now = true) => {
    const l = localOf(id)
    // A note that stops being a task is no longer waiting to be done.
    const all = next.isTask === false ? { ...next, doneAt: null } : next
    l.fields = { ...l.fields, ...all }
    l.dirty = { ...l.dirty, ...all }
    l.version++
    redraw()
    clearTimeout(pause.current)
    if (now) queueMicrotask(flush)
    else pause.current = setTimeout(flush, PAUSE_MS)
  }

  /** Takes a line away. Returns what undoes it, if there is anything to bring back. */
  const drop = (id: string, restore?: LineFields) => {
    const l = localOf(id)
    const wasStored = l.stored
    if (!wasStored) {
      local.current.delete(id)
      redraw()
      return null
    }
    l.gone = true
    l.version++
    redraw()
    void flush()
    return () => {
      void chain.current.then(async () => {
        local.current.delete(id)
        await restoreNote(id)
        if (restore) change(id, restore)
        redraw()
      })
    }
  }

  const removeLine = (id: string, restore?: LineFields) => {
    const { today } = lines()
    const index = today.findIndex((n) => n.id === id)
    // What was under it moves up a level. A line never written down had nothing of its own.
    if (local.current.get(id)?.stored !== false)
      for (const child of withChildren(today, index).slice(1))
        change(child.id, { depth: child.depth - 1 })
    const undo = drop(id, restore)
    if (undo) toast({ message: 'Deleted the note', actionLabel: 'Undo', onAction: undo })
  }

  /** The cursor is leaving a line: tidy its words, or let it go if nothing is left. */
  const leave = () => {
    const s = session.current
    session.current = null
    if (!s) return
    const line = lineOf(s.id)
    if (!line) return
    if (cleanBody(line.body) === '') {
      // Undo brings back the words it had.
      removeLine(line.id, s.base.body ? { body: s.base.body } : undefined)
      return
    }
    if (line.body !== s.base.body) change(line.id, { body: cleanBody(line.body) })
    else void flush()
  }

  /** Lines never typed in are not kept around. */
  const dropBlanks = (except?: string) => {
    for (const [id, l] of local.current)
      if (!l.stored && id !== except && !{ ...l.made, ...l.fields }.body?.trim())
        local.current.delete(id)
  }

  const focus = (id: string, caret?: number) => {
    // Drawn first, so the field is there to take the cursor inside the same tap or key: iOS
    // keeps the keyboard down otherwise.
    flushSync(redraw)
    const el = fields.current.get(id)
    if (!el) return
    el.focus({ preventScroll: true })
    const to = caret ?? el.value.length
    el.setSelectionRange(to, to)
  }

  const onFocus = (id: string) => {
    if (session.current?.id !== id) {
      leave()
      const line = lineOf(id)
      if (!line) return
      session.current = startSession(line)
      dropBlanks(id)
    }
    setFocusId(id)
    setAt(null)
  }

  const onBlur = (to: EventTarget | null) => {
    // Moving to another line: its focus does the leaving.
    if (to instanceof HTMLTextAreaElement && to.dataset.line) return
    leave()
    dropBlanks()
    setFocusId(null)
    setAt(null)
  }

  const sessionFor = (line: Note) => {
    if (session.current?.id !== line.id) session.current = startSession(line)
    return session.current
  }

  /** Works the focused line's tags out again from its words and what was tapped. */
  const retag = (line: Note, body: string, now = true) => {
    const s = sessionFor(line)
    change(line.id, { body, ...deriveTags(s, body, candidates, words) }, now)
  }

  const onText = (id: string, value: string, caret: number) => {
    const line = lineOf(id)
    if (!line) return
    // "[] " at the start makes a checkbox.
    const box = /^\[\s?\]\s/.exec(value)?.[0].length ?? 0
    const text = value.slice(box)
    if (box) sessionFor(line).picks.isTask = true
    const to = Math.max(0, caret - box)
    setAt(atQuery(text.slice(0, to)))
    if (!box) return retag(line, text, false)
    // Words were taken out from before the cursor, so it is put back where it was.
    flushSync(() => retag(line, text, false))
    fields.current.get(id)?.setSelectionRange(to, to)
  }

  /** A new line after `above` among the day's lines, or at the end. */
  const make = (above: Note | undefined, given: Partial<Note>, before?: Note): string | null => {
    const day = latest.current.dayId
    if (!day) return null
    const place = () => {
      const { today } = lines()
      const i = above ? today.findIndex((n) => n.id === above.id) : -1
      const j = before ? today.findIndex((n) => n.id === before.id) : -1
      const top = before ? today[j - 1] : above ? today[i] : today.at(-1)
      const bottom = before ? today[j] : above ? today[i + 1] : undefined
      return positionBetween(top?.position, bottom?.position, Date.now())
    }
    let position = place()
    if (position === null) {
      // No room between the two: number the day again, well apart.
      const { today } = lines()
      const first = today[0]?.position ?? 0
      today.forEach((n, i) => {
        change(n.id, { position: first + i * POSITION_STEP * POSITION_STEP })
      })
      position = place() as number
    }
    const id = uuidv7()
    local.current.set(id, {
      made: {
        id,
        dayId: day,
        date: latest.current.date,
        body: '',
        kind: null,
        people: [],
        pinned: false,
        isTask: false,
        doneAt: null,
        createdAt: Date.now(),
        depth: 0,
        position,
        ...given,
      },
      fields: {},
      dirty: {},
      stored: false,
      version: 0,
    })
    return id
  }

  /** The line at the end of the day, ready to type in. */
  const newLine = () => {
    const last = lines().today.at(-1)
    const id = last && last.body.trim() === '' ? last.id : make(undefined, {})
    if (id) focus(id, 0)
    return id
  }

  const indent = (id: string, by: 1 | -1): boolean => {
    const { today } = lines()
    const index = today.findIndex((n) => n.id === id)
    if (!canIndent(today, index, by)) return false
    for (const line of withChildren(today, index)) change(line.id, { depth: line.depth + by })
    return true
  }

  const enter = (id: string, start: number, end: number) => {
    const { today } = lines()
    const line = lineOf(id)
    if (!line) return
    // From a line carried over, the next one is written today.
    if (!today.some((n) => n.id === id)) {
      newLine()
      return
    }
    if (line.body.trim() === '') {
      if (line.depth) indent(id, -1)
      else if (line.isTask) {
        sessionFor(line).picks.isTask = false
        retag(line, line.body)
      }
      return
    }
    const before = line.body.slice(0, start)
    const after = line.body.slice(end).replace(/^\s+/, '')
    if (before.trim() === '') {
      make(undefined, { depth: line.depth }, line)
      return focus(id, 0)
    }
    if (before !== line.body) retag(line, before)
    const blank = { body: '', people: [], kind: null, isTask: false, pinned: false }
    // At the end of a line with others under it, the new one goes in as the first of them, so
    // they stay where they are. Split in the middle, both halves stay level.
    const index = today.findIndex((n) => n.id === id)
    const under = !after && withChildren(today, index).length > 1
    const next = make(line, { depth: line.depth + (under ? 1 : 0), isTask: line.isTask })
    if (!next) return
    if (after) {
      const made = local.current.get(next) as Local
      const from: Session = { id: next, base: blank, added: [], removed: [], picks: {} }
      if (line.isTask) from.picks.isTask = true
      made.fields = { body: after, ...deriveTags(from, after, candidates, words) }
    }
    focus(next, 0)
    void flush()
  }

  /** Backspace with the cursor at the very start. Returns whether it did anything. */
  const backspace = (id: string): boolean => {
    const { today } = lines()
    const line = lineOf(id)
    const index = today.findIndex((n) => n.id === id)
    // A line carried over keeps its place: taking its checkbox away would make it vanish.
    if (!line || index < 0) return false
    if (line.isTask) {
      sessionFor(line).picks.isTask = false
      retag(line, line.body)
      return true
    }
    if (line.depth) return indent(id, -1) || true
    const above = today[index - 1]
    if (!above) {
      if (line.body !== '') return false
      session.current = null
      removeLine(id)
      fields.current.get(id)?.blur()
      return true
    }
    const caret = above.body.length
    change(above.id, {
      body: above.body + line.body,
      people: [...new Set([...above.people, ...line.people])],
      kind: above.kind ?? line.kind,
      pinned: above.pinned || line.pinned,
    })
    // The cursor moves first, so the keyboard stays up as the line goes.
    session.current = null
    focus(above.id, caret)
    // What was under it stays as deep as it was, now under the joined line.
    drop(id)
    return true
  }

  const toggleDone = (id: string) => {
    const line = lineOf(id)
    if (!line) return
    if (line.doneAt === null) checked.current.add(id)
    change(id, { doneAt: line.doneAt === null ? Date.now() : null })
  }

  /** The tag under a line was tapped: take it off. */
  const untag = (id: string, what: { person: string } | 'kind' | 'pin') => {
    const line = lineOf(id)
    if (!line) return
    const s = session.current?.id === id ? session.current : null
    if (!s) {
      if (what === 'kind') change(id, { kind: null })
      else if (what === 'pin') change(id, { pinned: false })
      else change(id, { people: line.people.filter((p) => p !== what.person) })
      return
    }
    if (what === 'kind') s.picks.kind = null
    else if (what === 'pin') s.picks.pinned = false
    else {
      s.removed.push(what.person)
      s.added = s.added.filter((p) => p !== what.person)
    }
    retag(line, line.body)
  }

  /** One of two with the same name was tapped. */
  const choose = (id: string, person: string) => {
    const line = lineOf(id)
    if (!line) return
    const s = session.current?.id === id ? session.current : null
    if (!s) return change(id, { people: [...line.people, person] })
    s.added.push(person)
    s.removed = s.removed.filter((p) => p !== person)
    retag(line, line.body)
  }

  // What the toolbar does, to the line with the cursor.
  const focused = () => (focusId ? lineOf(focusId) : undefined)
  const pick = (picks: Session['picks']) => {
    const line = focused()
    if (!line) return
    const s = sessionFor(line)
    s.picks = { ...s.picks, ...picks }
    retag(line, line.body)
  }
  const toolbar = {
    kind: (kind: NoteKind) => pick({ kind: focused()?.kind === kind ? null : kind }),
    task: () => pick({ isTask: !focused()?.isTask }),
    pin: () => pick({ pinned: !focused()?.pinned }),
    indent: (by: 1 | -1) => focusId && indent(focusId, by),
    /** Puts "@" at the cursor, to find someone by name. */
    at: () => {
      const line = focused()
      const el = focusId ? fields.current.get(focusId) : undefined
      if (!line || !el) return
      const head = line.body.slice(0, el.selectionStart)
      const typed = `${head === '' || /\s$/.test(head) ? '' : ' '}@`
      const body = head + typed + line.body.slice(el.selectionEnd)
      flushSync(() => onText(line.id, body, head.length + typed.length))
      el.setSelectionRange(head.length + typed.length, head.length + typed.length)
    },
    mention: (who: Candidate) => {
      const line = focused()
      const el = focusId ? fields.current.get(focusId) : undefined
      if (!line || !el) return
      const head = line.body.slice(0, el.selectionStart).replace(/@[\p{L}'-]*$/u, '')
      const name = `${who.names[0] ?? who.label} `
      const s = sessionFor(line)
      s.added.push(who.id)
      s.removed = s.removed.filter((p) => p !== who.id)
      flushSync(() => {
        setAt(null)
        retag(line, head + name + line.body.slice(el.selectionEnd), false)
      })
      el.setSelectionRange(head.length + name.length, head.length + name.length)
    },
    remove: () => {
      const line = focused()
      if (!line) return
      const s = session.current
      session.current = null
      removeLine(line.id, s?.base.body ? { body: s.base.body } : undefined)
      fields.current.get(line.id)?.blur()
      setFocusId(null)
    },
    done: () => {
      if (focusId) fields.current.get(focusId)?.blur()
    },
  }

  // Leaving the screen or the app: nothing typed is left unwritten.
  const closing = useRef({ leave, flush })
  closing.current = { leave, flush }
  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === 'hidden') void closing.current.flush()
    }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', hidden)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', hidden)
      closing.current.leave()
      void closing.current.flush()
    }
  }, [])

  const { carried, today } = lines()
  return {
    carried,
    today,
    focusId,
    focusedLine: focusId
      ? (today.find((n) => n.id === focusId) ?? carried.find((n) => n.id === focusId))
      : undefined,
    /** The "@ab" at the cursor, or null. */
    at,
    fieldRef: (id: string) => (el: HTMLTextAreaElement | null) => {
      if (el) fields.current.set(id, el)
      else fields.current.delete(id)
    },
    fieldOf: (id: string) => fields.current.get(id),
    newLine,
    focus,
    onFocus,
    onBlur,
    onText,
    onCaret: (value: string, caret: number) => setAt(atQuery(value.slice(0, caret))),
    enter,
    backspace,
    indent,
    toggleDone,
    untag,
    choose,
    pickTask: () => pick({ isTask: true }),
    toolbar,
    date,
    dayId,
  }
}

export type NoteLines = ReturnType<typeof useNoteLines>
