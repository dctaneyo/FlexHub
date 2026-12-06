import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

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
})
