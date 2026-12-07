# Roadmap

Solo, part-time estimate: ~5–6 months to launch. Each gate must pass before the next phase starts.

| Phase | Duration | Deliverables | Gate |
| --- | --- | --- | --- |
| 0 · Validation & tech spike | 2–3 wks | Latte-sim feel prototype (Skia CPU grid) + `expo-gl` perf test; ancient-map interaction prototype (zoom, pan, animated route); 5–10 user interviews | Mid-range Android ≥ 45 fps and testers find it fun |
| 1 · Design & content foundation | ~4 wks | Brand, illustration style, design system (Figma); data schema frozen; content templates; first 20 entries; project skeleton (Expo Router, i18n, SQLite, CI) | Designs and schema signed off |
| 2 · MVP build | 8–10 wks | 5 tabs + shared layer; offline content pack; production latte sim (GLSL) with 4 levels + scoring; MVP content; RevenueCat paywall | Feature freeze |
| 3 · Beta & polish | ~4 wks | TestFlight / Play beta with barista colleagues; perf, a11y, copy review, store assets; PostHog events | Zero critical bugs; beta D7 retention ≥ 25% |
| 4 · Launch & iterate | ongoing | App Store + Google Play; IG latte-art reels; free Expo Web latte demo as funnel; updates every 2 weeks | — |

## Phase 0 task list

- [x] Scaffold app: `npx create-expo-app@latest app` (TypeScript, Expo Router) — or at repo root; keep `data/` and `docs/` as is. Done at repo root (Expo SDK 58, five placeholder tabs).
- [x] Install Skia, Reanimated, Gesture Handler, expo-sensors, expo-haptics, expo-gl.
- [x] `src/features/latte-sim/core/`: pure-TS grid fluid solver (advect → external force → project), 64×64 to 128×128.
- [x] Render dye (foam) over crema with Skia; finger = injection point; slider = pitcher height; slider = flow. Done: `src/features/latte-sim/` (`/latte` tab); 64×64 grid runs ~2.5 ms/frame in desktop Chrome. Not yet tried on a phone.
- [x] DeviceMotion tilt → gravity vector (low-pass filter, calibrate zero on entry). Manual tilt sliders when no sensor (desktop web). Untested on a real device.
- [x] Unit tests: foam mass conserved; tilt moves surface toward the low side.
- [ ] Spike `expo-gl` version of the same solver; measure fps on a mid-range Android device. GPU solver done (`src/features/latte-sim/gpu/`, CPU fallback); 60 fps in desktop Chrome. Phone fps not measured yet.
- [x] Ancient-map prototype: SVG map in Skia, pinch/pan, timeline scrubber draws one route (Ethiopia → Yemen → Istanbul). Done: `src/features/map/`, data in `data/coffee-routes.json` (draft, needs review); coastlines are rough placeholders until the illustrated map.
- [ ] Try competitors (PourLatte, latte.wxa.net.cn, The Espresso) and write notes in `docs/competitors.md`. PourLatte done.
- [ ] Write first origin card (Ethiopia) as the content template.

## Open decisions (Henry)

- Language expansion order after EN + zh-Hant.
- iOS first, or iOS + Android together.
- App name and brand.
- Pricing: subscription, one-off, or both.
- Illustration: self-drawn, illustrator, or AI-assisted then retouched.
- Whether this is the flagship portfolio project (if so, document the sim thoroughly).
