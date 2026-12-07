/**
 * Pour model on top of the fluid core: how much milk goes in, whether it
 * floats as white foam or sinks and only lightens the crema, and when the cup
 * is full. Pure TypeScript, no React.
 */

import { addSplat, createFluid, step, type FluidState } from './fluid';

export interface CupConfig {
  /** Velocity cells per side. */
  gridSize: number;
  /** Foam/tint cells per velocity cell, per side (finer lines, same solve cost). */
  dyeScale: number;
  /** Cup volume in mL (180 for a cappuccino cup, 300 for a latte cup). */
  capacityMl: number;
  /** Espresso already in the cup, mL. */
  espressoMl: number;
  /** Milk flow at full flow setting, mL/s. */
  maxFlowMlPerS: number;
}

export const DEFAULT_CUP: CupConfig = {
  gridSize: 64,
  dyeScale: 3,
  capacityMl: 300,
  espressoMl: 40,
  maxFlowMlPerS: 45,
};

export interface PourInput {
  /** Normalised pour point in the cup, [0, 1]. */
  x: number;
  y: number;
  /** Pitcher height: 0 = touching the surface, 1 = high. */
  height: number;
  /** Flow setting, 0–1. */
  flow: number;
  /** Pitcher movement in cup-widths/s (wiggle, cut-through). */
  vx: number;
  vy: number;
}

/** Everything about a pour except the liquid simulation, shared by the CPU and GPU solvers. */
export interface PourState {
  readonly config: CupConfig;
  /** mL of liquid in the cup. */
  volumeMl: number;
  /** How far the whole cup has been lightened by sunk milk, 0–1 (local browning lives in the solver). */
  tint: number;
  /** Recent average pitcher velocity, cup-widths/s: what the surface has settled into. */
  pitcherAvg: { x: number; y: number };
}

/** A pour state plus the CPU solver. */
export interface Cup extends PourState {
  fluid: FluidState;
}

export function createPourState(config: CupConfig = DEFAULT_CUP): PourState {
  return { config, volumeMl: config.espressoMl, tint: 0, pitcherAvg: { x: 0, y: 0 } };
}

export function createCup(config: CupConfig = DEFAULT_CUP): Cup {
  return { ...createPourState(config), fluid: createFluid(config.gridSize, config.dyeScale) };
}

export function isFull(cup: PourState): boolean {
  return cup.volumeMl >= cup.config.capacityMl;
}

/** 0 when only espresso is in, 1 when full. Drives the rising surface. */
export function fillLevel(cup: PourState): number {
  const { espressoMl, capacityMl } = cup.config;
  return Math.min(Math.max((cup.volumeMl - espressoMl) / (capacityMl - espressoMl), 0), 1);
}

/**
 * Share of poured milk that stays on the surface as foam. A high pour plunges
 * under the crema (blend); a low pour lets the foam float and draw.
 */
export function floatShare(height: number): number {
  const h = Math.min(Math.max(height, 0), 1);
  // Smooth step: mostly white below 0.3, mostly sinking above 0.7.
  const t = Math.min(Math.max((h - 0.3) / 0.4, 0), 1);
  return 1 - t * t * (3 - 2 * t);
}

/**
 * Surface area each mL pushes outward, as a fraction of the grid square. A
 * whole cup poured low would cover most of the surface. Tuned by feel.
 */
const SPREAD_PER_ML = 0.0024;
/** Foam thickness laid down where floating milk spreads (≥1 paints solid white). */
const FOAM_THICKNESS = 1.1;
/** Sinking milk still lifts the surface a little where the stream goes in. */
const SINK_PUSH = 0.3;
/** Local browning per mL that sinks, at the stream centre. */
const TINT_LOCAL_PER_ML = 0.02;
/** Whole-cup browning per mL that sinks. */
const TINT_PER_ML = 1 / 400;
/**
 * How the moving stream drags the surface. A steady move barely does: the
 * surface settles into it within a fraction of a second, so the line stays
 * where it lands (`baseDrag`). A change of direction, as in a wiggle, sloshes
 * the surface around the stream (`wiggleDrag` on the part of the motion newer
 * than SETTLE_S), over a wake `wake` times wider than the stream.
 *
 * Tuned by feel per solver: the fine GPU grid keeps sharp folds under a strong
 * drag (rosetta feathering), while the coarse CPU grid smears them, so it drags gently.
 */
export interface StreamDrag {
  baseDrag: number;
  wiggleDrag: number;
  wake: number;
}
export const CPU_DRAG: StreamDrag = { baseDrag: 0.15, wiggleDrag: 0.8, wake: 2.5 };
export const GPU_DRAG: StreamDrag = { baseDrag: 0.4, wiggleDrag: 2.5, wake: 1.5 };
const SETTLE_S = 0.06;

/**
 * One step of the stream hitting the surface, in solver-independent units
 * (normalised cup coordinates, cup-widths, areas as fractions of the unit square).
 */
export interface StreamSplat {
  x: number;
  y: number;
  /** Stream radius, cup widths. */
  radius: number;
  /** How much wider than the stream its wake moves the surface. */
  wake: number;
  /** Velocity the surface under the wake is steered toward, cup-widths/s. */
  vx: number;
  vy: number;
  /** Area pushed outward from the stream, per second. */
  spread: number;
  /** Foam added this step: area × thickness. */
  foam: number;
  /** Browning added this step at the centre of `tintRadius` (0–1). */
  tint: number;
  tintRadius: number;
}

/**
 * Work out what `dt` seconds of pouring does, and account for it (volume,
 * whole-cup tint, the pitcher's recent motion). Returns null when nothing pours.
 */
export function planPour(
  state: PourState,
  input: PourInput,
  dt: number,
  drag: StreamDrag = CPU_DRAG,
): { ml: number; splat: StreamSplat } | null {
  const room = state.config.capacityMl - state.volumeMl;
  if (room <= 0 || input.flow <= 0 || dt <= 0) return null;
  const ml = Math.min(input.flow * state.config.maxFlowMlPerS * dt, room);
  state.volumeMl += ml;

  const float = floatShare(input.height);
  const floatMl = ml * float;
  const sinkMl = ml - floatMl;
  state.tint = Math.min(state.tint + sinkMl * TINT_PER_ML, 1);

  // Stream width grows with flow; a falling stream jitters more from higher up.
  const radius = 0.022 + 0.022 * input.flow;
  const jitter = (0.4 + 1.2 * input.height) * 0.2;
  const avg = state.pitcherAvg;
  const settle = 1 - Math.exp(-dt / SETTLE_S);
  avg.x += (input.vx - avg.x) * settle;
  avg.y += (input.vy - avg.y) * settle;
  return {
    ml,
    splat: {
      x: input.x,
      y: input.y,
      radius,
      wake: drag.wake,
      vx: input.vx * drag.baseDrag + (input.vx - avg.x) * drag.wiggleDrag + (Math.random() - 0.5) * jitter,
      vy: input.vy * drag.baseDrag + (input.vy - avg.y) * drag.wiggleDrag + (Math.random() - 0.5) * jitter,
      spread: (ml / dt) * SPREAD_PER_ML * (SINK_PUSH + (1 - SINK_PUSH) * float),
      foam: floatMl * SPREAD_PER_ML * FOAM_THICKNESS,
      // Milk diving under the crema browns it around the stream, wider than the stream.
      tint: sinkMl * TINT_LOCAL_PER_ML,
      tintRadius: radius * 2.5,
    },
  };
}

/** Pour for `dt` seconds on the CPU solver. Returns the mL actually poured (0 when full). */
export function pour(cup: Cup, input: PourInput, dt: number): number {
  const plan = planPour(cup, input, dt);
  if (!plan) return 0;
  const { splat } = plan;
  const n = cup.config.gridSize;
  addSplat(cup.fluid, {
    x: splat.x,
    y: splat.y,
    radius: splat.radius,
    amount: splat.foam * n * n,
    spread: splat.spread,
    vx: splat.vx,
    vy: splat.vy,
    wake: splat.wake,
  });
  if (splat.tint > 0) {
    addSplat(cup.fluid, { x: splat.x, y: splat.y, radius: splat.tintRadius, amount: 0, tint: splat.tint });
  }
  return plan.ml;
}

/** Surface friction, 1/s: a pushed surface coasts for roughly 1/SURFACE_DAMPING s. Tuned by feel. */
export const SURFACE_DAMPING = 4;

/** Advance the liquid. `gravity` is the cup tilt in the surface plane. */
export function settle(cup: Cup, dt: number, gravity: { x: number; y: number }): void {
  step(cup.fluid, { dt, gravity, viscosity: 0.00002, iterations: 16, damping: SURFACE_DAMPING });
}

// --- Rendering -----------------------------------------------------------

/**
 * Pack the surface for the renderer: an RGBA buffer of dye-grid pixels
 * (row-major, y down). R = foam (saturates at 1), G = milkiness of the crema
 * (local + whole cup), B unused, A = 255.
 */
export function pack(cup: Cup, out: Uint8Array): void {
  const { m, foam, tint } = cup.fluid;
  if (out.length < m * m * 4) throw new Error('pack buffer too small');
  const base = cup.tint;
  let o = 0;
  for (let j = 1; j <= m; j++) {
    for (let i = 1; i <= m; i++) {
      const k = i + (m + 2) * j;
      const f = foam[k];
      const t = base + (1 - base) * tint[k];
      out[o++] = f <= 0 ? 0 : f >= 1 ? 255 : f * 255;
      out[o++] = t >= 1 ? 255 : t * 255;
      out[o++] = 0;
      out[o++] = 255;
    }
  }
}
