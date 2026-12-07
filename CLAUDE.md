# CLAUDE.md — Coffee Encyclopedia App

Context for Claude Code working in this repo. Read this first, then `docs/roadmap.md`.

@AGENTS.md

## What this is

A playable coffee encyclopedia for global users (English + Traditional Chinese at launch):

1. **Ancient-map origins** — illustrated old-world map + timeline scrubber showing how coffee spread (Ethiopia → Yemen → Ottoman → Europe → colonies → today).
2. **Origins encyclopedia** — origin cards (altitude, varieties, process, flavour radar).
3. **Drinks & recipes** — ~90 drinks worldwide; 31 in MVP (`data/drinks-mvp.json`).
4. **Brewing guides** — 26 methods in 6 extraction families (`data/brew-methods.json`), guided timers, ratio calculator.
5. **Latte art simulator** — real-time 2D fluid sim; finger = pour point, gyroscope = cup tilt. Highest technical risk. See `docs/latte-sim-design.md`.

Learning paths mirror the SCA skills structure (Intro / Barista / Brewing / Green / Roasting / Sensory × 3 levels) — **reference only, never use SCA branding or imply certification**.

Full plan (living doc): https://claude.ai/artifact/8GnCdJYfE5Qx5C3jiy8T6z

## Owner

Henry — working barista in Brisbane, MSc CS (QUT). Built ClipFluent with the same stack. Domain decisions about coffee accuracy are his; ask when unsure rather than guessing.

## Stack (decided)

- Expo (React Native) + TypeScript + Expo Router; targets iOS, Android, Web (Expo Web for a free browser latte-art demo).
- Drawing / map: `@shopify/react-native-skia`, `react-native-reanimated`, `react-native-gesture-handler`.
- Latte sim: prototype with Skia + CPU grid; production with `expo-gl` (GLSL Stable Fluids). Keep the sim core framework-agnostic (`src/features/latte-sim/core/`, no React imports) so it can be unit-tested and swapped.
- Sensors / haptics: `expo-sensors` (DeviceMotion), `expo-haptics`.
- Local data: `expo-sqlite` (+ FTS5 for search), content bundled offline-first.
- Content: Markdown/JSON in git (`data/`); a headless CMS only later.
- Later: Supabase or Neon + Prisma, RevenueCat, PostHog, Sentry, i18next.

## Commands

Node ≥ 22.13 (Expo SDK 58); `mise.toml` pins Node 24 LTS for this repo.

- `npm ci` — install.
- `npx expo start` — dev server (`w` for web, Expo Go / dev build for devices).
- `npm test` — Jest (`jest-expo` preset); sim-core tests live in `src/features/latte-sim/core/__tests__/`.
- `npm run typecheck` and `npx expo lint`.
- `npx expo install <pkg>` to add dependencies (SDK-compatible versions), `npx expo-doctor` to check.

## Conventions

- Folder by feature: `src/features/{map,origins,recipes,brew,latte-sim}`; shared UI in `src/ui/`.
- Every user-facing text field is localised: `{ "en": "...", "zh_Hant": "..." }`. English is the source of truth.
- Every content item carries `sources` and `reviewed_by` (null until Henry or another barista checks it).
- Disputed origins (flat white, espresso tonic, café de olla…) are written as "claims", never as settled fact.
- Alcoholic recipes live in an opt-in "coffee cocktails" category, hidden by default (store age rating).
- No copied text, recipes or images from other sites/apps. Maps are redrawn by us (public-domain maps only as reference).
- Tests for sim core: mass of foam conserved after injection; tilting moves the surface toward the low side.

## Current phase

**Phase 0 — validation & tech spike (≈2–3 weeks).** Gate to pass before anything else:
latte-sim prototype runs ≥ 45 fps on a mid-range Android phone and testers find it fun.
If the gate fails: ship the simplified Skia version or move latte art post-launch.

See `docs/roadmap.md` for the task list.
