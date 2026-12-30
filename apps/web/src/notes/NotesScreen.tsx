import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Button } from '../design/Button'
import { Icon } from '../design/Icon'
import { Rule } from '../design/Rule'
import { Tag } from '../design/Tag'
import { Text } from '../design/Text'
import { useToast } from '../design/Toast'
import { EmptyState } from '../shell/EmptyState'
import { useDesktop } from '../shell/useLayout'
import { useRows } from '../sync/useRows'
import { useDayRoster } from '../team/useDayRoster'
import { removeNote, restoreNote, setDone } from './actions'
import { Composer } from './Composer'
import { onNoteLineWanted, readDraft } from './draft'
import { KIND_LABEL, type Note, notesForDay, readNotes } from './model'
import { NoteDock } from './NoteDock'
import { useCandidates } from './useCandidates'
import './notes.css'

const short = (iso: string | null) => {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y as number, (m as number) - 1, d as number)).toLocaleDateString(
    'en-US',
    {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    },
  )
}

/** What to remember and follow up on. Pinned notes and open tasks stay in view until you are done. */
export function NotesScreen() {
  const { toast } = useToast()
  const { date, dayId, ready } = useDayRoster()
  const candidates = useCandidates()
  const noteRows = useRows('notes')
  const dayRows = useRows('days')
  // A computer keeps the note line at the top. A phone, a tablet and a Duo have a bar at the
  // bottom that opens into it, over the keyboard.
  const desktop = useDesktop()
  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [wanted, setWanted] = useState(0)
  const field = useRef<HTMLTextAreaElement>(null)
  const notes = useMemo(() => readNotes(noteRows.rows, dayRows.rows), [noteRows.rows, dayRows.rows])
  const { carried, today } = useMemo(() => notesForDay(notes, dayId, date), [notes, dayId, date])
  const editing = notes.find((n) => n.id === editingId) ?? null
  const nameOf = (id: string | null) => candidates.find((c) => c.id === id)?.label

  // "N" on a keyboard, from here or any other screen.
  useEffect(
    () =>
      onNoteLineWanted(() => {
        setEditingId(null)
        setOpen(true)
        setWanted((n) => n + 1)
      }),
    [],
  )
  useEffect(() => {
    if (wanted) field.current?.focus()
  }, [wanted])

  /** Opens the line with the cursor in it. Both at once, inside the tap, or iOS keeps the keyboard down. */
  const write = () => {
    flushSync(() => {
      setEditingId(null)
      setOpen(true)
    })
    field.current?.focus({ preventScroll: true })
  }
  const change = (note: Note) => {
    setEditingId(note.id)
    setOpen(true)
  }
  const putAway = () => {
    setEditingId(null)
    setOpen(false)
  }
  const remove = (note: Note) => {
    putAway()
    void removeNote(note.id)
    toast({
      message: 'Deleted the note',
      actionLabel: 'Undo',
      onAction: () => void restoreNote(note.id),
    })
  }
  const list = (items: Note[], fromEarlier: boolean) => (
    <ul className="fx-notes__list">
      {items.map((n) => (
        <li
          key={n.id}
          className="fx-notes__item"
          data-done={n.doneAt !== null || undefined}
          data-selected={n.id === editingId || undefined}
        >
          <button
            type="button"
            className="fx-notes__body"
            aria-pressed={n.id === editingId}
            onClick={() => change(n)}
          >
            <span className="fx-notes__meta">
              {n.pinned ? <Tag tone="accent">Pinned</Tag> : null}
              {n.isTask ? (
                <Tag tone={n.doneAt !== null ? 'neutral' : 'watch'}>
                  {n.doneAt !== null ? 'Done' : 'Task'}
                </Tag>
              ) : null}
              {n.kind ? <Tag>{KIND_LABEL[n.kind]}</Tag> : null}
              {nameOf(n.personId) ? (
                <Text as="span" variant="label" tone="graphite">
                  {nameOf(n.personId)}
                </Text>
              ) : null}
              {fromEarlier ? (
                <Text as="span" variant="label" tone="graphite">
                  from {short(n.date)}
                </Text>
              ) : null}
            </span>
            <Text as="span" className="fx-notes__text">
              {n.body}
            </Text>
          </button>
          {n.isTask ? (
            <Button
              aria-label={n.doneAt !== null ? 'Reopen task' : 'Mark task done'}
              onClick={() => void setDone(n.id, n.doneAt === null)}
            >
              {n.doneAt !== null ? 'Reopen' : 'Done'}
            </Button>
          ) : null}
          <Rule className="fx-notes__rule" />
        </li>
      ))}
    </ul>
  )

  const composer = (
    <Composer
      key={editing?.id ?? 'new'}
      date={date}
      candidates={candidates}
      note={editing}
      keepDraft
      fieldRef={field}
      autoFocus={desktop}
      onChanged={() => {
        toast({ message: 'Note saved', duration: 2000 })
        putAway()
      }}
      onDelete={remove}
      onCancelEdit={putAway}
      onDone={desktop ? undefined : putAway}
    />
  )
  const sections = (
    <>
      {carried.length > 0 ? (
        <section className="fx-notes__section" aria-labelledby="carried-h">
          <Text as="h2" variant="title3" id="carried-h">
            Still open <span className="fx-notes__count">{carried.length}</span>
          </Text>
          {list(carried, true)}
        </section>
      ) : null}
      {today.length > 0 ? (
        <section className="fx-notes__section" aria-labelledby="today-h">
          <Text as="h2" variant="title3" id="today-h">
            This day <span className="fx-notes__count">{today.length}</span>
          </Text>
          {list(today, false)}
        </section>
      ) : null}
    </>
  )
  const empty = ready && carried.length === 0 && today.length === 0
  const kept = open ? '' : readDraft().text.trim()
  return (
    <div className="fx-team fx-notes">
      {desktop ? (
        <div className="fx-notes__main">
          <section className="fx-notes__compose" aria-label={editing ? 'Edit note' : 'New note'}>
            {composer}
          </section>
          {empty ? (
            <Text tone="graphite">No notes yet.</Text>
          ) : (
            <div className="fx-notes__lists">{sections}</div>
          )}
        </div>
      ) : (
        <>
          {!ready ? (
            <Text tone="graphite" role="status">
              Loading notes
            </Text>
          ) : empty ? (
            <EmptyState icon="notes" title="No notes today" />
          ) : (
            sections
          )}
          <NoteDock open={open}>
            {open ? (
              composer
            ) : (
              <Button variant="secondary" className="fx-notedock__open" onClick={write}>
                <span className="fx-notedock__words">{kept || 'Write a note'}</span>
                <Icon name="plus" size="sm" />
              </Button>
            )}
          </NoteDock>
        </>
      )}
    </div>
  )
}
