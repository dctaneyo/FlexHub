import { readdir, readFile, stat } from 'node:fs/promises'
import { join, relative } from 'node:path'

/**
 * Enforces the FlexHub "Never list" so the design rules are checked by code, not memory.
 * Rules are intentionally small and literal. Anything they cannot see (nested cards, pill
 * overload in markup) is a code-review item, listed in docs/design.
 */

export interface Violation {
  file: string
  line: number
  rule: string
  message: string
}

type Kind = 'css' | 'ts' | 'html'

interface Context {
  file: string
  base: string
  kind: Kind
  text: string
}

interface Hit {
  index: number
  message: string
}

interface Rule {
  id: string
  kinds: readonly Kind[]
  check: (ctx: Context) => Hit[]
}

const kindOf = (file: string): Kind | null => {
  if (/\.css$/.test(file)) return 'css'
  if (/\.(?:tsx?|jsx?|mjs)$/.test(file)) return 'ts'
  if (/\.html$/.test(file)) return 'html'
  return null
}

const blank = (s: string) => s.replace(/[^\n]/g, ' ')

function stripComments(text: string, kind: Kind): string {
  if (kind === 'css') return text.replace(/\/\*[\s\S]*?\*\//g, blank)
  if (kind === 'html') return text.replace(/<!--[\s\S]*?-->/g, blank)
  return text
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(
      /(^|[\s;,{}()])(\/\/[^\n]*)/gm,
      (_m, lead: string, comment: string) => lead + blank(comment),
    )
}

/** Every match of `pattern` becomes a hit with `message`. */
function matches(pattern: RegExp, message: string, text: string): Hit[] {
  const hits: Hit[] = []
  const re = new RegExp(
    pattern.source,
    pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`,
  )
  for (const m of text.matchAll(re)) hits.push({ index: m.index ?? 0, message })
  return hits
}

interface Declaration {
  prop: string
  value: string
  index: number
}

function declarations(text: string): Declaration[] {
  const out: Declaration[] = []
  for (const m of text.matchAll(/(?<![\w-])(-{0,2}[a-zA-Z][\w-]*)\s*:\s*([^;{}]*)/g)) {
    out.push({ prop: m[1]?.toLowerCase() ?? '', value: (m[2] ?? '').trim(), index: m.index ?? 0 })
  }
  return out
}

const NAMED_COLORS = new Set(
  'black white red green blue yellow orange purple pink gray grey cyan magenta teal navy maroon olive lime aqua silver fuchsia brown gold indigo violet beige ivory tan coral salmon crimson khaki'.split(
    ' ',
  ),
)

const COLOR_PROPS = /(?:^|-)(?:color|fill|stroke)$|^(?:background|border|outline|border-[a-z-]+)$/

/** The space-separated pieces of a value, keeping each calc(), var() or env() whole. */
function parts(value: string): string[] {
  const out: string[] = []
  let depth = 0
  let piece = ''
  for (const ch of value) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (/\s/.test(ch) && depth === 0) {
      if (piece) out.push(piece)
      piece = ''
    } else piece += ch
  }
  if (piece) out.push(piece)
  return out
}

const SPACING_PROP =
  /^(?:padding|margin|gap|row-gap|column-gap)(?:-(?:top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?$/
/**
 * Lengths in a spacing property that are geometry, not spacing, each with its reason. Keyed by
 * file, property and the exact value, so a new one cannot slip in beside it.
 */
const SPACING_ALLOWED = new Set<string>([
  // The sash lies across a tile at 40 degrees; its inset, and the room a name leaves for it, are
  // that angle's geometry rather than spacing.
  'batches.css|padding|0.125rem 1.75rem',
  'batches.css|padding-right|2.5rem',
  // Half of a thing's own size, to centre it on a line or an edge.
  'overlay.css|margin|0 0 0 -2.25rem',
  'switch.css|margin-top|-0.9375rem',
  'switch.css|margin-top|-0.75rem',
  'auth.css|margin-left|-1px',
  'timeline.css|margin-left|-1px',
  // Half the scroller's width at each end, so every time can reach the middle.
  'scrubber.css|padding|var(--space-4) 50%',
  // A hair inside a bordered pill, so the words do not touch the outline.
  'schedule.css|padding|1px var(--space-2)',
])

const pxOf = (value: string, unit: string) =>
  value && (unit === 'px' ? Number(value) : Number(value) * 16)

const rules: Rule[] = [
  // Glass, gradients, blur and shadows are part of the frosted look, but only as tokens: they are
  // written once in tokens.css and every other file uses them by name, so no screen invents its own.
  {
    id: 'glass-from-tokens',
    kinds: ['css'],
    check: ({ text, base }) => {
      if (base === 'tokens.css') return []
      return declarations(text)
        .filter(
          (d) =>
            (d.prop === 'backdrop-filter' || d.prop === '-webkit-backdrop-filter') &&
            !/^(?:none|var\(--[\w-]+\))$/.test(d.value),
        )
        .map((d) => ({
          index: d.index,
          message: 'Glass comes from a token: backdrop-filter: var(--glass-blur).',
        }))
    },
  },
  {
    id: 'glass-from-tokens',
    kinds: ['ts', 'html'],
    check: ({ text }) =>
      matches(/backdrop-filter/, 'Glass is set in CSS from a token, not inline.', text),
  },
  {
    id: 'no-gradient',
    kinds: ['css', 'ts', 'html'],
    check: ({ text, base }) => {
      if (base === 'tokens.css') return []
      return matches(
        // Hard-edged stripes (repeating-linear-gradient) are a pattern, used for "away" tiles.
        /(?<!repeating-)linear-gradient\(|(?:repeating-)?(?:radial|conic)-gradient\(/,
        'Gradients come from a token in tokens.css. Hard-edged stripes use repeating-linear-gradient.',
        text,
      )
    },
  },
  {
    id: 'no-blur',
    kinds: ['css'],
    check: ({ text, base }) =>
      base === 'tokens.css'
        ? []
        : matches(/\bblur\(/, 'Blur comes from a token: var(--glass-blur).', text),
  },
  {
    id: 'no-hover',
    kinds: ['css'],
    check: ({ text }) =>
      matches(
        /:hover\b/,
        'No hover states: the app is touch-first. Use :active and :focus-visible.',
        text,
      ),
  },
  {
    id: 'no-hover',
    kinds: ['ts'],
    check: ({ text }) =>
      matches(
        /\bon(?:Mouse|Pointer)(?:Enter|Over|Leave|Out)\b/,
        'No hover handlers: the app is touch-first.',
        text,
      ),
  },
  {
    id: 'no-shadow',
    kinds: ['css'],
    check: ({ text, base }) => {
      if (base === 'tokens.css') return []
      const hits = declarations(text)
        .filter(
          (d) =>
            (d.prop === 'box-shadow' || d.prop === 'text-shadow') &&
            !/^(?:none|inherit|initial|unset|revert|var\(--[\w-]+\))$/.test(d.value),
        )
        .map((d) => ({
          index: d.index,
          message: 'Shadows come from a token: box-shadow: var(--glass-shadow).',
        }))
      return hits.concat(matches(/drop-shadow\(/, 'No drop shadows.', text))
    },
  },
  {
    id: 'no-side-stripe',
    kinds: ['css'],
    check: ({ text }) =>
      declarations(text)
        .filter((d) => {
          if (!/^border-(?:left|right|inline-start|inline-end)(?:-width)?$/.test(d.prop))
            return false
          if (/\b(?:thick|medium)\b/.test(d.value)) return true
          return [...d.value.matchAll(/(-?\d*\.?\d+)(px|rem|em)\b/g)].some(
            (m) => Number(pxOf(m[1] ?? '', m[2] ?? 'px')) > 1,
          )
        })
        .map((d) => ({
          index: d.index,
          message: 'Side-stripe accents are not allowed. Side borders may only be 1px hairlines.',
        })),
  },
  {
    id: 'no-raw-color',
    kinds: ['css'],
    check: ({ text, base }) => {
      if (base === 'tokens.css') return []
      const message =
        'Colors must come from design tokens (var(--...)). Raw color values live only in tokens.css.'
      const hits: Hit[] = []
      for (const d of declarations(text)) {
        if (
          /#[0-9a-fA-F]{3,8}\b/.test(d.value) ||
          /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|light-dark|color)\(/i.test(d.value)
        ) {
          hits.push({ index: d.index, message })
        } else if (
          COLOR_PROPS.test(d.prop) &&
          d.value
            .toLowerCase()
            .split(/[\s,]+/)
            .some((word) => NAMED_COLORS.has(word))
        ) {
          hits.push({ index: d.index, message })
        }
      }
      return hits
    },
  },
  {
    id: 'font-size-token',
    kinds: ['css'],
    check: ({ text, base }) => {
      if (base === 'tokens.css') return []
      return declarations(text)
        .filter((d) => {
          if (d.prop === 'font-size')
            return !/^(?:var\(--text-[\w-]+\)|inherit|initial|unset)$/.test(d.value)
          if (d.prop === 'font') return !/^(?:inherit|initial|unset)$/.test(d.value)
          return false
        })
        .map((d) => ({
          index: d.index,
          message: 'Font sizes must use the type scale: var(--text-...).',
        }))
    },
  },
  {
    id: 'font-family-token',
    kinds: ['css'],
    check: ({ text, base }) => {
      if (base === 'tokens.css') return []
      return declarations(text)
        .filter(
          (d) =>
            d.prop === 'font-family' &&
            !/^(?:var\(--font-[\w-]+\)|inherit|initial|unset)/.test(d.value),
        )
        .map((d) => ({
          index: d.index,
          message: 'Font families must use a font token: var(--font-...).',
        }))
    },
  },
  {
    id: 'font-stack-not-default',
    kinds: ['css'],
    check: ({ text, base }) => {
      if (base !== 'tokens.css') return []
      const defaults =
        /system-ui|-apple-system|blinkmacsystemfont|segoe ui|roboto|arial|helvetica|\binter\b|ui-sans-serif|ui-monospace|ui-serif|sf mono|menlo|courier|times/
      return declarations(text)
        .filter((d) => d.prop.startsWith('--font-') && defaults.test(d.value.toLowerCase()))
        .map((d) => ({
          index: d.index,
          message: 'Font stacks must not use default or system fonts.',
        }))
    },
  },
  {
    id: 'radius-token',
    kinds: ['css'],
    check: ({ text, base }) => {
      if (base === 'tokens.css') return []
      return declarations(text)
        .filter((d) => /^border(?:-[a-z]+){0,2}-radius$/.test(d.prop))
        .filter((d) =>
          d.value
            .split(/[\s/]+/)
            .filter(Boolean)
            .some((part) => !/^(?:0|var\(--radius-[\w-]+\)|inherit|initial|unset)$/.test(part)),
        )
        .map((d) => ({ index: d.index, message: 'Radii must use tokens: var(--radius-...) or 0.' }))
    },
  },
  {
    id: 'radius-round-scope',
    kinds: ['css'],
    check: ({ text, base }) => {
      if (base === 'tokens.css' || /switch|radio|pill|liquid/i.test(base)) return []
      return matches(
        /var\(--radius-round\)/,
        'The fully round radius is reserved for the Switch, Radio, Pill and liquid.css.',
        text,
      )
    },
  },
  // Spacing is a scale, not a feeling: every inset, gap and margin comes from the tokens, so two
  // things that should line up do. Lengths that are geometry rather than spacing (half of a size,
  // to centre it; the lean of a sash; the seam inside a glass group) are listed by name below.
  {
    id: 'spacing-tokens',
    kinds: ['css'],
    check: ({ text, base }) => {
      if (base === 'tokens.css') return []
      const ok = (part: string): boolean => {
        if (/^(?:0|0px|auto|inherit|initial|unset|revert)$/.test(part)) return true
        // Any token: they are declared once in tokens.css, where the scale itself is reviewed.
        if (/^var\(--[\w-]+(?:,[^()]*(?:\([^()]*\))?[^()]*)?\)$/.test(part)) return true
        if (/^env\(safe-area-inset-(?:top|right|bottom|left)\)$/.test(part)) return true
        // A sum of tokens, safe-area insets and plain multipliers, with no length of its own.
        if (/^calc\(/.test(part)) {
          const inner = part.replace(/var\([^()]*\)/g, '').replace(/env\([^()]*\)/g, '')
          return !/\d\s*(?:px|rem|em|ch|vh|vw|%)/.test(inner)
        }
        return false
      }
      return declarations(text)
        .filter((d) => SPACING_PROP.test(d.prop))
        .filter((d) => !SPACING_ALLOWED.has(`${base}|${d.prop}|${d.value}`))
        .filter((d) => parts(d.value).some((part) => !ok(part)))
        .map((d) => ({
          index: d.index,
          message:
            'Spacing must come from the scale: 0, var(--space-...), a pane or gap token, or a calc of those.',
        }))
    },
  },
  {
    id: 'no-native-primitive',
    kinds: ['ts', 'html'],
    check: ({ text }) => {
      const message =
        'Native browser widgets are not allowed. Use the FlexHub primitives (Picker, Sheet, TimePicker, Checkbox, ...).'
      return matches(
        /<(?:select|dialog|datalist|option|optgroup|details|summary|progress|meter)[\s>/]/,
        message,
        text,
      ).concat(
        matches(
          /<input\b[^>]*\btype\s*=\s*\{?["'`](?:date|time|datetime-local|month|week|color|range|checkbox|radio)["'`]/,
          message,
          text,
        ),
      )
    },
  },
  {
    id: 'no-browser-dialog',
    kinds: ['ts', 'html'],
    check: ({ text }) =>
      matches(
        /(?<![\w$.])(?:window\.|globalThis\.)?(?:alert|confirm|prompt)\s*\(/,
        'Browser dialogs are not allowed. Use ConfirmDialog, Sheet or Toast.',
        text,
      ),
  },
  {
    id: 'no-emoji',
    kinds: ['css', 'ts', 'html'],
    check: ({ text }) =>
      matches(
        /\p{Extended_Pictographic}/u,
        'Emoji are not allowed. Use the FlexHub icon set.',
        text,
      ),
  },
  {
    id: 'no-native-tooltip',
    kinds: ['ts'],
    check: ({ text }) =>
      matches(
        /<[a-z][\w-]*\b[^<>]*?\stitle\s*=/,
        'The title attribute shows a native tooltip, which has no hover on touch. Put the text in the UI or aria-label.',
        text,
      ),
  },
]

const lineOf = (text: string, index: number) => {
  let line = 1
  for (let i = 0; i < index && i < text.length; i++) if (text[i] === '\n') line++
  return line
}

export function lintSource(file: string, source: string): Violation[] {
  const kind = kindOf(file)
  if (!kind) return []
  const text = stripComments(source, kind)
  const ctx: Context = { file, base: file.split('/').pop() ?? file, kind, text }
  const out: Violation[] = []
  for (const rule of rules) {
    if (!rule.kinds.includes(kind)) continue
    for (const hit of rule.check(ctx)) {
      out.push({ file, line: lineOf(text, hit.index), rule: rule.id, message: hit.message })
    }
  }
  return out.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule))
}

const SKIP = /(?:\.test\.[a-z]+$|\.d\.ts$|node_modules|[\\/]dist[\\/])/

async function walk(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true })
  return entries.filter((e) => !SKIP.test(e)).map((e) => join(dir, e))
}

/** Lints the web app: everything under apps/web/src plus apps/web/index.html. */
export async function lintPaths(root: string): Promise<Violation[]> {
  const web = join(root, 'apps/web')
  const files = [join(web, 'index.html'), ...(await walk(join(web, 'src')))]
  const out: Violation[] = []
  for (const file of files) {
    if (!kindOf(file)) continue
    if (!(await stat(file)).isFile()) continue
    const source = await readFile(file, 'utf8')
    for (const v of lintSource(file, source)) out.push({ ...v, file: relative(root, file) })
  }
  return out
}
