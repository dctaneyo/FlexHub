/** Where everyone is right now: on the floor, out on a break, out on a meal. */
export function FloorStats(props: { onFloor: number; onBreak: number; onMeal: number }) {
  const stat = (n: number, label: string) => (
    <div className="fx-stat">
      <span className="fx-stat__n">{n}</span>
      <span className="fx-stat__l">{label}</span>
    </div>
  )
  return (
    <div role="group" aria-label="Right now" className="fx-stats">
      {stat(props.onFloor, 'On the floor')}
      {stat(props.onBreak, 'Break')}
      {stat(props.onMeal, 'Meal')}
    </div>
  )
}
