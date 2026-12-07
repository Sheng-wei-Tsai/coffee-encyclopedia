import { describe, expect, it } from '@jest/globals';

import { foamAt as foamIn } from '../fluid';
import { createCup, pour, settle, type Cup } from '../pour';

const foamAt = (cup: Cup, x: number, y: number) => foamIn(cup.fluid, x, y);

const DT = 1 / 60;

/**
 * Low pour dragged straight across the cup, reaching `speed` cup-widths/s
 * after 0.1 s the way a finger (and the gesture's velocity estimate) does.
 */
const drag = (cup: Cup, from: number, to: number, speed: number) => {
  const dir = Math.sign(to - from);
  let x = from;
  for (let f = 0; dir * (to - x) > 0; f++) {
    const v = dir * speed * Math.min(1, (f * DT) / 0.1);
    pour(cup, { x, y: 0.5, height: 0.1, flow: 0.6, vx: v, vy: 0 }, DT);
    settle(cup, DT, { x: 0, y: 0 });
    x += v * DT;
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
    const { m, foam } = cup.fluid;
    let near = 0;
    let all = 0;
    for (let j = 1; j <= m; j++) {
      for (let i = 1; i <= m; i++) {
        const d = foam[i + (m + 2) * j];
        all += d;
        const x = (i - 0.5) / m;
        const y = (j - 0.5) / m;
        if (Math.abs(y - 0.5) < 0.1 && x > 0.2 && x < 0.85) near += d;
      }
    }
    expect(near / all).toBeGreaterThan(0.8);
  });
});
