import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const serverTarget = 'http://localhost:3000'

export default defineConfig({
  plugins: [react()],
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
