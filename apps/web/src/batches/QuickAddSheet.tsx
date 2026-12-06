import { useState } from 'react'
import { Button } from '../design/Button'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { TextField } from '../design/TextField'
import { type Suggestable, suggestions } from './quickAdd'

/** Add someone to the day with just a name. Everything else can be changed later on Team. */
export function QuickAddSheet<T extends Suggestable>(props: {
  people: readonly T[]
  onDay: ReadonlySet<string>
  onAddNew: (name: string) => void
  onAddKnown: (person: T) => void
  onClose: () => void
}) {
  const [name, setName] = useState('')
  const matches = suggestions(name, props.people, props.onDay)
  const trimmed = name.trim()
  return (
    <Sheet
      open
      title="Add team member"
      onClose={props.onClose}
      footer={
        <Button variant="primary" disabled={trimmed === ''} onClick={() => props.onAddNew(trimmed)}>
          {trimmed === '' ? 'Add' : `Add ${trimmed}`}
        </Button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (trimmed !== '') props.onAddNew(trimmed)
        }}
      >
        <Stack gap="3">
          <TextField
            label="Name"
            value={name}
            onChange={setName}
            autoFocus
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="done"
          />
          {matches.length > 0 ? (
            <Stack gap="2" role="group" aria-label="Added before">
              <Text tone="graphite" variant="label">
                Added before
              </Text>
              {matches.map((p) => (
                <Button key={p.id} onClick={() => props.onAddKnown(p)}>
                  {p.preferredName ? `${p.gridName} (${p.preferredName})` : p.gridName}
                </Button>
              ))}
            </Stack>
          ) : null}
        </Stack>
      </form>
    </Sheet>
  )
}
