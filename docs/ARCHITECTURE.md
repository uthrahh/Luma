# LifeOS — Architecture

Status: **Phase 0 approved 2026-12-18; Phase 1 in progress.** Versions were checked against npm on 2026-12-18. Items marked *(spike)* get verified with a small prototype before the phase that depends on them.

## 1. Shape of the system

```
 ┌──────── Device (phone, browser, or desktop app) ─────────────────┐
 │                                                                   │
 │  React Native UI (Expo Router)                                    │
 │        │ reads (sync, instant)        ▲ re-render                 │
 │        ▼                              │                           │
 │  In-memory store (Zustand) ── domain logic (pure TS, tested)      │
 │        │ write-behind                                             │
 │        ▼                                                          │
 │  Repository layer ──► SQLite (expo-sqlite; WASM + OPFS on web)    │
 │        │                    ▲                                     │
 │        ▼                    │ pull                                │
 │  Outbox ──────► Sync engine ┘                                     │
 │                     │  ▲                                          │
 │  Widget snapshots ◄─┘  │  → home screen, desktop, pop-out windows │
 └─────────────────────── │ ──────────────────────────────────────────┘
                         │ HTTPS, only when online and signed in
                ┌────────▼─────────┐
                │ Supabase (free)  │  Postgres + RLS · Auth · Storage
                └──────────────────┘
```

The local database is the source of truth on each device. Supabase is a replica that lets devices meet. With no network or no account the app works fully; sync only adds a second device and an off-device copy.

## 2. Stack

| Concern | Choice | Version | Why (details in `DECISIONS.md`) |
|---|---|---|---|
| App framework | Expo + React Native + Expo Router, TypeScript strict | SDK 58 (`expo` 58.1.4, `expo-router` 58.1.1) | One codebase: Android, iOS, web (laptop) |
| Local DB | expo-sqlite (native SQLite; WASM `wa-sqlite` + OPFS on web) | 58.0.19 | Same SQL, schema and migrations everywhere (D-004) |
| Data shapes / migrations | Zod schemas per record kind + small hand-written SQL migrations | zod 4.6 | One generic record store (D-040) |
| Read model | Zustand store hydrated from SQLite | — | Sub-100 ms logging (D-006) |
| Sync + auth | Supabase (Postgres, Auth, RLS, Storage) through a small fetch client (`packages/data/src/supabase.ts`, D-047) | — | Free tier; custom outbox + LWW sync (D-007) |
| Widget engine | `packages/domain/src/widgets.ts`: widget definitions → platform-neutral snapshots | — | One engine, many renderers (D-042) |
| Android widget | `react-native-android-widget` | 0.26.1 | JSX → RemoteViews, click handlers in headless JS |
| iOS / macOS widget | `@bacons/apple-targets` + SwiftUI WidgetKit + App Intents | 5.0.0 | Product phase: needs a Mac or EAS cloud build + Apple Developer account (D-044) |
| Desktop app | Tauri 2 shell around the web build (`@tauri-apps/cli` 2.13), `@tauri-apps/plugin-sql` (native SQLite), autostart, global shortcut | 2.13.1 | Windows first, macOS later; small and light enough to keep widget windows open all day (D-043) |
| Notifications | `expo-notifications` (local only) | 58.1.12 | No push server |
| App lock | `expo-local-authentication` | 58.0.3 | Fingerprint/face/device PIN |
| Animation | `react-native-reanimated` | 4.8.1 | Page flip, progress bars |
| Charts | Custom components on `react-native-svg` | — | Light on web; victory-native needs Skia (D-015) |
| Tests | Vitest (domain + data), Maestro (end-to-end, local) | — | D-017 |
| Web hosting | Vercel Hobby (free) with COOP/COEP headers + service worker | — | D-019 |
| Android release | Local Gradle build (JDK 21 + Android SDK already on this laptop) | — | Zero cost, no build quota (D-018) |

## 3. Repository layout (created in Phase 1)

```
LifeOS/
├── apps/
│   └── app/                    Expo app (Android, iOS, web)
│       ├── app/                Expo Router routes: (tabs)/today, goals, habits, focus, more/…
│       ├── src/
│       │   ├── components/     Presentational only — no business logic
│       │   ├── features/       Screen-level containers per feature (today/, goals/, …)
│       │   ├── store/          Zustand slices + selectors (thin; calls domain)
│       │   ├── platform/       Notifications, app lock, file system, keep-awake adapters
│       │   └── widget/         Android widget task handler + page renderers; snapshot writer
│       └── targets/widget/     iOS WidgetKit target (only if iPhone)
├── packages/
│   ├── domain/                 Pure TypeScript, zero React/IO: rollup, adherence, streaks,
│   │                           schedules, programs, spaced repetition, finance maths,
│   │                           timer engine, quote rotation, "now" picker, export schema
│   └── data/                   record store, kinds (Zod), migrations, sync engine,
│                               seed loader, export/import — runs against an injected
│                               SQLite driver so tests run in Node
├── seed/                       Generic seed JSON (tracked)  ·  seed/private/ (git-ignored)
├── supabase/                   SQL migrations: tables, RLS, sync functions
├── docs/                       SPEC, ARCHITECTURE, DECISIONS, EXTRACTION  ·  docs/private/ (git-ignored)
└── .github/workflows/          ci.yml (typecheck, lint, test) · keepalive.yml
```

## 4. Data model

### 4.1 Conventions on every synced table

| Column | Type | Meaning |
|---|---|---|
| `id` | text (UUID) | v4 for user-created rows; **v5 (deterministic)** for seed rows and per-day logs (see 4.3) |
| `created_at` / `updated_at` | integer (ms since epoch, UTC) | `updated_at` is a hybrid logical clock value — never goes backwards on a device |
| `deleted_at` | integer, nullable | Soft delete; rows are never hard-deleted by sync |
| `device_id` | text | Last writer; breaks `updated_at` ties deterministically |
| `user_id` | uuid (server only) | Set by the server from the JWT; RLS key |

Calendar days are stored as local `YYYY-MM-DD` strings (the day you lived), never as timestamps. Weekdays are ISO 1 = Monday … 7 = Sunday.

### 4.2 Entities

```mermaid
erDiagram
  area ||--o{ section : groups
  area ||--o{ node : tags
  node ||--o{ node : "parent_id (tree: goal | problem)"
  node }o--o| metric : "metric-linked progress"
  habit }o--o| node : "contributes to"
  habit }o--|| section : "in"
  habit ||--o{ habit_log : "one row per day"
  habit ||--o| program : "staged by"
  program ||--o{ program_stage : has
  metric ||--o{ metric_log : "append-only"
  routine ||--o{ routine_item : has
  routine_item }o--|| habit : references
  library_collection ||--o{ library_item : holds
  library_item ||--o{ review_card : "remember this"
  journal_template ||--o{ journal_entry : shapes
  journal_entry ||--o| day_plan : "feeds tomorrow's Top 3"
  quote_collection ||--o{ quote : holds
  timer_sequence ||--o{ focus_session : runs
  focus_session }o--o| node : "logged to"
  finance_bucket ||--o{ expense : categorises
  month_close }o--|| finance_bucket : "allocates"
  planning_doc ||--o{ vision_item : "vision board"
```

| Group | Tables | Notes |
|---|---|---|
| Structure | `area`, `section`, `setting` | Areas carry `is_private`, colour, icon |
| Trees | `node` | `tree` = `goal` \| `problem`; `type`, `parent_id`, `weight`, `status` (active/done/dropped/paused/resolved), `due_on`, `notes`, `links` (JSON), `metric_id` + `metric_target` + `metric_baseline`, `progress_override`, `sort` |
| Habits | `habit`, `habit_log`, `program`, `program_stage` | Habit: schedule (JSON), kind, target, unit, anchor, section, cue, minimum (text, value, credit), temptation bundle, steps (JSON), `node_id`, `auto_from` (JSON), launch action. Log: `habit_id`, `day`, `value`, `level` (full/minimum/skipped) |
| Trackers | `metric`, `metric_log` | Metric: unit, kind (number/time_range), daily target, direction, aggregation, quick-add, `source` (JSON for derived metrics). Log: `day`, `value`, `start_at`, `end_at` |
| Routines | `routine`, `routine_item` | Day blocks and the weekly Sunday reset |
| Today | `day_plan`, `inbox_item`, `daily_pick` | Day plan: Top 3 items + frog + done flags, one row per day |
| Library | `library_collection`, `library_item`, `review_card` | Item: type, status, url, tags, area, notes, `learned` (JSON, 3 bullets), `remember`. Card: SM-2-lite fields (`due_on`, `interval`, `ease`, `reps`, `lapses`) |
| Journal | `journal_template`, `journal_entry` | Template fields are JSON (text/list/rating/checklist/pick, `feeds`, `promoteTo`); entries store field values as JSON |
| Content | `quote_collection`, `quote`, `playbook_card` | Cards carry `triggers` and an optional one-tap action |
| Focus | `timer_sequence`, `focus_session` | Segments JSON; session links to node and/or habit |
| Anti-scroll / speaking | `urge_log`, `speaking_topic`, `speaking_session` | Recordings stay on the device (not synced) |
| Finance | `finance_bucket`, `income`, `expense`, `month_close`, `investment`, `investment_update`, `debt`, `debt_payment`, `decision_tree` | Amounts in paise (integers) to avoid float errors |
| Planning | `planning_doc`, `vision_item` | `planning_doc.kind` = ikigai \| mandala \| year_review; Mandala cells store promoted habit/node ids |
| Widget / reminders | `widget_page`, `reminder` | Reminder config syncs; scheduling happens per device |
| Safety net | `conflict_copy` | Losing versions of long text from LWW merges (see 5.4) |
| Local only (never synced) | `outbox`, `sync_state`, `device_setting`, `media` | Device settings: widget spread, app lock, hide-sensitive override |

### 4.3 Deterministic ids

Some rows get a UUID v5 instead of a random one:

| Row | v5 name |
|---|---|
| Seed rows | `seed:<kind>:<key>` (unique per account because the server key is `(user_id, id)`) |
| Daily habit logs | `habit_log:<habit_id>:<day>` |
| Day plans | `day_plan:<day>` |

If the phone and laptop both seed while offline, or both tick "Read" for the same day before syncing, they produce the **same id**. The second write merges by last-writer-wins instead of creating a duplicate.

Metric logs (each +250 ml tap) are append-only rows with random ids, so concurrent taps on two devices simply add up and never conflict.

### 4.4 Accounts, tenancy and seed layers

LifeOS is personal-first but multi-user-ready (`DECISIONS.md` D-035 to D-037).

- **Server:**
  - Every table has `user_id` and RLS `user_id = auth.uid()`.
  - No table, function or bucket is shared between users.
  - Storage paths are `<user_id>/…` with matching policies.
- **Device:** one SQLite file per account (`lifeos-<userId>.db`) plus `lifeos-guest.db` before sign-in.
  - On first sign-in the guest database is adopted by the account.
  - Switching accounts opens a different file, so data can't mix.
- **Seed layers:**
  1. The **starter kit** (`seed/*.json`) is bundled and loaded into each new account.
  2. The **personal setup** (`seed/private/*.json`) is packed locally into one JSON file and imported once through Settings → Import, then synced to the account's other devices. It is never part of an app or web bundle.
- **Seed loader:** one routine for both layers. Keys become deterministic UUID v5 ids, so re-importing updates rather than duplicates.
- **Server primary keys are `(user_id, id)`.** Two users can hold the same deterministic id (the same starter quote, the same `day_plan:<day>`) without colliding, and guest data needs no re-keying when an account adopts it.

## 5. Sync

### 5.1 Write path

1. The UI calls a store action, which updates memory and re-renders. This is the < 100 ms path.
2. The repository writes the row to SQLite and appends `{table, id}` to `outbox` in the same transaction.
3. The sync engine (debounced ~2 s, plus on app foreground and when connectivity returns) pushes the outbox in batches.

### 5.2 Push

The client calls one Postgres function per batch, `sync_push(rows jsonb)`. For each row it runs:

```sql
insert … on conflict (user_id, id) do update set … 
where (excluded.updated_at, excluded.device_id) > (t.updated_at, t.device_id)
```

`user_id` always comes from `auth.uid()`, never from the client payload. So the server keeps the newer version of each row. Outbox entries are deleted only after the server acknowledges them.

### 5.3 Pull

Every server row has `server_seq bigint`, assigned from a sequence by trigger on insert/update. Pushes take a per-user advisory lock, so sequence order equals commit order and a cursor can never skip a row. The client stores the highest `server_seq` it has seen and asks for rows with `server_seq > cursor`. It pulls before it pushes, so a conflict is resolved on the device that has the losing local edit. Incoming rows are applied locally with the same "newer wins" rule. Soft deletes travel like any other update.

### 5.4 Conflict behaviour

| Situation | Result |
|---|---|
| Same row edited on two devices while offline | The later `updated_at` wins (ties: higher `device_id`) — per row, not per field |
| Losing version was long text (journal entry, notes, library "what I learned") | Saved to `conflict_copy` and shown as "Another version was kept — review", never silently discarded |
| Habit ticked for the same day on both devices | Same deterministic id → merge, one log |
| +250 ml water on both devices | Two append-only rows → both count |
| Row deleted on one device, edited on the other | Whichever happened later wins; a delete is just an update with `deleted_at` |
| Device clock wrong | The hybrid logical clock keeps each device monotonic. A badly skewed clock can still win a merge; the conflict copy limits the damage |

### 5.5 Auth and first sync

- The app opens straight into local data. No account is needed.
- **Settings → Sync** offers email + password sign-in, account creation and password reset (Supabase Auth). On first sign-in on a second device, both datasets merge using the rules above; seed rows dedupe through deterministic ids.
- The session (access + refresh token) is kept in the device-local `meta` table, next to the data it unlocks. The client refreshes the access token a minute before it expires, and once more on a 401. A refresh token the server rejects signs the device out; local data stays.
- **One account per device:** the first account to sign in is remembered (`meta.sync_account`). Another account can't sign in on that device, so two people's data never merge by accident.
- **When sync runs** (`apps/app/src/lib/sync.ts`): on opening the app, when it comes back to the front, 2 s after a local change, and every 60 s while it's in front. Home-screen widget taps made while the app is closed sync the next time it opens. With no connection it shows "Offline" and keeps the outbox.
- RLS on every table: `user_id = auth.uid()` for select, insert, update and delete. Sync functions are `security invoker`, so RLS applies.

### 5.6 Free-tier pausing

Supabase pauses free projects after a week without activity; this happened to the previous project. Three layers:

- **Normal use keeps the project awake**, because the app syncs whenever it's used.
- **`keepalive.yml`** (GitHub Actions cron, every 3 days) makes one cheap authenticated read.
- **If the project is paused anyway**, sync calls fail. The app keeps working locally, the outbox keeps growing (nothing is dropped), and a quiet banner says "Sync paused — restore the project in Supabase". Everything flushes once it's back.

### 5.7 Local data is never lost

- Migrations run inside a transaction, after an automatic JSON export to the device (last 5 kept).
- Weekly automatic export to device storage (last 4 kept) plus manual export anytime.
- On web: `navigator.storage.persist()` is requested at first run, and the export reminder is more frequent because browsers can still evict data.

## 6. Web specifics

**One tab owns the database.** OPFS gives one open handle per file, so a second tab can't open SQLite while the first has it.

- The tab that holds the Web Lock `lifeos-db` owns the database.
- Any other tab shows "LifeOS is open in another tab — Use LifeOS here". Choosing it posts a request on a `BroadcastChannel` (tagged with the sender, because a channel also delivers to the sender's own page).
- The owner finishes any write in progress, then **reloads**. Closing the connection doesn't free the files, because expo-sqlite's web worker keeps its access handles; unloading the page frees them and releases the lock.
- The new tab waits for the lock, then retries opening for up to 5 s while the old worker shuts down (D-045).
- Pop-out widget windows never open the database (§9).


- **Database:** expo-sqlite's web build uses `wa-sqlite` in a worker with OPFS persistence. It needs a cross-origin-isolated page: the host must send `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless` (from the package's own documentation). Set in `vercel.json` and in Metro dev middleware.
  - Consequence: YouTube embeds won't load inside the app, so links open in a new tab, which is the plan anyway.
  - *(spike)* Safari support for `credentialless` has lagged behind Chrome. It's fine for Chrome/Edge on Windows, and only matters if you'd use LifeOS in Safari.
- **Offline web:** a Workbox service worker precaches the app shell and the WASM file, so the laptop app opens with no network.
- **Installable:** web manifest, so it installs as an app from Chrome/Edge (its own window, taskbar icon).
- **Keyboard:** `N` opens quick capture, `/` searches, `F` starts focus.

## 7. Progress rollup

All of this lives in `packages/domain`. It's pure, deterministic and unit-tested.

```
progress(node):                               -> number in [0,1] or EXCLUDED
  if node.status in {dropped, paused}: return EXCLUDED
  if node.status in {done, resolved}:  return 1
  if node.progress_override != null:   return override
  parts = []
  for child in children(node):              p = progress(child); if p != EXCLUDED: parts += (child.weight, p)
  for habit in habits linked to node:       a = adherence(habit, window=28d); if a != EXCLUDED: parts += (habit.weight, a)
  if node.metric_id:                        parts += (node.metric_weight, metricProgress(node))
  if parts is empty:                        return 0   // open leaf task, or empty container
  return Σ(w·p) / Σ(w)
```

**Adherence:**

- *Opportunities* are the scheduled days in the window. For N×/week habits, each full ISO week counts N, and the current week is prorated. Today counts only once it's logged, so an unfinished morning isn't punished.
- *Credit* per day is 1 for full, `minimum.credit` (default 0.5) for the minimum version, and 0 for none, capped at the opportunities.
- adherence = credit / opportunities. A habit with no opportunities yet is excluded rather than counted as 0.
- In a program, the target comes from the current stage.

**Metric progress:** `clamp((current − baseline) / (target − baseline), 0, 1)`, inverted for `lower_better` metrics such as a loan balance. A metric with no target set is excluded.

**Never miss twice (streaks):**

- The chain counts kept scheduled days, including minimum-version days.
- One miss keeps the chain and shows "missed once — don't miss twice". Two consecutive misses end it.
- Every habit also keeps its lifetime Law-of-100 count, which never resets.

**Performance:**

- Nodes are indexed by parent in memory.
- A full recompute is O(nodes + habit-days in window). That's under a millisecond for the seeded ~300 nodes.
- After a single log, only the ancestors of the affected nodes are recomputed.
- Reparenting is cycle-checked in the domain layer before it reaches the database.

## 8. Today's "what now?"

The "now" picker is deterministic, so the user can always tell why something was suggested. The first rule that matches wins:

1. The frog from tonight's Top 3, if it isn't done.
2. An undone habit whose time anchor covers now (morning / work / evening / night windows, editable).
3. The next undone Top 3 item.
3b. An undone "anytime" habit. It sits below Top 3, or it would always win rule 2.
4. A due spaced-repetition review if the queue has 5 or more items.
5. "Start a focus session on ⟨highest-weight active node with the lowest progress⟩".

A "not now" button skips to the next suggestion for 2 hours.

## 9. Widgets

### 9.1 Model: definitions → snapshots → renderers

- **Definition** (record kind `widget`, user data, D-042):
  `{ name, type, size, config, theme }`.
  - `type` is one of `habits`, `habit_grid`, `tracker`, `todo`, `schedule`, `goal`, `now`, `quote`, `streak`, `countdown`, `tap_board`, `journal_book`.
  - `theme` is one of `auto`, `paper`, `ink`, `sunrise`, `ocean`, `forest`. Each renderer maps it to the same palette (`apps/app/src/widgets/themes.ts`); `auto` renders light and dark versions and the system picks.
  - `config` names what it shows (which habits, which tracker, which goal, …).
  - New types are added in code; new widgets are made by the user.
- **Snapshot** (computed, never stored as truth): a small JSON object built by the pure function `buildWidgetSnapshot(definition, data, today)` in `packages/domain`.
  - It is made of generic **blocks**: `checklist`, `metric`, `progress`, `grid`, `timeline`, `text`, `hero` (a big number in a ring), `tiles` (big tap buttons), `pages` (journal tabs).
  - Each renderer only has to draw these 9 block kinds, so every widget type works on every platform as soon as its blocks do.
  - Items carry **actions**: `toggle_habit`, `log_metric`, `complete_task`, `open` (a deep link such as `lifeos://goals/<id>`), `flip_page`.
  - `flip_page` changes only what one placed widget shows, so renderers handle it themselves (Android stores the page per home-screen widget in device-local `meta`; previews and web windows keep it in memory). It never touches user data.
- **Renderers** draw snapshots: the in-app preview, the web pop-out window, Android home-screen widgets, desktop widget windows, and later iOS/macOS WidgetKit.
- **Actions** run through one function, `applyWidgetAction(store, action)` in `packages/data`. It does the same write the app makes for the same tap, so widget taps get the same deterministic ids, outbox entries and sync.

### 9.2 Refresh

- The app recomputes snapshots for every widget after any change to the kinds a widget depends on, debounced to about 300 ms.
- It then publishes them to the platform channel:
  - in-app: re-render;
  - web: `BroadcastChannel('lifeos-widgets')`;
  - Android: `requestWidgetUpdate`;
  - desktop: a Tauri event;
  - iOS: write to the App Group and call `WidgetCenter.reloadTimelines`.
- **Day rollover:** snapshots carry `day`; renderers request a refresh when the local day changes. Android also gets a 30-minute periodic update.
- **Privacy:** items from private areas become "Private" when "hide sensitive areas" is on. The snapshot builder does this, so no renderer can leak.

### 9.3 Web pop-out widgets

- `/widget/<id>` renders one widget to fill its window. The root layout skips the database for this route.
  - **Pop out:** `window.open` sized to the widget.
  - **Keep on top** (Chrome/Edge): a Document Picture-in-Picture window containing an iframe of `/widget/<id>`. It floats over other apps.
- The window asks the owning tab for snapshots over `BroadcastChannel('lifeos-widgets')` (a hello every 10 s) and posts taps back. The owner applies them with `applyWidgetAction` and answers with a fresh snapshot (measured: 68 ms round trip, production build).
- The owner only rebuilds snapshots while a window has said hello in the last 25 s, so having no windows open costs nothing.
- With no LifeOS tab open, the window shows the last snapshot (kept in `localStorage`) and "Not updating. Open LifeOS in a tab."

### 9.4 Android home screen (`react-native-android-widget`)

- **Widget sizes:** one provider per size (small 2×2, medium 4×2, large 4×4) appears in the launcher's widget picker.
Code: `apps/app/src/widgets/` (`android-host.tsx`, `android-render.tsx`, `ConfigureWidget.tsx`, `themes.ts`, `svg.ts`), registered from the app entry `apps/app/index.ts` before Expo Router starts.

- **Widget sizes:** one provider per size (`LifeOSSmall` 2×2, `LifeOSWide` 4×2, `LifeOSLarge` 4×4, all resizable) appears in the launcher's widget picker. The snapshot size follows the space the launcher actually gives the widget.
- **Choosing what to show:** placing a provider opens `ConfigureWidget`, listing your widget definitions plus four starters. The choice is stored per Android widget id in device-local `meta` (`placed_widget:<appWidgetId>`), never synced, because widget ids belong to one phone. Long-press → reconfigure changes it later.
- **Add to home screen** (in the app): `requestPinWidget` for the widget's size. The app first stores a short-lived "pending pin" (5 minutes); the new home-screen widget binds to it on `WIDGET_ADDED`, and the chooser lists it first.
- **Rendering:** JSX (`FlexWidget`, `TextWidget`, `SvgWidget`, `OverlapWidget`) per block kind. Rings are SVG arcs, gradients use `backgroundGradient`, and the Paper look puts an SVG of slightly wobbly ruled lines and a margin under the content. Lists are capped to what fits.
- **Taps:** they run the widget task handler (headless JS in the app process). It shares the app's open store (`sharedStore()`), calls `applyWidgetAction` (or stores the page for `flip_page`), re-renders that widget, then redraws all placed widgets because one tap can show in several. Sync happens the next time the app runs.
- **While the app runs:** `useHomeScreenWidgets` redraws placed widgets 400 ms after any store change and when the app goes to the background.
- **Journal book:** arrow buttons and sticky-note tabs flip pages.
- **Can't do:** swipe gestures, page-flip animation, scrolling on every launcher. Fonts come only from bundled files, so the system serif and handwriting fonts aren't available yet.

### 9.5 Desktop app and desktop widgets (Tauri 2)

- The desktop app is the web build inside Tauri's system webview (WebView2 on Windows, WKWebView on macOS).
  - Data uses **native SQLite** through `@tauri-apps/plugin-sql`, behind the same `SqlDriver` interface (D-043). The single-tab OPFS limit doesn't apply.
- **Main window:** the full app. Closing it keeps LifeOS running in the system tray.
- **Widget windows:** each placed widget is a small window loading `/widget/<id>`.
  - Window options: frameless, transparent, `alwaysOnBottom` (sits on the desktop under other windows), `skipTaskbar`, and a remembered position and size.
  - Snapshots and actions go over Tauri events to the main window's store, so there's one store and no second copy of the data.
- **Extras:** start with the computer (`plugin-autostart`), a global quick-capture shortcut (`plugin-global-shortcut`), local notifications.
- *(spike, start of desktop work)*: Rust toolchain + WebView2 build on this laptop; `alwaysOnBottom` behaviour on Windows 11 when "Show desktop" is pressed; memory with 5 widget windows open (target < 150 MB total).

### 9.6 iOS and macOS (product phase)

- One SwiftUI WidgetKit extension via `@bacons/apple-targets`, sharing an App Group with the app.
  - The app writes snapshots to the App Group and reloads timelines.
  - A configurable widget (App Intent configuration) lists your widget definitions as `AppEntity` choices.
  - Buttons run App Intents (iOS 17+). They write the action to a small queue in the App Group, update the snapshot optimistically, and the app applies the queue through `applyWidgetAction` on next launch or background refresh.
- macOS desktop widgets come from the same extension in a Mac build of the app.
- Building needs a Mac with Xcode or an EAS cloud build; installing on devices needs the Apple Developer Program (D-044).

### 9.7 In-app Journal mode

Full-screen notebook with the same pages, a real 3D page-curl flip (Reanimated), and swipe gestures. It's the "everything the widget can't do" version.

## 10. Notifications and reminders

- **Phone:** `expo-notifications` schedules local notifications from `reminder` rows, re-planned whenever reminders or habits change and on app start.
  - The policy is enforced in `domain`: maximum per day, quiet hours, skip if already done or on track, never re-fire a dismissed reminder the same day.
- **Laptop:** Web Notifications fire only while the app is open.
- **Privacy:** notification text from private areas becomes generic ("Time for your evening check-in") when "hide sensitive" is on.

## 11. Privacy and security

- RLS on every Supabase table. The anon key is the only key in the client; the service-role key is never used by the app.
- App lock on mobile (biometric or device PIN) after a configurable idle time. On web, an optional local passcode; it's weaker and documented as such.
- Areas marked private (Health, Mind, Finance, Relationships by default) are hidden from the widget and notification text.
- Export files are plain JSON and the export screen says so. Store them somewhere private.
- Encryption at rest: native SQLite can use SQLCipher (supported by expo-sqlite with a custom build). Whether to enable it, or to end-to-end encrypt journal text before sync, is open question 4.
- Speaking recordings and vision-board originals stay on the device. Vision-board images sync through a private Supabase Storage bucket as compressed copies (D-028).

## 12. Performance budget

| Interaction | Budget | How |
|---|---|---|
| Habit tap → visual tick | < 100 ms (target < 16 ms) | In-memory update first, SQLite write-behind |
| Cold start to Today (phone, release) | < 1.5 s | Hydrate the last 400 days of logs; older logs load on demand |
| Goal tree recompute after a log | < 5 ms | Ancestor-only recompute |
| Widget tap → re-render | < 1 s (in-app/web/desktop: < 100 ms) | Headless handler on Android; event round-trip on desktop and web |
| Snapshot rebuild for all widgets | < 10 ms | Pure function over the in-memory read model |

## 13. Testing

- **`packages/domain` (Vitest):** rollup, adherence (every schedule type, minimum credit, programs), never-miss-twice streaks, metric progress (incl. lower-better), "now" picker, reminder policy, spaced-repetition scheduling, finance (bucket reroute, monthly close, paise rounding), quote rotation, timer engine.
- **`packages/data` (Vitest against Node SQLite):**
  - Every migration from an empty database and from each previous version, on fixture data, verifying no rows are lost.
  - Repository CRUD; export → import round-trip.
  - Seed idempotence (seeding twice changes nothing).
  - Sync merge rules, using two simulated devices and a fake server.
- **Maestro (local):** log a habit offline; finish a concept and watch the ancestor bars; capture → triage; complete a focus sequence.
- **CI (GitHub Actions):** typecheck, lint, unit tests on every push. Maestro needs an emulator, so it runs locally, not in CI.

## 14. Environments and delivery

| Environment | Where | Data |
|---|---|---|
| Dev | `npx expo start` (phone via dev build, laptop via web) | Local + a dev Supabase project or the main one under a separate user — decided in Phase 1 |
| Laptop | Vercel (free) web app, installed as a PWA | Main Supabase project |
| Phone (OnePlus Nord CE3) | Android release APK built locally with Gradle (`npx expo run:android --variant release`), installed over USB with `adb` or by copying the APK | Main Supabase project |
| Laptop app (Windows) | Tauri build (`.msi`/`.exe` installer) made locally; unsigned for personal use | Main Supabase project |
| iPhone / Mac (product phase) | EAS cloud build or a Mac with Xcode; TestFlight / App Store | Main Supabase project |

On OxygenOS, set LifeOS's battery usage to allow background activity, or notifications and widget refreshes can be delayed (D-039).

Secrets: only the Supabase URL and publishable key are in the app (public by design, protected by RLS). They come from `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_KEY`, with the project's own values as defaults in `apps/app/src/lib/sync.ts` so the Vercel and APK builds need no extra setup. The service-role key is never in the app or the repository.
