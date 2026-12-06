import { pgTable, text, timestamp } from 'drizzle-orm/pg-core'

/**
 * Placeholder table that proves migrations run end to end.
 * Task 6 replaces this with the real user-scoped schema.
 */
export const appInfo = pgTable('app_info', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
