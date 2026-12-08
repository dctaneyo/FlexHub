import { displayName } from '@flexhub/shared'
import { useMemo, useState } from 'react'
import { Button } from '../design/Button'
import { cx } from '../design/cx'
import { Rule } from '../design/Rule'
import { Tag } from '../design/Tag'
import { Text } from '../design/Text'
import { useToast } from '../design/Toast'
import { EmptyState } from '../shell/EmptyState'
import { useLayout } from '../shell/useLayout'
import { useRows } from '../sync/useRows'
import { useDayRoster } from '../team/useDayRoster'
import { removeNote, restoreNote, saveNote, setDone } from './actions'
import { KIND_LABEL, type Note, notesForDay, readNotes } from './model'
import { NoteEditor } from './NoteEditor'
import { NoteSheet } from './NoteSheet'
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
  const { date, dayId, known, ready } = useDayRoster()
  const noteRows = useRows('notes')
  const dayRows = useRows('days')
  const [editing, setEditing] = useState<Note | 'new' | null>(null)
  // A tablet or desktop keeps the editor open beside the notes, so there is no "New note" to press.
  const layout = useLayout()
  const inline = layout !== 'phone'
  const split = layout === 'wide'
  const [pickedId, setPickedId] = useState<string | null>(null)
  // A new key makes the editor start again, blank, after a save.
  const [fresh, setFresh] = useState(0)

  const notes = useMemo(() => readNotes(noteRows.rows, dayRows.rows), [noteRows.rows, dayRows.rows])
  const { carried, today } = useMemo(() => notesForDay(notes, dayId, date), [notes, dayId, date])
  const people = useMemo(
    () => known.map((p) => ({ id: p.id, label: displayName(p, known) })),
    [known],
  )
  const nameOf = (id: string | null) => people.find((p) => p.id === id)?.label

  const picked = notes.find((n) => n.id === pickedId) ?? null
  const remove = (note: Note) => {
    setEditing(null)
    if (note.id === pickedId) setPickedId(null)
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
          data-selected={n.id === pickedId || undefined}
        >
          <button
            type="button"
            className="fx-notes__body"
            aria-pressed={inline ? n.id === pickedId : undefined}
            onClick={() => (inline ? setPickedId(n.id) : setEditing(n))}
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

  const editor = (
    <NoteEditor
      key={picked ? picked.id : `new-${fresh}`}
      note={picked}
      people={people}
      focus={split}
      onNew={() => setPickedId(null)}
      onRemove={() => picked && remove(picked)}
      onSave={(form) => {
        void saveNote({ date, id: picked?.id, form })
        toast({ message: picked ? 'Note saved' : 'Note added', duration: 2000 })
        setPickedId(null)
        setFresh((n) => n + 1)
      }}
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
  return (
    <div className={cx('fx-team', 'fx-notes', split && 'fx-notes--split')}>
      {inline ? (
        <>
          <div className="fx-notes__main">
            {!split ? <div className="fx-notes__inline">{editor}</div> : null}
            {empty ? (
              <Text tone="graphite">
                No notes today.{' '}
                {split
                  ? 'Write one on the right: recognition, coaching and training. Pin what should stay in view tomorrow.'
                  : 'Write what you see above. Pin what should stay in view tomorrow.'}
              </Text>
            ) : (
              <div className="fx-notes__lists">{sections}</div>
            )}
          </div>
          {split ? (
            <aside className="fx-notes__panel" aria-label="Note editor">
              {editor}
            </aside>
          ) : null}
        </>
      ) : !ready ? null : empty ? (
        <EmptyState
          icon="notes"
          title="No notes today"
          message="Write what you see: recognition, coaching and training. Pin what should stay in view tomorrow."
          action={{ label: 'New note', onClick: () => setEditing('new') }}
        />
      ) : (
        <>
          <div className="fx-notes__head">
            <Button variant="primary" icon="plus" onClick={() => setEditing('new')}>
              New note
            </Button>
          </div>
          {sections}
        </>
      )}
      {editing ? (
        <NoteSheet
          key={editing === 'new' ? 'new' : editing.id}
          note={editing === 'new' ? null : editing}
          people={people}
          onClose={() => setEditing(null)}
          onRemove={() => editing !== 'new' && remove(editing)}
          onSave={(form) => {
            void saveNote({ date, id: editing === 'new' ? undefined : editing.id, form })
            setEditing(null)
          }}
        />
      ) : null}
    </div>
  )
}
