#!/usr/bin/env node
// Dev tool: screenshots a URL in headless Chrome at a chosen size and color scheme.
// Usage: node tools/shot.mjs <url> <out.png> [--width=390] [--height=844] [--scheme=light|dark] [--full] [--clip=y,height]
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const [url, out, ...flags] = process.argv.slice(2)
if (!url || !out) {
  console.error(
    'usage: shot.mjs <url> <out.png> [--width=390] [--height=844] [--scheme=light|dark] [--full]',
  )
  process.exit(2)
}
const flag = (name, fallback) =>
  flags.find((f) => f.startsWith(`--${name}=`))?.split('=')[1] ?? fallback
const width = Number(flag('width', 390))
const height = Number(flag('height', 844))
const scheme = flag('scheme', 'light')
const full = flags.includes('--full')
const wait = Number(flag('wait', 1500))

const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const port = 9400 + Math.floor(Math.random() * 400)
const profile = mkdtempSync(join(tmpdir(), 'flexhub-shot-'))
const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
)

const cleanup = async () => {
  const exited = new Promise((resolve) => proc.once('exit', resolve))
  proc.kill()
  await Promise.race([exited, new Promise((r) => setTimeout(r, 3000))])
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

try {
  let targets
  for (let i = 0; i < 40; i++) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      if (targets.some((t) => t.type === 'page')) break
    } catch {}
    await new Promise((r) => setTimeout(r, 250))
  }
  const page = targets?.find((t) => t.type === 'page')
  if (!page) throw new Error('Chrome did not start')

  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve) => {
    ws.onopen = resolve
  })
  let id = 0
  const pending = new Map()
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message)
      pending.delete(message.id)
    }
  }
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const n = ++id
      pending.set(n, resolve)
      ws.send(JSON.stringify({ id: n, method, params }))
    })

  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: width < 700,
  })
  await send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: scheme }],
  })
  await send('Page.navigate', { url })
  await new Promise((r) => setTimeout(r, wait))

  if (full) {
    const metrics = await send('Page.getLayoutMetrics')
    const contentHeight = Math.ceil(metrics.result.cssContentSize.height)
    await send('Emulation.setDeviceMetricsOverride', {
      width,
      height: contentHeight,
      deviceScaleFactor: 2,
      mobile: width < 700,
    })
    await new Promise((r) => setTimeout(r, 300))
  }
  const clip = flag('clip', '')
  const [clipY, clipH] = clip ? clip.split(',').map(Number) : []
  const shot = await send('Page.captureScreenshot', {
    format: 'png',
    ...(clip ? { clip: { x: 0, y: clipY, width, height: clipH, scale: 1 } } : {}),
  })
  writeFileSync(out, Buffer.from(shot.result.data, 'base64'))
  console.log(`saved ${out} (${width}x${full ? 'full' : height}, ${scheme})`)
  ws.close()
} finally {
  await cleanup()
}
