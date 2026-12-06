import { cx } from './cx'
import './rule.css'

export interface RuleProps {
  orientation?: 'horizontal' | 'vertical'
  className?: string
}

/** A one-pixel hairline. Rules and whitespace, not boxes, are how this app separates content. */
export function Rule({ orientation = 'horizontal', className }: RuleProps) {
  return (
    <hr
      data-orientation={orientation}
      aria-orientation={orientation === 'vertical' ? 'vertical' : undefined}
      className={cx('fx-rule', className)}
    />
  )
}
