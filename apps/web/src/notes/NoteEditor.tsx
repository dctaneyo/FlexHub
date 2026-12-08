import { useEffect, useRef, useState } from 'react'
import { Button } from '../design/Button'
import { Combobox } from '../design/Combobox'
import { Picker } from '../design/Picker'
import { Stack } from '../design/Stack'
import { Switch } from '../design/Switch'
import { Text } from '../design/Text'
import { TextArea } from '../design/TextArea'
import type { NoteForm } from './actions'
import type { Note } from './model'
import { KIND_OPTIONS, type KindChoice } from './NoteSheet'
/**
 * The note form, always open on a tablet or desktop: start typing, no button to press first. It is
 * blank for a new note, or holds the note picked from the list. Saving a new note leaves it blank
 * and ready for the next one.
 */
export function NoteEditor(props: {
  note: Note | null
  people: ReadonlyArray<{ id: string; label: string }>
  /** Put the cursor in the note on arrival. Left off where it would raise an on-screen keyboard. */
  focus?: boolean
  onSave: (form: NoteForm) => void
  onRemove: () => void
  /** Let go of the picked note and go back to a blank one. */
  onNew: () => void
}) {
  const { note } = props
  const [body, setBody] = useState(note?.body ?? '')
  const [kind, setKind] = useState<KindChoice>(note?.kind ?? 'general')
  const [personId, setPersonId] = useState<string | null>(note?.personId ?? null)
  const [isTask, setIsTask] = useState(note?.isTask ?? false)
  const [pinned, setPinned] = useState(note?.pinned ?? false)
  const [error, setError] = useState('')
  const area = useRef<HTMLTextAreaElement>(null)
  // Ready to type on arrival, without scrolling anything to get there.
  useEffect(() => {
    if (props.focus) area.current?.focus({ preventScroll: true })
  }, [props.focus])
  const save = () => {
    if (body.trim() === '') return setError('Write something first.')
    props.onSave({ body, kind: kind === 'general' ? null : kind, personId, isTask, pinned })
  }
  return (
    <section
      className="fx-panel__section fx-noteeditor"
      aria-label={note ? 'Edit note' : 'New note'}
    >
      <Text as="h2" variant="caption" className="fx-panel__title">
        {note ? 'Edit note' : 'New note'}
      </Text>
      <Stack gap="4">
        <TextArea
          label="Note"
          value={body}
          onChange={(v) => {
            setBody(v)
            setError('')
          }}
          rows={6}
          error={error}
          maxLength={2000}
          ref={area}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) save()
          }}
        />
        <Picker label="Type" options={KIND_OPTIONS} value={kind} onChange={setKind} />
        <Combobox
          label="About (optional)"
          options={props.people.map((p) => ({ value: p.id, label: p.label }))}
          value={personId}
          onChange={setPersonId}
          placeholder="Search by name"
        />
        {personId ? (
          <Button variant="quiet" onClick={() => setPersonId(null)}>
            Clear person
          </Button>
        ) : null}
        <Switch label="Task: keep showing until done" checked={isTask} onChange={setIsTask} />
        <Switch label="Pin: keep showing on later days" checked={pinned} onChange={setPinned} />
      </Stack>
      <div className="fx-actions">
        <Button variant="primary" onClick={save}>
          Save
        </Button>
        {note ? (
          <>
            <Button variant="quiet" onClick={props.onNew}>
              New note instead
            </Button>
            <Button variant="quiet" onClick={props.onRemove}>
              Delete note
            </Button>
          </>
        ) : null}
      </div>
    </section>
  )
}
