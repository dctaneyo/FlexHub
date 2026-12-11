import { useState } from 'react'
import { Button } from '../design/Button'
import { Checkbox } from '../design/Checkbox'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { isOwned } from './centers'
import type { Member } from './roster'

/**
 * Pick the SFS team for this day in one go. Their breaks and meals may overlap everyone else's,
 * but not each other's. The team changes from day to day, so each day starts with nobody picked.
 */
export function SfsSheet(props: {
  members: readonly Member[]
  onSave: (shiftId: string, sfs: boolean) => void
  onClose: () => void
}) {
  // Team leads have no schedule to plan, and the SFS team is Fulfillment's: only those working in
  // Fulfillment today are offered, not the rest of the store.
  const people = props.members.filter((m) => !m.isTl && isOwned(m.workCenter))
  const [picked, setPicked] = useState(() => new Set(people.filter((m) => m.sfs).map((m) => m.id)))
  const toggle = (id: string, on: boolean) =>
    setPicked((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  const save = () => {
    for (const m of people) if (picked.has(m.id) !== m.sfs) props.onSave(m.id, picked.has(m.id))
    props.onClose()
  }
  return (
    <Sheet
      open
      title="SFS team today"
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
            key={m.id}
            label={m.name}
            checked={picked.has(m.id)}
            onChange={(on) => toggle(m.id, on)}
          />
        ))}
      </Stack>
    </Sheet>
  )
}
