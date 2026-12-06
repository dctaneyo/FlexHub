import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'

/** Applies pending SQL migrations from `migrationsFolder`. Safe to run on every boot. */
export async function runMigrations(db: NodePgDatabase, migrationsFolder: string) {
  await migrate(db, { migrationsFolder })
}
