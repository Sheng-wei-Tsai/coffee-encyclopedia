/**
 * Latte-art fluid core: a small Stable Fluids solver (Jos Stam, 1999) for the
 * surface velocity on an n×n grid, plus foam and tint fields on a finer m×m
 * grid (m = n · dyeScale) that the velocity carries. Fine dye keeps lines and
 * feathering sharp while the pressure solve stays cheap.
 *
 * Pouring is a volume source: milk arriving at the surface pushes the coffee
 * outward from the stream, which is what grows a blob into a heart and turns a
 * wiggle into feathered leaves. The projection keeps that divergence instead of
 * removing it, balanced by a sink along the cup wall where the surface dives down.
 *
 * Framework-agnostic on purpose: no React, no Skia, no Expo imports, so it can
 * be unit-tested in Node and later swapped for the expo-gl (GLSL) version.
 *
 * Coordinates: grid cells are 1..n (or 1..m) on each axis, with a one-cell
 * boundary ring. Public helpers take normalised cup coordinates in [0, 1].
 * The cup is round: cells outside the inscribed circle are wall.
 */

export interface FluidState {
  /** Velocity cells per side. */
  readonly n: number;
  /** Dye cells per side (n · dyeScale). */
  readonly m: number;
  readonly dyeScale: number;
  u: Float32Array;
  v: Float32Array;
  /** Divergence source for the next step, 1/s (velocity grid). Cleared by `step`. */
  source: Float32Array;
  /** Last pressure solve, reused as the next starting guess (warm start). */
  pressure: Float32Array;
  /** Foam on the dye grid (0 = crema, ≥1 = solid white). */
  foam: Float32Array;
  /** Local milkiness of the crema on the dye grid, 0–1. */
  tint: Float32Array;
  /** 1 inside the round cup, 0 for wall (velocity grid). */
  readonly inside: Uint8Array;
  /**
   * Where pushed liquid leaves the surface: an outer ring, heavier toward the
   * wall, summing to 1. Surface pushed outward dives down along the cup wall.
   */
  readonly rimSink: Float32Array;
  /** Scratch buffers, reused every step to avoid allocation. */
  readonly scratch: {
    a: Float32Array;
    b: Float32Array;
    d: Float32Array;
    dye: Float32Array;
  };
}

export interface StepParams {
  /** Seconds. */
  dt: number;
  /** Kinematic viscosity; 0 skips the diffusion solve. */
  viscosity?: number;
  /** Gauss–Seidel iterations for diffusion and pressure. */
  iterations?: number;
  /**
   * Cup tilt as a gravity vector in the surface plane, in cup-widths/s².
   * +x pulls toward the right edge, +y toward the bottom edge.
   */
  gravity?: { x: number; y: number };
  /** How strongly the surface layer slides downhill, in cup-widths/s per unit gravity. */
  surfaceDrift?: number;
  /**
   * Surface friction, 1/s: velocity decays by e^(-damping·dt) each step, so
   * the surface stops soon after the stream moves on. 0 keeps all momentum.
   */
  damping?: number;
}

export interface Splat {
  /** Normalised position in [0, 1]. */
  x: number;
  y: number;
  /** Normalised radius (fraction of the cup width). */
  radius: number;
  /** Total foam added, in velocity-cell units (sum over the velocity grid). */
  amount: number;
  /** Inflow velocity in cup-widths/s; the surface under the splat is pulled toward it. */
  vx?: number;
  vy?: number;
  /** How much wider than `radius` the stream's wake moves the surface (default 1). */
  wake?: number;
  /** Area the pour pushes outward this step, in cup-area fractions per second. */
  spread?: number;
  /** Milkiness added to the crema under the stream, 0–1 per step at the centre. */
  tint?: number;
}

export function createFluid(n: number, dyeScale = 1): FluidState {
  if (!Number.isInteger(n) || n < 4) throw new Error(`grid size must be an integer ≥ 4, got ${n}`);
  if (!Number.isInteger(dyeScale) || dyeScale < 1) throw new Error(`dye scale must be an integer ≥ 1, got ${dyeScale}`);
  const m = n * dyeScale;
  const size = (n + 2) * (n + 2);
  const dyeSize = (m + 2) * (m + 2);
  const f = () => new Float32Array(size);
  const inside = new Uint8Array(size);
  const rimSink = new Float32Array(size);
  let sinkSum = 0;
  for (let j = 1; j <= n; j++) {
    for (let i = 1; i <= n; i++) {
      const x = (i - 0.5) / n - 0.5;
      const y = (j - 0.5) / n - 0.5;
      const r = Math.sqrt(x * x + y * y);
      const k = ix(n, i, j);
      inside[k] = r <= 0.5 ? 1 : 0;
      if (r <= 0.5 && r > RIM_SINK_FROM) {
        const t = (r - RIM_SINK_FROM) / (0.5 - RIM_SINK_FROM);
        rimSink[k] = t * t;
        sinkSum += rimSink[k];
      }
    }
  }
  for (let k = 0; k < size; k++) rimSink[k] /= sinkSum;
  return {
    n,
    m,
    dyeScale,
    u: f(),
    v: f(),
    source: f(),
    pressure: f(),
    foam: new Float32Array(dyeSize),
    tint: new Float32Array(dyeSize),
    inside,
    rimSink,
    scratch: { a: f(), b: f(), d: f(), dye: new Float32Array(dyeSize) },
  };
}

const ix = (n: number, i: number, j: number) => i + (n + 2) * j;

/** Radius (cup widths from the centre) where the wall sink starts; weight grows as t² to the wall. */
export const RIM_SINK_FROM = 0.38;

/** Sum of foam, in velocity-cell units (independent of dye resolution). */
export function totalFoam(s: FluidState): number {
  const { m, foam, dyeScale } = s;
  let sum = 0;
  for (let j = 1; j <= m; j++) for (let i = 1; i <= m; i++) sum += foam[ix(m, i, j)];
  return sum / (dyeScale * dyeScale);
}

/** Foam-weighted centre in normalised coordinates, or null when there is no foam. */
export function foamCentroid(s: FluidState): { x: number; y: number } | null {
  const { m, foam } = s;
  let w = 0;
  let mx = 0;
  let my = 0;
  for (let j = 1; j <= m; j++) {
    for (let i = 1; i <= m; i++) {
      const d = foam[ix(m, i, j)];
      w += d;
      mx += d * (i - 0.5);
      my += d * (j - 0.5);
    }
  }
  return w > 0 ? { x: mx / w / m, y: my / w / m } : null;
}

/** Foam at a normalised point (bilinear), for tests and scoring. */
export function foamAt(s: FluidState, x: number, y: number): number {
  return sample(s.m, s.foam, x * s.m + 0.5, y * s.m + 0.5);
}

/** Gaussian footprint on an r×r grid: calls `fn(k, w / wsum)` for every cell it touches. */
function footprint(
  res: number,
  x: number,
  y: number,
  radius: number,
  fn: (k: number, share: number, w: number) => void,
): void {
  const cx = x * res + 0.5;
  const cy = y * res + 0.5;
  const r = Math.max(radius * res, 0.5);
  const r2 = r * r;
  const reach = Math.ceil(r * 3);
  const i0 = Math.max(1, Math.floor(cx - reach));
  const i1 = Math.min(res, Math.ceil(cx + reach));
  const j0 = Math.max(1, Math.floor(cy - reach));
  const j1 = Math.min(res, Math.ceil(cy + reach));
  let wsum = 0;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      wsum += Math.exp(-((i - cx) ** 2 + (j - cy) ** 2) / r2);
    }
  }
  if (wsum === 0) return;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const w = Math.exp(-((i - cx) ** 2 + (j - cy) ** 2) / r2);
      fn(ix(res, i, j), w / wsum, w);
    }
  }
}

/**
 * Pour at a point: adds exactly `amount` foam in a Gaussian blob, steers the
 * surface toward the stream's velocity, and queues the outward push.
 */
export function addSplat(s: FluidState, splat: Splat): void {
  const { n, m, dyeScale, u, v, source, foam, tint } = s;
  const vx = (splat.vx ?? 0) * n;
  const vy = (splat.vy ?? 0) * n;
  const spread = (splat.spread ?? 0) * n * n;
  footprint(n, splat.x, splat.y, splat.radius * (splat.wake ?? 1), (k, share, w) => {
    if (!s.inside[k]) return;
    // Steer, don't add: a pitcher held on a moving path must not keep accelerating it.
    u[k] += (vx - u[k]) * w;
    v[k] += (vy - v[k]) * w;
    source[k] += spread * share;
  });
  const foamCells = splat.amount * dyeScale * dyeScale;
  const tintAdd = splat.tint ?? 0;
  footprint(m, splat.x, splat.y, splat.radius, (k, share, w) => {
    foam[k] += foamCells * share;
    if (tintAdd > 0) tint[k] = Math.min(tint[k] + tintAdd * w, 1);
  });
}

/** Advance the simulation by one step. */
export function step(s: FluidState, p: StepParams): void {
  const { n, m, dyeScale, u, v, foam, tint, source, inside } = s;
  const { a: u0, b: v0, d: tmp2 } = s.scratch;
  const dt = p.dt;
  const iters = p.iterations ?? 20;
  const gx = (p.gravity?.x ?? 0) * n;
  const gy = (p.gravity?.y ?? 0) * n;

  // 1. External force: foam is denser than crema, so tilt pulls foamy regions downhill.
  if (gx !== 0 || gy !== 0) {
    const k2 = dyeScale * dyeScale;
    for (let j = 1; j <= n; j++) {
      for (let i = 1; i <= n; i++) {
        let d = 0;
        for (let b = 0; b < dyeScale; b++) {
          for (let a = 0; a < dyeScale; a++) {
            d += foam[ix(m, (i - 1) * dyeScale + a + 1, (j - 1) * dyeScale + b + 1)];
          }
        }
        d = Math.min(d / k2, 1);
        const k = ix(n, i, j);
        u[k] += dt * gx * d;
        v[k] += dt * gy * d;
      }
    }
  }

  const damping = p.damping ?? 0;
  if (damping > 0) {
    const keep = Math.exp(-damping * dt);
    for (let k = 0; k < u.length; k++) {
      u[k] *= keep;
      v[k] *= keep;
    }
  }

  // The pour's push, balanced by a sink along the wall (pushed surface dives
  // down there), so the solve is well posed and patterns travel to the rim.
  let pushing = false;
  let total = 0;
  for (let k = 0; k < source.length; k++) {
    if (!inside[k] || source[k] === 0) continue;
    total += source[k];
    pushing = true;
  }
  if (pushing) {
    const { rimSink } = s;
    for (let k = 0; k < source.length; k++) source[k] = inside[k] ? source[k] - total * rimSink[k] : 0;
  }

  // 2. Velocity: diffuse → project → self-advect → project.
  const visc = p.viscosity ?? 0;
  if (visc > 0) {
    u0.set(u);
    v0.set(v);
    diffuse(n, 1, u, u0, visc, dt, iters);
    diffuse(n, 2, v, v0, visc, dt, iters);
  }
  project(n, u, v, s.pressure, tmp2, iters, pushing ? source : null, inside);
  u0.set(u);
  v0.set(v);
  advect(n, 1, u, u0, u0, v0, dt);
  advect(n, 2, v, v0, u0, v0, dt);
  project(n, u, v, s.pressure, tmp2, iters, pushing ? source : null, inside);

  // 3. Dye: carried by the flow plus a surface drift toward the low side of the cup.
  const drift = p.surfaceDrift ?? 0.5;
  const du = (p.gravity?.x ?? 0) * drift * n;
  const dv = (p.gravity?.y ?? 0) * drift * n;
  for (let k = 0; k < u.length; k++) {
    u0[k] = inside[k] ? u[k] + du : 0;
    v0[k] = inside[k] ? v[k] + dv : 0;
  }
  const mass = totalFoam(s);
  const scratch = s.scratch.dye;
  scratch.set(foam);
  advectDye(s, foam, scratch, u0, v0, dt);
  scratch.set(tint);
  advectDye(s, tint, scratch, u0, v0, dt);

  // Foam is a layer, not a colour: where the push spreads it, it thins
  // (continuity, dρ/dt = −ρ ∇·u), so the area it covers matches what was poured.
  if (pushing) {
    const inv = 1 / dyeScale;
    for (let j = 1; j <= m; j++) {
      const yv = (j - 0.5) * inv + 0.5;
      for (let i = 1; i <= m; i++) {
        const k = ix(m, i, j);
        if (foam[k] === 0) continue;
        foam[k] *= Math.exp(-dt * sample(n, source, (i - 0.5) * inv + 0.5, yv));
      }
    }
  }
  source.fill(0);

  // Semi-Lagrangian advection is not conservative; clamp and rescale so foam
  // poured into the cup never appears or vanishes.
  for (let k = 0; k < foam.length; k++) if (foam[k] < 0) foam[k] = 0;
  if (mass > 0) {
    const after = totalFoam(s);
    if (after > 0) {
      const scale = mass / after;
      for (let k = 0; k < foam.length; k++) foam[k] *= scale;
    }
  }
}

// --- Stam's solver building blocks ---------------------------------------

/** b: 0 = scalar, 1 = x-velocity (reflect at left/right walls), 2 = y-velocity. */
function setBoundary(n: number, b: 0 | 1 | 2, x: Float32Array): void {
  for (let i = 1; i <= n; i++) {
    x[ix(n, 0, i)] = b === 1 ? -x[ix(n, 1, i)] : x[ix(n, 1, i)];
    x[ix(n, n + 1, i)] = b === 1 ? -x[ix(n, n, i)] : x[ix(n, n, i)];
    x[ix(n, i, 0)] = b === 2 ? -x[ix(n, i, 1)] : x[ix(n, i, 1)];
    x[ix(n, i, n + 1)] = b === 2 ? -x[ix(n, i, n)] : x[ix(n, i, n)];
  }
  x[ix(n, 0, 0)] = 0.5 * (x[ix(n, 1, 0)] + x[ix(n, 0, 1)]);
  x[ix(n, 0, n + 1)] = 0.5 * (x[ix(n, 1, n + 1)] + x[ix(n, 0, n)]);
  x[ix(n, n + 1, 0)] = 0.5 * (x[ix(n, n, 0)] + x[ix(n, n + 1, 1)]);
  x[ix(n, n + 1, n + 1)] = 0.5 * (x[ix(n, n, n + 1)] + x[ix(n, n + 1, n)]);
}

function linearSolve(
  n: number,
  b: 0 | 1 | 2,
  x: Float32Array,
  x0: Float32Array,
  a: number,
  c: number,
  iters: number,
): void {
  const inv = 1 / c;
  for (let it = 0; it < iters; it++) {
    for (let j = 1; j <= n; j++) {
      for (let i = 1; i <= n; i++) {
        x[ix(n, i, j)] =
          (x0[ix(n, i, j)] +
            a *
              (x[ix(n, i - 1, j)] + x[ix(n, i + 1, j)] + x[ix(n, i, j - 1)] + x[ix(n, i, j + 1)])) *
          inv;
      }
    }
    setBoundary(n, b, x);
  }
}

function diffuse(
  n: number,
  b: 0 | 1 | 2,
  x: Float32Array,
  x0: Float32Array,
  diff: number,
  dt: number,
  iters: number,
): void {
  const a = dt * diff * n * n;
  linearSolve(n, b, x, x0, a, 1 + 4 * a, iters);
}

function advect(
  n: number,
  b: 0 | 1 | 2,
  d: Float32Array,
  d0: Float32Array,
  u: Float32Array,
  v: Float32Array,
  dt: number,
): void {
  for (let j = 1; j <= n; j++) {
    for (let i = 1; i <= n; i++) {
      const k = ix(n, i, j);
      d[k] = sample(n, d0, i - dt * u[k], j - dt * v[k]);
    }
  }
  setBoundary(n, b, d);
}

/** Bilinear sample of an (r+2)² field at grid coordinates, clamped to the interior. */
function sample(r: number, f: Float32Array, x: number, y: number): number {
  x = Math.min(Math.max(x, 0.5), r + 0.5);
  y = Math.min(Math.max(y, 0.5), r + 0.5);
  const i0 = Math.floor(x);
  const j0 = Math.floor(y);
  const s1 = x - i0;
  const t1 = y - j0;
  const row = r + 2;
  const k = i0 + row * j0;
  return (
    (1 - s1) * ((1 - t1) * f[k] + t1 * f[k + row]) + s1 * ((1 - t1) * f[k + 1] + t1 * f[k + 1 + row])
  );
}

/** Semi-Lagrangian advection of a dye-grid field by the (coarser) velocity. */
function advectDye(
  s: FluidState,
  d: Float32Array,
  d0: Float32Array,
  u: Float32Array,
  v: Float32Array,
  dt: number,
): void {
  const { n, m, dyeScale } = s;
  const inv = 1 / dyeScale;
  const steps = dt * dyeScale;
  for (let j = 1; j <= m; j++) {
    const yv = (j - 0.5) * inv + 0.5;
    for (let i = 1; i <= m; i++) {
      const xv = (i - 0.5) * inv + 0.5;
      const k = ix(m, i, j);
      d[k] = sample(m, d0, i - steps * sample(n, u, xv, yv), j - steps * sample(n, v, xv, yv));
    }
  }
  setBoundary(m, 0, d);
}

function project(
  n: number,
  u: Float32Array,
  v: Float32Array,
  p: Float32Array,
  div: Float32Array,
  iters: number,
  source: Float32Array | null,
  inside: Uint8Array,
): void {
  for (let j = 1; j <= n; j++) {
    for (let i = 1; i <= n; i++) {
      const k = ix(n, i, j);
      div[k] = -0.5 * (u[ix(n, i + 1, j)] - u[ix(n, i - 1, j)] + v[ix(n, i, j + 1)] - v[ix(n, i, j - 1)]);
      // Keep the pour's divergence: ∇·u = source after the solve.
      if (source) div[k] += source[k];
    }
  }
  // p holds the previous solve: a few iterations a frame then add up while a
  // pour keeps pushing, so the push reaches the rim without a costly solve.
  setBoundary(n, 0, div);
  setBoundary(n, 0, p);
  linearSolve(n, 0, p, div, 1, 4, iters);
  for (let j = 1; j <= n; j++) {
    for (let i = 1; i <= n; i++) {
      const k = ix(n, i, j);
      if (!inside[k]) {
        u[k] = 0;
        v[k] = 0;
        continue;
      }
      u[k] -= 0.5 * (p[ix(n, i + 1, j)] - p[ix(n, i - 1, j)]);
      v[k] -= 0.5 * (p[ix(n, i, j + 1)] - p[ix(n, i, j - 1)]);
    }
  }
  setBoundary(n, 1, u);
  setBoundary(n, 2, v);
}
