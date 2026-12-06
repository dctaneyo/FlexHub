import type { NamedPerson } from '@flexhub/shared'
import { useMemo, useState } from 'react'
import { Button } from '../design/Button'
import { Combobox } from '../design/Combobox'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Switch } from '../design/Switch'
import { TextField } from '../design/TextField'
import { TimeField } from '../design/TimeField'
import { type Member, type MemberErrors, type MemberForm, validateMember } from './roster'

const DEFAULT_START = 6 * 60
const SHIFT = 8.5 * 60

export interface MemberSheetProps {
  /** The team member being edited, or null to add one. */
  member: Member | null
  /** Every person known on this account, to reuse someone from an earlier day. */
  people: readonly NamedPerson[]
  /** People already on this day, left out of the "seen before" list. */
  onDay: ReadonlySet<string>
  onSave: (form: MemberForm, personId: string | undefined) => void
  onRemove: () => void
  onClose: () => void
  /** Others on the day, to take breaks and meals with. Leave out for no linking. */
  partnerOptions?: ReadonlyArray<{ id: string; label: string }>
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
}

/** Adds a team member to the day, or changes one. Opens over the roster; Save closes it. */
export function MemberSheet({
  member,
  people,
  onDay,
  onSave,
  onRemove,
  onClose,
  initialStart,
  partnerOptions,
}: MemberSheetProps) {
  const [form, setForm] = useState<MemberForm>(
    member
      ? {
          gridName: member.gridName,
          preferredName: member.preferredName,
          employeeId: member.employeeId,
          startMin: member.startMin,
          endMin: member.endMin,
          badges: member.badges.join(', '),
          isTl: member.isTl,
          callOut: member.callOut,
          sfs: member.sfs,
          training: member.training,
          partnerId: member.partnerId,
        }
      : {
          ...blank,
          ...(initialStart === undefined
            ? {}
            : { startMin: initialStart, endMin: initialStart + SHIFT }),
        },
  )
  const [personId, setPersonId] = useState<string | undefined>(member?.personId)
  const [errors, setErrors] = useState<MemberErrors>({})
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
    }))
  }

  const save = () => {
    const others = people.filter((p) => p.id !== personId)
    const found = validateMember(form, others)
    setErrors(found)
    if (Object.keys(found).length === 0) onSave(form, personId)
  }

  return (
    <Sheet
      open
      title={member ? 'Edit team member' : 'Add team member'}
      onClose={onClose}
      footer={
        <>
          {member ? (
            <Button variant="destructive" onClick={onRemove}>
              Remove from day
            </Button>
          ) : null}
          <Button variant="primary" onClick={save}>
            {member ? 'Save' : 'Add to day'}
          </Button>
        </>
      }
    >
      <Stack gap="4">
        {!member && seenBefore.length > 0 ? (
          <Combobox
            label="Someone from an earlier day"
            options={seenBefore}
            value={personId ?? null}
            onChange={pickPerson}
            placeholder="Search by name or ID"
            hint="Fills in the name, nickname and ID for you."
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
        <TextField
          label="Badges (optional)"
          value={form.badges}
          onChange={(v) => set('badges', v)}
          hint="Separate with commas, like ODTM, SE"
          autoComplete="off"
          autoCapitalize="characters"
        />
        <Switch label="Team lead" checked={form.isTl} onChange={(v) => set('isTl', v)} />
        <Switch label="On the SFS team today" checked={form.sfs} onChange={(v) => set('sfs', v)} />
        <Switch
          label="In Workday training today"
          checked={form.training}
          onChange={(v) => set('training', v)}
        />
        {partnerOptions && partnerOptions.length > 0 ? (
          <>
            <Combobox
              label="Takes breaks and meals with (optional)"
              options={partnerOptions.map((o) => ({ value: o.id, label: o.label }))}
              value={form.partnerId}
              onChange={(v) => set('partnerId', v)}
              placeholder="Search by name"
              hint="A trainer and trainee, for example. They go at the same time."
            />
            {form.partnerId ? (
              <Button variant="quiet" onClick={() => set('partnerId', null)}>
                Clear link
              </Button>
            ) : null}
          </>
        ) : null}
        <Switch label="Called out" checked={form.callOut} onChange={(v) => set('callOut', v)} />
      </Stack>
    </Sheet>
  )
}
