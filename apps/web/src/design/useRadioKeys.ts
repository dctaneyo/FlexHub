import { type KeyboardEvent, useRef } from 'react'

/**
 * Keyboard behavior for a group of radio buttons: arrows move the selection and focus,
 * wrapping at the ends; Home and End jump. Pair with a roving tabindex (only the selected
 * option is a tab stop).
 */
export function useRadioKeys(count: number, select: (index: number) => void) {
  const elements = useRef<Array<HTMLElement | null>>([])

  const register = (index: number) => (element: HTMLElement | null) => {
    elements.current[index] = element
  }

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, index: number) => {
    let next: number
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = (index + 1) % count
        break
      case 'ArrowLeft':
      case 'ArrowUp':
        next = (index - 1 + count) % count
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = count - 1
        break
      default:
        return
    }
    event.preventDefault()
    select(next)
    elements.current[next]?.focus()
  }

  return { register, onKeyDown }
}
