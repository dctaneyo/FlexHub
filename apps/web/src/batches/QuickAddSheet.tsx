import { useState } from 'react'
import { Button } from '../design/Button'
import { Picker } from '../design/Picker'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { TextField } from '../design/TextField'
import {
  type Center,
  centerName,
  centerOptions,
  readLastCenter,
  toStored,
  writeLastCenter,
} from '../team/centers'
import { type Suggestable, suggestions } from './quickAdd'

/** Add someone to the day with just a name. Everything else can be changed later on Team. */
export function QuickAddSheet<T extends Suggestable>(props: {
  people: readonly T[]
  onDay: ReadonlySet<string>
  /** The work centers to choose from. */
  centers: readonly string[]
  /** `center` is where they work today, with Fulfillment as null. */
  onAddNew: (name: string, center: Center, chosen: boolean) => void
  onAddKnown: (person: T, center: Center) => void
  onClose: () => void
}) {
  const [name, setName] = useState('')
  // Untouched, someone new starts where the last new person did, and someone known where they
  // usually work. Once a center is chosen here it applies to whoever is added.
  const [last] = useState(readLastCenter)
  const [picked, setPicked] = useState<Center | undefined>(undefined)
  const shown = picked === undefined ? last : picked
  const addNew = (who: string) => {
    const center = toStored(shown)
    writeLastCenter(center)
    props.onAddNew(who, center, picked !== undefined)
  }
  const matches = suggestions(name, props.people, props.onDay)
  const trimmed = name.trim()
  return (
    <Sheet
      open
      title="Add team member"
      onClose={props.onClose}
      footer={
        <Button variant="primary" disabled={trimmed === ''} onClick={() => addNew(trimmed)}>
          {trimmed === '' ? 'Add' : `Add ${trimmed}`}
        </Button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (trimmed !== '') addNew(trimmed)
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
          <Picker
            label="Work center"
            options={centerOptions(props.centers, [shown])}
            value={centerName(shown)}
            onChange={(v) => setPicked(toStored(v))}
            hint={
              picked === undefined
                ? 'Someone added before keeps the center they usually work in.'
                : undefined
            }
          />
          {matches.length > 0 ? (
            <Stack gap="2" role="group" aria-label="Added before">
              <Text tone="graphite" variant="label">
                Added before
              </Text>
              {matches.map((p) => (
                <Button
                  key={p.id}
                  onClick={() =>
                    props.onAddKnown(p, toStored(picked === undefined ? p.homeCenter : picked))
                  }
                >
                  {p.preferredName ? `${p.gridName} (${p.preferredName})` : p.gridName}
                  {p.homeCenter ? ` · ${p.homeCenter}` : ''}
                </Button>
              ))}
            </Stack>
          ) : null}
        </Stack>
      </form>
    </Sheet>
  )
}
