import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '../design/Button'
import { Text } from '../design/Text'
import { wipeLocalData } from '../sync/runtime'
import { EmptyState } from './EmptyState'

export interface CrashProps {
  children: ReactNode
  /** Names what broke, for the message and the log: "this screen", "FlexHub". */
  what?: string
  /** Somewhere safe to go instead, when only one screen is broken. */
  away?: { label: string; onClick: () => void }
}

interface CrashState {
  error: Error | null
  /** The wipe is asked about once before it happens. */
  asking: boolean
}

/**
 * Catches a crash while a screen is being drawn and offers a way out. Without this the whole app
 * goes blank, and because the data sits on the device a reload draws the same blank page again,
 * with no way back from inside the app.
 *
 * It catches what React catches: an error thrown while drawing. A failed save or a broken promise
 * is handled where it happens, not here.
 */
export class Crash extends Component<CrashProps, CrashState> {
  override state: CrashState = { error: null, asking: false }

  static getDerivedStateFromError(error: Error): Partial<CrashState> {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(
      `FlexHub crashed in ${this.props.what ?? 'a screen'}:`,
      error,
      info.componentStack,
    )
  }

  private readonly again = () => this.setState({ error: null, asking: false })

  private readonly reset = () => {
    void wipeLocalData()
      .catch(() => {})
      .finally(() => location.reload())
  }

  override render() {
    if (!this.state.error) return this.props.children
    const { away, what } = this.props
    return (
      <section aria-live="assertive">
        <EmptyState
          icon="offline"
          title={`Something went wrong in ${what ?? 'this screen'}`}
          message="Your work is safe on this device and on the server. Try again, or start this screen over."
          action={{ label: 'Try again', onClick: this.again }}
          lead={
            <div className="fx-empty__ways">
              {away ? (
                <Button variant="secondary" onClick={away.onClick}>
                  {away.label}
                </Button>
              ) : null}
              {this.state.asking ? (
                <>
                  <Text tone="graphite" variant="label">
                    This clears the copy on this device and fetches it again. Anything not yet sent
                    is lost.
                  </Text>
                  <Button variant="destructive" onClick={this.reset}>
                    Yes, reset this device
                  </Button>
                </>
              ) : (
                <Button
                  variant="quiet"
                  className="fx-text-button"
                  onClick={() => this.setState({ asking: true })}
                >
                  Reset this device…
                </Button>
              )}
            </div>
          }
        />
      </section>
    )
  }
}
