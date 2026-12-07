# Product Spec (condensed)

Living version with diagrams: https://claude.ai/artifact/8GnCdJYfE5Qx5C3jiy8T6z

## Positioning

A coffee encyclopedia you can *play*: start from an ancient map, learn where coffee comes from, how to brew and mix it, then pour a latte on your phone.

- Users: global coffee beginners and home brewers (primary; EN + zh-Hant at launch), baristas refreshing knowledge, coffee-curious travellers.
- Principle: every knowledge point must let the user *see, play or make* something.
- Differentiators: working-barista accuracy, bilingual, map storytelling, physics-based latte art.
- MVP success: D7 retention ≥ 25%, ≥ 5 latte attempts per user, store rating ≥ 4.5.
- Anti-goals: another wall-of-text blog app; a latte "simulator" that is just canned animation.

## Navigation

Five tabs: Ancient Map (home) · Origins · Drinks · Brewing · Latte Art.
Shared layer: full-text search, glossary, favourites + progress badges, EN / zh-Hant toggle, offline reading.
Cross-links: map place → origin card → recommended brew method → drink → latte level.

## Modules

1. **Ancient map** — hand-drawn SVG map (not real tiles), timeline scrubber, story mode with 9 chapters (Ethiopia legend of Kaldi, Yemen & Mocha, Ottoman coffeehouses, European coffeehouses, Baba Budan & India, Dutch & Java, France & the Caribbean, Brazil, today incl. Taiwan's Alishan). Stamps per chapter. Sources on every story card.
2. **Origins** — 12 MVP origins (Ethiopia, Kenya, Yemen, Colombia, Brazil, Guatemala, Costa Rica, Panama, Indonesia, Vietnam, Rwanda/Burundi, Taiwan). Fields: region, altitude, varieties, process, harvest, flavour radar, notable farms.
3. **Drinks** — recipe cards with layer cross-section, scalable quantities, steps, temperature, difficulty, equipment, variations. 31 in MVP (`data/drinks-mvp.json`). "Drink lab" drag-and-drop; "spot the difference" comparisons; AU vs other naming notes.
4. **Brewing** — 26 methods, 6 families (`data/brew-methods.json`). Guided timer with haptics/voice, ratio calculator, taste diagnosis (sour/bitter/weak → grind/temp/time), brew log, "which method suits me" decision tree.
5. **Latte art** — see `latte-sim-design.md`.

Extensions (P1 after launch unless noted): varieties family tree, processing, roasting, flavour & cupping (own flavour wheel, not a copy), milk science, glossary (P1 in MVP), water (P2), equipment (P2), caffeine (P2), quizzes + spaced repetition (P2), sustainability (P2).

## Learning paths (SCA-aligned, unofficial)

Tracks: Introduction · Barista · Brewing · Green Coffee · Roasting · Sensory; each with Beginner / Intermediate / Professional levels unlocked by quizzes. State in-app: "Structure inspired by the SCA skills areas; not an official SCA course." Possible partnership with Authorized SCA Trainers for course referrals.

## Data model

| Table | Key fields | Links |
| --- | --- | --- |
| Place | id, map x/y, name{en,zh_Hant} | → Origin, HistoryEvent |
| HistoryEvent | year, isLegend, story, illustration, sources | → Place, Route |
| Route | from, to, waypoints, period, transport | → HistoryEvent |
| Origin | country, region, altitude, varieties, process, harvest, flavourScores | → Variety, BrewMethod |
| Variety | name, parents, traits | → Origin |
| Drink | name, origin, cup, layers, ingredients, steps, difficulty, tags | → BrewMethod, LatteLevel |
| BrewMethod | family, params, timerSteps (JSON), diagnosisRules | → Drink |
| LatteLevel | targetMask, guidePath, starThresholds | → Drink |
| GlossaryTerm | term{en,zh_Hant}, definition | referenced everywhere |
| Source | title/url, author, accessed | referenced everywhere |

All text fields localised; all items carry `reviewed_by` and `version`.

## Monetisation

Free core (map ch. 1–3, all origin basics, 10 classic drinks, all brew guides, latte levels 1–2). Premium (subscription or one-off): all chapters, advanced latte levels + free mode, full recipe library, brew log, quizzes, future AI Q&A. Free Expo Web latte demo as a sharing funnel. No ads.
