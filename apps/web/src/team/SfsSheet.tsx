import { useState } from 'react'
import { Button } from '../design/Button'
import { Checkbox } from '../design/Checkbox'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import type { Member } from './roster'

/**
 * Pick the SFS team in one go. Their breaks and meals may overlap everyone else's, but not each
 * other's. It stays with each person from day to day, so this is rarely needed.
 */
export function SfsSheet(props: {
  members: readonly Member[]
  onSave: (personId: string, sfs: boolean) => void
  onClose: () => void
}) {
  // Team leads have no schedule to plan, so they are not offered.
  const people = props.members.filter((m) => !m.isTl)
  const [picked, setPicked] = useState(
    () => new Set(people.filter((m) => m.sfs).map((m) => m.personId)),
  )
  const toggle = (id: string, on: boolean) =>
    setPicked((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  const save = () => {
    for (const m of people)
      if (picked.has(m.personId) !== m.sfs) props.onSave(m.personId, picked.has(m.personId))
    props.onClose()
  }
  return (
    <Sheet
      open
      title="SFS team"
      onClose={props.onClose}
      footer={
        <>
          <Button onClick={() => setPicked(new Set())}>Clear all</Button>
          <Button variant="primary" onClick={save}>
            Save {picked.size === 0 ? '' : `${picked.size} on the team`}
          </Button>
        </>
      }
    >
      <Stack gap="2">
        <Text tone="graphite">
          Tick who is on the SFS team. Their breaks and meals can overlap the rest of the team's,
          but not each other's.
        </Text>
        {people.map((m) => (
          <Checkbox
            key={m.personId}
            label={m.name}
            checked={picked.has(m.personId)}
            onChange={(on) => toggle(m.personId, on)}
          />
        ))}
      </Stack>
    </Sheet>
  )
}
