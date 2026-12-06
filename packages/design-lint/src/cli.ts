import { resolve } from 'node:path'
import { lintPaths } from './lint.ts'

const root = resolve(import.meta.dirname, '../../..')
const violations = await lintPaths(root)

if (violations.length === 0) {
  console.log('design-lint: no violations')
} else {
  for (const v of violations) console.error(`${v.file}:${v.line}  ${v.rule}  ${v.message}`)
  console.error(`\ndesign-lint: ${violations.length} violation(s)`)
  process.exit(1)
}
