import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../design/Button'
import { IconButton } from '../design/IconButton'
import { changeNote, removeNote, saveNote } from './actions'
import { atQuery, type Candidate, cleanBody, detectNote, suggest } from './detect'
import { type Draft, EMPTY_DRAFT, readDraft, writeDraft } from './draft'
import { KIND_LABEL, type Note, type NoteKind } from './model'
import '../team/team.css'
import './composer.css'

const KINDS = Object.keys(KIND_LABEL) as NoteKind[]

export interface ComposerProps {
  /** The day the note is written on. */
  date: string
  candidates: readonly Candidate[]
  /** A note being changed, or null for a new one. */
  note: Note | null
  /** Someone the new note is already about, such as on their profile. */
  personId?: string
  /** Put the cursor in the line as it appears. */
  autoFocus?: boolean
  /** Keep a half-written new note while you are elsewhere. */
  keepDraft?: boolean
  /** A changed note was saved with the arrow or Return. */
  onChanged?: () => void
  /** A new note was saved. */
  onSaved?: () => void
  onDelete?: (note: Note) => void
  /** Shows a Done button that puts the line away. New words in a changed note are kept. */
  onDone?: () => void
  /** The text field, so a tap elsewhere can raise the keyboard at once. */
  fieldRef?: React.RefObject<HTMLTextAreaElement | null>
}

/**
 * Writing a note in one place: type it, and who, what kind and whether it is a task are read from
 * the words and light up before you save. Tapping a chip picks or corrects. Return saves and the
 * line is ready for the next one.
 */
export function Composer(props: ComposerProps) {
  const { note } = props
  const [draft, setDraft] = useState<Draft>(() =>
    note ? { text: note.body, picks: {} } : props.keepDraft ? readDraft() : EMPTY_DRAFT,
  )
  const [status, setStatus] = useState<
    { savedId: string; savedText: string } | { error: string } | null
  >(null)
  const own = useRef<HTMLTextAreaElement>(null)
  const field = props.fieldRef ?? own
  const { text, picks } = draft

  const update = (next: Draft) => {
    setDraft(next)
    if (!note && props.keepDraft) writeDraft(next)
  }
  // A new note keeps what was tapped until it is saved. One already written changes at once.
  const pick = (more: Draft['picks'], words = text) => {
    if (!note) return update({ text: words, picks: { ...picks, ...more } })
    if (words !== text) update({ text: words, picks })
    void changeNote(note.id, more).catch(() => setStatus({ error: 'Not saved. Try that again.' }))
  }

  const read = detectNote(text, props.candidates)
  const auto = note === null
  const only = read.people.length === 1 && read.unsure.length === 0 ? read.people[0] : undefined
  const personId = note
    ? note.personId
    : picks.personId !== undefined
      ? picks.personId
      : (props.personId ?? only?.id ?? null)
  const kind = note ? note.kind : picks.kind !== undefined ? picks.kind : read.kind
  const isTask = note ? note.isTask : (picks.isTask ?? read.task)
  const pinned = note ? note.pinned : (picks.pinned ?? false)
  const person = props.candidates.find((c) => c.id === personId)

  const at = atQuery(text)
  const unsettled =
    auto && picks.personId === undefined && !props.personId
      ? read.people.length + read.unsure.length > 1 || read.unsure.length > 0
        ? [...read.people, ...read.unsure]
        : []
      : []

  // The line grows with the note, up to a few lines.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the height follows what is typed
  useLayoutEffect(() => {
    const el = field.current
    if (!el) return
    el.style.height = 'auto'
    if (el.scrollHeight) el.style.height = `${el.scrollHeight + 2}px`
  }, [text, field])

  // biome-ignore lint/correctness/useExhaustiveDependencies: only as it appears
  useEffect(() => {
    if (props.autoFocus) field.current?.focus({ preventScroll: true })
  }, [])

  // New words in a written note are kept however you leave it: Done, another note, another
  // screen. Only Escape and Delete let them go.
  const leaving = useRef({ note, text, keep: true })
  leaving.current = { ...leaving.current, note, text }
  // biome-ignore lint/correctness/useExhaustiveDependencies: only as it goes away, and the day of a written note never changes
  useEffect(() => {
    leaving.current.keep = true
    return () => {
      const last = leaving.current
      if (!last.keep || !last.note || last.text === last.note.body || !last.text.trim()) return
      const { id, personId, kind, isTask, pinned } = last.note
      void saveNote({
        date: props.date,
        id,
        form: { body: last.text, personId, kind, isTask, pinned },
      }).catch(() => {})
    }
  }, [])

  const save = async (asTask = false) => {
    if (cleanBody(text) === '') return
    const was = draft
    const form = {
      body: auto ? cleanBody(text) : text,
      kind,
      personId,
      isTask: asTask || isTask,
      pinned,
    }
    // Cleared at once so the next one can be typed; put back if it could not be kept.
    if (!note) update(EMPTY_DRAFT)
    else leaving.current.keep = false
    try {
      const id = await saveNote({ date: props.date, id: note?.id, form })
      if (note) props.onChanged?.()
      else {
        setStatus({ savedId: id, savedText: form.body })
        props.onSaved?.()
      }
    } catch {
      leaving.current.keep = true
      if (!note) update(was)
      setStatus({ error: 'Not saved. Your note is still here.' })
    }
  }

  const person_chip = (c: Candidate, pressed: boolean, unsure = false) => (
    <button
      key={c.id}
      type="button"
      className="fx-chip"
      aria-pressed={pressed}
      data-unsure={unsure ? 'true' : undefined}
      aria-label={pressed ? `About ${c.label}. Remove` : c.label}
      onClick={() => {
        if (at !== null) {
          // "@ab" becomes the name.
          pick({ personId: c.id }, text.replace(/@[\p{L}'-]*$/u, `${c.names[0] ?? c.label} `))
        } else pick({ personId: pressed ? null : c.id })
      }}
    >
      <span>{c.label}</span>
      {pressed ? <span aria-hidden="true">×</span> : null}
    </button>
  )
  const toggle = (label: ReactNode, pressed: boolean, onClick: () => void, key?: string) => (
    <button key={key} type="button" className="fx-chip" aria-pressed={pressed} onClick={onClick}>
      {label}
    </button>
  )

  return (
    // Tapping a chip or a button must not take the cursor, so the keyboard stays up.
    // biome-ignore lint/a11y/noStaticElementInteractions: only keeps focus where it is
    <div
      className="fx-composer"
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLTextAreaElement)) event.preventDefault()
      }}
    >
      <div className="fx-composer__status" role="status">
        {status && 'error' in status ? (
          <span className="fx-composer__error">{status.error}</span>
        ) : note ? (
          <>
            <strong>Editing note</strong>
            <Button
              variant="quiet"
              className="fx-text-button"
              onClick={() => {
                leaving.current.keep = false
                props.onDelete?.(note)
              }}
            >
              Delete note
            </Button>
          </>
        ) : status && 'savedId' in status && text === '' ? (
          <>
            <span className="fx-composer__saved">Saved: {status.savedText}</span>
            <Button
              variant="quiet"
              className="fx-plain-button"
              onClick={() => {
                void removeNote(status.savedId)
                setStatus(null)
              }}
            >
              Undo
            </Button>
          </>
        ) : null}
      </div>
      <div className="fx-composer__row">
        <div className="fx-composer__chips" role="group" aria-label="About">
          <span className="fx-composer__label" aria-hidden="true">
            {unsettled.length > 0 && at === null && !person ? 'Which one?' : 'About'}
          </span>
          {at !== null
            ? suggest(at, props.candidates).map((c) => person_chip(c, false))
            : person
              ? person_chip(person, true)
              : unsettled.length > 0
                ? unsettled.map((c) => person_chip(c, false, true))
                : props.candidates.filter((c) => c.tier === 0).map((c) => person_chip(c, false))}
        </div>
        {props.onDone ? (
          <Button variant="quiet" className="fx-plain-button" onClick={props.onDone}>
            Done
          </Button>
        ) : null}
      </div>
      <div className="fx-composer__chips" role="group" aria-label="Type">
        {KINDS.map((k) =>
          toggle(KIND_LABEL[k], kind === k, () => pick({ kind: kind === k ? null : k }), k),
        )}
        {toggle('Task', isTask, () => pick({ isTask: !isTask }))}
        {toggle('Pin', pinned, () => pick({ pinned: !pinned }))}
      </div>
      <div className="fx-composer__line">
        <textarea
          ref={field}
          className="fx-composer__field"
          aria-label="Note"
          placeholder="Write a note"
          rows={1}
          maxLength={2000}
          value={text}
          enterKeyHint="send"
          onChange={(event) => {
            setStatus(null)
            // With the line emptied, hand picks go too: the next note starts clean.
            const next = event.target.value
            update({ text: next, picks: next === '' && !note ? {} : picks })
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              // In a written note, Escape lets the new words go.
              leaving.current.keep = false
              event.currentTarget.blur()
              props.onDone?.()
              return
            }
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
            event.preventDefault()
            void save(event.metaKey || event.ctrlKey)
          }}
        />
        <IconButton
          icon="arrow-up"
          label="Save"
          variant="primary"
          className="fx-composer__send"
          disabled={cleanBody(text) === ''}
          onClick={() => void save()}
        />
      </div>
    </div>
  )
}
