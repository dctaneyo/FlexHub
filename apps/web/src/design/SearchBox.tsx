import type { ReactNode } from 'react'
import { Icon } from './Icon'

/**
 * The look of a search field, as on macOS and iOS: a glass capsule with a magnifier, and a round
 * clear button once something is typed. The input itself is passed in.
 */
export function SearchBox({
  value,
  onClear,
  children,
}: {
  value: string
  onClear: () => void
  children: ReactNode
}) {
  return (
    <span className="fx-search">
      <Icon name="search" size="sm" />
      {children}
      {value ? (
        <button type="button" className="fx-search__clear" aria-label="Clear" onClick={onClear}>
          <span>
            <Icon name="close" size="sm" />
          </span>
        </button>
      ) : null}
    </span>
  )
}
