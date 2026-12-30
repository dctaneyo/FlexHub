import { DEFAULT_RULES, type Rules } from '@flexhub/shared'
import { type NoteWords, resolveWords } from '../notes/words'
import type { StoredRow } from '../sync/db'
import { resolveCenters } from '../team/centers'
import { DEFAULT_TASKS, MAX_SHORT_LENGTH } from '../team/support'

/** Every number that can be changed, by the name it is saved under. */
export type FieldId =
  | 'selfSchedule.before'
  | 'selfSchedule.from'
  | 'break.minShift'
  | 'break.earliest'
  | 'break.ideal'
  | 'break.latest'
  | 'meal.minShift'
  | 'meal.earliest'
  | 'meal.latest'
  | 'gap.ideal'
  | 'gap.minimum'
  | 'backWith'
  | 'timer.watch'
  | 'timer.over'

export interface Field {
  id: FieldId
  label: string
  hint?: string
  /** time: a time of day. length: minutes into a shift, shown as h:mm. minutes: a plain number of minutes. */
  kind: 'time' | 'length' | 'minutes'
  default: number
  min: number
  max: number
  step: number
}

export interface AppSettings {
  rules: Rules
  /** When a batch turns yellow, and when it counts as over, in minutes. */
  timer: { watchMin: number; overMin: number }
  /** Keep the screen on while a batch timer is running. */
  keepAwake: boolean
  /** Warn when someone nears 6 hours with no meal logged. Off for anyone not logging meals. */
  mealWarning: boolean
  /** The work centers to choose from. Fulfillment is first and always there. */
  centers: string[]
  /** Work centers left off the printed grid. New ones are on until they are turned off. */
  printHidden: string[]
  /** Things a team member can be taken off batches for that are not a work center: Freight, RTS. */
  tasks: string[]
  /** Short names for the sash on a tile, by work center or task: "OPU" for Order Pickup. */
  shortNames: Record<string, string>
  /** The words and phrases that tag a line of notes. */
  noteWords: NoteWords
}

const R = DEFAULT_RULES
export const FIELDS: readonly Field[] = [
  {
    id: 'selfSchedule.before',
    label: 'Schedule themselves if they start before',
    kind: 'time',
    default: R.selfSchedule.before,
    min: 0,
    max: 360,
    step: 15,
  },
  {
    id: 'selfSchedule.from',
    label: 'Schedule themselves if they start at or after',
    kind: 'time',
    default: R.selfSchedule.from,
    min: 1080,
    max: 1440,
    step: 15,
  },
  {
    id: 'break.minShift',
    label: 'Gets a break when the shift is at least',
    kind: 'length',
    default: R.break.minShift,
    min: 120,
    max: 480,
    step: 15,
  },
  {
    id: 'break.earliest',
    label: 'Break can start no sooner than',
    hint: 'After the shift starts.',
    kind: 'length',
    default: R.break.earliest,
    min: 30,
    max: 300,
    step: 15,
  },
  {
    id: 'break.ideal',
    label: 'Break ideally starts at',
    hint: 'After the shift starts.',
    kind: 'length',
    default: R.break.ideal,
    min: 30,
    max: 300,
    step: 15,
  },
  {
    id: 'break.latest',
    label: 'Break must start by',
    hint: 'After the shift starts.',
    kind: 'length',
    default: R.break.latest,
    min: 30,
    max: 360,
    step: 15,
  },
  {
    id: 'meal.minShift',
    label: 'Must take a meal when the shift is at least',
    kind: 'length',
    default: R.meal.minShift,
    min: 240,
    max: 600,
    step: 15,
  },
  {
    id: 'meal.earliest',
    label: 'Meal can start no sooner than',
    hint: 'After the shift starts.',
    kind: 'length',
    default: R.meal.earliest,
    min: 120,
    max: 420,
    step: 15,
  },
  {
    id: 'meal.latest',
    label: 'Meal must start by',
    hint: 'After the shift starts, and before the shift is long enough to need one.',
    kind: 'length',
    default: R.meal.latest,
    min: 120,
    max: 480,
    step: 15,
  },
  {
    id: 'gap.ideal',
    label: 'Break to meal, ideally',
    kind: 'length',
    default: R.gap.ideal,
    min: 30,
    max: 300,
    step: 15,
  },
  {
    id: 'gap.minimum',
    label: 'Break to meal, at least',
    hint: 'Shorter than this only when nothing else fits.',
    kind: 'length',
    default: R.gap.minimum,
    min: 0,
    max: 240,
    step: 15,
  },
  {
    id: 'backWith',
    label: 'Back from break or meal with at least',
    hint: 'Of the shift left.',
    kind: 'length',
    default: R.backWith,
    min: 0,
    max: 180,
    step: 15,
  },
  {
    id: 'timer.watch',
    label: 'Batch turns yellow at',
    kind: 'minutes',
    default: 25,
    min: 1,
    max: 120,
    step: 1,
  },
  {
    id: 'timer.over',
    label: 'Batch is over after',
    kind: 'minutes',
    default: 30,
    min: 2,
    max: 180,
    step: 1,
  },
]
const byId = new Map(FIELDS.map((f) => [f.id, f]))
export const fieldOf = (id: FieldId): Field => byId.get(id) as Field

export const KEEP_AWAKE = 'keepAwake'
export const MEAL_WARNING = 'mealWarning'
/** Saved on its own and kept when every setting is put back, since it is a list, not a rule. */
export const WORK_CENTERS = 'workCenters'
export const PRINT_HIDDEN = 'printHidden'
export const TASKS = 'offTasks'
export const SHORT_NAMES = 'shortNames'
export const NOTE_WORDS = 'noteWords'
const MAX_TASKS = 40
/** The saved tasks, tidied; with nothing saved, the usual ones. */
function resolveTasks(saved: unknown): string[] {
  if (!Array.isArray(saved)) return [...DEFAULT_TASKS]
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of saved) {
    if (typeof item !== 'string') continue
    const name = item.trim().replace(/\s+/g, ' ')
    if (name === '' || name.length > 80 || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    out.push(name)
    if (out.length >= MAX_TASKS) break
  }
  return out
}
/** The saved short names, keeping only short pieces of text. */
function resolveShortNames(saved: unknown): Record<string, string> {
  if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return {}
  const out: Record<string, string> = {}
  for (const [name, short] of Object.entries(saved)) {
    if (typeof short !== 'string') continue
    const s = short.trim()
    if (s !== '' && s.length <= MAX_SHORT_LENGTH && name.length <= 100) out[name] = s
  }
  return out
}
/** Every name a setting can be saved under. */
export const SETTING_KEYS: readonly string[] = [
  ...FIELDS.map((f) => f.id),
  KEEP_AWAKE,
  MEAL_WARNING,
]

type Values = Record<FieldId, number>

function valid(v: Values): boolean {
  return (
    v['break.earliest'] <= v['break.ideal'] &&
    v['break.ideal'] <= v['break.latest'] &&
    v['meal.earliest'] <= v['meal.latest'] &&
    v['gap.minimum'] <= v['gap.ideal'] &&
    v['timer.watch'] < v['timer.over'] &&
    v['selfSchedule.before'] < v['selfSchedule.from']
  )
}

/**
 * The settings in force. A saved number counts only if it is one of the allowed values; anything
 * else, or a set of numbers that contradict each other (a latest before an earliest), falls back
 * to the defaults, so a bad value can never break the planner.
 */
export function resolveSettings(saved: Readonly<Record<string, unknown>>): AppSettings {
  const values = Object.fromEntries(
    FIELDS.map((f) => {
      const v = saved[f.id]
      const ok =
        typeof v === 'number' &&
        Number.isInteger(v) &&
        v >= f.min &&
        v <= f.max &&
        (v - f.min) % f.step === 0
      return [f.id, ok ? v : f.default]
    }),
  ) as Values
  if (!valid(values)) for (const f of FIELDS) values[f.id] = f.default
  return {
    rules: {
      ...R,
      break: {
        ...R.break,
        minShift: values['break.minShift'],
        earliest: values['break.earliest'],
        ideal: values['break.ideal'],
        latest: values['break.latest'],
        // Shorter shifts than a meal needs aim for the middle of the shift.
        midShiftBelow: values['meal.minShift'],
      },
      meal: {
        ...R.meal,
        minShift: values['meal.minShift'],
        earliest: values['meal.earliest'],
        latest: values['meal.latest'],
      },
      gap: { ideal: values['gap.ideal'], minimum: values['gap.minimum'] },
      backWith: values.backWith,
      selfSchedule: { before: values['selfSchedule.before'], from: values['selfSchedule.from'] },
    },
    timer: { watchMin: values['timer.watch'], overMin: values['timer.over'] },
    keepAwake: saved[KEEP_AWAKE] !== false,
    mealWarning: saved[MEAL_WARNING] !== false,
    centers: resolveCenters(saved[WORK_CENTERS]),
    printHidden: Array.isArray(saved[PRINT_HIDDEN])
      ? (saved[PRINT_HIDDEN] as unknown[])
          .filter((v): v is string => typeof v === 'string' && v.length <= 100)
          .slice(0, 100)
      : [],
    tasks: resolveTasks(saved[TASKS]),
    shortNames: resolveShortNames(saved[SHORT_NAMES]),
    noteWords: resolveWords(saved[NOTE_WORDS]),
  }
}

export const DEFAULT_SETTINGS: AppSettings = resolveSettings({})

/**
 * What a field may be set to right now, given the others, so the choices on screen can never
 * contradict each other. Defaults and steps come from `fieldOf`.
 */
export function boundsFor(
  id: FieldId,
  current: Readonly<Record<FieldId, number>>,
): { min: number; max: number } {
  const f = fieldOf(id)
  let { min, max } = f
  switch (id) {
    case 'break.earliest':
      max = Math.min(max, current['break.ideal'])
      break
    case 'break.ideal':
      min = Math.max(min, current['break.earliest'])
      max = Math.min(max, current['break.latest'])
      break
    case 'break.latest':
      min = Math.max(min, current['break.ideal'])
      break
    case 'meal.earliest':
      max = Math.min(max, current['meal.latest'])
      break
    case 'meal.latest':
      min = Math.max(min, current['meal.earliest'])
      break
    case 'gap.minimum':
      max = Math.min(max, current['gap.ideal'])
      break
    case 'gap.ideal':
      min = Math.max(min, current['gap.minimum'])
      break
    case 'timer.watch':
      max = Math.min(max, current['timer.over'] - 1)
      break
    case 'timer.over':
      min = Math.max(min, current['timer.watch'] + 1)
      break
    case 'selfSchedule.before':
      max = Math.min(max, current['selfSchedule.from'] - f.step)
      break
    case 'selfSchedule.from':
      min = Math.max(min, current['selfSchedule.before'] + f.step)
      break
  }
  return { min, max }
}

/** The saved numbers and switches, from the synced rows. */
export function savedValues(rows: readonly StoredRow[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const r of rows) {
    if (typeof r.fields.key === 'string') out[r.fields.key] = r.fields.value
  }
  return out
}

/** The h:mm that a length of minutes is shown as: 105 is 1:45. */
export const lengthText = (minutes: number) =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
