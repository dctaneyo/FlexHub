import { GlassFace } from '../design/glass/GlassFace'
import { OWNED_CENTER } from './centers'
/** Who is on the day by work center: one tap to see just one center. Only shown when there is more than one. */
export function CenterChips(props: {
  centers: ReadonlyArray<{ name: string; count: number }>
  total: number
  value: string | null
  onChange: (center: string | null) => void
}) {
  if (props.centers.length < 2) return null
  const chip = (label: string, count: number, on: boolean, pick: () => void) => (
    <button key={label} type="button" className="fx-chip" aria-pressed={on} onClick={pick}>
      <GlassFace key={on ? 'on' : 'off'} tone={on ? 'red' : 'clear'} />
      {label} <span className="fx-chip__count">{count}</span>
    </button>
  )
  // Your own team first, then everyone, then the rest.
  const own = props.centers.filter((c) => c.name === OWNED_CENTER)
  const rest = props.centers.filter((c) => c.name !== OWNED_CENTER)
  const pick = (c: { name: string; count: number }) =>
    chip(c.name, c.count, props.value === c.name, () =>
      props.onChange(props.value === c.name ? null : c.name),
    )
  return (
    <div role="group" aria-label="Work center" className="fx-chips">
      {own.map(pick)}
      {chip('All', props.total, props.value === null, () => props.onChange(null))}
      {rest.map((c) =>
        chip(c.name, c.count, props.value === c.name, () =>
          props.onChange(props.value === c.name ? null : c.name),
        ),
      )}
    </div>
  )
}
