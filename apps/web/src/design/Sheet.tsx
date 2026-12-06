import { type ReactNode, useId } from 'react'
import { IconButton } from './IconButton'
import { Modal } from './Modal'
import { Text } from './Text'

export interface SheetProps {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  /** Actions pinned to the bottom, such as Save. */
  footer?: ReactNode
}

/**
 * A panel for editing or choosing without leaving the screen. It rises from the bottom on a
 * phone and sits on the right side of a tablet or desktop.
 */
export function Sheet({ open, title, onClose, children, footer }: SheetProps) {
  const titleId = useId()
  return (
    <Modal open={open} onDismiss={onClose} labelledBy={titleId} variant="sheet">
      <header className="fx-sheet__header">
        <Text as="h2" variant="title3" id={titleId} className="fx-sheet__title">
          {title}
        </Text>
        <IconButton icon="close" label="Close" onClick={onClose} />
      </header>
      <div className="fx-sheet__body">{children}</div>
      {footer ? <footer className="fx-sheet__footer">{footer}</footer> : null}
    </Modal>
  )
}
