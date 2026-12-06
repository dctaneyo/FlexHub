import type { HTMLAttributes, ReactNode } from 'react'
import { cx } from './cx'
import './text.css'

export type TextVariant =
  | 'caption'
  | 'label'
  | 'body'
  | 'lead'
  | 'title3'
  | 'title2'
  | 'title1'
  | 'numeral'
export type TextTone = 'ink' | 'graphite' | 'accent'
type TextElement = 'p' | 'span' | 'div' | 'h1' | 'h2' | 'h3' | 'h4' | 'label' | 'strong' | 'time'

export interface TextProps extends Omit<HTMLAttributes<HTMLElement>, 'color'> {
  /** The element to render. Choose headings deliberately; the default is a paragraph. */
  as?: TextElement
  variant?: TextVariant
  tone?: TextTone
  /** Set times, timers and IDs in the tabular data face. */
  data?: boolean
  children?: ReactNode
}

export function Text({
  as: Tag = 'p',
  variant = 'body',
  tone = 'ink',
  data = false,
  className,
  children,
  ...rest
}: TextProps) {
  return (
    <Tag
      {...rest}
      className={cx('fx-text', className)}
      data-variant={variant}
      data-tone={tone}
      data-data={data ? 'true' : undefined}
    >
      {children}
    </Tag>
  )
}
