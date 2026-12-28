import { type RefObject, useLayoutEffect, useRef } from 'react'

// The switch's motion: an overshoot for the move, and the glass look for as long as its swell.
const MOVE = { duration: 520, easing: 'cubic-bezier(0.34, 1.36, 0.42, 1)' }
const GLASS_MS = 290

interface Box {
  x: number
  y: number
  w: number
  h: number
}

/**
 * The highlight behind the current tab, moved the way a switch's knob moves: it turns to clear
 * glass, swells, slides across with a little overshoot, and settles back to white. It follows
 * the tab when the bar or the sidebar changes size, without moving.
 */
export function useTabPill(
  nav: RefObject<HTMLElement | null>,
  pill: RefObject<HTMLElement | null>,
  index: number,
  /** Changes when the tabs are drawn again, as a bar or as a sidebar. */
  layout: string,
) {
  const last = useRef<Box | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new layout means new tabs to measure
  useLayoutEffect(() => {
    const bar = nav.current
    const mark = pill.current
    if (!bar || !mark) return
    const place = (animate: boolean) => {
      const link = index >= 0 ? bar.querySelectorAll<HTMLElement>('.fx-tab')[index] : undefined
      if (!link) {
        mark.hidden = true
        last.current = null
        return
      }
      mark.hidden = false
      const box = {
        x: link.offsetLeft,
        y: link.offsetTop,
        w: link.offsetWidth,
        h: link.offsetHeight,
      }
      mark.style.left = `${box.x}px`
      mark.style.top = `${box.y}px`
      mark.style.width = `${box.w}px`
      mark.style.height = `${box.h}px`
      const from = last.current
      last.current = box
      if (!animate || !from || (from.x === box.x && from.y === box.y)) return
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
      if (typeof mark.animate !== 'function') return
      // A wide row in the sidebar swells by the same few pixels as a small tab, not by a share.
      const sx = 1 + Math.min(0.14, 14 / box.w)
      const sy = 1 + Math.min(0.12, 8 / box.h)
      mark.animate(
        [{ translate: `${from.x - box.x}px ${from.y - box.y}px` }, { translate: '0 0' }],
        MOVE,
      )
      mark.animate([{ scale: '1 1' }, { scale: `${sx} ${sy}`, offset: 0.35 }, { scale: '1 1' }], {
        duration: MOVE.duration,
        easing: 'ease-out',
      })
      mark.dataset.moving = 'true'
      clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        delete mark.dataset.moving
      }, GLASS_MS)
    }
    place(true)
    const resize = new ResizeObserver(() => place(false))
    resize.observe(bar)
    return () => resize.disconnect()
  }, [index, nav, pill, layout])
  useLayoutEffect(() => () => clearTimeout(timer.current), [])
}
