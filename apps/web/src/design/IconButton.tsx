import type { ComponentPropsWithRef } from 'react'
import { cx } from './cx'
import { GlassFace } from './glass/GlassFace'
import { useInGlassGroup } from './glass/group'
import { Icon } from './Icon'
import type { IconName } from './icons'
import './button.css'

export interface IconButtonProps
  extends Omit<ComponentPropsWithRef<'button'>, 'type' | 'children' | 'aria-label'> {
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
  const grouped = useInGlassGroup()
  return (
    <button
      {...rest}
      type="button"
      aria-label={label}
      className={cx('fx-icon-button', className)}
      data-variant={variant}
    >
      {grouped ? null : <GlassFace tone={variant === 'primary' ? 'red' : 'clear'} />}
      <Icon name={icon} />
    </button>
  )
}
