/**
 * Latte-art fluid core: a small Stable Fluids solver (Jos Stam, 1999) on an
 * N×N grid, plus a foam (dye) field that floats on the crema.
 *
 * Framework-agnostic on purpose: no React, no Skia, no Expo imports, so it can
 * be unit-tested in Node and later swapped for the expo-gl (GLSL) version.
 *
 * Coordinates: grid cells are 1..n on each axis, with a one-cell boundary ring
 * (0 and n+1). Public helpers take normalised cup coordinates in [0, 1].
 */

export interface FluidState {
  /** Interior cells per side. */
  readonly n: number;
  u: Float32Array;
  v: Float32Array;
  /** Foam density (0 = crema, ≥1 = solid white). */
  foam: Float32Array;
  /** Scratch buffers, reused every step to avoid allocation. */
  readonly scratch: {
    a: Float32Array;
    b: Float32Array;
    c: Float32Array;
    d: Float32Array;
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
  /** Total foam added, in cell-units (sum over the grid). */
  amount: number;
  /** Inflow velocity in cup-widths/s; the surface under the splat is pulled toward it. */
  vx?: number;
  vy?: number;
}

export function createFluid(n: number): FluidState {
  if (!Number.isInteger(n) || n < 4) throw new Error(`grid size must be an integer ≥ 4, got ${n}`);
  const size = (n + 2) * (n + 2);
  const f = () => new Float32Array(size);
  return { n, u: f(), v: f(), foam: f(), scratch: { a: f(), b: f(), c: f(), d: f() } };
}

const ix = (n: number, i: number, j: number) => i + (n + 2) * j;

/** Sum of foam over interior cells. */
export function totalFoam(s: FluidState): number {
  const { n, foam } = s;
  let sum = 0;
  for (let j = 1; j <= n; j++) for (let i = 1; i <= n; i++) sum += foam[ix(n, i, j)];
  return sum;
}

/** Foam-weighted centre in normalised coordinates, or null when there is no foam. */
export function foamCentroid(s: FluidState): { x: number; y: number } | null {
  const { n, foam } = s;
  let m = 0;
  let mx = 0;
  let my = 0;
  for (let j = 1; j <= n; j++) {
    for (let i = 1; i <= n; i++) {
      const d = foam[ix(n, i, j)];
      m += d;
      mx += d * (i - 0.5);
      my += d * (j - 0.5);
    }
  }
  return m > 0 ? { x: mx / m / n, y: my / m / n } : null;
}

/**
 * Pour at a point: adds exactly `amount` foam in a Gaussian blob and pushes
 * the velocity field with the same footprint.
 */
export function addSplat(s: FluidState, splat: Splat): void {
  const { n, foam, u, v } = s;
  const cx = splat.x * n + 0.5;
  const cy = splat.y * n + 0.5;
  const r = Math.max(splat.radius * n, 0.5);
  const r2 = r * r;
  const reach = Math.ceil(r * 3);
  const i0 = Math.max(1, Math.floor(cx - reach));
  const i1 = Math.min(n, Math.ceil(cx + reach));
  const j0 = Math.max(1, Math.floor(cy - reach));
  const j1 = Math.min(n, Math.ceil(cy + reach));

  let wsum = 0;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const dx = i - cx;
      const dy = j - cy;
      wsum += Math.exp(-(dx * dx + dy * dy) / r2);
    }
  }
  if (wsum === 0) return;

  const vx = (splat.vx ?? 0) * n;
  const vy = (splat.vy ?? 0) * n;
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const dx = i - cx;
      const dy = j - cy;
      const w = Math.exp(-(dx * dx + dy * dy) / r2);
      const k = ix(n, i, j);
      foam[k] += (splat.amount * w) / wsum;
      // Steer the surface toward the stream's velocity instead of adding to
      // it: a pitcher held on a moving path must not keep accelerating it.
      u[k] += (vx - u[k]) * w;
      v[k] += (vy - v[k]) * w;
    }
  }
}

/** Advance the simulation by one step. */
export function step(s: FluidState, p: StepParams): void {
  const { n, u, v, foam } = s;
  const { a: u0, b: v0, c: tmp, d: tmp2 } = s.scratch;
  const dt = p.dt;
  const iters = p.iterations ?? 20;
  const gx = (p.gravity?.x ?? 0) * n;
  const gy = (p.gravity?.y ?? 0) * n;

  // 1. External force: foam is denser than crema, so tilt pulls foamy regions downhill.
  if (gx !== 0 || gy !== 0) {
    for (let j = 1; j <= n; j++) {
      for (let i = 1; i <= n; i++) {
        const k = ix(n, i, j);
        const d = Math.min(foam[k], 1);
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

  // 2. Velocity: diffuse → project → self-advect → project.
  const visc = p.viscosity ?? 0;
  if (visc > 0) {
    u0.set(u);
    v0.set(v);
    diffuse(n, 1, u, u0, visc, dt, iters);
    diffuse(n, 2, v, v0, visc, dt, iters);
  }
  project(n, u, v, tmp, tmp2, iters);
  u0.set(u);
  v0.set(v);
  advect(n, 1, u, u0, u0, v0, dt);
  advect(n, 2, v, v0, u0, v0, dt);
  project(n, u, v, tmp, tmp2, iters);

  // 3. Foam: carried by the flow plus a surface drift toward the low side of the cup.
  const drift = p.surfaceDrift ?? 0.5;
  const du = (p.gravity?.x ?? 0) * drift * n;
  const dv = (p.gravity?.y ?? 0) * drift * n;
  const mass = totalFoam(s);
  for (let k = 0; k < u.length; k++) {
    u0[k] = u[k] + du;
    v0[k] = v[k] + dv;
  }
  tmp.set(foam);
  advect(n, 0, foam, tmp, u0, v0, dt);

  // Semi-Lagrangian advection is not conservative; clamp and rescale so foam
  // poured into the cup never appears or vanishes.
  for (let k = 0; k < foam.length; k++) if (foam[k] < 0) foam[k] = 0;
  const after = totalFoam(s);
  if (after > 0 && mass > 0) {
    const scale = mass / after;
    for (let k = 0; k < foam.length; k++) foam[k] *= scale;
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
      let x = i - dt * u[k];
      let y = j - dt * v[k];
      x = Math.min(Math.max(x, 0.5), n + 0.5);
      y = Math.min(Math.max(y, 0.5), n + 0.5);
      const i0 = Math.floor(x);
      const j0 = Math.floor(y);
      const s1 = x - i0;
      const t1 = y - j0;
      const s0 = 1 - s1;
      const t0 = 1 - t1;
      d[k] =
        s0 * (t0 * d0[ix(n, i0, j0)] + t1 * d0[ix(n, i0, j0 + 1)]) +
        s1 * (t0 * d0[ix(n, i0 + 1, j0)] + t1 * d0[ix(n, i0 + 1, j0 + 1)]);
    }
  }
  setBoundary(n, b, d);
}

function project(
  n: number,
  u: Float32Array,
  v: Float32Array,
  p: Float32Array,
  div: Float32Array,
  iters: number,
): void {
  for (let j = 1; j <= n; j++) {
    for (let i = 1; i <= n; i++) {
      div[ix(n, i, j)] =
        -0.5 * (u[ix(n, i + 1, j)] - u[ix(n, i - 1, j)] + v[ix(n, i, j + 1)] - v[ix(n, i, j - 1)]);
      p[ix(n, i, j)] = 0;
    }
  }
  setBoundary(n, 0, div);
  setBoundary(n, 0, p);
  linearSolve(n, 0, p, div, 1, 4, iters);
  for (let j = 1; j <= n; j++) {
    for (let i = 1; i <= n; i++) {
      u[ix(n, i, j)] -= 0.5 * (p[ix(n, i + 1, j)] - p[ix(n, i - 1, j)]);
      v[ix(n, i, j)] -= 0.5 * (p[ix(n, i, j + 1)] - p[ix(n, i, j - 1)]);
    }
  }
  setBoundary(n, 1, u);
  setBoundary(n, 2, v);
}
