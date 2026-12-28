import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

const serverTarget = 'http://localhost:3000'
// One number per build. The page carries it and the server reports it, so a page can tell it is old.
const buildId = String(Date.now())
const dist = fileURLToPath(new URL('./dist', import.meta.url))

export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify(buildId) },
  plugins: [
    // The page's one font, asked for with the page instead of after the stylesheet is read, so the
    // first screen shows its type sooner on a new device.
    {
      name: 'preload-font',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler(_html, ctx) {
          const font = Object.keys(ctx.bundle ?? {}).find((f) =>
            /archivo-latin-wdth-normal.*\.woff2$/.test(f),
          )
          return font
            ? [
                {
                  tag: 'link',
                  attrs: {
                    rel: 'preload',
                    as: 'font',
                    type: 'font/woff2',
                    crossorigin: '',
                    href: `/${font}`,
                  },
                  injectTo: 'head',
                },
              ]
            : []
        },
      },
    },
    react(),
    {
      name: 'flexhub-version',
      apply: 'build',
      writeBundle() {
        mkdirSync(dist, { recursive: true })
        writeFileSync(`${dist}/version.json`, JSON.stringify({ id: buildId }))
      },
    },
    VitePWA({
      // Ask before swapping in a new version, so nobody is surprised mid-shift.
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'FlexHub',
        short_name: 'FlexHub',
        description:
          'Break and meal schedule, batch timers and notes for fulfillment team leaders.',
        lang: 'en',
        start_url: '/floor',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        categories: ['productivity', 'business'],
        // A manifest holds one color. The app paints its own theme once it opens.
        background_color: '#f3f2f5',
        theme_color: '#f3f2f5',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // The whole app, its fonts and the PDF template, so every screen works with no signal.
        globPatterns: ['**/*.{js,css,html,svg,woff2,png,pdf,webmanifest}'],
        // Any page address opens the app, except the server's own endpoints.
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/ws/, /^\/health/, /^\/api\//],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  server: {
    host: true,
    proxy: {
      '/health': serverTarget,
      '/api': serverTarget,
      '/ws': { target: serverTarget, ws: true },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
  test: {
    // Playwright specs live in e2e/ and run with `pnpm test:e2e`.
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
  },
})
