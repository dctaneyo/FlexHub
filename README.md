# FlexHub

A phone-first, offline-capable app for running a Target fulfillment shift: build the break and meal
schedule from photos of the daily grid, fill the Daily Plan PDF, time batches, and keep notes.

## How it works

- **Local first.** Everything you do is saved on the device first, so the app works with no signal.
  Changes go to the server over a WebSocket when there is a connection and are merged field by field,
  so two devices editing at once keep both edits. There is no polling.
- **Photo import.** Photos of the grid are shrunk on the device, sent to the server, read by an OpenAI
  vision model (`GRID_MODEL`, default `gpt-6.2-sol`), checked (printed hours must match the times, row
  counts must match the header) and shown for review. Photos are not stored.
- **Scheduler.** `packages/shared/src/schedule` plans breaks first, then meals, within the rules in
  `rules.ts`, avoiding spikes and keeping people off the floor to a few at a time. Entries you move
  by hand are kept when you rebuild.
- **Sign-in.** One 6-digit PIN with lockout. Signing out clears the device's copy of the data.

## Layout

| Path                   | What                                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| `apps/web`             | The app (Vite, React 19). Design system in `src/design`.                                  |
| `apps/server`          | Hono server: auth, `/ws` sync, `/api/import`, serves the built app. Postgres via Drizzle. |
| `packages/shared`      | Sync primitives, display-name rule, scheduler, shared types.                              |
| `packages/design-lint` | Checks the CSS and TSX against the design rules.                                          |
| `tools/bakeoff`        | Compares vision models on photos in `samples/` (git-ignored).                             |

## Run it

Needs Node 26 and pnpm 12.

```sh
pnpm install
pnpm dev            # server on :3000 with an in-memory database, no setup needed
pnpm build && pnpm test:e2e
```

Without `DATABASE_URL` the server uses an in-memory Postgres (PGlite); production requires one.

## Settings (environment variables)

| Name             | Needed           | What                                                                           |
| ---------------- | ---------------- | ------------------------------------------------------------------------------ |
| `DATABASE_URL`   | production       | Postgres connection string. Migrations run on start.                           |
| `SETUP_CODE`     | first run        | One-time code (12+ characters) that allows the first PIN to be set.            |
| `OPENAI_API_KEY` | for photo import | Without it, the import button is hidden. Set it in Railway, never in the repo. |
| `GRID_MODEL`     | no               | Vision model. Defaults to `gpt-6.2-sol`.                                       |

## Deploy

Railway project `flexhub`, service `web`, with a Postgres service. `railway up --service web --ci`.

## Things to know

- Timers use each device's clock. If two phones disagree by seconds, so will their timers.
- The Daily Plan holds 60 team members per page and continues onto more pages after that. It lists 7 spikes and 8 call-outs on the first page; the app shows all of them.
- Back up the Postgres database from Railway if the data matters beyond a few weeks.
