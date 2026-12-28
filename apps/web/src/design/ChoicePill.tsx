import { useLayoutEffect, useRef } from 'react'

/** Quick and springy, with a little overshoot. */
const MOVE = { duration: 240, easing: 'cubic-bezier(0.34, 1.36, 0.42, 1)' }
/** How long it reads as clear glass while it moves. */
const GLASS_MS = 200

/**
 * The white capsule behind the chosen tab or option. When the choice changes it slides over,
 * clear while it moves, and squashes and stretches the way it travels before settling. Only a
 * move and a scale are animated, so the graphics chip does all of it.
 */
export function ChoicePill({
  index,
  item,
  vertical = false,
}: {
  index: number
  /** The choices it moves between, inside its parent. */
  item: string
  vertical?: boolean
}) {
  const self = useRef<HTMLSpanElement | null>(null)
  const last = useRef<{ x: number; y: number } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useLayoutEffect(() => {
    const mark = self.current
    const parent = mark?.parentElement
    if (!mark || !parent) return
    const place = (animate: boolean) => {
      const choice = index >= 0 ? parent.querySelectorAll<HTMLElement>(item)[index] : undefined
      if (!choice) {
        mark.hidden = true
        last.current = null
        return
      }
      mark.hidden = false
      const to = { x: choice.offsetLeft, y: choice.offsetTop }
      mark.style.width = `${choice.offsetWidth}px`
      mark.style.height = `${choice.offsetHeight}px`
      mark.style.transform = `translate(${to.x}px, ${to.y}px)`
      const from = last.current
      last.current = to
      if (!animate || !from || (from.x === to.x && from.y === to.y)) return
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
      if (typeof mark.animate !== 'function') return
      const [sx, sy] = vertical ? [0.94, 1.12] : [1.12, 0.92]
      mark.animate(
        [
          { transform: `translate(${from.x}px, ${from.y}px) scale(1, 1)` },
          {
            transform: `translate(${(from.x + to.x) / 2}px, ${(from.y + to.y) / 2}px) scale(${sx}, ${sy})`,
            offset: 0.45,
          },
          { transform: `translate(${to.x}px, ${to.y}px) scale(1, 1)` },
        ],
        MOVE,
      )
      mark.dataset.moving = 'true'
      clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        delete mark.dataset.moving
      }, GLASS_MS)
    }
    place(true)
    const resize =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => place(false))
    resize?.observe(parent)
    return () => resize?.disconnect()
  }, [index, item, vertical])
  useLayoutEffect(() => () => clearTimeout(timer.current), [])
  return <span ref={self} className="fx-choice-pill" aria-hidden="true" hidden />
}
