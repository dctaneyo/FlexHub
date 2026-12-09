import { useState } from 'react'
import { Button } from '../design/Button'
import { Combobox } from '../design/Combobox'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { TextField } from '../design/TextField'

/** What is only so today: who to take breaks and meals with, and the badges from the grid. */
export function TodaySheet(props: {
  title: string
  badges: string
  partnerId: string | null
  /** Others on the day, to take breaks and meals with. */
  partnerOptions: ReadonlyArray<{ id: string; label: string }>
  onSave: (badges: string, partnerId: string | null) => void
  onClose: () => void
}) {
  const [badges, setBadges] = useState(props.badges)
  const [partnerId, setPartnerId] = useState(props.partnerId)
  return (
    <Sheet
      open
      title={props.title}
      onClose={props.onClose}
      footer={
        <Button variant="primary" onClick={() => props.onSave(badges, partnerId)}>
          Save
        </Button>
      }
    >
      <Stack gap="4">
        {props.partnerOptions.length > 0 ? (
          <>
            <Combobox
              label="Takes breaks and meals with (optional)"
              options={props.partnerOptions.map((o) => ({ value: o.id, label: o.label }))}
              value={partnerId}
              onChange={setPartnerId}
              placeholder="Search by name"
              hint="A trainer and trainee, for example. They go at the same time."
            />
            {partnerId ? (
              <Button variant="quiet" onClick={() => setPartnerId(null)}>
                Clear link
              </Button>
            ) : null}
          </>
        ) : null}
        <TextField
          label="Badges (optional)"
          value={badges}
          onChange={setBadges}
          hint="Separate with commas, like ODTM, SE"
          autoComplete="off"
          autoCapitalize="characters"
        />
        <Text tone="graphite" variant="label">
          These are for today only. Badges are read from the grid each day.
        </Text>
      </Stack>
    </Sheet>
  )
}
