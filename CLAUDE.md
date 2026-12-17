# LifeOS — working notes for Claude

A personal, offline-first life planner for one user: phone (Expo, Android/iOS) + laptop (Expo web / PWA), synced through Supabase. Read `docs/SPEC.md` for what to build, `docs/ARCHITECTURE.md` for how, `docs/DECISIONS.md` for why. Seed data is in `seed/` (generic) and `seed/private/` (personal, git-ignored).

## Status

Phase 1 (foundation) in progress since 2026-12-18. Done and tested:
- domain logic;
- record store, migrations, seed loader, export/import, sync engine (fake-server tests) and Supabase SQL;
- web app shell: Today, Goals, Settings.

Still to do for Phase 1:
- Android build (needs Node 22);
- live sync, once a Supabase project is chosen (D-031).

Then the 1.5 early slice: vision board + 13 year-end prompts, target ~26 Dec.

## Product direction

Built for the owner first (their phone: OnePlus Nord CE3, Android; their laptop: Windows, Chrome/Edge). Later it becomes a product anyone can use the same way. So:

- Build every feature as a generic primitive the user fills in.
- The owner's setup is data in their account, never code.
- Keep everything multi-user-correct: `user_id` + RLS on the server, one local database per account.
- Selling-only work waits for Phase 9 (`docs/DECISIONS.md` D-035 to D-038).

## Non-negotiables

1. **Never lose user data.**
   - Migrations are tested from every previous version.
   - An automatic export runs before any migration or destructive operation.
   - Soft deletes only in synced tables.
2. **Everything is data, nothing is hardcoded.**
   - Habits, goals, sections, trackers, timer sequences, quotes, templates, buckets, widget pages and library items are all rows the user can create, rename, reorder and delete in the UI.
   - Never write a screen or branch for one specific habit.
3. **Zero cost and no LLM calls**, at runtime or in dependencies. Free tiers only.
4. **Offline-first.** Every user action works without network. Sync is replication, never a requirement.
5. **Instant logging.** UI → in-memory store first (< 100 ms), SQLite write-behind, outbox in the same transaction.
6. **Private by default. The GitHub repo is public.**
   - Respect `area.is_private` in the widget, notifications and anything shown outside the app.
   - Never commit `docs/private/` or `seed/private/`.
   - Never bundle `seed/private/` into an app or web build; it reaches the account only through Settings → Import.
   - Never write personal details (health, relationships, money) into tracked docs.
   - Never log journal or private text.
7. **Health guardrail.** Track and remind only. No medical, dosing or investment-advice text.
8. **Stay in scope.** Don't add features outside `docs/SPEC.md` without asking.

## Architecture rules

- `packages/domain`:
  - Pure TypeScript.
  - No React, no IO, no `Date.now()` inside functions; pass `today`/`now` in.
  - All business rules live here and are unit-tested: rollup, adherence, streaks, schedules, programs, spaced repetition, finance maths, reminder policy, "now" picker.
- `packages/data`:
  - Record store, record kinds (Zod), SQL migrations, sync engine, seed loader, export/import (D-040).
  - Talks to SQLite only through the injected driver interface, so tests run in Node.
- `apps/app`:
  - Routes live in `src/app/` (Expo Router).
  - `src/lib/` holds the store context (`useRecords`, `useDerived`), view-model selectors (`today.ts`) and platform helpers (`files.ts`, `sqlite-driver.ts`).
  - `src/ui/` holds presentational components and the theme.
  - **No business logic in components.** Selectors call `domain`; writes go through `RecordStore`.
- Platform-specific code (notifications, app lock, file system, widget) lives behind adapters in `apps/app/src/platform/`.

## Data conventions

| Thing | Convention |
|---|---|
| Ids | UUID text. v4 for user rows; **v5 deterministic** for seed rows (`seed:<kind>:<key>`; server primary key is `(user_id, id)`), daily habit logs (`habit_log:<habit_id>:<day>`) and day plans (`day_plan:<day>`) |
| Timestamps | `created_at`, `updated_at` as integer ms UTC; `updated_at` from the hybrid logical clock |
| Deletes | `deleted_at` (soft) on every synced table |
| Calendar days | local `YYYY-MM-DD` strings, never timestamps |
| Weekdays | ISO 1 = Monday … 7 = Sunday |
| Money | integer paise (₹1 = 100) |
| JSON columns | validated with Zod on read and write |
| Table/column names | `snake_case` in SQL; `camelCase` in TypeScript and inside record `data` JSON |
| Seed files | `"$seed": "lifeos/v0"`, items keyed by `key`, references by key |

## Commands

```bash
npm install                 # once, at the repo root
npm run dev                 # Expo dev server (press w for web, a for Android)
npm run typecheck           # tsc --noEmit across workspaces
npm run lint                # ESLint + Prettier check
npm test                    # Vitest (domain + data)
npm run build:web           # static web build → apps/app/dist (Vercel uses vercel.json)
node scripts/serve-dist.mjs # serve that build on :8090 with production headers
npm run setup:pack          # pack seed/private → lifeos-personal-setup.json (git-ignored) for Settings → Import
```

Notes:

- **Node ≥ 22.13** is required by Expo SDK 58 / React Native 0.88. The dev server and tests run on Node 20 with a warning, but native builds need 22.
- **Expo changes every SDK.** Check the installed `expo` major version and read the matching versioned docs (or the `skills/` folders inside `node_modules/expo-*`) before using an Expo API from memory. Install Expo packages with `npx expo install` inside `apps/app`.
- Web SQLite needs cross-origin isolation. `apps/app/metro.config.js` adds the headers to every dev-server response (the HTML page included); `vercel.json` and `scripts/serve-dist.mjs` do the same in production.

Android SDK: `C:\Users\uthra\android-dev\android-sdk` (not on the global `ANDROID_HOME`; the build script sets it). JDK 21 is installed.

## Phase workflow

1. Work only on the current phase's scope (`docs/SPEC.md` §6).
2. Log small decisions in `docs/DECISIONS.md` instead of asking. Ask only when a choice is expensive to reverse.
3. Before finishing a phase:
   - run typecheck, lint and tests, and report the real results;
   - write a short summary covering what changed, how to run it on the phone and laptop, known gaps and what's next;
   - commit, push, then **stop for approval**.

## Git

- Remote: `uthrahh/Luma` (public), branch `master`. Luma's old code is tagged `luma-v1`.
- Clear, imperative commit messages describing what changed and why.
- **No AI co-author trailers or "generated with" lines** in commits or PRs (owner's explicit preference, D-029).
- Commit and push at the end of every task once a remote exists.
- Never commit secrets (`.env`, keystores). Only the Supabase URL and anon key belong in the app.

## Folder structure

```
apps/app/                 Expo app — src/app (routes), src/lib (store, selectors, platform), src/ui (components)
packages/domain/          pure business logic + tests
packages/data/            record store, kinds, migrations, sync, seed, export + tests (sql.js in Node)
scripts/                  setup-pack.mjs, serve-dist.mjs
seed/  seed/private/      seed JSON (private part git-ignored)
supabase/                 SQL migrations, RLS, sync functions
docs/  docs/private/      spec & design docs (private part git-ignored)
.github/workflows/        ci.yml, keepalive.yml
```
