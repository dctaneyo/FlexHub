import { useState } from 'react'
import { Button } from './Button'
import { Checkbox } from './Checkbox'
import { IconButton } from './IconButton'
import { NumberStepper } from './NumberStepper'
import { RadioGroup } from './RadioGroup'
import { Rule } from './Rule'
import { Segmented } from './Segmented'
import { Stack } from './Stack'
import { Switch } from './Switch'
import { Tag } from './Tag'
import { Text } from './Text'
import { TextArea } from './TextArea'
import { TextField } from './TextField'
import './controls-demo.css'

const noteTypes = [
  { value: 'recognition', label: 'Recognition', description: 'Something that went well' },
  { value: 'coaching', label: 'Coaching', description: 'Something to work on together' },
  { value: 'training', label: 'Training', description: 'A skill to teach or practice' },
] as const

const views = [
  { value: 'run', label: 'Run' },
  { value: 'team', label: 'By team member' },
  { value: 'plan', label: 'Plan' },
] as const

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

/** Every control in every state, with real FlexHub wording. Shown on the /system page. */
export function ControlsDemo() {
  const [includeTls, setIncludeTls] = useState(false)
  const [done, setDone] = useState(false)
  const [mixed, setMixed] = useState<boolean | 'mixed'>('mixed')
  const [noteType, setNoteType] = useState<(typeof noteTypes)[number]['value']>('recognition')
  const [view, setView] = useState<(typeof views)[number]['value']>('run')
  const [name, setName] = useState('Niah')
  const [employeeId, setEmployeeId] = useState('12')
  const [observation, setObservation] = useState('')
  const [extra, setExtra] = useState(15)

  return (
    <Stack gap="8">
      <Group title="Buttons">
        <div className="fx-demo__wrap">
          <Button variant="primary" size="primary">
            Generate schedule
          </Button>
          <Button variant="primary" disabled size="primary">
            Generate schedule
          </Button>
        </div>
        <div className="fx-demo__wrap">
          <Button icon="plus">Add team member</Button>
          <Button variant="quiet">Cancel</Button>
          <Button variant="destructive">Remove from roster</Button>
          <Button disabled>Download plan</Button>
        </div>
        <div className="fx-demo__wrap">
          <IconButton icon="close" label="Close" />
          <IconButton icon="plus" label="Add" variant="secondary" />
          <IconButton icon="search" label="Search" />
          <IconButton icon="undo" label="Undo" variant="primary" />
          <IconButton icon="settings" label="Settings" disabled />
        </div>
      </Group>

      <Rule />

      <Group title="Switch and checkbox">
        <Stack gap="0">
          <Switch label="Include team leaders" checked={includeTls} onChange={setIncludeTls} />
          <Rule />
          <Switch label="Sync over cellular" checked disabled onChange={() => {}} />
          <Rule />
          <Checkbox label="Follow up with Tal on carts" checked={done} onChange={setDone} />
          <Rule />
          <Checkbox label="All spikes confirmed" checked={mixed} onChange={setMixed} />
          <Rule />
          <Checkbox label="Plan printed" checked disabled onChange={() => {}} />
        </Stack>
      </Group>

      <Rule />

      <Group title="Choosing one">
        <Segmented
          label="Schedule view"
          options={views}
          value={view}
          onChange={setView}
          fullWidth
        />
        <RadioGroup label="Note type" options={noteTypes} value={noteType} onChange={setNoteType} />
      </Group>

      <Rule />

      <Group title="Text">
        <TextField
          label="Preferred name"
          hint="Shown instead of the grid name on every screen"
          value={name}
          onChange={setName}
        />
        <TextField
          label="Employee ID"
          type="tel"
          inputMode="numeric"
          value={employeeId}
          onChange={setEmployeeId}
          error={employeeId.length === 4 ? undefined : 'Enter the 4-digit ID from the grid'}
        />
        <TextField label="Grid name" value="Jos, Niah Cel" disabled onChange={() => {}} />
        <TextArea
          label="Observation"
          placeholder="What did you see?"
          value={observation}
          onChange={setObservation}
        />
      </Group>

      <Rule />

      <Group title="Number and tags">
        <NumberStepper
          label="Extra team members"
          value={extra}
          onChange={setExtra}
          min={0}
          max={60}
        />
        <div className="fx-demo__wrap">
          <Tag>Recognition</Tag>
          <Tag tone="accent">Pinned</Tag>
          <Tag tone="watch">25+ minutes</Tag>
          <Tag tone="over">Over 30</Tag>
        </div>
      </Group>
    </Stack>
  )
}
