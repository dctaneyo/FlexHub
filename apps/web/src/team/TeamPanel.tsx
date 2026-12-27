import type { Rules } from '@flexhub/shared'
import { useState } from 'react'
import { minuteOfDay } from '../batches/log'
import { untilWords } from '../batches/tileView'
import { Button } from '../design/Button'
import { Icon } from '../design/Icon'
import { Pill } from '../design/Pill'
import { Switch } from '../design/Switch'
import { Text } from '../design/Text'
import { formatRange, formatTime } from '../design/time'
import { type EntryRow, isDone, needs } from '../schedule/model'
import { centerName, isOwned } from './centers'
import { MemberTags } from './MemberTags'
import { type QuickAction, quickActions, TODAY_FLAGS, type TodayFlag } from './quick'
import { type Member, working } from './roster'
export interface TeamPanelProps {
  member: Member | null
  /** Everyone ticked in the table. */
  checked: readonly Member[]
  all: readonly Member[]
  entries: readonly EntryRow[]
  away: ReadonlyMap<string, 'break' | 'meal'>
  nowMin: number | null
  rules: Rules
  /** Whether their shift, break and meal can be changed here. */
  onChangeShift: (member: Member) => void
  onChangeEntry: (member: Member, kind: 'break' | 'meal', entry: EntryRow | null) => void
  /** Who to take breaks and meals with, and badges. */
  onToday: (member: Member) => void
  /** Name, nickname, ID and where they usually work. */
  onPerson: (member: Member) => void
  onToggle: (member: Member, flag: TodayFlag, on: boolean) => void
  onProfile: (member: Member) => void
  onQuick: (member: Member, action: QuickAction) => void
  onRemove: (member: Member) => void
  onSfs: (members: readonly Member[], on: boolean) => void
  onRemoveMany: (members: readonly Member[]) => void
  onClearTicks: () => void
  /** Without the heading and the name on top, for a sheet that already has it as its title. */
  bare?: boolean
}
/** Beside the table: the person picked, with what can be done, or what can be done to those ticked. */
export function TeamPanel(props: TeamPanelProps) {
  const { member, checked } = props
  const [more, setMore] = useState(false)
  if (checked.length > 0)
    return (
      <section className="fx-panel__section fx-selected" aria-label="Selected team members">
        <Text as="h2" variant="caption" className="fx-panel__title">
          Selected
        </Text>
        <Text as="p" variant="title2" className="fx-selected__name">
          {checked.length} selected
        </Text>
        <Text tone="graphite">{checked.map((m) => m.name).join(', ')}</Text>
        <div className="fx-actions">
          <Button variant="secondary" onClick={() => props.onSfs(checked, true)}>
            Put on SFS
          </Button>
          <Button variant="secondary" onClick={() => props.onSfs(checked, false)}>
            Take off SFS
          </Button>
          <Button variant="secondary" onClick={() => props.onRemoveMany(checked)}>
            Remove from day
          </Button>
          <Button variant="quiet" onClick={props.onClearTicks}>
            Clear selection
          </Button>
        </div>
      </section>
    )
  if (!member)
    return (
      <section className="fx-panel__section" aria-label="Team details">
        <Text as="h2" variant="caption" className="fx-panel__title">
          Selected
        </Text>
        <Text tone="graphite">
          Pick someone to see their day and change it. Tick several to put them on SFS or remove
          them together.
        </Text>
      </section>
    )
  const hours = working(member)
  const need = needs(member, props.rules)
  const partner = props.all.find((o) => o.id === member.partnerId)?.name
  const now = nowOf(member, props.entries, props.away.get(member.id), props.nowMin, need)
  // Only the two quick actions that are about the hours: the rest are the switches below.
  const timeActions = quickActions(member, props.nowMin).filter(
    (a) => a.id === 'arrived' || a.id === 'early-out',
  )
  return (
    <section className="fx-panel__section fx-selected" aria-label={`${member.name}, details`}>
      {props.bare ? null : (
        <Text as="h2" variant="caption" className="fx-panel__title">
          Selected
        </Text>
      )}
      <div className="fx-selected__head">
        {props.bare ? null : (
          <Text as="p" variant="title2" className="fx-selected__name">
            {member.name}
          </Text>
        )}
        <span className="fx-selected__meta">
          {centerName(member.workCenter)} · {formatRange(hours.startMin, hours.endMin)} ·{' '}
          {member.employeeId ? `ID ${member.employeeId}` : 'No ID'}
          {partner ? ` · with ${partner}` : ''}
        </span>
      </div>
      <div className="fx-next" role="group" aria-label={now.eyebrow}>
        <span className="fx-eyebrow" aria-hidden="true">
          {now.eyebrow}
        </span>
        <p className="fx-next__line">
          <span className="fx-next__text">{now.text}</span>{' '}
          {now.sub ? <span className="fx-next__sub">{now.sub}</span> : null}
        </p>
        <span className="fx-roster__tags fx-table__tags">
          <MemberTags member={member} nowMin={props.nowMin} part="status" />
          <MemberTags member={member} nowMin={null} part="badges" />
        </span>
        {timeActions.length > 0 ? (
          <div className="fx-next__acts">
            {timeActions.map((a) => (
              <Button key={a.id} variant="secondary" onClick={() => props.onQuick(member, a)}>
                {a.label}
              </Button>
            ))}
          </div>
        ) : null}
      </div>
      <div role="group" aria-label="Today" className="fx-today">
        <Text as="h3" variant="caption" className="fx-panel__title">
          Today
        </Text>
        {TODAY_FLAGS.filter(({ flag }) => flag !== 'sfs' || isOwned(member.workCenter)).map(
          ({ flag, label }) => (
            <Switch
              key={flag}
              label={label}
              checked={member[flag]}
              onChange={(on) => props.onToggle(member, flag, on)}
            />
          ),
        )}
        <div className="fx-row fx-row--two">
          <span>Partner and badges</span>
          <Button
            variant="quiet"
            aria-label="Edit partner and badges"
            onClick={() => props.onToday(member)}
          >
            Edit
          </Button>
        </div>
      </div>
      <div className="fx-more">
        <button
          type="button"
          className="fx-more__toggle"
          aria-expanded={more}
          onClick={() => setMore((open) => !open)}
        >
          <span className="fx-more__title">More</span>
          {more ? null : (
            <span className="fx-more__hint" aria-hidden="true">
              Change shift · Break and meal · Profile · Remove
            </span>
          )}
          <Icon name={more ? 'chevron-up' : 'chevron-down'} size="sm" />
        </button>
        {more ? (
          <div className="fx-actions">
            <div role="group" aria-label={`${member.name}'s day`} className="fx-rows">
              <div className="fx-row">
                <span className="fx-row__label">Shift</span>
                <span className="fx-row__value">{formatRange(hours.startMin, hours.endMin)}</span>
                <Button
                  variant="quiet"
                  aria-label="Change shift"
                  onClick={() => props.onChangeShift(member)}
                >
                  Change
                </Button>
              </div>
              {/* Where they work today has its own line, so moving them is not a hunt: the same sheet. */}
              <div className="fx-row">
                <span className="fx-row__label">Works in</span>
                <span className="fx-row__value fx-row__value--text">
                  {centerName(member.workCenter)}
                </span>
                <Button
                  variant="quiet"
                  aria-label="Change work center"
                  onClick={() => props.onChangeShift(member)}
                >
                  Change
                </Button>
              </div>
              {(['break', 'meal'] as const).map((kind) => {
                const entry = props.entries.find((e) => e.shiftId === member.id && e.kind === kind)
                const word = kind === 'break' ? 'Break' : 'Meal'
                const done = entry
                  ? entry.takenAt !== null || (kind === 'break' && entry.skippedAt != null)
                  : false
                // Someone who needs nothing has no row to change; one who needs it and has none can add it.
                if (!entry && !need[kind])
                  return (
                    <div key={kind} className="fx-row" data-state="none">
                      <span className="fx-row__label">
                        <Pill kind={kind} state="none">
                          {word}
                        </Pill>
                      </span>
                      <span className="fx-row__value">---</span>
                    </div>
                  )
                return (
                  <div
                    key={kind}
                    className="fx-row"
                    data-state={done ? 'taken' : entry ? 'coming' : 'add'}
                  >
                    <span className="fx-row__label">
                      <Pill kind={kind} state={done ? 'taken' : entry ? 'coming' : 'add'}>
                        {word}
                      </Pill>
                    </span>
                    <span className="fx-row__value">
                      {entry ? formatTime(entry.startMin) : 'Not planned'}
                      {done ? (
                        <>
                          <Icon name="check" size="sm" />
                          <span className="fx-visually-hidden">done</span>
                        </>
                      ) : null}
                    </span>
                    <Button
                      variant="quiet"
                      aria-label={`${entry ? 'Change' : 'Add'} ${kind}`}
                      onClick={() => props.onChangeEntry(member, kind, entry ?? null)}
                    >
                      {entry ? 'Change' : 'Add'}
                    </Button>
                  </div>
                )
              })}
            </div>
            <div className="fx-actions__pair">
              <Button variant="secondary" onClick={() => props.onPerson(member)}>
                Edit person
              </Button>
              <Button variant="secondary" onClick={() => props.onProfile(member)}>
                Open profile
              </Button>
            </div>
            <Button variant="quiet" onClick={() => props.onRemove(member)}>
              Remove from day
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  )
}
/** The one thing that is so about them now, or what comes next. */
function nowOf(
  member: Member,
  entries: readonly EntryRow[],
  away: 'break' | 'meal' | undefined,
  nowMin: number | null,
  need: ReturnType<typeof needs>,
): { eyebrow: string; text: string; sub: string } {
  const mine = entries
    .filter((e) => e.shiftId === member.id)
    .sort((a, b) => a.startMin - b.startMin)
  const word = (kind: 'break' | 'meal') => (kind === 'break' ? 'Break' : 'Meal')
  if (member.callOut) return { eyebrow: 'Now', text: 'Called out', sub: '' }
  if (away) {
    const on = mine.filter((e) => e.kind === away && e.takenAt !== null).pop()
    const back = on?.takenAt != null ? minuteOfDay(on.takenAt) + on.lengthMin : null
    return {
      eyebrow: 'Now',
      text: `On ${away}`,
      sub: back !== null ? `back ${formatTime(back)}` : '',
    }
  }
  const next = mine.find((e) => !isDone(e))
  if (next)
    return {
      eyebrow: 'Next',
      text: `${word(next.kind)} ${formatTime(next.startMin)}`,
      sub: untilWords(next.startMin, nowMin),
    }
  if (mine.length > 0) return { eyebrow: 'Today', text: 'Break and meal done', sub: '' }
  if (need.reason || (!need.break && !need.meal))
    return { eyebrow: 'Today', text: 'No break or meal', sub: '' }
  return { eyebrow: 'Next', text: 'Not planned yet', sub: '' }
}
