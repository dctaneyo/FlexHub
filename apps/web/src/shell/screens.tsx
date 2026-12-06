import { EmptyState } from './EmptyState'
import { useRouter } from './router'

// Placeholders: each later task replaces one of these with the real screen.

export function BatchesScreen() {
  return (
    <EmptyState
      icon="batches"
      title="No timers yet"
      message="Once today's team is added, tap a name to start timing their batch."
    />
  )
}

export function NotesScreen() {
  return (
    <EmptyState
      icon="notes"
      title="No notes today"
      message="Write what you see: recognition, coaching and training. Pin what should stay in view tomorrow."
    />
  )
}

export function NotFoundScreen() {
  const { navigate } = useRouter()
  return (
    <EmptyState
      icon="search"
      title="Page not found"
      message="That address doesn't match a screen in FlexHub."
      action={{ label: 'Go to Schedule', onClick: () => navigate('/schedule') }}
    />
  )
}
