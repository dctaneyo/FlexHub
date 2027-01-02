import { useState } from 'react'
import { minutesIntoDay } from '../batches/timer'
import { Button } from '../design/Button'
import { todayIso } from '../design/date'
import { Sheet } from '../design/Sheet'
import { useToast } from '../design/Toast'
import { formatTime } from '../design/time'
import { addMeal, markNotTaken, markTaken, removeEntry } from '../schedule/actions'
import { COMPLIANCE_AFTER_MIN, MEAL_MARK_MIN } from '../schedule/compliance'
import { useWrite } from '../sync/useWrite'
import { useClock } from '../useClock'
import type { ComplianceAlert } from './alertCount'

/** The ring counts down the last stretch before the 6 hour mark. */
const WINDOW = MEAL_MARK_MIN - COMPLIANCE_AFTER_MIN
const R = 20
const AROUND = 2 * Math.PI * R

/**
 * Meals about to be out of compliance, as a live card that floats above the page on every
 * screen, like a Live Activity on iOS: a ring counting down to the first 6 hour mark, how many
 * and who, and Show, which lists them with Send Meal for each. It goes once every meal is sent.
 */
export function MealWatch({ items }: { items: readonly ComplianceAlert[] }) {
  const now = useClock(15_000)
  const [open, setOpen] = useState(false)
  const { toast } = useToast()
  const write = useWrite()
  const today = todayIso()
  const minutesNow = minutesIntoDay(today, now)
  if (items.length === 0 || minutesNow === null) return null
  const first = items[0] as ComplianceAlert
  const left = Math.round(first.markMin - minutesNow)
  const late = left < 0
  const sameMark = items.every((i) => i.markMin === first.markMin)
  const title = sameMark
    ? `${items.length} ${items.length === 1 ? 'meal' : 'meals'} by ${formatTime(first.markMin)}`
    : `${items.length} meals, first by ${formatTime(first.markMin)}`
  const names = items.slice(0, 2).map((i) => i.name)
  const who = `${names.join(', ')}${items.length > 2 ? ` +${items.length - 2}` : ''}`
  const when = late ? `${-left} min late` : `${left} min left`
  const share = late ? 1 : 1 - Math.max(0, Math.min(1, left / WINDOW))

  const send = async (item: ComplianceAlert) => {
    const at = Date.now()
    if (item.mealId) {
      const id = item.mealId
      await markTaken(id, at)
      toast({
        message: `${item.name} meal taken`,
        duration: 3000,
        actionLabel: 'Undo',
        onAction: () => write(() => markNotTaken(id)),
      })
      return
    }
    const startMin = Math.round((minutesIntoDay(today, at) ?? 0) / 15) * 15
    const id = await addMeal({ date: today, shiftId: item.shiftId, startMin, takenAt: at })
    toast({
      message: `${item.name} meal taken`,
      duration: 3000,
      actionLabel: 'Undo',
      onAction: () => write(() => removeEntry(id)),
    })
  }

  return (
    <>
      <section
        className="fx-mealwatch"
        data-late={late ? 'true' : undefined}
        aria-label="Meal compliance"
        aria-live="polite"
      >
        <span className="fx-mealwatch__ring" aria-hidden="true">
          <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false">
            <circle className="fx-mealwatch__track" cx="24" cy="24" r={R} />
            <circle
              className="fx-mealwatch__arc"
              cx="24"
              cy="24"
              r={R}
              strokeDasharray={AROUND}
              strokeDashoffset={AROUND * (1 - share)}
              transform="rotate(-90 24 24)"
            />
          </svg>
          <b>{late ? '!' : left}</b>
        </span>
        <span className="fx-mealwatch__words">
          <strong>{title}</strong>
          <span>
            {when} · {who}
          </span>
        </span>
        <button type="button" className="fx-mealwatch__show" onClick={() => setOpen(true)}>
          Show
        </button>
      </section>
      <Sheet open={open} title="Meals due" onClose={() => setOpen(false)}>
        <ul className="fx-mealwatch__list">
          {items.map((item) => (
            <li key={item.shiftId}>
              <span>
                <strong>{item.name}</strong>
                <span>Meal by {formatTime(item.markMin)}</span>
              </span>
              <Button
                variant="primary"
                aria-label={`Send Meal for ${item.name}`}
                onClick={() => write(() => send(item))}
              >
                Send Meal
              </Button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  )
}
