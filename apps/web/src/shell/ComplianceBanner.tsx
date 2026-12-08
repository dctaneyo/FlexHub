import { formatTime } from '../design/time'
import type { TabAlerts } from './alertCount'
import { useRouter } from './router'
/**
 * A full-width red bar on every screen while anyone is past 5.75 hours into their shift with a meal
 * not taken. It is as loud as it can be on purpose: a missed meal is a compliance problem. One tap
 * goes to the floor, where each tile says the same.
 */
export function ComplianceBanner({ items }: { items: TabAlerts['compliance'] }) {
  const { navigate } = useRouter()
  if (items.length === 0) return null
  const shown = items.slice(0, 3)
  return (
    <div role="alert" className="fx-compliance">
      <button type="button" className="fx-compliance__button" onClick={() => navigate('/floor')}>
        <span className="fx-compliance__title">MEAL COMPLIANCE!</span>
        <span className="fx-compliance__who">
          {shown.map((i) => `${i.name} ${formatTime(i.markMin)}`).join(' · ')}
          {items.length > shown.length ? ` · and ${items.length - shown.length} more` : ''}
        </span>
      </button>
    </div>
  )
}
