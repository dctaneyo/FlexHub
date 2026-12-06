import { describe, expect, it } from 'vitest'
import { cookieFrom, PIN, postJson, SETUP_CODE, testApp } from '../test-helpers'

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
const modelAnswer = {
  gridDate: '2026-11-30',
  headerCounts: [{ group: 'Fulfillment', count: 1 }],
  rows: [
    {
      group: 'FULFILLMENT',
      name: 'Jos, Niah Cel',
      employeeId: '1258',
      badges: [],
      start: '1a',
      end: '830a',
      hours: 7,
    },
  ],
}
const fakeOpenAi = (seen: { body?: string; auth?: string }) =>
  (async (_url: unknown, init?: RequestInit) => {
    seen.body = String(init?.body)
    seen.auth = ((init?.headers ?? {}) as Record<string, string>).authorization
    return Response.json({
      output: [
        { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(modelAnswer) }] },
      ],
      usage: { input_tokens: 10, output_tokens: 5 },
    })
  }) as unknown as typeof fetch

async function signedIn(overrides: Parameters<typeof testApp>[0] = {}) {
  const t = await testApp(overrides)
  const setup = await postJson(t.app, '/api/auth/setup', { pin: PIN, setupCode: SETUP_CODE })
  return { ...t, cookie: cookieFrom(setup) as string }
}
const upload = (
  app: { request: (p: string, i?: RequestInit) => Response | Promise<Response> },
  cookie: string | null,
  files: Array<Uint8Array | string>,
  headers: Record<string, string> = {},
) => {
  const form = new FormData()
  for (const f of files)
    form.append('photos', new File([f as never], 'photo.jpg', { type: 'image/jpeg' }))
  return app.request('/api/import/grid', {
    method: 'POST',
    body: form,
    headers: { ...(cookie ? { cookie } : {}), 'x-real-ip': '203.0.113.9', ...headers },
  })
}

describe('POST /api/import/grid', () => {
  it('needs a signed-in device', async () => {
    const t = await signedIn()
    expect((await upload(t.app, null, [JPEG])).status).toBe(401)
    expect((await t.app.request('/api/import/status')).status).toBe(401)
  })

  it('says it is off when no key is set', async () => {
    const t = await signedIn()
    const status = await t.app.request('/api/import/status', { headers: { cookie: t.cookie } })
    expect(await status.json()).toEqual({ available: false })
    expect((await upload(t.app, t.cookie, [JPEG])).status).toBe(503)
  })

  it('reads photos through the model and returns checked rows', async () => {
    const seen: { body?: string; auth?: string } = {}
    const t = await signedIn({
      gridReader: { apiKey: 'sk-test', model: 'test-model', fetchImpl: fakeOpenAi(seen) },
    })
    const res = await upload(t.app, t.cookie, [JPEG, JPEG])
    expect(res.status).toBe(200)
    const body = (await res.json()) as { rows: Array<Record<string, unknown>>; notes: string[] }
    expect(body.rows[0]).toMatchObject({
      gridName: 'Jos, Niah Cel',
      employeeId: '1258',
      startMin: 60,
      endMin: 510,
      warnings: [],
    })
    expect(body.notes).toEqual([])
    expect(seen.auth).toBe('Bearer sk-test')
    const sent = JSON.parse(seen.body as string)
    expect(sent.model).toBe('test-model')
    expect(sent.store).toBe(false)
    expect(
      sent.input[0].content.filter((p: { type: string }) => p.type === 'input_image'),
    ).toHaveLength(2)
    // The key and photos never come back to the browser.
    expect(JSON.stringify(body)).not.toContain('sk-test')
  })

  it('rejects anything that is not a JPEG, and too many photos', async () => {
    const t = await signedIn({ gridReader: { apiKey: 'k', model: 'm', fetchImpl: fakeOpenAi({}) } })
    expect((await upload(t.app, t.cookie, ['not an image'])).status).toBe(400)
    expect((await upload(t.app, t.cookie, [])).status).toBe(400)
    expect((await upload(t.app, t.cookie, Array(7).fill(JPEG))).status).toBe(400)
  })

  it('refuses a request from another website', async () => {
    const t = await signedIn({ gridReader: { apiKey: 'k', model: 'm', fetchImpl: fakeOpenAi({}) } })
    const res = await upload(t.app, t.cookie, [JPEG], {
      origin: 'https://evil.example',
      host: 'app.example',
    })
    expect(res.status).toBe(403)
  })

  it('reports a failing reader as 502 without leaking details', async () => {
    const failing = (async () =>
      Response.json(
        { error: { message: 'secret detail' } },
        { status: 500 },
      )) as unknown as typeof fetch
    const t = await signedIn({ gridReader: { apiKey: 'k', model: 'm', fetchImpl: failing } })
    const res = await upload(t.app, t.cookie, [JPEG])
    expect(res.status).toBe(502)
    expect(JSON.stringify(await res.json())).not.toContain('secret')
  })

  it('limits how often one account can import', async () => {
    const t = await signedIn({ gridReader: { apiKey: 'k', model: 'm', fetchImpl: fakeOpenAi({}) } })
    for (let i = 0; i < 12; i++) expect((await upload(t.app, t.cookie, [JPEG])).status).toBe(200)
    const limited = await upload(t.app, t.cookie, [JPEG])
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBeTruthy()
  })
})
