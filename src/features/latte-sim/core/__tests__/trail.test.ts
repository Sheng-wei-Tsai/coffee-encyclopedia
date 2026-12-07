import { describe, expect, it } from '@jest/globals';

import { createCup, pour, settle, type Cup } from '../pour';

const DT = 1 / 60;

/** Foam density at a normalised point (nearest cell). */
const foamAt = (cup: Cup, x: number, y: number) => {
  const { n, foam } = cup.fluid;
  const i = Math.min(Math.max(Math.round(x * n + 0.5), 1), n);
  const j = Math.min(Math.max(Math.round(y * n + 0.5), 1), n);
  return foam[i + (n + 2) * j];
};

/** Low pour dragged straight across the cup at `speed` cup-widths/s. */
const drag = (cup: Cup, from: number, to: number, speed: number) => {
  const frames = Math.round(Math.abs(to - from) / speed / DT);
  const dir = Math.sign(to - from);
  for (let f = 0; f <= frames; f++) {
    const x = from + (to - from) * (f / frames);
    pour(cup, { x, y: 0.5, height: 0.1, flow: 0.6, vx: dir * speed, vy: 0 }, DT);
    settle(cup, DT, { x: 0, y: 0 });
  }
};

describe('milk trail', () => {
  it('a low pour moving across the cup leaves a visible white line along its path', () => {
    const cup = createCup();
    drag(cup, 0.3, 0.7, 1);
    for (let f = 0; f < 6; f++) settle(cup, DT, { x: 0, y: 0 });

    for (const x of [0.35, 0.45, 0.55, 0.65]) {
      expect(foamAt(cup, x, 0.5)).toBeGreaterThan(0.6);
    }
  });

  it('the trail stays on the path instead of being flung away', () => {
    const cup = createCup();
    drag(cup, 0.3, 0.7, 1.5);
    for (let f = 0; f < 30; f++) settle(cup, DT, { x: 0, y: 0 });

    // Most foam sits within a stream-width band of the line it was poured on.
    const { n, foam } = cup.fluid;
    let near = 0;
    let all = 0;
    for (let j = 1; j <= n; j++) {
      for (let i = 1; i <= n; i++) {
        const d = foam[i + (n + 2) * j];
        all += d;
        const x = (i - 0.5) / n;
        const y = (j - 0.5) / n;
        if (Math.abs(y - 0.5) < 0.1 && x > 0.2 && x < 0.85) near += d;
      }
    }
    expect(near / all).toBeGreaterThan(0.8);
  });
});
