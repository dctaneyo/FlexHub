import type { ImportResult } from '@flexhub/shared'

export type ReadResult =
  | { kind: 'read'; result: ImportResult }
  | { kind: 'not-configured' }
  | { kind: 'rate-limited'; retryAfterSeconds: number }
  | { kind: 'signed-out' }
  | { kind: 'unreachable' }
  | { kind: 'failed' }

/** Whether this server can read photos (an OpenAI key is set). Null when it cannot be reached. */
export async function importAvailable(send: typeof fetch = fetch): Promise<boolean | null> {
  try {
    const response = await send('/api/import/status', { credentials: 'same-origin' })
    if (!response.ok) return response.status === 401 ? null : false
    return ((await response.json()) as { available?: boolean }).available === true
  } catch {
    return null
  }
}

/** Sends the photos to be read. Never throws: every outcome is a value the screen can show. */
export async function readGrid(
  photos: readonly Blob[],
  send: typeof fetch = fetch,
): Promise<ReadResult> {
  const form = new FormData()
  for (const [i, photo] of photos.entries()) form.append('photos', photo, `photo-${i + 1}.jpg`)
  let response: Response
  try {
    response = await send('/api/import/grid', {
      method: 'POST',
      body: form,
      credentials: 'same-origin',
    })
  } catch {
    return { kind: 'unreachable' }
  }
  if (response.ok) return { kind: 'read', result: (await response.json()) as ImportResult }
  if (response.status === 401) return { kind: 'signed-out' }
  if (response.status === 503) return { kind: 'not-configured' }
  if (response.status === 429) {
    const body = (await response.json().catch(() => ({}))) as { retryAfterSeconds?: number }
    return { kind: 'rate-limited', retryAfterSeconds: body.retryAfterSeconds ?? 60 }
  }
  return { kind: 'failed' }
}
