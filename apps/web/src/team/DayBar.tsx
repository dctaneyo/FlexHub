import { Button } from '../design/Button'
import { DateField } from '../design/DateField'
import { addDays, todayIso } from '../design/date'
import { IconButton } from '../design/IconButton'

/** Moves between days. Shared by Team and Schedule: they always show the same day. */
export function DayBar({ date, onChange }: { date: string; onChange: (date: string) => void }) {
  return (
    <>
      <div className="fx-team__day">
        <IconButton
          icon="chevron-left"
          label="Previous day"
          variant="secondary"
          onClick={() => onChange(addDays(date, -1))}
        />
        <DateField label="Day" value={date} onChange={(next) => next && onChange(next)} />
        <IconButton
          icon="chevron-right"
          label="Next day"
          variant="secondary"
          onClick={() => onChange(addDays(date, 1))}
        />
      </div>
      {date === todayIso() ? null : (
        <Button variant="quiet" onClick={() => onChange(todayIso())}>
          Back to today
        </Button>
      )}
    </>
  )
}
