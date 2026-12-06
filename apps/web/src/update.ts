/** The build this page came from. */
export const BUILD_ID: string = __BUILD_ID__

/** True when the server's build is a later one than this page's. Builds are numbered by time. */
export function isNewer(server: string | undefined, mine: string = BUILD_ID): boolean {
  return (
    server !== undefined &&
    /^\d+$/.test(server) &&
    /^\d+$/.test(mine) &&
    Number(server) > Number(mine)
  )
}

let handler: (() => void) | null = null

/** Runs `then` whenever the server reports a newer build than this page. */
export function onNewerServer(then: () => void): () => void {
  handler = then
  return () => {
    if (handler === then) handler = null
  }
}

/** Called with the version in the server's greeting, on every connect. */
export function serverVersionSeen(version: string | undefined): void {
  if (isNewer(version)) handler?.()
}
