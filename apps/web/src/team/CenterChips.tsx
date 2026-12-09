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
      {label} <span className="fx-chip__count">{count}</span>
    </button>
  )
  return (
    <div role="group" aria-label="Work center" className="fx-chips">
      {chip('All', props.total, props.value === null, () => props.onChange(null))}
      {props.centers.map((c) =>
        chip(c.name, c.count, props.value === c.name, () =>
          props.onChange(props.value === c.name ? null : c.name),
        ),
      )}
    </div>
  )
}
