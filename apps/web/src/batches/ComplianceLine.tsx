import { formatTime } from '../design/time'
/**
 * One still line on the Floor, and only there, naming who is about to be out of meal compliance and
 * by when. It does not flash; the red pill and edge on each tile say the same thing in place.
 */
export function ComplianceLine({
  items,
}: {
  items: ReadonlyArray<{ name: string; markMin: number }>
}) {
  if (items.length === 0) return null
  const shown = items.slice(0, 3)
  return (
    <div role="alert" className="fx-compliance-line">
      <span>Meal compliance</span>
      <span className="fx-compliance-line__who">
        {shown.map((i) => `${i.name} ${formatTime(i.markMin)}`).join(' · ')}
        {items.length > shown.length ? ` · and ${items.length - shown.length} more` : ''}
      </span>
    </div>
  )
}
