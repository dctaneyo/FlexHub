/**
 * Who each shift is linked to after a change, and which other shifts must be updated so the link
 * reads the same from both sides. A shift has at most one partner: linking someone who already has
 * one, or who is linked to someone else, frees that other person.
 */
export function relink(
  shiftId: string,
  newPartnerId: string | null,
  current: ReadonlyMap<string, string | null>,
): Map<string, string | null> {
  const changes = new Map<string, string | null>()
  const target = newPartnerId && newPartnerId !== shiftId ? newPartnerId : null
  const old = current.get(shiftId) ?? null
  // Whoever was linked to this shift before is free again.
  if (old && old !== target && current.get(old) === shiftId) changes.set(old, null)
  if (target) {
    // And whoever the new partner was linked to is freed, since a pair is exactly two people.
    const theirs = current.get(target) ?? null
    if (theirs && theirs !== shiftId && current.get(theirs) === target) changes.set(theirs, null)
    changes.set(target, shiftId)
  }
  changes.set(shiftId, target)
  return changes
}
