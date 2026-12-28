import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { cx } from './cx'
import { GlassFace } from './glass/GlassFace'
import { useInGlassGroup } from './glass/group'
import { Icon } from './Icon'
import type { IconName } from './icons'
import './button.css'

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  /** primary: the one main action on a screen. destructive: removes something. */
  variant?: 'primary' | 'secondary' | 'quiet' | 'destructive'
  /** primary is 56px tall for the main action; default is 48px. */
  size?: 'default' | 'primary'
  icon?: IconName
  fullWidth?: boolean
  type?: 'button' | 'submit'
  children: ReactNode
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  variant = 'secondary',
  size = 'default',
  icon,
  fullWidth = false,
  type = 'button',
  className,
  children,
  ...rest
}: ButtonProps) {
  const grouped = useInGlassGroup()
  return (
    <button
      {...rest}
      type={type}
      className={cx('fx-button', className)}
      data-variant={variant}
      data-size={size}
      data-full={fullWidth ? 'true' : undefined}
    >
      {grouped ? null : <GlassFace tone={variant === 'primary' ? 'red' : 'clear'} />}
      {icon ? <Icon name={icon} size="sm" /> : null}
      {children}
    </button>
  )
}
