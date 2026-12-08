/**
 * Compares models on reading the Daily Grid photos. Not part of the app: run it by hand.
 *
 *   node scripts/bakeoff.ts [--models openai,qwen] [--runs 1]
 *
 * The photos and the answer key live in samples/ (kept out of git). Keys come from the environment
 * (OPENAI_API_KEY) or from samples/qwen.env (QWEN_API_KEY, QWEN_MODEL, QWEN_BASE_URL). Keys are
 * never printed. The photos are shrunk the way the app shrinks them before they are sent.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EXTRACT_PROMPT, extractGrid, gridSchema, jsonSchema } from '../src/import/openai.ts'

type Row = {
  name: string
  employeeId: string
  badges: string[]
  start: string
  end: string
  hours: number | null
}
const samples = new URL('../../../samples/', import.meta.url).pathname
const args = process.argv.slice(2)
const flag = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? (args[i + 1] ?? fallback) : fallback
}
const wanted = flag('models', 'openai,qwen').split(',')
const runs = Number(flag('runs', '1'))
// samples/qwen.env: KEY=value lines.
const envFile = join(samples, 'qwen.env')
if (existsSync(envFile))
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line)
    if (m?.[1] && m[2] !== undefined) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, '')
  }
// The photos, shrunk like the app does: longest side 2400, JPEG at 85.
const work = mkdtempSync(join(tmpdir(), 'bakeoff-'))
const shrunk = readdirSync(samples)
  .filter((f) => /\.jpe?g$/i.test(f))
  .sort()
  .map((f) => {
    const out = join(work, f)
    execFileSync(
      'sips',
      [
        '-Z',
        '2400',
        '-s',
        'format',
        'jpeg',
        '-s',
        'formatOptions',
        '85',
        join(samples, f),
        '--out',
        out,
      ],
      { stdio: 'ignore' },
    )
    return { number: Number(/(\d+)/.exec(f)?.[1] ?? 0), bytes: new Uint8Array(readFileSync(out)) }
  })
// Photos taken one after another belong to one day, as in the app, where a day is read at a time.
const days: Uint8Array[][] = []
let previous = -10
for (const photo of shrunk) {
  if (photo.number - previous > 1) days.push([])
  days[days.length - 1]?.push(photo.bytes)
  previous = photo.number
}
const truth = new Map<string, Row>(
  readFileSync(
    join(samples, readdirSync(samples).find((f) => f.startsWith('truth-')) ?? ''),
    'utf8',
  )
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [id = '', name = '', badges = '', start = '', end = '', hours = ''] = line.split('|')
      return [
        id,
        {
          name,
          employeeId: id,
          badges: badges ? badges.split(',') : [],
          start,
          end,
          hours: hours ? Number(hours) : null,
        },
      ]
    }),
)
interface Outcome {
  rows: Row[]
  inputTokens: number
  outputTokens: number
  ms: number
}
async function readWithOpenAI(images: Uint8Array[]): Promise<Outcome> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey)
    throw new Error('OPENAI_API_KEY is not set (try: railway run node scripts/bakeoff.ts)')
  const r = await extractGrid({ apiKey, model: process.env.OPENAI_MODEL ?? 'gpt-6.2-sol', images })
  return {
    rows: r.grid.rows,
    inputTokens: r.usage.inputTokens,
    outputTokens: r.usage.outputTokens,
    ms: r.ms,
  }
}
/** Any OpenAI-compatible chat endpoint that takes images, which is how Qwen is offered. */
async function readWithQwen(images: Uint8Array[]): Promise<Outcome> {
  const { QWEN_API_KEY: key, QWEN_MODEL: model } = process.env
  const base = process.env.QWEN_BASE_URL ?? 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1'
  if (!key || !model) throw new Error('Set QWEN_API_KEY and QWEN_MODEL in samples/qwen.env')
  const started = Date.now()
  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `${EXTRACT_PROMPT}\n\nReturn only JSON that matches this JSON Schema, with no other text:\n${JSON.stringify(jsonSchema)}`,
            },
            ...images.map((image) => ({
              type: 'image_url',
              image_url: { url: `data:image/jpeg;base64,${Buffer.from(image).toString('base64')}` },
            })),
          ],
        },
      ],
    }),
  })
  if (!response.ok) {
    let detail = ''
    try {
      detail = ((await response.json()) as { error?: { message?: string } }).error?.message ?? ''
    } catch {}
    throw new Error(`Qwen answered ${response.status}${detail ? `: ${detail}` : ''}`)
  }
  const body = (await response.json()) as {
    choices?: { message?: { content?: string } }[]
    usage?: { prompt_tokens?: number; completion_tokens?: number }
  }
  const text = (body.choices?.[0]?.message?.content ?? '')
    .replace(/^```(?:json)?\s*|\s*```$/g, '')
    .trim()
  if (!text) throw new Error('Qwen returned no text.')
  const grid = gridSchema.parse(JSON.parse(text))
  return {
    rows: grid.rows,
    inputTokens: body.usage?.prompt_tokens ?? 0,
    outputTokens: body.usage?.completion_tokens ?? 0,
    ms: Date.now() - started,
  }
}
// The app tidies spacing in names (extra spaces, a space before a comma), so that is not an error.
const tidy = (text: string) => text.trim().replace(/\s+/g, ' ').replace(/\s+,/g, ',')
const same = (a: Row, b: Row, field: keyof Row) =>
  field === 'badges'
    ? [...a.badges].sort().join(',') === [...b.badges].sort().join(',')
    : field === 'hours'
      ? a.hours === null
        ? b.hours === null
        : b.hours !== null && Math.abs(a.hours - b.hours) < 0.005
      : field === 'name'
        ? tidy(a.name) === tidy(b.name)
        : String(a[field]).trim() === String(b[field]).trim()
const FIELDS: (keyof Row)[] = ['name', 'badges', 'start', 'end', 'hours']
function score(rows: Row[]) {
  // A person can be on the grid twice (two shifts, or overlapping photos), so each key row is
  // matched to whichever returned row with that ID fits it best.
  const got = new Map<string, Row[]>()
  for (const r of rows) got.set(r.employeeId, [...(got.get(r.employeeId) ?? []), r])
  const wrong: string[] = []
  const perField = Object.fromEntries(FIELDS.map((f) => [f, 0])) as Record<string, number>
  let perfect = 0
  let found = 0
  for (const [id, t] of truth) {
    const candidates = got.get(id) ?? []
    if (candidates.length === 0) {
      wrong.push(`${id} ${t.name}: MISSING`)
      continue
    }
    found++
    const misses = (c: Row) => FIELDS.filter((f) => !same(c, t, f))
    const r = candidates.reduce((best, c) => (misses(c).length < misses(best).length ? c : best))
    const bad = misses(r)
    for (const f of FIELDS) if (!bad.includes(f)) perField[f] = (perField[f] ?? 0) + 1
    if (bad.length === 0) perfect++
    for (const f of bad)
      wrong.push(
        `${id} ${t.name}: ${f} read "${f === 'badges' ? r.badges.join(',') : r[f]}" expected "${f === 'badges' ? t.badges.join(',') : t[f]}"`,
      )
  }
  const extra = [...got.keys()].filter((id) => !truth.has(id))
  return { total: truth.size, found, perfect, perField, extra, wrong, returned: rows.length }
}
const readers: Record<string, (images: Uint8Array[]) => Promise<Outcome>> = {
  openai: readWithOpenAI,
  qwen: readWithQwen,
}
const results: Record<string, unknown>[] = []
for (const name of wanted) {
  const read = readers[name]
  if (!read) {
    console.log(`Unknown model "${name}"`)
    continue
  }
  for (let run = 1; run <= runs; run++) {
    try {
      // One request per day's photos, as the app does. The key is for one of the days: the one it fits best.
      const outcomes: Outcome[] = []
      for (const photos of days) outcomes.push(await read(photos))
      const scored = outcomes.map((o) => score(o.rows))
      const best = scored.reduce((a, b) => (b.found > a.found ? b : a))
      const s = best
      const ms = outcomes.reduce((n, x) => n + x.ms, 0)
      const inTok = outcomes.reduce((n, x) => n + x.inputTokens, 0)
      const outTok = outcomes.reduce((n, x) => n + x.outputTokens, 0)
      const pct = (n: number) => `${((n / s.total) * 100).toFixed(1)}%`
      console.log(`\n== ${name} run ${run} ==`)
      console.log(
        `days read ${days.length}; rows returned per day ${outcomes.map((x) => x.rows.length).join(', ')}`,
      )
      console.log(
        `the key's day: returned ${s.returned}, in the key ${s.total}, found ${s.found}, extra ${s.extra.length}`,
      )
      console.log(`rows fully right ${s.perfect} (${pct(s.perfect)})`)
      console.log(`by field: ${FIELDS.map((f) => `${f} ${pct(s.perField[f] ?? 0)}`).join(', ')}`)
      console.log(
        `time ${(ms / 1000).toFixed(1)}s for ${days.length} days, tokens in ${inTok} out ${outTok}`,
      )
      for (const w of s.wrong.slice(0, 30)) console.log(`  ${w}`)
      if (s.wrong.length > 30) console.log(`  ...and ${s.wrong.length - 30} more`)
      results.push({
        name,
        run,
        ...s,
        ms,
        inputTokens: inTok,
        outputTokens: outTok,
        rowsByDay: outcomes.map((x) => x.rows),
        keyDay: scored.indexOf(best),
        o: undefined,
      })
    } catch (error) {
      console.log(
        `\n== ${name} run ${run} == FAILED: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }
}
writeFileSync(join(samples, `bakeoff-${Date.now()}.json`), JSON.stringify(results, null, 2))
