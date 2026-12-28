import { DateField } from '../design/DateField'
import { addDays, todayIso } from '../design/date'
import { GlassGroupFace } from '../design/glass/group'
import { Icon } from '../design/Icon'
import { IconButton } from '../design/IconButton'
import { Text } from '../design/Text'

/** Previous day, the date (tap to pick one), next day. Lives in the header on every dated screen. */
export function DayControl({ date, onChange }: { date: string; onChange: (date: string) => void }) {
  return (
    <div className="fx-team__day">
      <GlassGroupFace>
        <IconButton
          icon="chevron-left"
          label="Previous day"
          variant="quiet"
          onClick={() => onChange(addDays(date, -1))}
        />
        <DateField label="Day" value={date} onChange={(next) => next && onChange(next)} />
        <IconButton
          icon="chevron-right"
          label="Next day"
          variant="quiet"
          onClick={() => onChange(addDays(date, 1))}
        />
      </GlassGroupFace>
    </div>
  )
}

/** A bar across the top when the day shown is not today: one tap puts it back. */
export function DayBanner({ date, onChange }: { date: string; onChange: (date: string) => void }) {
  if (date === todayIso()) return null
  return (
    <button type="button" className="fx-daybanner" onClick={() => onChange(todayIso())}>
      <Text as="span" variant="label">
        Not today
      </Text>
      <Text as="span" variant="label" className="fx-daybanner__go">
        Back to today
        <Icon name="chevron-right" size="sm" />
      </Text>
    </button>
  )
}
