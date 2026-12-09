import type { ReactNode } from 'react'
import './pill.css'
export interface PillProps {
  /** What it is for: a break or a meal. */
  kind: 'break' | 'meal'
  /** How it is going: coming, close, taken, skipped, long past, or nothing planned. */
  state: 'coming' | 'soon' | 'taken' | 'skipped' | 'missed' | 'add'
  children: ReactNode
}
/** A short label in a pill shape, colored by its state. For break and meal. */
export function Pill({ kind, state, children }: PillProps) {
  return (
    <span className="fx-pill" data-kind={kind} data-state={state}>
      {children}
    </span>
  )
}
