import { useToast } from '../design/Toast'
import { useRebuild } from '../schedule/useRebuild'
import { quickUpdate } from './actions'
import type { QuickAction, QuickPatch } from './quick'
import type { Member } from './roster'
/**
 * Runs a one-tap change to one person's day (called out, arrived, leaving). When a schedule exists
 * the breaks and meals are brought up to date in the same step, leaving what has already happened
 * alone, and Undo puts both back.
 */
export function useQuickRun(date: string, dayId: string | null, members: readonly Member[]) {
  const rebuild = useRebuild(date, dayId, members)
  const { toast } = useToast()
  return async (m: Member, action: QuickAction) => {
    const before = Object.fromEntries(
      Object.keys(action.patch).map((k) => [k, m[k as keyof Member]]),
    ) as QuickPatch
    const apply = (list: readonly Member[], patch: QuickPatch) =>
      list.map((x) => (x.id === m.id ? { ...x, ...patch } : x))
    await quickUpdate(m.id, action.patch)
    const rebuilt = action.affectsSchedule && rebuild.hasSchedule
    if (rebuilt) await rebuild.rebuild(apply(members, action.patch))
    toast({
      message: rebuilt ? `${action.message}. Schedule updated.` : action.message,
      actionLabel: 'Undo',
      onAction: () => {
        void (async () => {
          await quickUpdate(m.id, before)
          if (rebuilt) await rebuild.rebuild(apply(members, before))
        })()
      },
    })
  }
}
