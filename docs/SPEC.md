# LifeOS — Product spec

Status: **Phase 0 approved 2026-12-18. Phase 1 (foundation) in progress.** Updated 2026-12-18 with the owner's platform and widget requirements (§0.1, §2.6).

## 0. Product direction

LifeOS is built **for the owner first**: their goals, habits, problem tree, books and routines, set up exactly as they described them. After that it becomes a product that anyone can use the same way, entering their own content through the same screens.

So every feature is built as a generic primitive the user fills in, never as something tied to the owner's data. The owner's personal setup is just data loaded into their account (`DECISIONS.md` D-035 to D-038). Multi-user work that only matters for selling (onboarding for strangers, store listing, billing) waits for Phase 9.

### 0.1 Platforms and widgets (owner, 2026-12-18)

LifeOS runs everywhere:

- as a **website**;
- as a **computer app** on Windows and macOS;
- as a **mobile app** on Android and iOS.

Anything you track can become a **widget**: a tracker, today's to-do list, the schedule, a habit, a goal, the "what now?" card. You add it yourself in the app and place it on your phone's home screen or your computer desktop. Widgets are data you create, like everything else; nothing about them is hardcoded.

**Priority order.** Your own devices come first: the OnePlus Nord CE3 (Android) and the Windows laptop. iOS and macOS share the same code from day one, but building and installing them needs Apple hardware or a paid Apple account, so they ship with the product phase (`DECISIONS.md` D-041 to D-045).

Sources: the brief (`docs/private/brief.md`) and the brain dump (`docs/private/brain-dump.txt`), both kept out of git (see `DECISIONS.md` D-003). Every part of the brain dump is classified in [`EXTRACTION.md`](EXTRACTION.md).

## 1. Who it's for and what "done" feels like

One person, on an Android phone (OnePlus Nord CE3) and a Windows laptop (later: anyone, on Android, iOS, Windows, macOS or the web), moving from final-year student to Data Engineer. Many goals, habits, skills and resources scattered across their head, screenshots and notes; they forget them, struggle to start, and lose time to Instagram.

LifeOS succeeds when, on an ordinary day, they:

1. glance at a widget (phone home screen or computer desktop) or the Today screen and know **what to do now**,
2. log things in **one tap** (instant, even offline),
3. press **"I can't start"** or **"I want to scroll"** instead of drifting, and
4. **watch progress roll up** from one finished concept to "Get a Data Engineer job".

Design principles: start-friendly over feature-rich; partial credit over all-or-nothing; gentle over nagging; data over hardcoding; private by default.

## 2. Requirements

Phase numbers refer to section 6. "Brief" = the build prompt; "Dump" = the brain dump.

### 2.1 Platform and data (non-negotiables)

| ID | Requirement | Source | Phase | Acceptance check |
|---|---|---|---|---|
| R-01 | Single source of truth for habits, goals, tasks, trackers, learning, resources, journal, finance and planning tools | Brief NN1, Dump | 1 | All of these live in one local database and one sync scope |
| R-02 | One codebase for Android, iOS, web and desktop (Windows, macOS); every device stays in sync | Brief NN2, Dump, owner 2026-12-18 | 1 (web, Android), 5 (desktop), 9 (iOS, macOS) | A change on the phone appears on the laptop after sync, and vice versa |
| R-10 | Works as a website, an installable computer app (Windows, macOS) and a mobile app (Android, iOS) | Owner 2026-12-18 | 1, 5, 9 | Each target installs and opens on the owner's data |
| R-03 | Offline-first: every log and edit works with no network; local data is never lost | Brief NN2 | 1 | Airplane-mode test: log 20 items, reconnect, all 20 reach the other device |
| R-04 | Everything editable in the UI — habits, goals, sections, trackers, timer sequences, quotes, journal templates, budget buckets, widgets, widget pages, library items — with no code changes | Brief NN3, Dump ("I don't want it hardcoded") | 1–8 | Each entity type has create / rename / reorder / delete in the app |
| R-05 | Full JSON export and import of all data and config | Brief NN3 | 1 | Export → wipe → import reproduces identical data (round-trip test) |
| R-06 | Zero ongoing cost, free tiers only, no AI subscription, no LLM calls | Brief NN4, Dump ("what if I don't have premium") | all | No paid service or LLM API in the dependency list or runtime |
| R-07 | Fast: logging a habit feels instant (< 100 ms to visual confirmation) | Brief NN5, Dump ("very, very efficient") | 2, 8 | Measured on the phone in a release build |
| R-08 | Private areas (journal, relationships, health, finance): optional biometric app lock; a setting hides sensitive areas from the widget and notification text | Brief NN7 | 3, 5, 8 | With "hide sensitive" on, no private text appears in widget or notifications |
| R-09 | Supabase free-tier pausing never loses data; the app reconnects gracefully | Brief stack | 1 | With the project paused, the app keeps working and shows a non-blocking "sync paused" note |

### 2.2 Start-friendly UX

| ID | Requirement | Source | Phase |
|---|---|---|---|
| U-01 | 1-tap logging everywhere (Today, habit list, widget, quick-log chips) | Brief | 2 |
| U-02 | Today answers "what do I do now?" with one suggested next action | Brief, Dump | 2 |
| U-03 | Quick-capture inbox reachable from anywhere (floating button, keyboard shortcut on laptop, Android app shortcut, widget tile); triage later into any type | Brief, Dump ("I forget… it slips my mind") | 2 |
| U-04 | Every habit has a minimum version that earns partial credit | Brief | 2 |
| U-05 | "Never miss twice" framing instead of shame-y streak resets | Brief | 2 |
| U-06 | Novelty: rotating quotes, "Surprise me" picks | Brief, Dump | 3–4 |
| U-07 | Gentle, configurable reminders: capped per day, quiet hours, never repeats a dismissed one | Brief | 3 |
| U-08 | "I can't start" button shows matching playbook cards (5-minute rule, terrible first draft, third-person self-talk…) with one-tap actions | Brief, Dump | 3 |
| U-09 | "I want to scroll" button: 90-second urge-surf screen, then 2–10 minute alternatives; urges resisted are logged and trended | Brief, Dump | 4 |

### 2.3 Goals and problem tree

| ID | Requirement | Source | Phase |
|---|---|---|---|
| G-01 | Goal tree of unlimited depth; node types vision / long-term / short-term / milestone / topic / concept / task; fields weight, status, due date, notes, links | Brief, Dump | 2 |
| G-02 | Progress rolls up: leaf task 0 or 100 %; parent = weighted average of its contributors | Brief NN6, Dump ("if I complete one concept, even the long-term progress bar improves") | 1 (logic), 2 (UI) |
| G-03 | A node linked to a habit gets progress from adherence vs target over a window | Brief | 1, 2 |
| G-04 | A node linked to a metric gets progress from current/target (₹ saved, books read…) | Brief | 1, 3 |
| G-05 | Goals screen: tree with progress bars plus an overview chart | Brief | 2 |
| G-06 | Problem tree: problems → causes → fixes; pick one to chip at daily; resolved branches collapse; progress shows the tree shrinking toward "none of these by end of 2027" | Brief, Dump | 7 |

### 2.4 Habits, programs, trackers, routines

| ID | Requirement | Source | Phase |
|---|---|---|---|
| H-01 | Schedules: daily, specific weekdays, N× per week | Brief, Dump (5 applications Mon–Fri) | 2 |
| H-02 | Kinds: checkbox, count, quantity + unit, duration | Brief | 2 |
| H-03 | Fields: target, time-of-day anchor, section, if-then cue, minimum version, temptation-bundle note, linked node, optional sub-steps | Brief, Dump | 2 |
| H-04 | Programs: staged progressions with advance criteria (walk → jog → run first; also reading ramp, LeetCode ladder, the 2-week attention reset) | Brief, Dump | 2 |
| H-05 | Habit grid history (rows = dates, columns = habits) | Brief, Dump (journal grid) | 2 |
| H-06 | A habit can complete itself from a tracker (water goal met) or a journal entry (gratitude written) | Derived from Dump (grid column "drink 3 litres") | 3 |
| H-07 | Law of 100: every habit shows its completion count toward 100 | Dump | 2 |
| T-01 | Metrics with units, daily targets, quick-add buttons (+250 ml) and charts; seeds: water, protein, fiber, iron-rich meals, sleep, steps, pages, books, LeetCode, applications, savings, screen time, urges resisted | Brief, Dump | 3 |
| T-02 | Sleep logged as bedtime → wake time and charted as bars | Brief, Dump (sleep page) | 3 |
| T-03 | Derived metrics computed from other data (books read from Library, applications from the habit) | Design | 3 |
| RT-01 | Routines: day blocks (morning / work / evening / night) grouping habits by section | Brief, Dump | 3 |
| RT-02 | Weekly Sunday reset checklist (list companies for the week, review goals, plan) | Brief, Dump | 3 |

### 2.5 Focus, library, journal, content, speaking

| ID | Requirement | Source | Phase |
|---|---|---|---|
| F-01 | Focus timer with editable sequences (50-40-30-20-10, Pomodoro 25/5, 5-minute start, Raymond Chandler 60) | Brief, Dump | 3 |
| F-02 | Pick the task/node before starting; sessions logged to it and count toward progress | Brief | 3 |
| F-03 | "Phone away" prompt, break suggestions (water, move), keep-awake option; works well on the laptop | Brief, Dump | 3 |
| L-01 | Library types: book, video, article, course, skill, rabbit hole, project idea, method; status backlog → in progress → done / dropped; link, tags, area, notes, collection | Brief, Dump | 4 |
| L-02 | Marking done requires "What I learned" (3 bullets, active recall) | Brief, Dump (active recall) | 4 |
| L-03 | Editable yearly reading target | Brief, Dump | 4 |
| L-04 | "Surprise me" picks a random backlog item for the daily 20-minute upskill | Brief, Dump | 4 |
| L-05 | Spaced-repetition review queue for items marked "remember this" | Brief, Dump | 4 |
| J-01 | Dated journal entries from editable templates: free write, 3 gratitudes, win tomorrow tonight, envy reflection, daily wins, weekly review, the 13 year-end prompts | Brief, Dump | 4 (13 prompts early, see 6) |
| J-02 | Win-tomorrow-tonight priorities become tomorrow's Top 3 on Today, with one marked as the frog | Brief, Dump | 4 |
| J-03 | In-app full-screen Journal mode with notebook pages and a real page-flip animation | Brief, Dump | 5 |
| C-01 | Quote and affirmation collections rotate on Today, the widget and notifications | Brief, Dump | 3 |
| C-02 | Playbook cards for every method in the brain dump, surfaced in context | Brief, Dump | 3 |
| S-01 | Speaking drill: random topic from a bundled, editable list of 300+ topics; 60/120 s timer; optional local audio recording; self-rating on fluency, filler words and structure | Brief, Dump | 4 |
| I-01 | Inbox: one text field anywhere; triage into any type later | Brief | 2 |

### 2.6 Widgets

Widgets are user-made: you pick what a widget shows, and the same widget can be placed on the phone home screen, the computer desktop or the website's widget window.

**Built early (2026-12-18/19), ahead of Phase 2:**

- the widget engine (12 types) with 6 looks (WG-09);
- the **Widgets** screen: quick-start suggestions, editor with live preview and look picker, reorder, delete;
- taps that work inside the previews;
- web **Pop out** and **Keep on top** windows;
- the **Android home-screen widget** (WG-04): three sizes in the launcher's widget list, a chooser when placed, **Add to home screen** from the app, taps that work on the home screen, page flipping in the journal book;
- "Hide private areas".

Still to come: desktop-pinned windows (Phase 5), iOS (Phase 9).

Home-screen widgets only take taps: Android doesn't let a widget be swiped or scrolled on every launcher. Everything a swipe would do is a tap (arrows and tabs to flip journal pages, one tap per habit or quick-add).

| ID | Requirement | Source | Phase |
|---|---|---|---|
| WG-01 | **Any tracked thing can be a widget.** Types: today's habits (all, a section, a routine or hand-picked), habit grid, any tracker (value vs target, quick-add buttons, last 7 days), to-do (today / Top 3 / inbox), today's schedule (timed items with a "now" line), goal progress (a node and its children), "what now?", quote of the day, **streak** (one habit's streak in a ring, tap to tick today, "never miss twice" when at risk), **countdown** (days left to a date, or in the year, with a progress ring), **tap board** (big one-tap buttons for habits and quick-adds), journal book (W-01–W-05) | Owner 2026-12-18/19 | 2 (engine + in-app), 5 (home screen / desktop) |
| WG-02 | Create, edit, reorder and delete widgets in the app (**Widgets** screen), with a live preview at each size (small, medium, large); "Make a widget" on any habit, tracker, goal or list | Owner 2026-12-18 | 2 |
| WG-03 | Interactive where the platform allows: tick a habit or to-do, +250 ml, open the app at the right screen | Owner, Brief | 2 (in-app, web), 5 (Android, desktop), 9 (iOS 17+) |
| WG-04 | **Phone home screen:** the Android widget picker offers LifeOS sizes; after placing one you choose which of your widgets it shows. iOS: the same through WidgetKit | Owner | 5 (Android), 9 (iOS) |
| WG-05 | **Computer desktop:** the desktop app opens any widget as a small frameless window pinned to the desktop (stays below other windows, remembers position and size, starts with the computer) | Owner | 5 |
| WG-06 | **Website:** any widget opens as a pop-out window, optionally always on top (Document Picture-in-Picture in Chrome/Edge) | Owner | 2 (built) |
| WG-07 | Widgets update within a second of a change while the app is running, and at least every 30 minutes otherwise (Android) or on the system's schedule (iOS) | Owner | 5 |
| WG-08 | Private areas show as "Private" in widgets when "hide sensitive areas" is on | Brief NN7 | 2 |
| WG-09 | Each widget has a look: **Match phone** (light/dark with the system), **Paper** (cream ruled notebook paper), **Ink** (dark), **Sunrise**, **Ocean**, **Forest** (gradients) | Owner 2026-12-19 ("get creative") | 2 (built) |

**The journal-book widget** (one widget type, from the brief):

| ID | Requirement | Source | Phase |
|---|---|---|---|
| W-01 | Looks like a journal page: paper texture, ruled lines, hand-drawn grid, handwriting-style font | Brief, Dump | 5 |
| W-02 | Setting: single page or two-page spread | Brief, Dump | 5 |
| W-03 | Flip pages inside the widget, using arrows/tabs (no real swipe on Android; buttons only on iOS 17+) | Brief, Dump | 5 |
| W-04 | Sticky-note bookmark tabs on the edge jump to a page; fixed pages first, then dated pages | Brief, Dump | 5 |
| W-05 | Pages: habit grid (green done, red missed, blank future; tapping today's cell toggles it), sleep tracker (bars from sleep to wake), affirmations, gratitude, to-do, today's plan, journal (opens the app) | Brief, Dump | 5 |
| W-06 | Respects "hide sensitive areas" | Brief NN7 | 5 |

### 2.7 Finance (manual only)

| ID | Requirement | Source | Phase |
|---|---|---|---|
| M-01 | Income entries (allowance, salary, other) | Brief, Dump | 6 |
| M-02 | Budget buckets as % of income; editable defaults; "not applicable to me" reroutes a bucket's share (e.g. housing → investing) | Brief, Dump | 6 |
| M-03 | Monthly close rolls unspent amounts into savings/investing | Brief, Dump | 6 |
| M-04 | Quick expense log | Brief | 6 |
| M-05 | Savings goals (e.g. emergency fund, education, family, a house) as metric-linked goal nodes | Brief, Dump | 6 |
| M-06 | Investments ledger (SIP, mutual funds, stocks; units/value updated manually) | Brief, Dump | 6 |
| M-07 | Debt tracker (e.g. a loan: balance, rate, payments) | Brief, Dump | 6 |
| M-08 | Purchase-decision flowchart as an interactive tool | Brief, Dump | 6 |
| M-09 | No bank or broker APIs, no investment-advice text | Brief | 6 |

### 2.8 Planning tools

| ID | Requirement | Source | Phase |
|---|---|---|---|
| PL-01 | Vision board (local images + captions) | Brief, Dump | **early slice** (see 6) |
| PL-02 | Ikigai: 4 overlapping circles with answers and named overlaps | Brief, Dump | 7 |
| PL-03 | Mandala 9×9: centre goal → 8 pillars → 64 actions; any action promoted to a habit or task in one tap | Brief, Dump | 7 |
| PL-04 | Problem tree (G-06) | Brief, Dump | 7 |
| PL-05 | Year in review | Brief | 7 |

### 2.9 Notifications, health, quality

| ID | Requirement | Source | Phase |
|---|---|---|---|
| N-01 | Local notifications only (no push server) | Brief | 3 |
| HG-01 | Tracks and reminds only: no medical advice, no dosing. Nutrition targets are left for the user to set | Brief | all |
| HG-02 | Iron: configurable reminder for iron-rich meals with a user-set "no tea/coffee within X hours" window | Brief, Dump | 3 |
| Q-01 | TypeScript strict, ESLint, Prettier | Brief | 1 |
| Q-02 | Unit tests for all domain logic; migration and sync tests | Brief | 1+ |
| Q-03 | A few Maestro end-to-end flows (run locally on the phone/emulator) | Brief | 2+ |
| Q-04 | GitHub Actions CI: typecheck, lint, test | Brief | 1 |

## 3. Screens

| Screen | Contents |
|---|---|
| **Today** (home) | Rotating quote · Top 3 (from last night's journal, frog first) · "Now" card · today's habits grouped by section with 1-tap logging and minimum-version long-press · big **Start focus** button · quick-log chips (water, protein, iron meal) · **I want to scroll** and **I can't start** buttons · capture box |
| **Goals** | Goal tree with progress bars, expand/collapse, drag to reorder/reparent · overview chart (area rings or top-level bars) |
| **Habits** | Grid history (dates × habits), per-habit detail with Law-of-100 count, program stage, adherence |
| **Trackers** | Metric cards with quick-add and charts; sleep bars |
| **Focus** | Sequence picker → task/node picker → running timer with phone-away prompt and break suggestions; history |
| **Library** | Collections, filters by type/status/area, Surprise me, review queue |
| **Journal** | Templates, dated entries, full-screen Journal mode with page flip |
| **Finance** | Month view (income, buckets, spent, remaining), expense quick-log, monthly close, savings goals, investments, debts, purchase check |
| **Tools** | Vision board · Ikigai · Mandala · Problem tree · Purchase check · Speaking drill · Year in review |
| **Settings** | Edit every entity type, journal templates, timer sequences, widget pages, reminders, export/import, app lock, hide sensitive areas, theme (incl. dark), display name |

Navigation: bottom tabs on the phone (Today, Goals, Habits, Focus, More), sidebar on the laptop. The capture button is on every screen.

## 4. Platform limits (said plainly)

| Limit | What LifeOS does instead |
|---|---|
| Android home-screen widgets can't do real swipe gestures | Page arrows and sticky-note tabs; tap-to-toggle cells |
| iOS widgets don't scroll; interactive only through buttons, iOS 17+ | Same arrows/tabs as buttons; toggles through App Intents |
| iOS and macOS builds need Apple tooling: a Mac with Xcode, or a cloud build (Expo EAS free tier) plus a paid Apple Developer account (US$99/yr) to install on devices or publish. That conflicts with zero cost | Code stays iOS/macOS-ready from day one; the builds ship in the product phase. Until then an iPhone/Mac uses the website or installed web app (no native widget) |
| Computer "desktop widgets" aren't one standard. Windows 11's Widgets board and macOS's desktop widgets each need their own native extension | The LifeOS desktop app draws its own widget windows: frameless, pinned below other windows, starting with the computer. Same look on Windows and macOS. Native macOS WidgetKit desktop widgets can come with the iOS build |
| On the website, only one browser tab can open the local database at a time | A second tab offers "Use LifeOS here", which moves it there. Pop-out widget windows don't need the database: they render what the open tab sends them |
| Unsigned desktop apps show a warning on first install (Windows SmartScreen, macOS Gatekeeper) | Fine for personal use ("More info → Run anyway"). Code-signing certificates are a product-phase cost |
| No push server means laptop notifications fire only while the web app is open | The phone is the reminder device; the laptop shows in-app nudges |
| LifeOS can't detect or block Instagram | The "I want to scroll" button and widget tile are the intervention; pair them with your phone's built-in app timer for Instagram (Digital Wellbeing / Screen Time) |
| Browsers can evict web storage | Request persistent storage, keep the phone and Supabase as additional copies, and auto-export a weekly JSON backup |
| Screen time and steps can't be read automatically without extra permissions and integrations | Manual entry (copy from Digital Wellbeing) |
| OnePlus/OxygenOS battery optimisation can delay or drop notifications and background widget updates | First-run checklist asks you to set LifeOS's battery usage to "Allow background activity" / unrestricted |

## 5. Non-goals

No bank/broker APIs. No LLM or AI calls. No push server. No social features or sharing. No multi-user onboarding before Phase 9 (the architecture is multi-user-ready now). No medical, dosing or investment advice. No calendar sync, step-counter integration or app blocking unless asked later.

## 6. Phases

Each phase ends with typecheck, lint and tests passing, a short summary, a commit, and a stop for approval.

| Phase | Scope | Proposed acceptance |
|---|---|---|
| 0 Discovery | This spec, extraction, seed preview, architecture, decisions, CLAUDE.md | You approve, answer the questions |
| 1 Foundation | Repo, tooling, CI, schema + migrations, repository layer, in-memory store, sync, auth, seed loader, export/import | Tests for rollup, adherence, sync merge, migrations, export round-trip; app boots on phone and laptop with seeded data |
| **1.5 Early slice** (confirmed) | Vision board + 13 year-end prompts (journal template runner) | Usable on phone and laptop by **~26 Dec 2026** |
| 2 Core loop | Today, Goals tree, Habits (incl. programs), Inbox, **widget engine + Widgets screen + web pop-out widgets** | Log a habit offline in < 100 ms; finishing a concept moves every ancestor's bar; any habit/tracker/to-do/goal can be made into a widget and used in a pop-out window |
| 3 | Trackers, Routines/Sunday reset, Focus timer, Notifications, Quotes/Playbook | |
| 4 | Journal, Library (+ spaced repetition), Speaking drill, Anti-scroll | |
| 5 | **Android home-screen widgets** (every widget type, incl. the journal book) + **desktop app for Windows** (Tauri) with desktop widget windows, tray, start-with-computer, quick-capture shortcut + in-app Journal mode | Your widgets on the Nord CE3 home screen and the laptop desktop, interactive |
| 6 | Finance | |
| 7 | Ikigai, Mandala, Problem tree, Year in review | |
| 8 | Polish: performance, accessibility, empty states, onboarding, release builds, README | |
| 9 Productization (later) | **iOS app + iOS widgets (WidgetKit), macOS desktop app build (+ native macOS widgets)**, onboarding for new users (start blank, or from a starter kit), account deletion, content licensing review, app name, store listings (Play Store, App Store, Microsoft Store), code signing, commercial hosting/backend tiers, analytics with consent, billing if any | Only after the owner's version is in daily use |

Why the slice moves: the brief says to ship the vision board and year-end prompts right after Phase 2 if Phase 7 won't land by ~28 Dec. Today is 18 Dec, so Phase 7 won't. Phase 2 is also big, and both features only need the Phase 1 foundation, so they land right after Phase 1.

## 7. Answers recorded

Phone: OnePlus Nord CE3 (Android, OxygenOS) → Android first; iOS/macOS follow in the product phase (D-041). Code: the existing GitHub repo `uthrahh/Luma`. Early slice: yes. Notion Books: imported. Extra encryption: not chosen → database rules + app lock (recommended default). Details in `DECISIONS.md` D-030 to D-034.
