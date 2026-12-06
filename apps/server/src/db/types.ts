import type { PgDatabase } from 'drizzle-orm/pg-core'
import type * as schema from './schema'

/**
 * Any Drizzle Postgres database. Production uses the `pg` driver on Railway Postgres; tests and
 * local development use PGlite, a real Postgres engine running in memory.
 */
// biome-ignore lint/suspicious/noExplicitAny: the query-result type differs per driver and is irrelevant here
export type Db = PgDatabase<any, typeof schema>
