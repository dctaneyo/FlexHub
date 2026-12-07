import { minuteOfDay } from '../batches/log'
import { Button } from '../design/Button'
import { Rule } from '../design/Rule'
import { Tag } from '../design/Tag'
import { Text } from '../design/Text'
import { formatTime } from '../design/time'
import { type AwayItem, type DueItem, type DueNow, lateText } from './due'

/** Who needs to go on a break or meal now, and who is next. One tap marks it started. */
export function DueView({
  due,
  away,
  onTaken,
}: {
  due: DueNow
  away: readonly AwayItem[]
  onTaken: (item: DueItem) => void
}) {
  const row = (item: DueItem) => {
    const { entry, member, lateBy, mealDeadlineIn } = item
    const label = entry.kind === 'break' ? 'Break' : 'Meal'
    return (
      <li key={entry.id} className="fx-due__row">
        <div className="fx-due__who">
          <Text as="strong" variant="lead">
            {member.name}
          </Text>
          <Text as="span" variant="label" tone="graphite" data>
            {label} planned {formatTime(entry.startMin)}
            {lateBy > 0 ? `, ${lateText(lateBy)}` : ''}
          </Text>
          {mealDeadlineIn !== null && mealDeadlineIn < 0 ? (
            <Tag tone="over">Past the latest start</Tag>
          ) : mealDeadlineIn !== null && mealDeadlineIn <= 30 ? (
            <Tag tone="watch">Start within {Math.max(mealDeadlineIn, 0)} min</Tag>
          ) : lateBy >= 15 ? (
            <Tag tone="watch">Late</Tag>
          ) : null}
        </div>
        <Button
          variant={lateBy >= 0 ? 'primary' : 'secondary'}
          aria-label={`${member.name} ${label.toLowerCase()} taken`}
          onClick={() => onTaken(item)}
        >
          Taken
        </Button>
        <Rule className="fx-due__rule" />
      </li>
    )
  }
  /** Who is out on a break or on a meal, each with when they are due back. */
  const awaySection = (kind: 'break' | 'meal', title: string) => {
    const list = away.filter((a) => a.entry.kind === kind)
    if (list.length === 0) return null
    return (
      <section aria-labelledby={`away-${kind}`}>
        <Text as="h2" variant="title3" id={`away-${kind}`}>
          {title} ({list.length})
        </Text>
        <ul className="fx-due__list">
          {list.map((a) => (
            <li key={a.entry.id} className="fx-due__away">
              <Text as="strong" variant="lead">
                {a.member.name}
              </Text>{' '}
              <Text as="span" variant="label" tone="graphite" data>
                back {formatTime(minuteOfDay(a.backBy))}
              </Text>
            </li>
          ))}
        </ul>
      </section>
    )
  }
  return (
    <div className="fx-due">
      <Text tone="graphite" data>
        {due.taken} of {due.total} taken
      </Text>
      {awaySection('break', 'On Break')}
      {awaySection('meal', 'On Meal')}
      {due.due.length === 0 && due.soon.length === 0 ? (
        <Text>Nothing is due right now.</Text>
      ) : null}
      {due.due.length > 0 ? (
        <section aria-labelledby="due-now-h">
          <Text as="h2" variant="title3" id="due-now-h">
            Due now ({due.due.length})
          </Text>
          <ul className="fx-due__list">{due.due.map(row)}</ul>
        </section>
      ) : null}
      {due.soon.length > 0 ? (
        <section aria-labelledby="due-soon-h">
          <Text as="h2" variant="title3" id="due-soon-h">
            Next 30 minutes ({due.soon.length})
          </Text>
          <ul className="fx-due__list">{due.soon.map(row)}</ul>
        </section>
      ) : null}
    </div>
  )
}
