import { useState } from 'react'
import { Button } from '../design/Button'
import { Combobox } from '../design/Combobox'
import { Picker } from '../design/Picker'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Switch } from '../design/Switch'
import { TextArea } from '../design/TextArea'
import type { NoteForm } from './actions'
import { KIND_LABEL, type Note, type NoteKind } from './model'

export type KindChoice = NoteKind | 'general'
export const KIND_OPTIONS = [
  { value: 'general' as const, label: 'General' },
  ...(Object.keys(KIND_LABEL) as NoteKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] })),
]

/** Write a note, or change one. A task stays on every day until it is marked done. */
export function NoteSheet(props: {
  note: Note | null
  people: ReadonlyArray<{ id: string; label: string }>
  /** A person to start the note about, when writing from their page. */
  initialPersonId?: string | null
  onSave: (form: NoteForm) => void
  onRemove: () => void
  onClose: () => void
}) {
  const { note } = props
  const [body, setBody] = useState(note?.body ?? '')
  const [kind, setKind] = useState<KindChoice>(note?.kind ?? 'general')
  const [personId, setPersonId] = useState<string | null>(
    note?.personId ?? props.initialPersonId ?? null,
  )
  const [isTask, setIsTask] = useState(note?.isTask ?? false)
  const [pinned, setPinned] = useState(note?.pinned ?? false)
  const [error, setError] = useState('')

  const save = () => {
    if (body.trim() === '') return setError('Write something first.')
    props.onSave({ body, kind: kind === 'general' ? null : kind, personId, isTask, pinned })
  }

  return (
    <Sheet
      open
      title={note ? 'Edit note' : 'New note'}
      onClose={props.onClose}
      footer={
        <>
          {note ? (
            <Button variant="destructive" onClick={props.onRemove}>
              Delete note
            </Button>
          ) : null}
          <Button variant="primary" onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <Stack gap="4">
        <TextArea
          label="Note"
          value={body}
          onChange={(v) => {
            setBody(v)
            setError('')
          }}
          rows={5}
          error={error}
          maxLength={2000}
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
    </Sheet>
  )
}
