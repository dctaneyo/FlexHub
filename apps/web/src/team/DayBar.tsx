import { DateField } from '../design/DateField'
import { addDays, todayIso } from '../design/date'
import { Icon } from '../design/Icon'
import { IconButton } from '../design/IconButton'

/** Said under the date on another day, on the button that goes back. */
const AWAY = 'Not today • Back to today'

/**
 * Previous day, the date (tap to pick one), next day. Lives in the header on every dated screen.
 * On any day but today a glass frame goes round it, with the way back written inside.
 */
export function DayControl({ date, onChange }: { date: string; onChange: (date: string) => void }) {
  const away = date !== todayIso()
  return (
    <div className="fx-daywrap" data-away={away || undefined}>
      <div className="fx-team__day">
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
      </div>
      {away ? (
        <button type="button" className="fx-daywrap__back" onClick={() => onChange(todayIso())}>
          {/* The words, and a white copy seen only through a narrow window that slides across them.
              The copy is drawn by the stylesheet, so the words are on the page once. */}
          <span className="fx-shine">
            {AWAY}
            <span className="fx-shine__window" aria-hidden="true">
              <span className="fx-shine__words" data-text={AWAY} />
            </span>
          </span>
          {/* Heavier than other chevrons: this one is the way back. */}
          <Icon name="chevron-right-bold" size="sm" />
        </button>
      ) : null}
    </div>
  )
}
