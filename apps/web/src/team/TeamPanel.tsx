import { Button } from '../design/Button'
import { Text } from '../design/Text'
import { formatTime } from '../design/time'
import type { EntryRow } from '../schedule/model'
import { MemberTags } from './MemberTags'
import { type QuickAction, quickActions } from './quick'
import { type Member, working } from './roster'
export interface TeamPanelProps {
  member: Member | null
  /** Everyone ticked in the table. */
  checked: readonly Member[]
  all: readonly Member[]
  entries: readonly EntryRow[]
  away: ReadonlyMap<string, 'break' | 'meal'>
  nowMin: number | null
  onEdit: (member: Member) => void
  onProfile: (member: Member) => void
  onQuick: (member: Member, action: QuickAction) => void
  onRemove: (member: Member) => void
  onSfs: (members: readonly Member[], on: boolean) => void
  onRemoveMany: (members: readonly Member[]) => void
  onClearTicks: () => void
}
/** Beside the table: the person picked, with what can be done, or what can be done to those ticked. */
export function TeamPanel(props: TeamPanelProps) {
  const { member, checked } = props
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
  const mine = props.entries
    .filter((e) => e.shiftId === member.id)
    .sort((a, b) => a.startMin - b.startMin)
  const partner = props.all.find((o) => o.id === member.partnerId)?.name
  return (
    <section className="fx-panel__section fx-selected" aria-label={`${member.name}, details`}>
      <Text as="h2" variant="caption" className="fx-panel__title">
        Selected
      </Text>
      <div className="fx-selected__head">
        <Text as="p" variant="title2" className="fx-selected__name">
          {member.name}
        </Text>
        <Text tone="graphite" data>
          {formatTime(hours.startMin)} to {formatTime(hours.endMin)}
          {member.employeeId ? ` · ID ${member.employeeId}` : ''}
          {partner ? ` · with ${partner}` : ''}
        </Text>
      </div>
      <span className="fx-roster__tags fx-table__tags">
        <MemberTags member={member} away={props.away.get(member.id)} nowMin={props.nowMin} />
      </span>
      {mine.length > 0 ? (
        <div role="group" aria-label={`${member.name}'s breaks and meals`} className="fx-facts">
          {mine.map((e) => (
            <span
              key={e.id}
              className="fx-fact"
              data-done={e.takenAt !== null || e.skippedAt != null ? 'true' : undefined}
            >
              <span className="fx-fact__label">{e.kind === 'break' ? 'Break' : 'Meal'}</span>
              <span className="fx-fact__time">
                {formatTime(e.startMin)}
                {e.takenAt !== null ? <span className="fx-visually-hidden">taken</span> : null}
              </span>
            </span>
          ))}
        </div>
      ) : null}
      <div className="fx-actions">
        <Button variant="primary" onClick={() => props.onEdit(member)}>
          Edit shift
        </Button>
        {quickActions(member, props.nowMin).map((a) => (
          <Button key={a.id} variant="secondary" onClick={() => props.onQuick(member, a)}>
            {a.label}
          </Button>
        ))}
        <Button variant="quiet" onClick={() => props.onProfile(member)}>
          Open profile
        </Button>
        <Button variant="quiet" onClick={() => props.onRemove(member)}>
          Remove from day
        </Button>
      </div>
    </section>
  )
}
