import type { ButtonHTMLAttributes } from 'react'
import { cx } from './cx'
import { Icon } from './Icon'
import type { IconName } from './icons'
import './button.css'

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'children' | 'aria-label'> {
  icon: IconName
  /** Required: an icon alone has no name for screen readers. */
  label: string
  variant?: 'primary' | 'secondary' | 'quiet'
}

export function IconButton({
  icon,
  label,
  variant = 'quiet',
  className,
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type="button"
      aria-label={label}
      className={cx('fx-icon-button', className)}
      data-variant={variant}
    >
      <Icon name={icon} />
    </button>
  )
}
