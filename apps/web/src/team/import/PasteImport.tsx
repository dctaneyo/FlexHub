import { mergeSplits, type PasteRow, parseGridPaste } from '@flexhub/shared'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '../../design/Button'
import { Checkbox } from '../../design/Checkbox'
import { DateField } from '../../design/DateField'
import { formatLong } from '../../design/date'
import { Sheet } from '../../design/Sheet'
import { Stack } from '../../design/Stack'
import { Tag } from '../../design/Tag'
import { Text } from '../../design/Text'
import { TextArea } from '../../design/TextArea'
import { formatTime } from '../../design/time'
import { isOwned, OWNED_CENTER } from '../centers'
import type { Member } from '../roster'
import { rememberImport } from './history'
import type { KnownPerson } from './plan'
import { type PastePlanItem, planPaste } from './planPaste'

const rowKey = (r: PasteRow) => `${r.employeeId}-${r.startMin}-${r.center}`
const canRead =
  typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function'

/**
 * Turns the daily grid, copied from Target's page and pasted as text, into a day's team. It is
 * read here on the device, so it works with no connection. What is read is shown by work center,
 * with each department's count checked against what the grid says.
 */
export function PasteImport(props: {
  date: string
  onDateChange: (date: string) => void
  people: readonly KnownPerson[]
  members: readonly Member[]
  /** Whether the day's team has been read from the device, so what is new and what is there is right. */
  ready: boolean
  /** Offered when photos can be read too. */
  onUsePhotos: (() => void) | null
  onApply: (items: PastePlanItem[]) => void
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const [read, setRead] = useState<{ rows: PasteRow[]; notes: string[] } | null>(null)
  const [error, setError] = useState('')
  const [overrides, setOverrides] = useState<Record<string, boolean>>({})
  const [open, setOpen] = useState<Record<string, boolean>>({})
  // Pasting works wherever focus is in the sheet, not only inside the box: on a computer the first
  // thing done is Ctrl+V or Cmd+V.
  useEffect(() => {
    if (read) return
    const onPaste = (event: ClipboardEvent) => {
      if (event.target instanceof HTMLTextAreaElement) return
      const pasted = event.clipboardData?.getData('text/plain')
      if (!pasted) return
      event.preventDefault()
      setText(pasted)
      setError('')
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [read])
  const plan = useMemo(
    () =>
      read
        ? planPaste(read.rows, props.people, props.members).map((item) => ({
            ...item,
            selected: overrides[rowKey(item.row)] ?? item.selected,
          }))
        : [],
    [read, props.people, props.members, overrides],
  )
  const byCenter = useMemo(() => {
    const groups = new Map<string, PastePlanItem[]>()
    for (const item of plan)
      groups.set(item.row.center, [...(groups.get(item.row.center) ?? []), item])
    // Fulfillment first, then the rest in the order the grid listed them.
    return [...groups.entries()].sort(
      ([a], [b]) => Number(b === OWNED_CENTER) - Number(a === OWNED_CENTER),
    )
  }, [plan])
  const doRead = () => {
    const result = parseGridPaste(text)
    if (result.rows.length === 0) {
      setError('No team members were found in that. Copy the whole grid and paste it again.')
      return
    }
    setError('')
    setOverrides({})
    setRead({ rows: mergeSplits(result.rows), notes: result.notes })
  }
  const paste = async () => {
    try {
      setText(await navigator.clipboard.readText())
      setError('')
    } catch {
      setError('This browser would not share the clipboard. Paste into the box instead.')
    }
  }
  if (read) {
    const chosen = plan.filter((p) => p.selected && p.status !== 'same')
    const counts = {
      added: plan.filter((p) => p.status === 'new').length,
      changed: plan.filter((p) => p.status === 'update').length,
      same: plan.filter((p) => p.status === 'same').length,
    }
    const setMany = (items: PastePlanItem[], on: boolean) =>
      setOverrides((cur) => ({
        ...cur,
        ...Object.fromEntries(items.map((i) => [rowKey(i.row), on])),
      }))
    return (
      <Sheet
        open
        title="Check the team"
        onClose={props.onClose}
        footer={
          <Button
            variant="primary"
            disabled={chosen.length === 0}
            onClick={() => {
              rememberImport({ date: props.date, people: chosen.length, text })
              props.onApply(chosen)
            }}
          >
            {chosen.length === 0
              ? 'Nothing to add'
              : `Add ${chosen.length} to ${formatLong(props.date)}`}
          </Button>
        }
      >
        <Stack gap="4">
          <DateField
            label="Day"
            value={props.date}
            onChange={(next) => next && props.onDateChange(next)}
          />
          <Text as="p">
            {plan.length} team members: {counts.added} new, {counts.changed} changed, {counts.same}{' '}
            already there.
          </Text>
          {read.notes.map((note) => (
            <Text key={note} tone="graphite" variant="label" role="note">
              {note}
            </Text>
          ))}
          <ul className="fx-import__list">
            {byCenter.map(([center, items]) => {
              const live = items.filter((i) => i.status !== 'same')
              const ticked = live.filter((i) => i.selected).length
              const expanded = open[center] ?? isOwned(center)
              return (
                <li key={center} className="fx-import__center" aria-label={center}>
                  <div className="fx-import__centerhead">
                    <Checkbox
                      label={
                        <span className="fx-import__row">
                          <Text as="span" variant="lead">
                            {center}
                          </Text>
                          <Text as="span" variant="label" tone="graphite" data>
                            {items.length} {items.length === 1 ? 'person' : 'people'}
                            {live.length < items.length
                              ? `, ${items.length - live.length} already there`
                              : ''}
                          </Text>
                        </span>
                      }
                      checked={
                        live.length === 0
                          ? false
                          : ticked === live.length
                            ? true
                            : ticked === 0
                              ? false
                              : 'mixed'
                      }
                      disabled={live.length === 0}
                      onChange={(on) => setMany(live, on)}
                    />
                    <Button
                      variant="quiet"
                      aria-expanded={expanded}
                      aria-label={`${expanded ? 'Hide' : 'Show'} ${center}`}
                      onClick={() => setOpen((cur) => ({ ...cur, [center]: !expanded }))}
                    >
                      {expanded ? 'Hide' : 'Show'}
                    </Button>
                  </div>
                  {expanded ? (
                    <ul className="fx-import__list">
                      {items.map((item) => (
                        <li key={rowKey(item.row)} className="fx-import__item">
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
                            onChange={(on) =>
                              setOverrides((cur) => ({ ...cur, [rowKey(item.row)]: on }))
                            }
                          />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </Stack>
      </Sheet>
    )
  }
  return (
    <Sheet
      open
      title="Import the daily grid"
      onClose={props.onClose}
      footer={
        <Button variant="primary" disabled={!props.ready || text.trim() === ''} onClick={doRead}>
          Read the grid
        </Button>
      }
    >
      <Stack gap="4">
        <Text as="p">
          Copy the whole grid from Target&apos;s page and paste it here. It is read on this device,
          so nothing is sent anywhere.
        </Text>
        <TextArea
          label="Daily grid"
          value={text}
          onChange={setText}
          rows={8}
          data-autofocus
          autoComplete="off"
          spellCheck={false}
          error={error || undefined}
        />
        {canRead ? (
          <Button icon="plus" onClick={() => void paste()}>
            Paste from the clipboard
          </Button>
        ) : null}
        {props.onUsePhotos ? (
          <Button variant="quiet" onClick={props.onUsePhotos}>
            Use photos instead
          </Button>
        ) : null}
        <Text tone="graphite" variant="label">
          Training is skipped, since it is not a team member.
        </Text>
      </Stack>
    </Sheet>
  )
}
