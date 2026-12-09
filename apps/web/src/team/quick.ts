import { type Member, working } from './roster'

export interface QuickPatch {
  callOut?: boolean
  training?: boolean
  isTl?: boolean
  sfs?: boolean
  arrivedMin?: number | null
  leftMin?: number | null
}
export interface QuickAction {
  id: 'call-out' | 'back-in' | 'arrived' | 'early-out' | 'training-on' | 'training-off' | 'toggle'
  label: string
  patch: QuickPatch
  /** What to say after it is done. */
  message: string
  /** Whether the break and meal schedule may now need rebuilding. */
  affectsSchedule: boolean
  destructive?: boolean
}

/**
 * The one-tap changes offered on a roster row. Arriving and leaving "now" only make sense on
 * today, so they are offered only when `nowMin` is given. Leaving is never set at or before the
 * time they started working, which would leave no shift.
 */
export function quickActions(m: Member, nowMin: number | null): QuickAction[] {
  const out: QuickAction[] = []
  out.push(
    m.callOut
      ? {
          id: 'back-in',
          label: 'Back in, not called out',
          patch: { callOut: false },
          message: `${m.name} is back in`,
          affectsSchedule: true,
        }
      : {
          id: 'call-out',
          label: 'Called out',
          patch: { callOut: true },
          message: `${m.name} called out`,
          affectsSchedule: true,
          destructive: true,
        },
  )
  if (nowMin !== null && !m.isTl && !m.callOut) {
    out.push({
      id: 'arrived',
      label: 'Arrived just now',
      patch: { arrivedMin: Math.round(nowMin / 15) * 15 },
      message: `${m.name} arrived`,
      affectsSchedule: true,
    })
    const start = working(m).startMin
    out.push({
      id: 'early-out',
      label: 'Early Out',
      // From this minute, exactly, so they leave the floor now and the tile can say when. Never at or
      // before the start, which would leave no shift.
      patch: { leftMin: Math.max(nowMin, start + 1) },
      message: `${m.name} is out early`,
      affectsSchedule: true,
    })
  }
  if (!m.isTl && !m.callOut)
    out.push(
      m.training
        ? {
            id: 'training-off',
            label: 'Done with Workday training',
            patch: { training: false },
            message: `${m.name} is out of training`,
            affectsSchedule: true,
          }
        : {
            id: 'training-on',
            label: 'In Workday training',
            patch: { training: true },
            message: `${m.name} is in training`,
            affectsSchedule: true,
          },
    )
  return out
}
/** The four things that are so or not so for a person today, each a switch on their panel. */
export type TodayFlag = 'callOut' | 'isTl' | 'sfs' | 'training'
export const TODAY_FLAGS: ReadonlyArray<{ flag: TodayFlag; label: string }> = [
  { flag: 'callOut', label: 'Called out' },
  { flag: 'isTl', label: 'Team lead' },
  { flag: 'sfs', label: 'On the SFS team' },
  { flag: 'training', label: 'In Workday training' },
]
/** Turning one of those on or off, as an action that can be run and undone like the others. */
export function todayToggle(m: Member, flag: TodayFlag, on: boolean): QuickAction {
  const said: Record<TodayFlag, [string, string]> = {
    callOut: [`${m.name} called out`, `${m.name} is back in`],
    isTl: [`${m.name} is team lead today`, `${m.name} is not team lead today`],
    sfs: [`${m.name} is on SFS`, `${m.name} is off SFS`],
    training: [`${m.name} is in training`, `${m.name} is out of training`],
  }
  return {
    id: 'toggle',
    label: TODAY_FLAGS.find((f) => f.flag === flag)?.label ?? flag,
    patch: { [flag]: on },
    message: said[flag][on ? 0 : 1],
    // SFS only changes who may overlap whom, which the next rebuild picks up.
    affectsSchedule: flag !== 'sfs',
  }
}
