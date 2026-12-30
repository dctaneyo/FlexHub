import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../design/Button'
import { IconButton } from '../design/IconButton'
import { useSettings } from '../settings/useSettings'
import { removeNote, saveNote } from './actions'
import { atQuery, type Candidate, cleanBody, detectNote, suggest } from './detect'
import { KIND_LABEL, type NoteKind } from './model'
import '../team/team.css'
import './composer.css'

const KINDS = Object.keys(KIND_LABEL) as NoteKind[]

/** The chips tapped by hand. A field left out is still read from the words; null means "none". */
interface Picks {
  personId?: string | null
  kind?: NoteKind | null
  isTask?: boolean
  pinned?: boolean
}

const EMPTY: { text: string; picks: Picks } = { text: '', picks: {} }

export interface ComposerProps {
  /** The day the note is written on. */
  date: string
  candidates: readonly Candidate[]
  /** Who the note is already about. */
  personId: string
  /** Puts the line away. */
  onDone: () => void
  /** The text field, so a tap elsewhere can raise the keyboard at once. */
  fieldRef?: React.RefObject<HTMLTextAreaElement | null>
}

/**
 * A note about one person, written on their page: what kind it is and whether it is a task are
 * read from the words and light up before you save. Tapping a chip picks or corrects. Return saves
 * and the line is ready for the next one.
 */
export function Composer(props: ComposerProps) {
  const { settings } = useSettings()
  const [draft, setDraft] = useState(EMPTY)
  const [status, setStatus] = useState<
    { savedId: string; savedText: string } | { error: string } | null
  >(null)
  const own = useRef<HTMLTextAreaElement>(null)
  const field = props.fieldRef ?? own
  const { text, picks } = draft
  const pick = (more: Picks, words = text) =>
    setDraft({ text: words, picks: { ...picks, ...more } })

  const read = detectNote(text, props.candidates, settings.noteWords)
  const personId = picks.personId !== undefined ? picks.personId : props.personId
  const kind = picks.kind !== undefined ? picks.kind : read.kind
  const isTask = picks.isTask ?? read.task
  const pinned = picks.pinned ?? read.pin
  const person = props.candidates.find((c) => c.id === personId)
  const at = atQuery(text)

  // The line grows with the note, up to a few lines.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the height follows what is typed
  useLayoutEffect(() => {
    const el = field.current
    if (!el) return
    el.style.height = 'auto'
    if (el.scrollHeight) el.style.height = `${el.scrollHeight + 2}px`
  }, [text, field])

  const save = async (asTask = false) => {
    const body = cleanBody(text)
    if (body === '') return
    const was = draft
    // Cleared at once so the next one can be typed; put back if it could not be kept.
    setDraft(EMPTY)
    try {
      const id = await saveNote({
        date: props.date,
        form: {
          body,
          kind,
          people: personId ? [personId] : [],
          isTask: asTask || isTask,
          pinned,
        },
      })
      setStatus({ savedId: id, savedText: body })
    } catch {
      setDraft(was)
      setStatus({ error: 'Not saved. Your note is still here.' })
    }
  }

  const personChip = (c: Candidate, pressed: boolean) => (
    <button
      key={c.id}
      type="button"
      className="fx-chip"
      aria-pressed={pressed}
      aria-label={pressed ? `About ${c.label}. Remove` : c.label}
      onClick={() => {
        // "@ab" becomes the name.
        if (at !== null)
          pick({ personId: c.id }, text.replace(/@[\p{L}'-]*$/u, `${c.names[0] ?? c.label} `))
        else pick({ personId: pressed ? null : c.id })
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
        ) : status && text === '' ? (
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
            About
          </span>
          {at !== null
            ? suggest(at, props.candidates).map((c) => personChip(c, false))
            : person
              ? personChip(person, true)
              : props.candidates.map((c) => personChip(c, false))}
        </div>
        <Button variant="quiet" className="fx-plain-button" onClick={props.onDone}>
          Done
        </Button>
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
            setDraft({ text: next, picks: next === '' ? {} : picks })
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.currentTarget.blur()
              props.onDone()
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
