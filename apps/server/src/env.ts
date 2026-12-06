import { z } from 'zod'

const schema = z.object({
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  /** Optional in development so the web app can run without Postgres. */
  DATABASE_URL: z.string().min(1).optional(),
  /** Lets the very first PIN be set. Generate with: openssl rand -hex 16 */
  SETUP_CODE: z.string().min(12, 'SETUP_CODE must be at least 12 characters').optional(),
  /** Turns on reading the daily grid from photos. Without it, that feature says it is off. */
  OPENAI_API_KEY: z.string().min(1).optional(),
  /** Which vision model reads the grid. */
  GRID_MODEL: z.string().min(1).default('gpt-6.2-sol'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
})

export type Env = z.infer<typeof schema>

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const env = schema.parse({
    PORT: source.PORT || undefined,
    DATABASE_URL: source.DATABASE_URL || undefined,
    SETUP_CODE: source.SETUP_CODE || undefined,
    OPENAI_API_KEY: source.OPENAI_API_KEY || undefined,
    GRID_MODEL: source.GRID_MODEL || undefined,
    NODE_ENV: source.NODE_ENV || undefined,
  })
  if (env.NODE_ENV === 'production' && !env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required in production')
  }
  return env
}
