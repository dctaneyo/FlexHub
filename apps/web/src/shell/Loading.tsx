import { Text } from '../design/Text'
import './shell.css'
/**
 * Shown in place of a screen while this device gets its first copy of the data, so a day that is
 * still on its way does not look empty. Says how far along it is, so a long wait is not a freeze.
 */
export function Loading(props: { received: number; what?: string }) {
  return (
    <section className="fx-loading" role="status" aria-live="polite">
      <span className="fx-loading__bar" aria-hidden="true">
        <span />
      </span>
      <Text variant="lead">Getting {props.what ?? 'the team'} from the server</Text>
      <Text tone="graphite" variant="label" data>
        {props.received > 0
          ? `${props.received.toLocaleString()} records so far. This is only slow the first time on a device.`
          : 'This is only slow the first time on a device.'}
      </Text>
    </section>
  )
}
