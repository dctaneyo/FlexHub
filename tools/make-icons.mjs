#!/usr/bin/env node
// Renders the FlexHub app icons (a column of ruler ticks on spruce) to PNG using Chrome.
// Run once, then commit the output: node tools/make-icons.mjs
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const require = createRequire(new URL('../apps/web/package.json', import.meta.url))
const { chromium } = require('@playwright/test')

const out = new URL('../apps/web/public/icons/', import.meta.url).pathname
mkdirSync(out, { recursive: true })

const SPRUCE = '#0f6a5b'

// A ruler on a 64-unit grid: a spine and nine ticks, long at the ends and middle like a real
// tape. Same marks as favicon.svg.
const ticks = `
  <rect x="14" y="10" width="4" height="46"/>
  <rect x="14" y="10" width="36" height="3"/>
  <rect x="14" y="15.5" width="16" height="3"/>
  <rect x="14" y="21" width="26" height="3"/>
  <rect x="14" y="26.5" width="16" height="3"/>
  <rect x="14" y="32" width="36" height="3"/>
  <rect x="14" y="37.5" width="16" height="3"/>
  <rect x="14" y="43" width="26" height="3"/>
  <rect x="14" y="48.5" width="16" height="3"/>
  <rect x="14" y="54" width="36" height="3"/>`

/** `scale` shrinks the ticks toward the center, leaving room for maskable crops. */
const svg = (size, scale) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="${SPRUCE}"/>
  <g fill="#ffffff" transform="translate(32 32) scale(${scale}) translate(-32 -32)">${ticks}</g>
</svg>`

const icons = [
  { file: 'icon-192.png', size: 192, scale: 1 },
  { file: 'icon-512.png', size: 512, scale: 1 },
  { file: 'apple-touch-icon.png', size: 180, scale: 1 },
  // Maskable icons can be cropped to a circle: keep the marks inside the central 80%.
  { file: 'maskable-512.png', size: 512, scale: 0.7 },
]

const browser = await chromium.launch({ channel: 'chrome' })
for (const { file, size, scale } of icons) {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
    deviceScaleFactor: 1,
  })
  await page.setContent(
    `<style>html,body{margin:0;background:${SPRUCE}}svg{display:block}</style>${svg(size, scale)}`,
  )
  await page.screenshot({ path: join(out, file) })
  await page.close()
  console.log('wrote', file)
}
await browser.close()
