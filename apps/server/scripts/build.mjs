// Bundles the server into one ESM file so production needs no TypeScript runtime.
import { build } from 'esbuild'

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/server.js',
  bundle: true,
  platform: 'node',
  target: 'node26',
  format: 'esm',
  sourcemap: true,
  // Optional native add-ons that pg and ws probe for with try/catch.
  external: ['pg-native', 'bufferutil', 'utf-8-validate'],
  // CommonJS dependencies (pg, ws) call require(); give the ESM bundle one.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: 'info',
})
