import type { CSSProperties, HTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'
import './stack.css'

export type Space = '0' | '1' | '2' | '3' | '4' | '6' | '8' | '12' | '16'
type StackElement =
  | 'div'
  | 'section'
  | 'article'
  | 'header'
  | 'footer'
  | 'nav'
  | 'main'
  | 'ul'
  | 'ol'
  | 'li'

export interface StackProps extends HTMLAttributes<HTMLElement> {
  as?: StackElement
  direction?: 'column' | 'row'
  /** A spacing step from the 4px scale. 4 is 16px. */
  gap?: Space
  align?: 'start' | 'center' | 'end' | 'stretch' | 'baseline'
  justify?: 'start' | 'center' | 'end' | 'between'
  wrap?: boolean
  children?: ReactNode
}

export function Stack({
  as: Tag = 'div',
  direction = 'column',
  gap = '4',
  align,
  justify,
  wrap = false,
  className,
  style,
  children,
  ...rest
}: StackProps) {
  return (
    <Tag
      {...rest}
      className={cx('fx-stack', className)}
      data-direction={direction}
      data-align={align}
      data-justify={justify}
      data-wrap={wrap ? 'true' : undefined}
      style={{ ...style, '--gap': `var(--space-${gap})` } as CSSProperties}
    >
      {children}
    </Tag>
  )
}
