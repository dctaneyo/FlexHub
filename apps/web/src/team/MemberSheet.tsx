import type { NamedPerson } from '@flexhub/shared'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '../design/Button'
import { Combobox } from '../design/Combobox'
import { Picker } from '../design/Picker'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { TextField } from '../design/TextField'
import { TimeField } from '../design/TimeField'
import { useSettings } from '../settings/useSettings'
import { centerName, centerOptions, toStored } from './centers'
import { type MemberErrors, type MemberForm, validateMember } from './roster'

const DEFAULT_START = 6 * 60
const SHIFT = 8.5 * 60

export interface MemberSheetProps {
  /** Every person known on this account, to reuse someone from an earlier day. */
  people: ReadonlyArray<NamedPerson & { homeCenter?: string | null }>
  /** People already on this day, left out of the "seen before" list. */
  onDay: ReadonlySet<string>
  onSave: (form: MemberForm, personId: string | undefined) => void
  onClose: () => void
  /** Where a new team member's shift starts, when it is not the usual 6:00a. */
  initialStart?: number
}
const blank: MemberForm = {
  gridName: '',
  preferredName: '',
  employeeId: '',
  startMin: null,
  endMin: null,
  badges: '',
  isTl: false,
  callOut: false,
  sfs: false,
  training: false,
  partnerId: null,
  workCenter: null,
  homeCenter: null,
  arrivedMin: null,
  leftMin: null,
}
/**
 * Adds someone to the day: who they are and when and where they work. Everything else about them
 * is changed from their panel once they are on the day.
 */
export function MemberSheet({ people, onDay, onSave, onClose, initialStart }: MemberSheetProps) {
  const [form, setForm] = useState<MemberForm>({
    ...blank,
    ...(initialStart === undefined ? {} : { startMin: initialStart, endMin: initialStart + SHIFT }),
  })
  const [personId, setPersonId] = useState<string | undefined>(undefined)
  const [errors, setErrors] = useState<MemberErrors>({})
  const { settings } = useSettings()
  const centers = centerOptions(settings.centers, [form.workCenter])
  const set = <K extends keyof MemberForm>(key: K, value: MemberForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }))
  const seenBefore = useMemo(
    () =>
      people
        .filter((p) => !onDay.has(p.id))
        .map((p) => ({
          value: p.id,
          label: p.preferredName ? `${p.gridName} (${p.preferredName})` : p.gridName,
          keywords: `${p.preferredName ?? ''} ${p.employeeId ?? ''}`,
        })),
    [people, onDay],
  )
  const pickPerson = (id: string) => {
    const person = people.find((p) => p.id === id)
    if (!person) return
    setPersonId(id)
    setForm((current) => ({
      ...current,
      gridName: person.gridName,
      preferredName: person.preferredName ?? '',
      employeeId: person.employeeId ?? '',
      // Someone seen before starts in the center they usually work in.
      workCenter: toStored(person.homeCenter),
      homeCenter: toStored(person.homeCenter),
    }))
  }
  // Typing the ID of someone known is choosing them: their name and where they work come with it.
  const changeId = (value: string) => {
    const id = value.trim()
    const same = /^\d{4}$/.test(id) ? people.find((p) => p.employeeId === id) : undefined
    if (same && same.id !== personId) {
      setPersonId(same.id)
      setForm((c) => ({
        ...c,
        employeeId: id,
        gridName: same.gridName,
        preferredName: same.preferredName ?? '',
        workCenter: toStored(same.homeCenter),
        homeCenter: toStored(same.homeCenter),
      }))
      return
    }
    set('employeeId', value)
  }
  // The list of people can catch up after the ID was typed; the match is made when it does.
  useEffect(() => {
    if (personId) return
    const id = form.employeeId.trim()
    const same = /^\d{4}$/.test(id) ? people.find((p) => p.employeeId === id) : undefined
    if (!same) return
    setPersonId(same.id)
    setForm((c) => ({
      ...c,
      gridName: same.gridName,
      preferredName: same.preferredName ?? '',
      workCenter: toStored(same.homeCenter),
      homeCenter: toStored(same.homeCenter),
    }))
  }, [people, form.employeeId, personId])
  const save = () => {
    const id = form.employeeId.trim()
    // An ID that is already on record is that person, whether or not the list had caught up when it
    // was typed: they are added as themselves, with the name on record.
    const known = personId ? undefined : people.find((p) => p.employeeId === id)
    const pid = personId ?? known?.id
    const entered: MemberForm = known
      ? {
          ...form,
          gridName: known.gridName,
          preferredName: known.preferredName ?? '',
          homeCenter: toStored(known.homeCenter),
        }
      : form
    const found = validateMember(
      entered,
      people.filter((p) => p.id !== pid),
    )
    const there = people.find((p) => p.employeeId === id && onDay.has(p.id))
    if (there && !found.employeeId) found.employeeId = `${there.gridName} is already on this day.`
    setErrors(found)
    if (Object.keys(found).length === 0) onSave(entered, pid)
  }
  return (
    <Sheet
      open
      title="Add team member"
      onClose={onClose}
      footer={
        <Button variant="primary" onClick={save}>
          Add to day
        </Button>
      }
    >
      <Stack gap="4">
        {seenBefore.length > 0 ? (
          <Combobox
            label="Someone from an earlier day"
            options={seenBefore}
            value={personId ?? null}
            onChange={pickPerson}
            placeholder="Search by name or ID"
            hint="Fills in their name, ID and where they usually work."
          />
        ) : null}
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
          label="Employee ID"
          value={form.employeeId}
          onChange={changeId}
          error={errors.employeeId}
          hint="The 4 digits on the grid. It keeps one person from being added twice."
          type="tel"
          inputMode="numeric"
          maxLength={4}
          autoComplete="off"
        />
        <Picker
          label="Works in today"
          options={centers}
          value={centerName(form.workCenter)}
          onChange={(v) =>
            setForm((c) => ({
              ...c,
              workCenter: toStored(v),
              // Someone new is from wherever they are first added. Someone known keeps their own.
              homeCenter: personId ? c.homeCenter : toStored(v),
            }))
          }
          hint="Only Fulfillment gets a break and meal schedule here."
        />
        <TimeField
          label="Starts"
          value={form.startMin}
          defaultValue={DEFAULT_START}
          onChange={(v) => {
            set('startMin', v)
            if (form.endMin === null) set('endMin', v + SHIFT)
          }}
          error={errors.startMin}
        />
        <TimeField
          label="Ends"
          value={form.endMin}
          defaultValue={(form.startMin ?? DEFAULT_START) + SHIFT}
          min={(form.startMin ?? 0) + 15}
          max={(form.startMin ?? 0) + 16 * 60}
          onChange={(v) => set('endMin', v)}
          error={errors.endMin}
        />
        <Text tone="graphite" variant="label">
          Everything else is changed from their panel after they are added.
        </Text>
      </Stack>
    </Sheet>
  )
}
