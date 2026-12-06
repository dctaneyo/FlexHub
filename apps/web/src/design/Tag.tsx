import type { ReactNode } from 'react'
import { cx } from './cx'
import './tag.css'

export interface TagProps {
  /** neutral for categories; accent for pinned or selected; watch and over for timer status. */
  tone?: 'neutral' | 'accent' | 'watch' | 'over'
  className?: string
  children: ReactNode
}

/** A short, non-interactive label. Square-cornered on purpose: not a pill. */
export function Tag({ tone = 'neutral', className, children }: TagProps) {
  return (
    <span className={cx('fx-tag', className)} data-tone={tone}>
      {children}
    </span>
  )
}
