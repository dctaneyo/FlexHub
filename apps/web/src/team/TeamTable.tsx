import { Checkbox } from '../design/Checkbox'
import { Icon } from '../design/Icon'
import { Menu, type MenuItem } from '../design/Menu'
import { formatTime } from '../design/time'
import type { EntryRow } from '../schedule/model'
import { centerName, inCenter, isOwned, leafName } from './centers'
import { MemberTags } from './MemberTags'
import { type Member, working } from './roster'
export type SortKey = 'shift' | 'name'
export interface TableSort {
  key: SortKey
  /** 1 for first to last, -1 for the other way. */
  dir: 1 | -1
}
/** Everyone in the order asked for, and only those matching the search. */
export function arrange(
  members: readonly Member[],
  query: string,
  sort: TableSort,
  /** Only those in this top-level work center, or everyone when null. */
  center: string | null = null,
): Member[] {
  const q = query.trim().toLowerCase()
  const hit = (m: Member) =>
    (center === null || inCenter(m, center)) &&
    (q === '' ||
      [m.name, m.gridName, m.preferredName, m.employeeId, centerName(m.workCenter)].some((t) =>
        t.toLowerCase().includes(q),
      ))
  const by = (a: Member, b: Member) =>
    sort.key === 'name'
      ? a.name.localeCompare(b.name)
      : working(a).startMin - working(b).startMin || a.name.localeCompare(b.name)
  return members.filter(hit).sort((a, b) => by(a, b) * sort.dir)
}
export interface TeamTableProps {
  members: readonly Member[]
  all: readonly Member[]
  entries: readonly EntryRow[]
  away: ReadonlyMap<string, 'break' | 'meal'>
  nowMin: number | null
  /** Whether people from more than one work center are on the day, so each row says which. */
  showCenter: boolean
  /** A wide screen: rows can be ticked, and a click picks a person for the panel. */
  wide: boolean
  selectedId: string | null
  checked: ReadonlySet<string>
  sort: TableSort
  onSort: (key: SortKey) => void
  onPick: (member: Member) => void
  onCheck: (id: string, on: boolean) => void
  onCheckAll: (on: boolean) => void
  /** The quick menu on a row, where there is no panel to hold those actions. */
  quickItems: (member: Member) => MenuItem[]
}
const dayOf = (m: Member, entries: readonly EntryRow[]) =>
  entries.filter((e) => e.shiftId === m.id).sort((a, b) => a.startMin - b.startMin)
/** Break and meal times, with a mark for what has happened. */
export function Planned({ entries }: { entries: readonly EntryRow[] }) {
  if (entries.length === 0) return <span className="fx-table__none">None planned</span>
  return (
    <span className="fx-table__planned">
      {entries.map((e) => {
        // A paid break taken and one skipped come to the same, so both are done.
        const done = e.takenAt !== null || (e.kind === 'break' && e.skippedAt != null)
        return (
          <span key={e.id} data-done={done ? 'true' : undefined}>
            <span className="fx-table__kind">{e.kind === 'break' ? 'Break' : 'Meal'}</span>{' '}
            {formatTime(e.startMin)}
            {done ? (
              <>
                <Icon name="check" size="sm" />
                <span className="fx-visually-hidden">done</span>
              </>
            ) : null}
          </span>
        )
      })}
    </span>
  )
}
/** The team as a table: a row each, with the shift, what is planned, and how they are today. */
export function TeamTable(props: TeamTableProps) {
  const { members, wide, sort } = props
  const ticked = members.filter((m) => props.checked.has(m.id)).length
  const heading = (key: SortKey, label: string) => (
    <th
      scope="col"
      aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
    >
      <button type="button" className="fx-table__sort" onClick={() => props.onSort(key)}>
        {label}
        {sort.key === key ? <span aria-hidden="true">{sort.dir === 1 ? ' ↑' : ' ↓'}</span> : null}
      </button>
    </th>
  )
  return (
    <table className="fx-table" data-wide={wide || undefined}>
      <thead>
        <tr>
          {wide ? (
            <th scope="col" className="fx-table__check">
              <Checkbox
                label={<span className="fx-visually-hidden">Select everyone shown</span>}
                checked={ticked === 0 ? false : ticked === members.length ? true : 'mixed'}
                onChange={props.onCheckAll}
              />
            </th>
          ) : null}
          {heading('name', 'Name')}
          {heading('shift', 'Shift')}
          {props.showCenter ? <th scope="col">Work center</th> : null}
          <th scope="col">Break and meal</th>
          <th scope="col">Today</th>
          {wide ? (
            <th scope="col" className="fx-table__id">
              ID
            </th>
          ) : (
            <th scope="col">
              <span className="fx-visually-hidden">Quick actions</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {members.map((m) => {
          const hours = working(m)
          const partner = props.all.find((o) => o.id === m.partnerId)?.name
          return (
            // The whole row picks the person; the name is a button inside it for the keyboard.
            <tr
              key={m.id}
              data-pickable="true"
              onClick={() => props.onPick(m)}
              data-called-out={m.callOut || undefined}
              data-selected={wide && props.selectedId === m.id ? 'true' : undefined}
            >
              {wide ? (
                // A tick is its own choice, not picking the person.
                // biome-ignore lint/a11y/useKeyWithClickEvents: the checkbox inside handles keys
                <td className="fx-table__check" onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    label={<span className="fx-visually-hidden">Select {m.name}</span>}
                    checked={props.checked.has(m.id)}
                    onChange={(on) => props.onCheck(m.id, on)}
                  />
                </td>
              ) : null}
              <th scope="row" className="fx-table__name">
                <button
                  type="button"
                  className="fx-table__pick"
                  aria-pressed={wide ? props.selectedId === m.id : undefined}
                >
                  {m.name}
                </button>
                {partner ? <span className="fx-table__with">with {partner}</span> : null}
              </th>
              <td className="fx-table__time">
                {formatTime(hours.startMin)} to {formatTime(hours.endMin)}
              </td>
              {props.showCenter ? (
                <td className="fx-table__center">{leafName(m.workCenter)}</td>
              ) : null}
              <td>
                {isOwned(m.workCenter) ? (
                  <Planned entries={dayOf(m, props.entries)} />
                ) : (
                  <span className="fx-table__none">---</span>
                )}
              </td>
              <td>
                <span className="fx-roster__tags fx-table__tags">
                  <MemberTags member={m} away={props.away.get(m.id)} nowMin={props.nowMin} />
                </span>
              </td>
              {wide ? (
                <td className="fx-table__id fx-table__time">{m.employeeId}</td>
              ) : (
                // biome-ignore lint/a11y/useKeyWithClickEvents: the menu button inside handles keys
                <td className="fx-table__menu" onClick={(e) => e.stopPropagation()}>
                  <Menu label={`Quick actions for ${m.name}`} items={props.quickItems(m)} />
                </td>
              )}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
