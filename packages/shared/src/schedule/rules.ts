/** Every number the break and meal rules depend on, in minutes, in one place. */
export const QUARTER = 15

export const BREAK = {
  length: 15,
  /** A shift this long or longer gets a paid break. */
  minShift: 4 * 60,
  /** The break may start this long after the shift starts, at the earliest and the latest. */
  earliest: 105,
  latest: 180,
  ideal: 120,
  /** Shifts shorter than this (5.75 hours or less) aim for the middle of the shift instead. */
  midShiftBelow: 6 * 60,
} as const

export const MEAL = {
  length: 30,
  /** A shift this long or longer must take an unpaid meal. */
  minShift: 6 * 60,
  /** The meal must start by 5:30 into the shift, so it starts well before the 6 hour mark. */
  earliest: 4 * 60,
  latest: 5 * 60 + 30,
} as const

/** Break start to meal start. The ideal gap is 2 hours; under 1:30 is allowed only if nothing else fits. */
export const GAP = { ideal: 120, minimum: 90 } as const

/** Nobody leaves for a break or meal in the last hour: they must be back with this long left. */
export const BACK_WITH = 60

/** A spike lasts this long unless the next spike starts sooner. */
export const SPIKE_LENGTH = 60

/** Team members starting before 3:00a or at or after 10:00p schedule themselves. */
export const SELF_SCHEDULE = { before: 3 * 60, from: 22 * 60 } as const

/** All the numbers the planner follows, in minutes. The defaults above are Target's; Settings can change them. */
export interface Rules {
  break: {
    length: number
    minShift: number
    earliest: number
    latest: number
    ideal: number
    midShiftBelow: number
  }
  meal: { length: number; minShift: number; earliest: number; latest: number }
  gap: { ideal: number; minimum: number }
  backWith: number
  spikeLength: number
  selfSchedule: { before: number; from: number }
}

export const DEFAULT_RULES: Rules = {
  break: { ...BREAK },
  meal: { ...MEAL },
  gap: { ...GAP },
  backWith: BACK_WITH,
  spikeLength: SPIKE_LENGTH,
  selfSchedule: { ...SELF_SCHEDULE },
}
