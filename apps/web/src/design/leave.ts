import { type RefObject, useLayoutEffect } from 'react'

const still = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Lets an overlay slide out after React has already taken it away, whichever way it was closed: a
 * copy of it, inert and hidden from assistive tech, plays the way out and then removes itself.
 * The real one is gone at once, so focus, the page lock and every test see it closed right away.
 */
export function useSlideOut(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  /** Checked once React is done: when it says so, the copy is not needed (it was replaced). */
  unless?: (parent: HTMLElement) => boolean,
) {
  useLayoutEffect(() => {
    const node = ref.current
    const parent = node?.parentElement ?? null
    if (!active || !node || !parent) return
    return () => {
      if (still()) return
      queueMicrotask(() => {
        if (!parent.isConnected || unless?.(parent)) return
        playOut(node, parent)
      })
    }
  }, [ref, active, unless])
}
function playOut(node: HTMLElement, parent: HTMLElement) {
  const ghost = node.cloneNode(true) as HTMLElement
  ghost.setAttribute('aria-hidden', 'true')
  ghost.setAttribute('inert', '')
  ghost.removeAttribute('id')
  for (const el of ghost.querySelectorAll('[id]')) el.removeAttribute('id')
  ghost.dataset.leaving = 'true'
  parent.appendChild(ghost)
  const gone = () => ghost.remove()
  // The dim and the slide each end on their own; the copy goes once nothing is still playing.
  const ended = () => {
    if (ghost.getAnimations({ subtree: true }).every((a) => a.playState !== 'running')) {
      ghost.removeEventListener('animationend', ended)
      gone()
    }
  }
  ghost.addEventListener('animationend', ended)
  // If nothing is set to play (or this browser cannot say), no copy is left behind.
  if (typeof ghost.getAnimations !== 'function') return gone()
  ghost.getBoundingClientRect()
  if (ghost.getAnimations({ subtree: true }).length === 0) gone()
}
