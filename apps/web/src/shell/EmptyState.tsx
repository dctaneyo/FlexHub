import type { ReactNode } from 'react'
import { Button } from '../design/Button'
import { Icon } from '../design/Icon'
import type { IconName } from '../design/icons'
import { Text } from '../design/Text'
import './shell.css'

export interface EmptyStateProps {
  icon: IconName
  title: string
  /** One sentence that says what to do next, not what is missing. */
  /** A line under the title, only when the title alone does not say enough. */
  message?: string
  action?: { label: string; onClick: () => void; icon?: IconName; ariaLabel?: string }
  /** Buttons of the screen's own, in the same place as the one action. */
  lead?: ReactNode
}

/** An empty screen is an invitation to act. */
export function EmptyState({ icon, title, message, action, lead }: EmptyStateProps) {
  return (
    <section className="fx-empty" data-action={action || lead ? 'true' : undefined}>
      {lead}
      {/* The button is first, where the buttons are on every other screen. */}
      {action ? (
        <Button
          variant="primary"
          icon={action.icon}
          aria-label={action.ariaLabel}
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      ) : null}
      <Icon name={icon} size="lg" />
      <div className="fx-empty__text">
        <Text as="h2" variant="title3">
          {title}
        </Text>
        {message ? <Text tone="graphite">{message}</Text> : null}
      </div>
    </section>
  )
}
