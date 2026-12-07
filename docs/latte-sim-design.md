# Latte Art Simulator — Design

## Model (simplified)

The cup surface is a 2D velocity field plus a foam-density texture (white) over crema (caramel brown). Each frame:

1. **Inject** — add downward inflow velocity and foam at the finger position.
2. **Advect** — foam is carried by the velocity field (this is the "push" that makes patterns).
3. **External force** — device tilt becomes a gravity component; liquid drifts to the low side.
4. **Project + viscosity** — keep the flow incompressible so patterns "grow" (Stable Fluids, Jos Stam).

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
