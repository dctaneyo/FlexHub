import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

/*
  Two kinds of table live here.

  1. Account tables (users, sessions): handled only by the server.
  2. Synced tables: copied to every device and edited offline. Each carries the same four
     columns (see `sync`) so one generic engine can sync them all:
       id         chosen by the device that creates the row (UUIDv7), so no round trip is needed
       user_id    who owns the row, so accounts can be added later
       clocks     the logical clock of the latest write to each field, for last-write-wins merging
       deleted_at the clock of the delete, or null while the row is alive (a tombstone)

  Synced tables point at each other by id only, with no foreign keys. A change that arrives
  before the row it refers to (for example after a long offline stretch) must be accepted, not
  rejected. Readers treat a missing target as "not here yet".

  Times of day are minutes from midnight of the schedule date, and may pass 1440 for shifts that
  run into the next day. Timer instants are epoch milliseconds.
*/

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  pinHash: text('pin_hash').notNull(),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 of the cookie value. The cookie value itself is never stored. */
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
)

/**
  Numbers every change to a synced row, across all tables. A device remembers the highest number
  it has received and asks for everything above it, so catching up needs no change log.
*/
export const syncSeq = pgSequence('sync_seq')
const sync = {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  clocks: jsonb('clocks').$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
  deletedAt: text('deleted_at'),
  /** Set from `sync_seq` on every insert and update. */
  seq: bigint('seq', { mode: 'number' }).notNull().default(sql`nextval('sync_seq')`),
}

/** A team member. Keyed by employee ID so a preferred name sticks across days. */
export const people = pgTable(
  'people',
  {
    ...sync,
    /** The 4-digit ID on the grid. Null for support team members added by name only. */
    employeeId: text('employee_id'),
    /** The nickname, set once. Empty means "use the first name from the grid". */
    preferredName: text('preferred_name'),
    /** The name as last seen on the grid, "Last, First Middle". */
    gridName: text('grid_name').notNull(),
    /** No longer used. SFS is chosen per day, on the day's shift (`day_tms.sfs`). Left in place so no data is dropped. */
    sfs: boolean('sfs').notNull().default(false),
    /** Where they usually work. Empty means Fulfillment. Fills in the work center when they are added to a day. */
    homeCenter: text('home_center'),
    /** Trained to work in Fulfillment, though they work somewhere else, so they can be asked to help. */
    fulfillmentTrained: boolean('fulfillment_trained').notNull().default(false),
  },
  (t) => [
    index('people_seq_idx').on(t.userId, t.seq),
    index('people_user_idx').on(t.userId),
    // Postgres treats NULLs as distinct, so several people without an ID are allowed.
    uniqueIndex('people_user_employee_idx').on(t.userId, t.employeeId),
  ],
)

/** One schedule day, with the numbers that are typed in rather than read from the grid. */
export const days = pgTable(
  'days',
  {
    ...sync,
    /** YYYY-MM-DD */
    date: text('date').notNull(),
    forecastOpu: text('forecast_opu'),
    forecastSfs: text('forecast_sfs'),
    /** Warnings about this day's schedule that were told to be ignored, as ids joined by a bar. */
    ignoredWarnings: text('ignored_warnings'),
  },
  (t) => [
    index('days_seq_idx').on(t.userId, t.seq),
    uniqueIndex('days_user_date_idx').on(t.userId, t.date),
  ],
)

/** A team member's shift on a day. */
export const dayTms = pgTable(
  'day_tms',
  {
    ...sync,
    dayId: uuid('day_id').notNull(),
    personId: uuid('person_id').notNull(),
    startMin: integer('start_min').notNull(),
    endMin: integer('end_min').notNull(),
    /** TL, ODTM, SE, m and any other badge text from the grid. */
    badges: jsonb('badges').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    isTl: boolean('is_tl').notNull().default(false),
    callOut: boolean('call_out').notNull().default(false),
    /** On the SFS team today. Their breaks and meals may overlap the floor team's, but not each other's. */
    sfs: boolean('sfs').notNull().default(false),
    /** In Workday training today, so not on the floor: overlaps and spikes do not matter for them. */
    training: boolean('training').notNull().default(false),
    /** When they actually arrived, as minutes from midnight, if that differs from the grid. */
    arrivedMin: integer('arrived_min'),
    /** When they actually leave or left, as minutes from midnight, if that differs from the grid. */
    leftMin: integer('left_min'),
    /** The other team member (a day shift row) to take breaks and meals with, such as a trainer. */
    partnerId: uuid('partner_id'),
    /** The work center they work in on this day. Empty means Fulfillment. */
    workCenter: text('work_center'),
    /** Brought in to help Fulfillment today, from another work center. Empty means the usual rule: hand-added people are helping, people read from the grid are not. */
    helping: boolean('helping'),
    /**
     * Times this Fulfillment team member went to support another work center today, oldest first.
     * Times are milliseconds since 1970; an open stint (no end) means they are there now.
     */
    support: jsonb('support').$type<Array<{ center: string; from: number; to: number | null }>>(),
    source: text('source', { enum: ['import', 'manual'] }).notNull(),
  },
  (t) => [
    index('day_tms_seq_idx').on(t.userId, t.seq),
    index('day_tms_day_idx').on(t.userId, t.dayId),
    check('day_tms_source_check', sql`${t.source} in ('import', 'manual')`),
  ],
)

/** A stretch of extra demand. Its window ends after an hour or at the next spike. */
export const spikes = pgTable(
  'spikes',
  {
    ...sync,
    dayId: uuid('day_id').notNull(),
    startMin: integer('start_min').notNull(),
    /** How many more team members are needed than are scheduled. */
    delta: integer('delta').notNull(),
  },
  (t) => [
    index('spikes_seq_idx').on(t.userId, t.seq),
    index('spikes_day_idx').on(t.userId, t.dayId),
  ],
)

/** A planned break or meal. Locked entries are never moved by regenerating. */
export const scheduleEntries = pgTable(
  'schedule_entries',
  {
    ...sync,
    dayId: uuid('day_id').notNull(),
    dayTmId: uuid('day_tm_id').notNull(),
    kind: text('kind', { enum: ['break', 'meal'] }).notNull(),
    startMin: integer('start_min').notNull(),
    lengthMin: integer('length_min').notNull(),
    locked: boolean('locked').notNull().default(false),
    /** When the break or meal was actually started, in epoch milliseconds. Null until it is. */
    takenAt: bigint('taken_at', { mode: 'number' }),
    /** When they came back from it, in epoch milliseconds. Null until recorded. */
    returnedAt: bigint('returned_at', { mode: 'number' }),
    /** When it was marked skipped (not taken today), in epoch milliseconds. Null unless it was. */
    skippedAt: bigint('skipped_at', { mode: 'number' }),
    /** Why it landed here, for example "during spike, no other slot". */
    reason: text('reason'),
  },
  (t) => [
    index('schedule_entries_seq_idx').on(t.userId, t.seq),
    index('schedule_entries_day_idx').on(t.userId, t.dayId),
    // The enum above is only a TypeScript type; this makes the database enforce it too.
    check('schedule_entries_kind_check', sql`${t.kind} in ('break', 'meal')`),
  ],
)

/** One timed batch: started at one instant, stopped at another (or still running). */
export const batchEvents = pgTable(
  'batch_events',
  {
    ...sync,
    dayId: uuid('day_id').notNull(),
    dayTmId: uuid('day_tm_id').notNull(),
    startedAt: bigint('started_at', { mode: 'number' }).notNull(),
    stoppedAt: bigint('stopped_at', { mode: 'number' }),
  },
  (t) => [
    index('batch_events_seq_idx').on(t.userId, t.seq),
    index('batch_events_day_idx').on(t.userId, t.dayId),
  ],
)

/** A note. Tasks carry over to later days until done; pinned notes stay in view. */
export const notes = pgTable(
  'notes',
  {
    ...sync,
    /** The day it was written. */
    dayId: uuid('day_id').notNull(),
    body: text('body').notNull(),
    kind: text('kind', { enum: ['recognition', 'coaching', 'training'] }),
    personId: uuid('person_id'),
    /** Everyone the note is about. Notes written before this have only `personId`. */
    people: jsonb('people').$type<string[]>(),
    /** How far the line is indented under the one above it. */
    depth: integer('depth').notNull().default(0),
    /** Where the line sits on its day. Null sorts by when it was written. */
    position: bigint('position', { mode: 'number' }),
    pinned: boolean('pinned').notNull().default(false),
    isTask: boolean('is_task').notNull().default(false),
    doneAt: bigint('done_at', { mode: 'number' }),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  },
  (t) => [
    index('notes_seq_idx').on(t.userId, t.seq),
    index('notes_user_idx').on(t.userId, t.dayId),
    index('notes_open_idx').on(t.userId, t.isTask, t.doneAt),
    check(
      'notes_kind_check',
      sql`${t.kind} is null or ${t.kind} in ('recognition', 'coaching', 'training')`,
    ),
  ],
)

/** Per-account settings such as the self-scheduling cutoffs and timer thresholds. */
export const settings = pgTable(
  'settings',
  {
    ...sync,
    key: text('key').notNull(),
    value: jsonb('value').$type<unknown>().notNull(),
  },
  (t) => [
    index('settings_seq_idx').on(t.userId, t.seq),
    uniqueIndex('settings_user_key_idx').on(t.userId, t.key),
  ],
)

/**
 * A grid as it was pasted into Import: the raw text, the day it was added to and how many were
 * added. Kept for the account, so any device can look back at what was imported.
 */
export const imports = pgTable(
  'imports',
  {
    ...sync,
    date: text('date').notNull(),
    people: integer('people').notNull(),
    text: text('text').notNull(),
    importedAt: bigint('imported_at', { mode: 'number' }).notNull(),
  },
  (t) => [
    index('imports_seq_idx').on(t.userId, t.seq),
    index('imports_user_idx').on(t.userId, t.importedAt),
  ],
)

/** Every table the sync engine copies to devices. */
export const syncedTables = {
  people,
  days,
  dayTms,
  spikes,
  scheduleEntries,
  batchEvents,
  notes,
  settings,
  imports,
} as const

export type SyncedTableName = keyof typeof syncedTables
