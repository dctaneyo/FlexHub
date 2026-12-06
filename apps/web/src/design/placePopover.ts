export interface Box {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

export interface PlaceInput {
  anchor: Box
  size: { width: number; height: number }
  viewport: { width: number; height: number }
}

export interface Placement {
  top: number
  left: number
  placement: 'below' | 'above'
  /** The most height the popover can have on its side before it must scroll. */
  maxHeight: number
}

const GAP = 4
const MARGIN = 8

/**
 * Positions a popover next to its trigger. It opens below when it fits, otherwise above,
 * otherwise on whichever side has more room (and scrolls). Its right edge lines up with the
 * trigger's, then it is nudged back onto the screen.
 */
export function placePopover({ anchor, size, viewport }: PlaceInput): Placement {
  const spaceBelow = viewport.height - anchor.bottom - GAP - MARGIN
  const spaceAbove = anchor.top - GAP - MARGIN

  let placement: Placement['placement']
  if (size.height <= spaceBelow) placement = 'below'
  else if (size.height <= spaceAbove) placement = 'above'
  else placement = spaceBelow >= spaceAbove ? 'below' : 'above'

  const room = placement === 'below' ? spaceBelow : spaceAbove
  const height = Math.min(size.height, room)
  const top = placement === 'below' ? anchor.bottom + GAP : anchor.top - GAP - height

  const maxLeft = viewport.width - MARGIN - size.width
  const left = Math.max(MARGIN, Math.min(anchor.right - size.width, maxLeft))

  return { top, left, placement, maxHeight: room }
}
