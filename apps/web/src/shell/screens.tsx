import { EmptyState } from './EmptyState'
import { useRouter } from './router'

// Placeholders: each later task replaces one of these with the real screen.

export function NotFoundScreen() {
  const { navigate } = useRouter()
  return (
    <EmptyState
      icon="search"
      title="Page not found"
      message="Page not found."
      action={{ label: 'Go to Schedule', onClick: () => navigate('/schedule') }}
    />
  )
}
