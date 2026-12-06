import { z } from 'zod'

const schema = z.object({
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  /** Optional in development so the web app can run without Postgres. */
  DATABASE_URL: z.string().min(1).optional(),
  /** Lets the very first PIN be set. Generate with: openssl rand -hex 16 */
  SETUP_CODE: z.string().min(12, 'SETUP_CODE must be at least 12 characters').optional(),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
})

export type Env = z.infer<typeof schema>

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const env = schema.parse({
    PORT: source.PORT || undefined,
    DATABASE_URL: source.DATABASE_URL || undefined,
    SETUP_CODE: source.SETUP_CODE || undefined,
    NODE_ENV: source.NODE_ENV || undefined,
  })
  if (env.NODE_ENV === 'production' && !env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required in production')
  }
  return env
}
