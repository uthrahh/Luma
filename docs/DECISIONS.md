# Decisions

Small decisions are made and logged here; expensive-to-reverse ones wait for the owner. Status: **Accepted** (decided), **Superseded** (replaced by a later decision), **Open** (waiting on your answer). Phase 0 was approved on 2026-12-18, so every former "Proposed" item is now Accepted.

| ID | Decision | Status |
|---|---|---|
| D-001 | LifeOS replaces Luma in the existing `uthrahh/Luma` repo; Luma's code stays in history | Accepted |
| D-002 | Expo SDK 58 + React Native + Expo Router + TypeScript strict | Accepted (from brief) |
| D-003 | Personal files are never committed (the repo is public) | Accepted |
| D-004 | Web storage: expo-sqlite WASM + OPFS, not IndexedDB | Accepted |
| D-005 | Drizzle ORM + checked-in SQL migrations | Superseded by D-040 |
| D-006 | In-memory store as the read model | Accepted |
| D-007 | Custom outbox + last-write-wins sync, not PowerSync/ElectricSQL | Accepted |
| D-008 | Deterministic UUID v5 ids for seed rows and per-day rows | Accepted |
| D-009 | Metric logs are append-only | Accepted |
| D-010 | Conflict copies for long text | Accepted |
| D-011 | One tree engine for goals and problems | Accepted (amended by D-040) |
| D-012 | Routines reference habits; checklists are habit steps | Accepted |
| D-013 | No account needed to use the app; sign in only to sync | Accepted |
| D-014 | New Supabase project + keep-alive | Accepted |
| D-015 | Custom SVG charts instead of victory-native | Accepted |
| D-016 | npm workspaces monorepo: `apps/app`, `packages/domain`, `packages/data` | Accepted |
| D-017 | Vitest for logic; Maestro end-to-end runs locally, not in CI | Accepted |
| D-018 | Android release builds locally with Gradle | Accepted |
| D-019 | Web hosting on Vercel Hobby | Accepted |
| D-020 | Health guardrail: blank nutrition targets, no advice text | Accepted |
| D-021 | Seed format and extraction rules | Accepted |
| D-022 | Yearly reading target placeholder = 24 | Accepted |
| D-023 | Locale defaults: INR, Monday week start, Asia/Kolkata, ISO weekdays | Accepted |
| D-024 | Minimum version earns 0.5 credit by default | Accepted |
| D-025 | Habit adherence window = 28 days | Accepted |
| D-026 | "Never miss twice" streak rule | Accepted |
| D-027 | Reminders seeded off, max 6/day, quiet hours | Accepted |
| D-028 | Vision-board images sync compressed; recordings stay local | Accepted |
| D-029 | Commit messages carry no AI co-author trailers | Accepted |
| D-030 | Android first (OnePlus Nord CE3) | Accepted (amended by D-041) |
| D-031 | Code in `uthrahh/Luma`; Supabase project still to choose | Accepted / Open |
| D-032 | Early slice right after Phase 1 | Accepted |
| D-033 | Database rules + app lock; no extra encryption | Accepted (default) |
| D-034 | Notion Books imported into the personal setup | Accepted |
| D-035 | Personal first, multi-user ready | Accepted |
| D-036 | One local database per account on each device | Accepted |
| D-037 | Starter kit (bundled) vs personal setup (imported at runtime) | Accepted |
| D-038 | Things to settle before selling | Noted for Phase 9 |
| D-039 | OxygenOS battery-optimisation guidance | Accepted |
| D-040 | One generic record store instead of per-entity tables; no Drizzle | Accepted |
| D-041 | Targets: web, Windows/macOS app, Android, iOS; owner's devices first | Accepted |
| D-042 | Widgets are user-made definitions rendered from platform-neutral snapshots | Accepted |
| D-043 | Desktop app = Tauri 2 shell around the web build, native SQLite | Accepted (spike before desktop work) |
| D-044 | iOS/macOS builds wait for Apple tooling (product phase) | Accepted |
| D-045 | Web: one tab owns the database; "Use here" hands it over | Accepted |
| D-046 | Android home-screen widgets share the app's store; placements are device-local; tap-only | Accepted |
| D-047 | Supabase through a small fetch client, not supabase-js | Accepted |

---

### D-001 LifeOS replaces Luma in the existing repo — Accepted

The owner chose the existing GitHub repo (`uthrahh/Luma`). LifeOS is a different stack: Luma is a Next.js web app with online-only Supabase access, while LifeOS is Expo, offline-first, with a native widget. Keeping both side by side would leave a dead app in the tree. So:

- Luma's last commit is tagged **`luma-v1`**, so the old app can always be checked out.
- LifeOS history is joined to Luma's history with a merge commit, and `master` now holds LifeOS. This is a normal fast-forward push; no history is rewritten.
- The local working copy is `C:\Users\uthra\Documents\Projects\LifeOS`. The old `LifeTracker` folder is left as it was.
- The Luma site on Vercel keeps serving its last build until LifeOS web replaces it.
- Ideas worth keeping from Luma (weighted rollup, non-punitive streaks) are re-implemented in `packages/domain` with the new rules.

### D-003 Personal files are never committed — Accepted

The repo is **public**. These stay git-ignored permanently:

- `docs/private/`: brain dump and original brief.
- `seed/private/`: goals, habits, problem tree, planning, books.

They describe health, relationships and money. Your personal setup reaches your account at runtime (D-037), never through git or an app bundle. If you ever make the repo private, nothing needs to change.

### D-004 Web storage: expo-sqlite (WASM + OPFS) — Accepted

The brief asked to evaluate expo-sqlite web against IndexedDB.

| Option | For | Against |
|---|---|---|
| **expo-sqlite web** | Identical SQL, schema, migrations and repository code on all platforms; one test suite | Needs cross-origin isolation headers; younger than native SQLite; Safari `credentialless` support lags |
| IndexedDB (Dexie) | Mature, no special headers | A second persistence implementation, second migration system, second set of bugs; queries rewritten as JS |

**Choice:** expo-sqlite web. The repository layer sits on an injected driver interface, so if the WASM build disappoints in the Phase 1 spike, an IndexedDB-backed driver can replace it without touching features.

### D-006 In-memory read model — Accepted

A single user's data is small: about 25 habits × 365 days, plus a few thousand metric taps a year. All active data and the last 400 days of logs are hydrated into a Zustand store at start.

- Reads and logging are synchronous memory operations, which is how logging stays under 100 ms.
- SQLite is written behind, with the outbox written in the same transaction.
- Older logs are queried on demand.

### D-007 Custom sync over PowerSync/ElectricSQL — Accepted

There's one user, a modest number of rows, and every row can carry `updated_at`. That makes outbox + per-row last-write-wins + server sequence cursors small enough to own and fully test.

PowerSync and ElectricSQL solve harder multi-user problems, but they add a hosted dependency with its own free-tier limits. If sync ever becomes multi-user, revisit this.

### D-008 Deterministic ids — Accepted

UUID v5 from `seed:<kind>:<key>`, `habit_log:<habit_id>:<day>` and `day_plan:<day>`. Two offline devices then converge instead of duplicating. Seeding is idempotent.

### D-009 Append-only metric logs — Accepted

Each quick-add (+250 ml) is its own row, and daily totals are sums. Concurrent taps on two devices can't overwrite each other.

### D-010 Conflict copies — Accepted

Last-write-wins is per row. For rows with long user-written text (journal entries, node notes, library "what I learned"), the losing version is kept in `conflict_copy` and surfaced for review. This honours "never lose user data".

### D-011 One tree engine — Accepted (amended by D-040)

Goals and problems are separate record kinds (`goal_node`, `problem_node`) with the same `parentId`/`status`/`weight` shape. One tree engine covers both: reparenting, collapse, ordering and progress. For problems, progress = resolved leaves / all leaves.

### D-012 Routines reference habits — Accepted

Checklist-style things (Sunday reset, "set up tomorrow") are habits with `steps`. Finishing all steps counts as full credit; some steps count as the minimum. That keeps one logging and streak system.

### D-013 Account optional — Accepted

You can use the app immediately with no sign-in. Email + password through Supabase Auth turns on sync. Magic links were avoided because they caused repeated lock-outs on Luma.

### D-014 Supabase project + keep-alive — Accepted

Create a new free project (`lifeos`) rather than reusing the paused `LifeTracker` project, which holds Luma's schema and data. A GitHub Actions workflow pings it every 3 days. Normal app use also keeps it awake. Pausing never blocks the app (`ARCHITECTURE.md` 5.6).

### D-015 Charts — Accepted

Custom components on `react-native-svg`: bars, lines, the habit heat grid, sleep bars and progress rings. victory-native 45 depends on Skia, which ships a large WASM bundle on web.

### D-016 Monorepo — Accepted

npm workspaces (the tool used in your other projects). `packages/domain` has no React or IO; `packages/data` runs on an injected SQLite driver so it can be tested in Node.

### D-017 Testing split — Accepted

Vitest covers all logic and data code and runs in CI. Maestro flows run locally against the phone or emulator, because CI would need an Android emulator.

### D-018 Local Android builds — Accepted

JDK 21 and an Android SDK (platforms 34–36, build-tools 34/36, `adb`) are already installed at `C:\Users\uthra\android-dev\android-sdk`. Release APKs build locally at no cost. EAS Build's free tier is the fallback. Phase 1 sets `ANDROID_HOME` for the build scripts, since it isn't set globally.

### D-019 Vercel Hobby — Accepted

Free for personal, non-commercial use, and you already have an account. It needs the COOP/COEP headers in `vercel.json` for expo-sqlite web. Cloudflare Pages would work equally well.

### D-020 Health guardrail — Accepted

- Protein, fiber and iron-meal targets are seeded blank and set by you.
- The iron "no tea/coffee within X hours" window is blank until you set it.
- No dosing, supplement or medical text appears anywhere.
- The running program says it's a tracker, not training advice.

### D-021 Seed rules — Accepted

- One JSON file per domain. Items have a human `key`; references use keys; the loader turns keys into UUID v5.
- Nothing was fetched. Bare URLs get placeholder titles (from the URL slug where one exists) flagged `titleIsPlaceholder`.
- Tracking parameters (`?si=`, `utm_*`, `?pvs=`) were stripped. They identify the sharer and don't change the destination.
- Obvious transcription errors were fixed and noted on the item (Dow → Dove, Haynes → Heinz, "forward deployment" → forward deployed).
- Values I filled in where the dump was silent (minimum versions, default times, the interview syllabus, program stages, bucket split) are listed in `EXTRACTION.md`.

### D-022 Reading target 24 — Accepted

The dump said "*say* I have set a target of 500 books a year" as an illustration, and 500 a year is about 1.4 books a day. Seeded 24 (2 a month). Change it in Library settings.

### D-023 Locale defaults — Accepted

INR (₹; amounts stored as integer paise), week starts Monday, time zone Asia/Kolkata, 12-hour time display. Weekdays are ISO 1 = Mon … 7 = Sun. All editable in Settings.

### D-024 Minimum credit 0.5 — Accepted

Partial credit is enough to keep a streak alive and counts half toward adherence. Editable per habit.

### D-025 Adherence window 28 days — Accepted

Long enough to smooth out a bad week, short enough that progress responds to a new habit. Editable per goal node.

### D-026 Never miss twice — Accepted

A single missed scheduled day doesn't break the chain; the UI says "missed once — don't miss twice". Two consecutive misses end the chain. The lifetime Law-of-100 count never resets.

### D-027 Gentle reminders — Accepted

All seeded reminders are off. Onboarding asks which to turn on. The default policy is at most 6 notifications a day, quiet hours 23:00–07:00, skip if already done or on track, and never repeat a dismissed reminder the same day.

### D-028 Media — Accepted

Vision-board images sync to a private Supabase Storage bucket as compressed copies (~1600 px JPEG), so the board shows on phone and laptop within the free 1 GB. Speaking-drill recordings stay on the device and are excluded from export by default.

### D-029 No AI attribution in commits — Accepted

You asked for Claude not to appear as a contributor. Commit messages and PR descriptions carry no AI co-author trailers. This is also in `CLAUDE.md`.

### D-030 Android first — Accepted (amended by D-041)

The phone is a OnePlus Nord CE3. It launched on Android 13 and has had OS updates since; **Settings → About device** shows the exact version. The widget work targets Android via `react-native-android-widget`, which needs Android 8+; the snapshot/tap design works on any recent version.

iOS and macOS are targets too (D-041), but they build in the product phase (D-044).

### D-031 Repo and Supabase — Accepted / Open

Code goes to `uthrahh/Luma` (D-001).

The Supabase project is still open. The recommendation is a new free project; the alternative is restoring the paused `LifeTracker` project and dropping Luma's tables. Phase 1 builds and tests sync against a fake server first, so this doesn't block work. It's needed before sync goes live.

### D-032 Early slice after Phase 1 — Accepted

Vision board + 13 year-end prompts ship as Phase 1.5, target ~26 Dec 2026.

### D-033 No extra encryption — Accepted (default)

Not answered, so the recommended default applies: Supabase row-level security, private areas hidden from widget and notifications, and the biometric app lock. No passphrase that could be forgotten. SQLCipher for the local database stays possible later because the app already needs a custom build.

### D-034 Notion Books imported — Accepted

Your Notion page "Books" was read through the Notion connector: 109 titles in 15 genres, saved to `seed/private/books.json` as backlog books tagged by genre. No authors were guessed, and the page's PDF-search tip wasn't imported. The placeholder Library item pointing at the Notion page is replaced when the personal setup loads.

### D-035 Personal first, multi-user ready — Accepted

The owner's instruction: build it for my use first, then make it a full product where others benefit the same way. Decisions that would be expensive to change later are made multi-user-correct now:

- every server row has `user_id` with RLS;
- every feature is a generic primitive the user fills in;
- personal content is data in one account, never code (D-037);
- each account gets its own local database (D-036).

Everything that only matters for selling waits for Phase 9 (D-038).

### D-036 One local database per account — Accepted

The device database file is named per account (`lifeos-<userId>.db`), plus `lifeos-guest.db` for use before signing in.

- On first sign-in, guest data is claimed by that account.
- Signing out closes the account's database; it doesn't delete it unless you choose "remove from this device".
- Two people on one device, or switching accounts, can never mix data.

Cheap now, painful to retrofit.

### D-037 Starter kit vs personal setup — Accepted

| Layer | What | How it gets into the app |
|---|---|---|
| **Starter kit** (`seed/*.json`, public) | Generic content: areas, quotes, playbook, timers, templates, purchase flowchart, bucket defaults, widget pages, empty library collections | Bundled; loaded into every new account, every item editable/deletable |
| **Personal setup** (`seed/private/*.json`, never committed) | Your goals, habits, routines, programs, problem tree, planning, books, library picks, plus `overrides.json` (your changes to starter items, matched by key) | `npm run setup:pack` builds `lifeos-personal-setup.json` locally; you import it once in the app (Settings → Import); sync carries it to your other devices |

The personal setup is **never bundled** into the web or Android build. The public web app's JavaScript could otherwise be read by anyone.

### D-038 Before selling (Phase 9) — Noted

None of this blocks the personal version; it's listed so it isn't forgotten:

- **Content licensing.** The quotes, 13 prompts, method write-ups and library lists came from social-media posts and links. Fine for personal use. The public starter kit needs original or permitted text before it's sold.
- **Hosting terms.** Vercel Hobby is for non-commercial use (move to Cloudflare Pages free or Vercel Pro). Supabase's free tier pauses and has limits (paid tier for real users).
- **Play Store.** Apps with accounts must offer in-app account deletion plus a web deletion link, a privacy policy and a data-safety form.
- **Name.** "LifeOS" is a common name; check availability before listing.
- **Onboarding.** A new user starts blank or from the starter kit and builds their own setup through the same screens, with no LLM.

### D-039 OxygenOS battery optimisation — Accepted

OnePlus phones aggressively stop background work, which can delay local notifications and widget updates. First-run setup on Android will deep-link to the battery settings and ask you to allow background activity for LifeOS. This is documented in the README's phone section.

### D-040 Generic record store; no Drizzle — Accepted

Phase 1 replaced per-entity tables with one record store.

- **On the device:** one `records` table (`id, kind, data JSON, created_at, updated_at, deleted_at, device_id, base_updated_at`) plus `outbox` and `meta`.
- **On the server:** one `records` table keyed `(user_id, id)`.
- **Types:** each kind's shape is a Zod schema in `packages/data/src/kinds.ts`. Schemas are "loose", so fields from a newer app version are kept, not stripped.

Why:

- **Fewer migrations.** About 27 kinds are planned. Adding one, or adding a field, needs no migration on either database. That removes the riskiest kind of change for a two-database system.
- **One sync path.** Push, pull, last-write-wins and conflict copies are written and tested once for every kind.
- **Complete export.** Export/import is "every record", so nothing can be left out by accident.
- **No loss of speed.** Queries run against the in-memory read model (D-006), not SQL, so per-column SQL wasn't buying anything.

Drizzle is dropped: with one table it adds a dependency and a code-generation step for no benefit.

If a log kind grows large (years of habit logs), an indexed `day` column and windowed loading can be added in a normal, tested migration.

### D-041 Platform targets — Accepted

The owner, 2026-12-18: LifeOS must work as a website, a computer app (Windows, macOS) and a mobile app (Android, iOS), and become a product later. The owner's own tracker comes first.

| Target | How | When |
|---|---|---|
| Website | Expo web (installable as a web app) | Now |
| Android | Expo app, local Gradle build | Phase 1 |
| Windows | Tauri desktop app (D-043) | Phase 5 |
| iOS | Same Expo app | Phase 9 (D-044) |
| macOS | Same Tauri app built on a Mac, plus WidgetKit | Phase 9 (D-044) |

Nothing Android-only goes into shared code. Platform features (widgets, notifications, file access) sit behind adapters with an iOS/desktop plan written down before they're built.

### D-042 Widgets are user data — Accepted

"Anything I should be able to add as a widget" means widgets are a record kind the user creates (`widget`: type + size + what it shows), not a fixed list of screens.

- A pure function turns a definition into a **snapshot** made of 7 generic block kinds (checklist, metric, progress, grid, timeline, text, pages).
- Each platform draws the blocks once. Adding a widget type means composing existing blocks; it doesn't require new native code on four platforms.
- Taps become actions applied by the same code the app uses, so a widget tap and an in-app tap produce identical data.
- The brief's journal-page widget becomes one type, `journal_book`, whose pages are the existing `widget_page` records.

### D-043 Desktop app: Tauri 2 — Accepted (spike before desktop work)

| Option | For | Against |
|---|---|---|
| **Tauri 2** | ~10 MB installer, low memory (widget windows stay open all day), native SQLite plugin, `alwaysOnBottom` / transparent / frameless windows, autostart and global-shortcut plugins, Windows + macOS + Linux | Needs the Rust toolchain and C++ build tools to build; system webview differences (WebView2 vs WKWebView) |
| Electron | Pure JavaScript, one Chromium everywhere | 100+ MB installer, roughly 50–100 MB of RAM per widget window |
| Installed web app only | Zero extra code | Can't pin windows to the desktop, can't start with the computer, no tray |

**Choice:** Tauri 2, wrapping the same web build.

- Storage goes through `@tauri-apps/plugin-sql` behind the existing `SqlDriver` interface. The data layer doesn't change and the single-tab OPFS limit (D-045) doesn't apply.
- Widget windows render snapshots sent by the main window, so there's one store.
- If the spike fails (toolchain, `alwaysOnBottom` on Windows 11), fall back to Electron with the same structure.

### D-044 iOS and macOS in the product phase — Accepted

Building iOS/macOS apps needs either a Mac with Xcode or an Expo EAS cloud build. Installing on an iPhone, or publishing, needs the Apple Developer Program (US$99/yr). That breaks "zero cost" for a personal tool, and the owner uses Android + Windows.

So the code stays iOS/macOS-ready:

- no Android-only APIs in shared code;
- the WidgetKit design is in `ARCHITECTURE.md` 9.6;
- `bundleIdentifier` is set.

The builds happen when the product phase begins and the account cost is justified. Until then an iPhone or Mac uses the website.

### D-045 Web: one tab owns the database — Accepted

OPFS allows one open handle per database file, so a second tab failed with "Access Handles cannot be created" (found while testing on 2026-12-18).

The tab holding the Web Lock `lifeos-db` owns the database. Other tabs show "LifeOS is open in another tab" with a **Use LifeOS here** button. It asks the owner over `BroadcastChannel` to hand over.

The owner finishes pending writes and reloads. Tested: closing the connection alone doesn't free the OPFS handles, because the worker keeps them; unloading does. The new tab then takes the lock and retries opening briefly.

Pop-out widget windows never open the database; they render snapshots from the owning tab. Native apps and the desktop app aren't affected.

### D-046 Android home-screen widgets share the app's store — Accepted

`react-native-android-widget` runs widget taps as headless JS in the app's process. The task handler and the chooser screen use the same module-level store the app opens (`sharedStore()`), so a tap from the home screen and a tap in the app go through one in-memory store, one outbox and one SQLite connection. When the app isn't running, the first tap opens the database the same way the app does.

Which LifeOS widget a home-screen widget shows, and which journal page it's on, is device-local (`meta`), not a synced record: Android widget ids mean nothing on another device.

Tap-only on purpose: the owner asked for swiping (2026-12-19). Android widgets (RemoteViews) don't take gestures, so every swipe became a tap target instead (page arrows, sticky-note tabs, one-tap tiles).

Build: Node 22.13+ is needed (Expo SDK 58); the laptop now has Node 26. The APK is built locally with Gradle (`assembleRelease`, debug-signed, arm64), at no cost and without EAS.

### D-047 Supabase through a small fetch client, not supabase-js — Accepted

Sync needs four auth calls (sign in, sign up, refresh, password reset) and two data calls (`sync_push`, read `records` after a cursor). A ~250-line client on plain `fetch` does that the same way on the web, Android and in Node tests:

- no SDK, so no AsyncStorage, URL polyfill or auto-refresh timers to set up on React Native;
- the session is stored in device-local `meta`;
- it's tested against `MemoryServer` through a fake of Supabase's auth and REST endpoints, including token refresh, a 401 retry, a rejected refresh token, and two accounts staying apart.

If sync later needs Realtime or Storage uploads (vision board, D-028), revisit and add `@supabase/supabase-js` then.

