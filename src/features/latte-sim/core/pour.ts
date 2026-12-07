/**
 * Pour model on top of the fluid core: how much milk goes in, whether it
 * floats as white foam or sinks and only lightens the crema, and when the cup
 * is full. Pure TypeScript, no React.
 */

import { addSplat, createFluid, step, type FluidState } from './fluid';

export interface CupConfig {
  /** Grid cells per side. */
  gridSize: number;
  /** Cup volume in mL (180 for a cappuccino cup, 300 for a latte cup). */
  capacityMl: number;
  /** Espresso already in the cup, mL. */
  espressoMl: number;
  /** Milk flow at full flow setting, mL/s. */
  maxFlowMlPerS: number;
}

export const DEFAULT_CUP: CupConfig = {
  gridSize: 64,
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

export interface Cup {
  readonly config: CupConfig;
  fluid: FluidState;
  /** mL of liquid in the cup. */
  volumeMl: number;
  /** How far the crema has been lightened by sunk milk, 0–1. */
  tint: number;
}

export function createCup(config: CupConfig = DEFAULT_CUP): Cup {
  return { config, fluid: createFluid(config.gridSize), volumeMl: config.espressoMl, tint: 0 };
}

export function isFull(cup: Cup): boolean {
  return cup.volumeMl >= cup.config.capacityMl;
}

/** 0 when only espresso is in, 1 when full. Drives the rising surface. */
export function fillLevel(cup: Cup): number {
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
 * Foam cell-units added per mL that floats. High enough that a low pour moving
 * at about one cup-width per second lays a solid white line. Tuned by feel.
 */
const FOAM_PER_ML = 10;
/**
 * Share of the pitcher's sideways speed the stream passes to the surface. A
 * moving stream mostly just moves where it lands; it barely drags the coffee.
 */
const STREAM_DRAG = 0.15;
/** Tint gained per mL that sinks. */
const TINT_PER_ML = 1 / 160;

/** Pour for `dt` seconds. Returns the mL actually poured (0 when full). */
export function pour(cup: Cup, input: PourInput, dt: number): number {
  const room = cup.config.capacityMl - cup.volumeMl;
  if (room <= 0 || input.flow <= 0) return 0;
  const ml = Math.min(input.flow * cup.config.maxFlowMlPerS * dt, room);
  cup.volumeMl += ml;

  const floatMl = ml * floatShare(input.height);
  const sinkMl = ml - floatMl;
  cup.tint = Math.min(cup.tint + sinkMl * TINT_PER_ML, 1);

  // Stream width grows with flow; a falling stream pushes harder from higher up.
  const radius = 0.025 + 0.03 * input.flow;
  const push = 0.4 + 1.2 * input.height;
  addSplat(cup.fluid, {
    x: input.x,
    y: input.y,
    radius,
    amount: floatMl * FOAM_PER_ML,
    vx: input.vx * STREAM_DRAG + (Math.random() - 0.5) * push * 0.2,
    vy: input.vy * STREAM_DRAG + (Math.random() - 0.5) * push * 0.2,
  });
  return ml;
}

/** Surface friction, 1/s: a pushed surface coasts for roughly 1/SURFACE_DAMPING s. Tuned by feel. */
const SURFACE_DAMPING = 4;

/** Advance the liquid. `gravity` is the cup tilt in the surface plane. */
export function settle(cup: Cup, dt: number, gravity: { x: number; y: number }): void {
  step(cup.fluid, { dt, gravity, viscosity: 0.00002, iterations: 16, damping: SURFACE_DAMPING });
}

// --- Rendering -----------------------------------------------------------

const CREMA = [122, 74, 38] as const;
const MILKY = [196, 152, 104] as const;
const FOAM = [252, 247, 238] as const;

/**
 * Paint the surface into an RGBA buffer of gridSize² pixels (row-major,
 * y down). Foam over crema, crema lightened by `tint`.
 */
export function paint(cup: Cup, out: Uint8Array): void {
  const { n, foam } = cup.fluid;
  if (out.length < n * n * 4) throw new Error('paint buffer too small');
  const t = cup.tint;
  const base0 = CREMA[0] + (MILKY[0] - CREMA[0]) * t;
  const base1 = CREMA[1] + (MILKY[1] - CREMA[1]) * t;
  const base2 = CREMA[2] + (MILKY[2] - CREMA[2]) * t;
  let o = 0;
  for (let j = 1; j <= n; j++) {
    for (let i = 1; i <= n; i++) {
      const d = foam[i + (n + 2) * j];
      // Soft edge: thin foam reads as a pale haze, ≥1 is solid white.
      const a = d <= 0 ? 0 : d >= 1 ? 1 : d * d * (3 - 2 * d);
      out[o++] = base0 + (FOAM[0] - base0) * a;
      out[o++] = base1 + (FOAM[1] - base1) * a;
      out[o++] = base2 + (FOAM[2] - base2) * a;
      out[o++] = 255;
    }
  }
}
