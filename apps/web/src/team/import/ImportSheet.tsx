import { useMemo, useRef, useState } from 'react'
import { Button } from '../../design/Button'
import { Checkbox } from '../../design/Checkbox'
import { DateField } from '../../design/DateField'
import { formatLong } from '../../design/date'
import { IconButton } from '../../design/IconButton'
import { Sheet } from '../../design/Sheet'
import { Stack } from '../../design/Stack'
import { Tag } from '../../design/Tag'
import { Text } from '../../design/Text'
import { formatTime } from '../../design/time'
import type { Member } from '../roster'
import { type ReadResult, readGrid } from './api'
import { PasteImport } from './PasteImport'
import { shrinkPhoto } from './photos'
import { type KnownPerson, otherGroups, type PlanItem, planImport } from './plan'
import type { PastePlanItem } from './planPaste'
import './import.css'

const MAX_PHOTOS = 6

type Step =
  | { name: 'choose' }
  | { name: 'reading' }
  | { name: 'review'; result: Extract<ReadResult, { kind: 'read' }>['result'] }

interface Photo {
  id: number
  blob: Blob
}

export interface ImportSheetProps {
  /** The day the roster below belongs to. */
  date: string
  onDateChange: (date: string) => void
  people: readonly KnownPerson[]
  /** Who is on `date` now, to tell new from changed. */
  members: readonly Member[]
  onApply: (items: PlanItem[]) => void
  onApplyPaste: (items: PastePlanItem[]) => void
  /** Whether photos can be read here too. Pasting always can. */
  photosAvailable: boolean
  /** Whether the day's team has been read from the device. */
  ready: boolean
  onClose: () => void
}

const problem = (kind: Exclude<ReadResult['kind'], 'read'>, wait?: number): string => {
  switch (kind) {
    case 'unreachable':
      return 'Reading photos needs a connection. Try again when you are back online.'
    case 'not-configured':
      return 'Photo import is not switched on for this account yet.'
    case 'rate-limited':
      return `That is a lot of imports. Try again in ${Math.ceil((wait ?? 60) / 60)} minutes.`
    case 'signed-out':
      return 'You are signed out. Sign in again, then try the photos.'
    default:
      return 'The grid could not be read. Try again, or add people one at a time.'
  }
}

/** Turns photos of the daily grid into a day's team, after you have looked it over. */
export function ImportSheet({
  date,
  onDateChange,
  people,
  members,
  onApply,
  onApplyPaste,
  photosAvailable,
  ready,
  onClose,
}: ImportSheetProps) {
  const [mode, setMode] = useState<'paste' | 'photos'>('paste')
  const [step, setStep] = useState<Step>({ name: 'choose' })
  const [photos, setPhotos] = useState<Photo[]>([])
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState('')
  const [overrides, setOverrides] = useState<Record<string, boolean>>({})
  const input = useRef<HTMLInputElement | null>(null)
  const nextId = useRef(0)

  const add = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setError('')
    setPreparing(true)
    try {
      const room = MAX_PHOTOS - photos.length
      const added: Photo[] = []
      for (const file of [...files].slice(0, room))
        added.push({ id: nextId.current++, blob: await shrinkPhoto(file) })
      setPhotos((current) => [...current, ...added])
      if (files.length > room) setError(`Up to ${MAX_PHOTOS} photos at a time.`)
    } catch {
      setError('One of those photos could not be opened.')
    } finally {
      setPreparing(false)
      if (input.current) input.current.value = ''
    }
  }

  const read = async () => {
    setError('')
    setStep({ name: 'reading' })
    const outcome = await readGrid(photos.map((p) => p.blob))
    if (outcome.kind !== 'read') {
      setError(
        problem(
          outcome.kind,
          outcome.kind === 'rate-limited' ? outcome.retryAfterSeconds : undefined,
        ),
      )
      setStep({ name: 'choose' })
      return
    }
    // Show the day the photos are for, so the comparison below is against the right roster.
    if (outcome.result.gridDate && outcome.result.gridDate !== date)
      onDateChange(outcome.result.gridDate)
    setStep({ name: 'review', result: outcome.result })
  }

  const plan = useMemo(
    () =>
      step.name === 'review'
        ? planImport(step.result.rows, people, members).map((item) => ({
            ...item,
            selected: overrides[item.row.employeeId] ?? item.selected,
          }))
        : [],
    [step, people, members, overrides],
  )
  const chosen = plan.filter((item) => item.selected && item.status !== 'same')
  const ordered = useMemo(
    () =>
      [...plan].sort(
        (a, b) => Number(b.row.warnings.length > 0) - Number(a.row.warnings.length > 0),
      ),
    [plan],
  )

  if (mode === 'paste')
    return (
      <PasteImport
        date={date}
        onDateChange={onDateChange}
        people={people}
        members={members}
        ready={ready}
        onUsePhotos={photosAvailable ? () => setMode('photos') : null}
        onApply={onApplyPaste}
        onClose={onClose}
      />
    )
  if (step.name === 'review') {
    const counts = {
      added: plan.filter((p) => p.status === 'new').length,
      changed: plan.filter((p) => p.status === 'update').length,
      same: plan.filter((p) => p.status === 'same').length,
    }
    const left = otherGroups(step.result.rows)
    return (
      <Sheet
        open
        title="Check the team"
        onClose={onClose}
        footer={
          <Button variant="primary" disabled={chosen.length === 0} onClick={() => onApply(chosen)}>
            {chosen.length === 0 ? 'Nothing to add' : `Add ${chosen.length} to ${formatLong(date)}`}
          </Button>
        }
      >
        <Stack gap="4">
          <DateField label="Day" value={date} onChange={(next) => next && onDateChange(next)} />
          <Text as="p">
            {plan.length} in Fulfillment: {counts.added} new, {counts.changed} changed,{' '}
            {counts.same} already there.
          </Text>
          {left ? (
            <Text tone="graphite" variant="label">
              Not added, other departments: {left}.
            </Text>
          ) : null}
          {step.result.notes.map((note) => (
            <Text key={note} tone="graphite" variant="label" role="note">
              {note}
            </Text>
          ))}
          <ul className="fx-import__list">
            {ordered.map((item) => (
              <li key={item.row.employeeId + item.row.startMin} className="fx-import__item">
                <Checkbox
                  label={
                    <span className="fx-import__row">
                      <Text as="span" variant="lead">
                        {item.row.gridName}
                      </Text>
                      <Text as="span" variant="label" tone="graphite" data>
                        {formatTime(item.row.startMin)} to {formatTime(item.row.endMin)}
                        {item.status === 'same' ? ', already there' : ''}
                        {item.status === 'update' ? ', changed' : ''}
                      </Text>
                      {item.row.badges.length > 0 ? (
                        <span className="fx-import__tags">
                          {item.row.badges.map((b) => (
                            <Tag key={b} tone={b === 'TL' ? 'accent' : 'neutral'}>
                              {b}
                            </Tag>
                          ))}
                        </span>
                      ) : null}
                    </span>
                  }
                  checked={item.status === 'same' ? false : item.selected}
                  disabled={item.status === 'same'}
                  onChange={(next) =>
                    setOverrides((current) => ({ ...current, [item.row.employeeId]: next }))
                  }
                />
                {item.row.warnings.map((w) => (
                  <Text key={w} variant="label" className="fx-import__warning">
                    Check this: {w}
                  </Text>
                ))}
              </li>
            ))}
          </ul>
        </Stack>
      </Sheet>
    )
  }

  return (
    <Sheet
      open
      title="Import from photos"
      onClose={onClose}
      footer={
        <Button
          variant="primary"
          disabled={photos.length === 0 || preparing || step.name === 'reading'}
          onClick={() => void read()}
        >
          {step.name === 'reading' ? 'Reading the grid' : 'Read the grid'}
        </Button>
      }
    >
      <Stack gap="4">
        <Button variant="quiet" onClick={() => setMode('paste')}>
          Paste the grid instead
        </Button>
        <Text as="p">
          Photograph the Fulfillment list from top to bottom. Let each photo overlap the last by a
          few rows so none are missed. Photos are read and then discarded; they are not saved.
        </Text>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label="Photos of the daily grid"
          onChange={(e) => void add(e.target.files)}
        />
        <Button
          icon="plus"
          disabled={photos.length >= MAX_PHOTOS || preparing || step.name === 'reading'}
          onClick={() => input.current?.click()}
        >
          {photos.length === 0 ? 'Choose photos' : 'Add more photos'}
        </Button>
        {preparing ? (
          <Text role="status" tone="graphite">
            Preparing photos
          </Text>
        ) : null}
        <ol className="fx-import__photos">
          {photos.map((photo, i) => (
            <li key={photo.id} className="fx-import__photo">
              <Text as="span">
                Photo {i + 1}{' '}
                <Text as="span" tone="graphite" variant="label">
                  {(photo.blob.size / 1024 / 1024).toFixed(1)} MB
                </Text>
              </Text>
              <IconButton
                icon="close"
                label={`Remove photo ${i + 1}`}
                disabled={step.name === 'reading'}
                onClick={() => setPhotos((current) => current.filter((p) => p.id !== photo.id))}
              />
            </li>
          ))}
        </ol>
        {step.name === 'reading' ? (
          <Text role="status" tone="graphite">
            Reading the grid. This takes up to a minute.
          </Text>
        ) : null}
        {error ? (
          <Text role="alert" className="fx-import__warning">
            {error}
          </Text>
        ) : null}
      </Stack>
    </Sheet>
  )
}
