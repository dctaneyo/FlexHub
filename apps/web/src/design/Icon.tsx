import { cx } from './cx'
import { type IconName, icons } from './icons'
import './icon.css'

export interface IconProps {
  name: IconName
  size?: 'sm' | 'md' | 'lg'
  /** Provide a label only when the icon carries meaning on its own. Otherwise it is decorative. */
  label?: string
  className?: string
}

export function Icon({ name, size = 'md', label, className }: IconProps) {
  const shared = {
    viewBox: '0 0 256 256',
    className: cx('fx-icon', className),
    'data-size': size,
    'data-icon': name,
  }
  if (label) {
    return (
      <svg {...shared} role="img" aria-label={label}>
        {icons[name]}
      </svg>
    )
  }
  return (
    <svg {...shared} aria-hidden="true">
      {icons[name]}
    </svg>
  )
}
