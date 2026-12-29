import { useState } from 'react'
import { Button } from '../design/Button'
import { OptionList } from '../design/OptionList'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { TextField } from '../design/TextField'
import { OWNED_CENTER } from '../team/centers'

/**
 * What a team member is taken off batches for: a task such as Freight or RTS, another work center,
 * or anything typed. Something typed is new, so it can be kept on the task list for next time.
 */
export function OffBatchesSheet(props: {
  name: string
  tasks: readonly string[]
  centers: readonly string[]
  /** What they are on now, if anything, so it is not offered again. */
  current: string | null
  onClose: () => void
  onPick: (what: string, typed: boolean) => void
}) {
  const [typed, setTyped] = useState('')
  const known = [...props.tasks, ...props.centers]
  const tasks = props.tasks.filter((t) => t !== props.current)
  const centers = props.centers.filter((c) => c !== OWNED_CENTER && c !== props.current)
  const pick = (value: string) => props.onPick(value, false)
  return (
    <Sheet open title={`${props.name} is off batches for`} onClose={props.onClose}>
      <Stack gap="6">
        {tasks.length > 0 ? (
          <Stack gap="2">
            <Text as="h3" variant="caption" className="fx-panel__title">
              Tasks
            </Text>
            <OptionList label="Tasks" options={tasks.map(asOption)} value={null} onSelect={pick} />
          </Stack>
        ) : null}
        <form
          className="fx-offbatches__other"
          onSubmit={(e) => {
            e.preventDefault()
            const what = typed.trim().replace(/\s+/g, ' ')
            if (!what) return
            // Typing a name that is already listed picks that one.
            const same = known.find((k) => k.toLowerCase() === what.toLowerCase())
            props.onPick(same ?? what, !same)
          }}
        >
          <TextField
            label="Something else"
            value={typed}
            onChange={setTyped}
            autoComplete="off"
            autoCapitalize="words"
            maxLength={80}
          />
          <Button type="submit" disabled={typed.trim() === ''}>
            Start
          </Button>
        </form>
        <Stack gap="2">
          <Text as="h3" variant="caption" className="fx-panel__title">
            Work centers
          </Text>
          <OptionList
            label="Work centers"
            options={centers.map(asOption)}
            value={null}
            onSelect={pick}
          />
        </Stack>
      </Stack>
    </Sheet>
  )
}
const asOption = (name: string) => ({ value: name, label: name })
