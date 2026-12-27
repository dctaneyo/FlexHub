import { Tag } from '../design/Tag'
import { formatTime } from '../design/time'
import { isOwned } from './centers'
import type { Member } from './roster'
/** What is true of this person today, as short labels: called out, on a break, late, leaving. */
export function MemberTags({
  member: m,
  away,
  nowMin,
  part,
}: {
  member: Member
  /**
   * Only what is so today (called out, on break, late), or only the badges they carry (TL, SE).
   * Both by default.
   */
  part?: 'status' | 'badges'
  /** What they are out on right now, if anything. */
  away?: 'break' | 'meal'
  /** Minutes into the day, only when this is today. */
  nowMin: number | null
}) {
  const status = part !== 'badges'
  const badges = part !== 'status'
  return (
    <>
      {status && m.callOut ? <Tag tone="over">Called out</Tag> : null}
      {status && away ? <Tag>On {away}</Tag> : null}
      {badges && m.isTl ? <Tag tone="accent">TL</Tag> : null}
      {status && m.sfs ? <Tag tone="accent">SFS</Tag> : null}
      {status && m.helping && !isOwned(m.workCenter) ? <Tag tone="accent">Helping</Tag> : null}
      {status && m.trained && !isOwned(m.workCenter) ? <Tag>Fulfillment trained</Tag> : null}
      {status && m.training ? <Tag tone="watch">Training</Tag> : null}
      {status && m.arrivedMin !== null ? (
        <Tag tone="watch">
          {m.arrivedMin > m.startMin ? 'Late' : 'Early'} {formatTime(m.arrivedMin)}
        </Tag>
      ) : null}
      {status && m.leftMin !== null ? (
        <Tag tone="watch">
          {nowMin !== null && m.leftMin <= nowMin ? 'Left' : 'Leaves'} {formatTime(m.leftMin)}
        </Tag>
      ) : null}
      {(badges ? m.badges : [])
        .filter((b) => !(m.isTl && b === 'TL'))
        .map((b) => (
          <Tag key={b}>{b}</Tag>
        ))}
    </>
  )
}
