import { type Member, working } from './roster'

export interface QuickPatch {
  callOut?: boolean
  training?: boolean
  arrivedMin?: number | null
  leftMin?: number | null
}
export interface QuickAction {
  id: 'call-out' | 'back-in' | 'arrived' | 'early-out' | 'training-on' | 'training-off'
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
