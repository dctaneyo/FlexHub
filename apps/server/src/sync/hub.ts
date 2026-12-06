import type { ServerMessage } from '@flexhub/shared'

/** The open sockets of each signed-in account, so a change on one device reaches the others. */
export class Hub {
  private readonly sockets = new Map<string, Set<(message: ServerMessage) => void>>()

  join(userId: string, send: (message: ServerMessage) => void): () => void {
    const set = this.sockets.get(userId) ?? new Set()
    set.add(send)
    this.sockets.set(userId, set)
    return () => {
      set.delete(send)
      if (set.size === 0) this.sockets.delete(userId)
    }
  }

  broadcast(userId: string, message: ServerMessage): void {
    for (const send of this.sockets.get(userId) ?? []) send(message)
  }

  count(userId: string): number {
    return this.sockets.get(userId)?.size ?? 0
  }
}
