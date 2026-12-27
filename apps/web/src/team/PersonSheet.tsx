import type { NamedPerson } from '@flexhub/shared'
import { useState } from 'react'
import { Button } from '../design/Button'
import { ConfirmDialog } from '../design/ConfirmDialog'
import { Picker } from '../design/Picker'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Switch } from '../design/Switch'
import { Text } from '../design/Text'
import { TextField } from '../design/TextField'
import { useSettings } from '../settings/useSettings'
import { type Center, centerName, centerOptions, isOwned, toStored } from './centers'
import { type MemberErrors, validatePerson } from './roster'

export interface PersonForm {
  gridName: string
  preferredName: string
  employeeId: string
  homeCenter: Center
  /** Trained to work in Fulfillment, so they can be asked to help from where they are. */
  fulfillmentTrained: boolean
}
/**
 * Who someone is. These are the same on every day, so they are kept apart from today's shift:
 * changing a nickname here is not a change to today.
 */
export function PersonSheet(props: {
  title: string
  initial: PersonForm
  /** Everyone else known, so an ID that is already someone's is caught here. */
  others: readonly NamedPerson[]
  /** Joins this profile into another one, when the ID typed is theirs. */
  onMerge?: (into: NamedPerson) => void
  onSave: (form: PersonForm) => void
  onClose: () => void
}) {
  const { settings } = useSettings()
  const [form, setForm] = useState(props.initial)
  const [errors, setErrors] = useState<Pick<MemberErrors, 'gridName' | 'employeeId'>>({})
  const [merging, setMerging] = useState(false)
  // The same person twice: the ID typed is on another profile.
  const twin = props.others.find((p) => p.employeeId && p.employeeId === form.employeeId.trim())
  const set = <K extends keyof PersonForm>(key: K, value: PersonForm[K]) =>
    setForm((c) => ({ ...c, [key]: value }))
  const save = () => {
    const found = validatePerson(form, props.others)
    setErrors(found)
    if (Object.keys(found).length === 0) props.onSave(form)
  }
  return (
    <Sheet
      open
      title={props.title}
      onClose={props.onClose}
      footer={
        <Button variant="primary" onClick={save}>
          Save
        </Button>
      }
    >
      <Stack gap="4">
        <TextField
          label="Name"
          value={form.gridName}
          onChange={(v) => set('gridName', v)}
          error={errors.gridName}
          hint="As on the grid, like Doe, Jane"
          autoComplete="off"
          autoCapitalize="words"
        />
        <TextField
          label="Goes by (optional)"
          value={form.preferredName}
          onChange={(v) => set('preferredName', v)}
          hint="Shown instead of the first name, on every day."
          autoComplete="off"
          autoCapitalize="words"
        />
        <TextField
          label="Employee ID (optional)"
          value={form.employeeId}
          onChange={(v) => set('employeeId', v)}
          error={errors.employeeId}
          type="tel"
          inputMode="numeric"
          maxLength={4}
          autoComplete="off"
        />
        {twin && props.onMerge ? (
          <Button onClick={() => setMerging(true)}>Merge with {twin.gridName}</Button>
        ) : null}
        <Picker
          label="Usually works in"
          options={centerOptions(settings.centers, [form.homeCenter])}
          value={centerName(form.homeCenter)}
          onChange={(v) => set('homeCenter', toStored(v))}
          hint="Fills in Works in today the next time they are added. To move them today, use Change shift."
        />
        {isOwned(form.homeCenter) ? null : (
          <Switch
            label="Fulfillment trained"
            checked={form.fulfillmentTrained}
            onChange={(on) => set('fulfillmentTrained', on)}
          />
        )}
        <Text tone="graphite" variant="label">
          These apply on every day, not just today.
        </Text>
      </Stack>
      <ConfirmDialog
        open={merging}
        title={`Merge into ${twin?.gridName ?? ''}?`}
        message="Their days and notes move over, and this profile is removed. Use this when one person was added twice. It cannot be undone."
        confirmLabel="Merge"
        destructive
        onConfirm={() => {
          setMerging(false)
          if (twin) props.onMerge?.(twin)
        }}
        onCancel={() => setMerging(false)}
      />
    </Sheet>
  )
}
