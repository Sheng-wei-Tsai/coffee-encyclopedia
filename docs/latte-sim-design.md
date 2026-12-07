# Latte Art Simulator — Design

## Model (simplified)

The cup surface is a 2D velocity field plus a foam-density texture (white) over crema (caramel brown). Each frame:

1. **Inject** — at the finger: foam (low pour) or local browning (high pour), and a *volume source*: milk arriving at the surface pushes the coffee outward from the stream. The stream's wake steers the surface toward the pitcher's motion, mostly the wiggle part (high-passed), so straight lines stay put and wiggles slosh.
2. **Project** — Stable Fluids (Jos Stam) projection that keeps the pour's divergence; it is balanced by a sink along the cup wall, where pushed surface dives down. That is what grows a blob into a heart and carries earlier patterns toward the rim. Pressure is warm-started from the previous frame.
3. **Advect** — foam and browning live on a grid 3× finer than the velocity (192² vs 64²) for sharp lines. Foam is a layer: it thins where the push spreads it (continuity) and its total is conserved.
4. **External force** — device tilt becomes a gravity component; foamy surface drifts to the low side. Surface friction damps motion once the stream moves on.
5. **Render** — an SkSL shader thresholds the foam per pixel (crisp edge, soft emboss), adds mottled crema, caramel browning, a milky halo at foam edges and the meniscus.

Two solvers share this model and the pour logic (`core/pour.ts` → `planPour`):

- **GPU** (`gpu/gl-fluid.ts`, default): GLSL ES 3.00 on WebGL2 half-float textures via `expo-gl`; 192² velocity / 768² foam on web, 160² / 512² on phones; 24 warm-started Jacobi iterations; the wall sink and the pour source are evaluated analytically in the shaders. The liquid is drawn by GL under a Skia overlay that paints the page and the cup everywhere except the liquid (`invertClip`). The fine grid keeps sharp folds, so it uses a stronger wiggle drag (`GPU_DRAG`): wiggling while moving back now feathers into rosetta-like serrations. Vorticity confinement is wired but off (it made line edges hairy).
- **CPU** (`core/fluid.ts`, fallback when the device cannot render to half-float textures): 64² velocity, 192² foam. At this resolution rosetta folds smear, so it drags gently (`CPU_DRAG`).

Still open: distinct brown gaps between rosetta leaves (the feathering shows, separated leaves do not yet), and fps on a real mid-range Android phone.

## Input mapping

| Real technique | App input | Effect in sim |
| --- | --- | --- |
| Pitcher position | Finger position on cup | Injection point |
| High pour (blend) vs low pour (art) | Height slider (or finger pressure) | High: foam sinks under crema, only lightens colour. Low: white floats and draws |
| Flow rate | Flow slider (or dwell time) | Inflow speed + foam amount → line thickness |
| Wiggle (rosetta) | Fast left-right finger motion | Alternating ripples |
| Cut-through | Fast forward swipe | Pulls the heart's point along the centre line |
| Cup tilt / level out | Device tilt (DeviceMotion) | Surface offset and post-injection flow direction |
| Rising surface | Cumulative volume | Surface approaches rim; drawable area grows |

Ideas borrowed from latte.wxa.net.cn: separate height / flow / push-forward controls; a one-tap "lift & narrow" (收缸) action with configurable timing; step-by-step demo patterns; cup size (180 / 300 mL) and nozzle width; replay + history; etching needle (P2).

Our differentiators: gyroscope tilt, native haptics, and links to milk science and drink recipes.

## Implementation options

| Option | How | Pros | Cons |
| --- | --- | --- | --- |
| A. `expo-gl` + GLSL (recommended for production) | Stable Fluids on GPU, multi-pass ping-pong textures | High resolution, steady 60 fps, stays in Expo | Shader code, harder debugging |
| B. Skia + CPU grid (prototype) | 64×64–128×128 grid in a worklet, Skia draws dye | All TypeScript, fast to iterate | Low resolution, thin lines blur |
| C. Native module (Metal / Vulkan) | Swift + Kotlin | Best performance | Two implementations, highest cost |

Plan: B for a 2-day feel prototype → A for production. Sim core has no React dependency so it can be swapped.

## Gamification

- Levels: dot → heart → tulip → rosetta → swan → free pour.
- Scoring: binarise foam mask, compare to target (IoU), left-right symmetry, centring → 1–3 stars.
- Ghost guide: replay Henry's recorded reference pour path.
- Share: export image or time-lapse for Instagram.
- Haptics: light continuous buzz while pouring, stronger tick on the cut.
