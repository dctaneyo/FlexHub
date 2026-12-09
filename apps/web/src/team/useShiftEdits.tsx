import { type ReactNode, useState } from 'react'
import { useToast } from '../design/Toast'
import { formatRange } from '../design/time'
import { changeShift, removeEntry, restoreEntry, saveEntryEdit } from '../schedule/actions'
import { EntrySheet, type EntryTarget } from '../schedule/EntrySheet'
import { defaultStart, type EntryRow, type SpikeRow } from '../schedule/model'
import { useSettings } from '../settings/useSettings'
import { centerName, isOwned } from './centers'
import type { Member } from './roster'
import { ShiftSheet } from './ShiftSheet'

/**
 * Changing someone's shift, or moving their break or meal, from any screen. The sheets and what
 * happens after them are the same everywhere: the shift moves only that person's break and meal,
 * and there is an Undo.
 */
export function useShiftEdits(args: {
  date: string
  /** Everyone on the day, to plan around. Not the night before's crew. */
  members: readonly Member[]
  entries: readonly EntryRow[]
  spikes: readonly SpikeRow[]
  /** Minutes into the day now, or null when this is not today. */
  minutesNow: number | null
}): {
  changeShift: (member: Member) => void
  changeEntry: (member: Member, kind: 'break' | 'meal', entry: EntryRow | null) => void
  sheets: ReactNode
} {
  const { settings } = useSettings()
  const { toast } = useToast()
  const [shiftFor, setShiftFor] = useState<Member | null>(null)
  const [entryEdit, setEntryEdit] = useState<EntryTarget | null>(null)
  const rules = settings.rules
  const sheets = (
    <>
      {shiftFor ? (
        <ShiftSheet
          key={shiftFor.id}
          member={shiftFor}
          members={args.members}
          entries={args.entries}
          spikes={args.spikes}
          rules={rules}
          date={args.date}
          onClose={() => setShiftFor(null)}
          onSave={(change, moves) => {
            const member = shiftFor
            setShiftFor(null)
            void (async () => {
              const { undo } = await changeShift({
                date: args.date,
                member,
                members: args.members,
                spikes: args.spikes,
                rules,
                ...change,
              })
              const where =
                isOwned(change.workCenter) === isOwned(member.workCenter)
                  ? ''
                  : `. Now in ${centerName(change.workCenter)}`
              toast({
                message: `${member.name} now ${formatRange(change.startMin, change.endMin)}${where}${moves.length > 0 ? `. ${moves.join(', ')}` : ''}`,
                duration: 6000,
                actionLabel: 'Undo',
                onAction: () => void undo(),
              })
            })()
          }}
        />
      ) : null}
      {entryEdit ? (
        <EntrySheet
          key={entryEdit.entry?.id ?? `${entryEdit.member.id}-${entryEdit.kind}`}
          target={entryEdit}
          spikes={args.spikes}
          rules={rules}
          siblings={args.entries.filter((e) => e.shiftId === entryEdit.member.id)}
          onClose={() => setEntryEdit(null)}
          onRemove={() => {
            const { entry, kind, member } = entryEdit
            setEntryEdit(null)
            if (!entry) return
            void removeEntry(entry.id)
            toast({
              message: `Removed ${kind} for ${member.name}`,
              actionLabel: 'Undo',
              onAction: () => void restoreEntry(entry.id),
            })
          }}
          onSave={(startMin, locked, taken) => {
            void saveEntryEdit({
              date: args.date,
              entry: entryEdit.entry,
              shiftId: entryEdit.member.id,
              kind: entryEdit.kind,
              startMin,
              locked,
              taken,
              minutesNow: args.minutesNow,
            })
            setEntryEdit(null)
          }}
        />
      ) : null}
    </>
  )
  return {
    changeShift: setShiftFor,
    changeEntry: (member, kind, entry) =>
      setEntryEdit({
        entry: entry ?? undefined,
        member,
        kind,
        startMin: entry?.startMin ?? defaultStart(member, kind, rules),
      }),
    sheets,
  }
}
