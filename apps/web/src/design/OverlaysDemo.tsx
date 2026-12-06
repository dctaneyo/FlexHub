import { useState } from 'react'
import { Button } from './Button'
import { Combobox } from './Combobox'
import { ConfirmDialog } from './ConfirmDialog'
import { DateField } from './DateField'
import { Menu } from './Menu'
import { Picker } from './Picker'
import { Rule } from './Rule'
import { Ruler } from './Ruler'
import { Sheet } from './Sheet'
import { Stack } from './Stack'
import { Text } from './Text'
import { TextField } from './TextField'
import { TimeField } from './TimeField'
import { useToast } from './Toast'
import './controls-demo.css'

const breakTiming = [
  { value: 'ideal', label: 'Ideal', description: 'Start 2 hours into the shift' },
  { value: 'early', label: 'Earliest', description: 'Start 1:45 into the shift' },
  { value: 'late', label: 'Latest', description: 'Start 3 hours into the shift' },
] as const

const team = [
  { value: '1258', label: 'Niah', keywords: 'Jos, Niah Cel' },
  { value: '7814', label: 'Leilani', keywords: 'Ala, Leilani' },
  { value: '4272', label: 'Kamalani', keywords: 'Kan, Kamalani' },
  { value: '6014', label: 'Jordan Kh.', keywords: 'Kha, Jordan' },
  { value: '5425', label: 'Jordan Ki.', keywords: 'Kim, Jordan' },
  { value: '5249', label: 'Ayana', keywords: 'Rey, Ayana' },
  { value: '7910', label: 'Cece', keywords: 'Dia, Cece' },
]

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Stack gap="3">
      <Text as="h3" variant="title3">
        {title}
      </Text>
      {children}
    </Stack>
  )
}

/** Sheets, dialogs, pickers, menus, toasts and the Ruler, with real FlexHub wording. */
export function OverlaysDemo() {
  const { toast } = useToast()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [nickname, setNickname] = useState('Niah')
  const [shiftStart, setShiftStart] = useState<number | null>(300)
  const [shiftEnd, setShiftEnd] = useState<number | null>(870)
  const [timing, setTiming] = useState<(typeof breakTiming)[number]['value'] | null>('ideal')
  const [member, setMember] = useState<string | null>(null)
  const [date, setDate] = useState('2026-11-30')
  const [added, setAdded] = useState<string | null>(null)

  return (
    <Stack gap="8">
      <Group title="The Ruler">
        <Text tone="graphite">
          A tick every quarter-hour, since breaks and meals only land on :00, :15, :30 and :45.
          Shaded stretches are spikes. The green line is now.
        </Text>
        <div className="fx-demo__scroll">
          <Ruler
            start={480}
            end={720}
            quarterPx={20}
            bands={[{ start: 600, end: 660, label: 'Spike at 10:00a, 15 more team members' }]}
            marker={630}
          />
        </div>
        <div className="fx-demo__scroll">
          <Ruler start={480} end={600} quarterPx={20} orientation="vertical" marker={540} />
        </div>
      </Group>

      <Rule />

      <Group title="Choosing">
        <Picker label="Break timing" options={breakTiming} value={timing} onChange={setTiming} />
        <Combobox
          label="Team member"
          options={team}
          value={member}
          placeholder="Search the roster"
          onChange={setMember}
          onCreate={(name) => {
            setAdded(name)
            toast({ message: `Added ${name} to today's roster` })
          }}
          hint={added ? `Last added: ${added}` : 'Matches the preferred name or the grid name'}
        />
        <DateField label="Schedule date" value={date} onChange={setDate} />
        <TimeField label="Shift starts" value={shiftStart} onChange={setShiftStart} max={1440} />
        <div className="fx-demo__wrap">
          <Menu
            label="Actions for Niah"
            items={[
              {
                label: 'Edit',
                icon: 'settings',
                onSelect: () => setSheetOpen(true),
              },
              {
                label: 'Mark as call-out',
                icon: 'offline',
                onSelect: () =>
                  toast({ message: 'Niah marked as a call-out', actionLabel: 'Undo' }),
              },
              {
                label: 'Remove',
                icon: 'close',
                destructive: true,
                onSelect: () => setConfirmOpen(true),
              },
            ]}
          />
          <Text as="span" tone="graphite" variant="label">
            Actions for Niah
          </Text>
        </div>
      </Group>

      <Rule />

      <Group title="Sheets, dialogs and toasts">
        <div className="fx-demo__wrap">
          <Button onClick={() => setSheetOpen(true)}>Edit team member</Button>
          <Button variant="destructive" onClick={() => setConfirmOpen(true)}>
            Remove from roster
          </Button>
          <Button
            onClick={() =>
              toast({
                message: 'Stopped Niah at 23:41',
                actionLabel: 'Undo',
                onAction: () => toast({ message: 'Timer restored' }),
              })
            }
          >
            Stop timer
          </Button>
        </div>
      </Group>

      <Sheet
        open={sheetOpen}
        title="Edit team member"
        onClose={() => setSheetOpen(false)}
        footer={
          <>
            <Button onClick={() => setSheetOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                setSheetOpen(false)
                toast({ message: 'Saved' })
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <Stack gap="6">
          <Text variant="label" tone="graphite" data>
            Jos, Niah Cel (1258)
          </Text>
          <TextField
            label="Preferred name"
            hint="Shown instead of the grid name on every screen"
            value={nickname}
            onChange={setNickname}
          />
          <TimeField label="Shift starts" value={shiftStart} onChange={setShiftStart} max={1440} />
          <TimeField
            label="Shift ends"
            value={shiftEnd}
            onChange={setShiftEnd}
            min={shiftStart ?? 0}
            max={2160}
          />
        </Stack>
      </Sheet>

      <ConfirmDialog
        open={confirmOpen}
        title="Remove Niah from the roster?"
        message="Their break and meal come off the schedule."
        confirmLabel="Remove"
        destructive
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false)
          toast({ message: 'Removed Niah', actionLabel: 'Undo' })
        }}
      />
    </Stack>
  )
}
