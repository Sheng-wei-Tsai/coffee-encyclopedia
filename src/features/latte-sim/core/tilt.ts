/**
 * Turns device rotation into a gravity vector on the cup surface.
 * Zeroed on the first reading (or on `calibrate()`), so however the user holds
 * the phone when the screen opens counts as "level". Pure TypeScript.
 */

export interface TiltFilterOptions {
  /** Low-pass factor per sample, 0–1. Higher follows the sensor faster. */
  smoothing?: number;
  /** Gravity in cup-widths/s² at a 90° tilt. */
  strength?: number;
  /** Tilt below this many radians counts as level (hand jitter). */
  deadZone?: number;
}

export interface TiltFilter {
  /** Feed one reading: beta = pitch, gamma = roll, both in radians. */
  update(beta: number, gamma: number): { x: number; y: number };
  /** Treat the next reading as level. */
  calibrate(): void;
  readonly value: { x: number; y: number };
}

export function createTiltFilter(opts: TiltFilterOptions = {}): TiltFilter {
  const k = opts.smoothing ?? 0.2;
  const strength = opts.strength ?? 1.5;
  const dead = opts.deadZone ?? 0.03;
  let zero: { beta: number; gamma: number } | null = null;
  const value = { x: 0, y: 0 };

  const shape = (rad: number) => {
    const s = Math.sin(Math.max(Math.min(rad, Math.PI / 2), -Math.PI / 2));
    const deadS = Math.sin(dead);
    if (Math.abs(s) <= deadS) return 0;
    return (s - Math.sign(s) * deadS) * strength;
  };

  return {
    value,
    calibrate() {
      zero = null;
      value.x = 0;
      value.y = 0;
    },
    update(beta, gamma) {
      if (zero === null) zero = { beta, gamma };
      // Roll right → liquid runs right (+x); top edge raised → runs toward the bottom (+y).
      const tx = shape(gamma - zero.gamma);
      const ty = shape(beta - zero.beta);
      value.x += (tx - value.x) * k;
      value.y += (ty - value.y) * k;
      return value;
    },
  };
}
