import type { TableName } from '@flexhub/shared'

/** Each kind of change in words people use: one and more than one. */
const KINDS: Record<TableName, [string, string]> = {
  scheduleEntries: ['break or meal', 'breaks and meals'],
  batchEvents: ['batch timer', 'batch timers'],
  notes: ['note', 'notes'],
  dayTms: ['shift', 'shifts'],
  people: ['team member', 'team members'],
  spikes: ['spike', 'spikes'],
  days: ['day', 'days'],
  settings: ['setting', 'settings'],
  imports: ['grid import', 'grid imports'],
}
/** "3 breaks and meals", "1 note", most first. */
export function waitingWords(counts: Partial<Record<TableName, number>>): string[] {
  return (Object.entries(counts) as [TableName, number][])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([table, n]) => `${n} ${KINDS[table][n === 1 ? 0 : 1]}`)
}
