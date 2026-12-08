import { z } from 'zod'
import type { RawGrid } from './grid'

const rowSchema = z.object({
  group: z.string(),
  name: z.string(),
  employeeId: z.string(),
  badges: z.array(z.string()),
  start: z.string(),
  end: z.string(),
  hours: z.number().nullable(),
})
export const gridSchema = z.object({
  gridDate: z.string().nullable(),
  headerCounts: z.array(z.object({ group: z.string(), count: z.number() })),
  rows: z.array(rowSchema),
})

/** The same shape as `gridSchema`, in the JSON Schema form the API wants for structured output. */
export const jsonSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['gridDate', 'headerCounts', 'rows'],
  properties: {
    gridDate: { type: ['string', 'null'] },
    headerCounts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['group', 'count'],
        properties: { group: { type: 'string' }, count: { type: 'integer' } },
      },
    },
    rows: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['group', 'name', 'employeeId', 'badges', 'start', 'end', 'hours'],
        properties: {
          group: { type: 'string' },
          name: { type: 'string' },
          employeeId: { type: 'string' },
          badges: { type: 'array', items: { type: 'string' } },
          start: { type: 'string' },
          end: { type: 'string' },
          hours: { type: ['number', 'null'] },
        },
      },
    },
  },
} as const

export const EXTRACT_PROMPT = `You are reading photos of a Target "Daily Grid" schedule page taken with a phone. There may be several photos, in order from top to bottom of the same page, and they may overlap. Copy it exactly. Do not fix, guess or infer anything that is not printed.

Return every team member row that shows a shift time. A row looks like:
  Jos, Niah Cel (1258)            1a-830a (7.00)
  Ala, Leilani (7814)    [ODTM]   3a-7a (4.00)
That is: name as printed, a 4-digit ID in parentheses, optional small dark badges just before the time (TL, SE, ODTM, m, T), then start-end, then paid hours in parentheses.

Rules:
- "name" is the text before the parentheses, exactly as printed (keep "Last, First" order and any odd spacing or capitals).
- "employeeId" is the digits inside the parentheses, keeping leading zeros. Ignore a trailing * after it.
- "badges" lists each badge printed beside the time, exactly: TL, SE, ODTM, m, T. Empty list when there are none.
- "start" and "end" are the times exactly as printed, like 6a, 830a, 1015a, 12p, 12a. Do not convert them.
- "hours" is the number in parentheses after the time, like 7.50. Null if cut off or unreadable.
- "group" is the nearest bold heading above the row in the same column (for example FULFILLMENT, RECEIVE - REVERSE, PRESENTATION, PM LEAD). When a photo starts partway down a column, the rows continue the heading from the previous photo's same column. Only use "UNKNOWN" if there is no earlier photo to tell.
- When photos overlap, list each person once.
- Skip rows whose time is cut off or not visible. Skip the page header, bookmarks, and footnotes.
- "headerCounts" lists each dark department header that shows a number in a box, like Fulfillment 52.
- "gridDate" is the date=YYYY-MM-DD in the browser address bar if it is readable, otherwise null.
- Keep rows in the order they appear, top to bottom, left column then right column.`

export interface ExtractOptions {
  apiKey: string
  model: string
  /** JPEG bytes of each photo, in order. Resize large photos first. */
  images: Uint8Array[]
  signal?: AbortSignal
  fetchImpl?: typeof fetch
}
export interface ExtractResult {
  grid: RawGrid
  usage: { inputTokens: number; outputTokens: number }
  ms: number
}

/** Sends a day's photos to the model and returns what it read, unchecked. */
export async function extractGrid(options: ExtractOptions): Promise<ExtractResult> {
  const started = Date.now()
  const call = options.fetchImpl ?? fetch
  const response = await call('https://api.openai.com/v1/responses', {
    method: 'POST',
    signal: options.signal,
    headers: {
      authorization: `Bearer ${options.apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: options.model,
      store: false,
      input: [
        {
          role: 'user',
          content: [
            { type: 'input_text', text: EXTRACT_PROMPT },
            ...options.images.map((image) => ({
              type: 'input_image',
              detail: 'high',
              image_url: `data:image/jpeg;base64,${Buffer.from(image).toString('base64')}`,
            })),
          ],
        },
      ],
      text: {
        format: { type: 'json_schema', name: 'daily_grid', strict: true, schema: jsonSchema },
      },
    }),
  })
  if (!response.ok) {
    // The body can echo request details, so report only the status and the API's own message.
    let detail = ''
    try {
      detail = ((await response.json()) as { error?: { message?: string } }).error?.message ?? ''
    } catch {
      // no JSON body
    }
    throw new Error(`OpenAI answered ${response.status}${detail ? `: ${detail}` : ''}`)
  }
  const body = (await response.json()) as {
    output?: Array<{ type: string; content?: Array<{ type: string; text?: string }> }>
    usage?: { input_tokens?: number; output_tokens?: number }
  }
  const text = body.output
    ?.filter((item) => item.type === 'message')
    .flatMap((item) => item.content ?? [])
    .find((part) => part.type === 'output_text')?.text
  if (!text) throw new Error('OpenAI returned no text.')
  return {
    grid: gridSchema.parse(JSON.parse(text)),
    usage: {
      inputTokens: body.usage?.input_tokens ?? 0,
      outputTokens: body.usage?.output_tokens ?? 0,
    },
    ms: Date.now() - started,
  }
}
