import { type ClientMessage, parseClientMessage, type ServerMessage } from '@flexhub/shared'
import type { Db } from '../db/types'
import { applyMutations, changesSince } from './apply'
import type { Hub } from './hub'

/**
 * One device's connection. Messages are handled one after another, so a device's writes are
 * applied in the order it sent them.
 */
export function syncSession(
  deps: { db: Db; hub: Hub; userId: string },
  send: (m: ServerMessage) => void,
) {
  const { db, hub, userId } = deps
  const leave = hub.join(userId, send)
  let queue: Promise<void> = Promise.resolve()

  async function handle(message: ClientMessage) {
    if (message.type === 'ping') return send({ type: 'pong' })
    if (message.mutations.length > 0) {
      const result = await applyMutations(db, userId, message.mutations)
      send({
        type: 'ack',
        applied: result.applied,
        rejected: result.rejected,
        failed: result.failed,
      })
      if (result.changes.length > 0)
        hub.broadcast(userId, {
          type: 'changes',
          changes: result.changes,
          upTo: 0,
          more: false,
          live: true,
        })
    }
    if (message.type === 'sync') {
      const caughtUp = await changesSince(db, userId, message.since)
      send({ type: 'changes', ...caughtUp, live: false })
    }
  }

  return {
    message(raw: string) {
      const message = parseClientMessage(raw)
      if (!message) return
      queue = queue.then(() => handle(message)).catch(() => {})
    },
    close: leave,
  }
}
