import { type ReactNode, useId } from 'react'
import { Button } from './Button'
import { Modal } from './Modal'
import { Text } from './Text'

export interface ConfirmDialogProps {
  open: boolean
  title: string
  message: string
  /** Say what will happen: "Remove", not "OK". */
  confirmLabel: string
  cancelLabel?: string
  /** Style the confirm button as destructive. */
  destructive?: boolean
  /** More to read or choose before confirming, shown under the message. */
  children?: ReactNode
  onConfirm: () => void
  onCancel: () => void
}

/**
 * Asks before something hard to undo. Prefer an Undo toast when the action can be reversed.
 * Focus starts on Cancel so a stray tap cannot confirm.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  children,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId()
  const messageId = useId()
  return (
    <Modal
      open={open}
      onDismiss={onCancel}
      role="alertdialog"
      labelledBy={titleId}
      describedBy={messageId}
      variant="dialog"
    >
      <div className="fx-dialog__content">
        <Text as="h2" variant="title3" id={titleId}>
          {title}
        </Text>
        <Text id={messageId} tone="graphite">
          {message}
        </Text>
        {children}
      </div>
      <div className="fx-dialog__actions">
        <Button data-autofocus onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button variant={destructive ? 'destructive' : 'primary'} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
