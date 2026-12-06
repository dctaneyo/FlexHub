// Compares vision models on the sample photos. Run with the key in the environment:
//   railway run --service web pnpm --filter @flexhub/server exec tsx ../../tools/bakeoff/run.ts
// Photos and results stay in samples/ (git-ignored): they contain real names.
import { readFileSync, writeFileSync } from 'node:fs'
import { normalizeGrid, type RawGrid } from '../../apps/server/src/import/grid'
import { extractGrid } from '../../apps/server/src/import/openai'

const key = process.env.OPENAI_API_KEY
if (!key) throw new Error('OPENAI_API_KEY is not set')
const models = (process.env.MODELS ?? 'gpt-6-luna,gpt-6.1-terra,gpt-6.2-sol').split(',')
const sets: Record<string, string[]> = {
  '2026-11-30': ['IMG_0879', 'IMG_0880'],
  '2026-12-01': ['IMG_0883', 'IMG_0884'],
}
const dir = new URL('../../samples/', import.meta.url).pathname

const truth = new Map<
  string,
  { name: string; badges: string; start: string; end: string; hours: number }
>()
for (const line of readFileSync(`${dir}truth-2026-11-30.txt`, 'utf8').trim().split('\n')) {
  const [id, name, badges, start, end, hours] = line.split('|') as string[]
  truth.set(id as string, {
    name: name as string,
    badges: badges as string,
    start: start as string,
    end: end as string,
    hours: Number(hours),
  })
}

const report: unknown[] = []
for (const model of models) {
  for (const [date, photos] of Object.entries(sets)) {
    const grids: RawGrid[] = []
    let inTok = 0
    let outTok = 0
    let ms = 0
    let failure = ''
    try {
      const r = await extractGrid({
        apiKey: key,
        model,
        images: photos.map((photo) => readFileSync(`/tmp/s2/${photo}.jpg`)),
      })
      grids.push(r.grid)
      inTok = r.usage.inputTokens
      outTok = r.usage.outputTokens
      ms = r.ms
    } catch (error) {
      failure = (error as Error).message
    }
    const result = normalizeGrid(grids)
    const fulfillment = result.rows.filter((r) => r.group.toLowerCase() === 'fulfillment')
    const summary: Record<string, unknown> = {
      model,
      date,
      failure: failure || undefined,
      seconds: Math.round(ms / 1000),
      inputTokens: inTok,
      outputTokens: outTok,
      fulfillmentRows: fulfillment.length,
      rowsWithWarnings: fulfillment.filter((r) => r.warnings.length).length,
      notes: result.notes,
    }
    if (date === '2026-11-30') {
      const byId = new Map(fulfillment.map((r) => [r.employeeId, r]))
      const wrong: string[] = []
      let exact = 0
      for (const [id, t] of truth) {
        const got = byId.get(id)
        if (!got) {
          wrong.push(`${id} missing`)
          continue
        }
        const fmt = (m: number) => m
        void fmt
        const same =
          got.gridName.replace(/\s+/g, ' ') === t.name.replace(/\s+/g, ' ') &&
          got.badges.join(',') === t.badges &&
          got.warnings.length === 0
        if (same) exact++
        else
          wrong.push(
            `${id} ${JSON.stringify({ name: got.gridName, badges: got.badges, w: got.warnings })} expected ${t.name} ${t.badges}`,
          )
      }
      for (const id of byId.keys()) if (!truth.has(id)) wrong.push(`${id} extra`)
      summary.truthRows = truth.size
      summary.exactRows = exact
      summary.differences = wrong
    }
    report.push({ ...summary, rows: fulfillment })
    console.log(
      JSON.stringify({
        ...summary,
        differences: (summary.differences as string[] | undefined)?.slice(0, 12),
      }),
    )
  }
}
writeFileSync(`${dir}bakeoff-result.json`, JSON.stringify(report, null, 1))
