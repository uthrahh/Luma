# LifeOS

A personal, offline-first life planner for phone and laptop: habits, nested goals with rolling-up progress, trackers, focus timer, journal, library, finance and planning tools, plus a home-screen journal widget.

**Status:** Phase 1 (foundation) in progress.

- **Done:** data layer, sync engine, the web app shell, user-made widgets (web pop-out and Android home screen).
- **Next:** live sync.
- **Plan:** [docs/SPEC.md](docs/SPEC.md).

This repository used to hold **Luma**, an earlier Next.js version. Its code is preserved at the tag [`luma-v1`](https://github.com/uthrahh/Luma/tree/luma-v1).

## Run it on the laptop

Needs Node 22.13 or newer.

```bash
npm install
npm run web            # opens http://localhost:8081
```

Your data lives in the browser's private storage for that address (SQLite in OPFS). Use **Settings → Export backup** to keep a copy.

## Build the Android app

Needs the Android SDK and JDK 17 or 21. The APK is debug-signed, for your own phone.

```bash
cd apps/app
npx expo prebuild -p android
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
adb install -r app/build/outputs/apk/release/app-release.apk
```

On Windows, a deep repo path breaks the native build (CMake hits the 260-character path limit). Build from a short worktree instead: `git worktree add --detach C:/lo HEAD`, `npm ci` there, and add `externalNativeBuild { cmake { buildStagingDirectory = file("C:/cx") } }` inside `android { }` in the generated `android/app/build.gradle`.

Then long-press the home screen → **Widgets** → **LifeOS**, or use **Add to home screen** on the app's Widgets screen.

## Load your personal setup

The repository is public, so personal goals, habits and the problem tree are never committed or bundled. They stay in `seed/private/` on your machine.

1. Run `npm run setup:pack`. It writes `lifeos-personal-setup.json`, which is git-ignored.
2. In the app, open **Settings → Import file…** and choose that file.

Importing again is safe. Anything you've changed in the app is kept.

## Checks

```bash
npm run typecheck && npm run lint && npm test
```

## Docs

- [docs/SPEC.md](docs/SPEC.md): requirements, screens, platform limits, phases
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): stack, data model, sync, progress rollup, widget
- [docs/DECISIONS.md](docs/DECISIONS.md): decision log
- [docs/EXTRACTION.md](docs/EXTRACTION.md): how the brain dump was classified
- [CLAUDE.md](CLAUDE.md): conventions and commands
- `supabase/migrations/`: server schema (run once in the Supabase SQL editor)
