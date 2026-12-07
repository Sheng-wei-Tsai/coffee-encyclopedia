import { describe, expect, it } from '@jest/globals';

import { createTiltFilter } from '../tilt';

const settle = (f: ReturnType<typeof createTiltFilter>, beta: number, gamma: number) => {
  for (let i = 0; i < 100; i++) f.update(beta, gamma);
  return { ...f.value };
};

describe('tilt filter', () => {
  it('treats the first reading as level', () => {
    const f = createTiltFilter();
    expect(f.update(0.6, -0.3)).toEqual({ x: 0, y: 0 });
    expect(settle(f, 0.6, -0.3)).toEqual({ x: 0, y: 0 });
  });

  it('rolling right pulls toward +x, raising the top edge pulls toward +y', () => {
    const f = createTiltFilter();
    f.update(0, 0);
    const right = settle(f, 0, 0.4);
    expect(right.x).toBeGreaterThan(0.3);
    expect(Math.abs(right.y)).toBeLessThan(1e-6);

    const g = createTiltFilter();
    g.update(0, 0);
    expect(settle(g, 0.4, 0).y).toBeGreaterThan(0.3);
  });

  it('ignores hand jitter inside the dead zone', () => {
    const f = createTiltFilter({ deadZone: 0.05 });
    f.update(0, 0);
    expect(settle(f, 0.02, -0.03)).toEqual({ x: 0, y: 0 });
  });

  it('smooths a sudden jump instead of following it at once', () => {
    const f = createTiltFilter({ smoothing: 0.1 });
    f.update(0, 0);
    const first = f.update(0, 0.5).x;
    const target = settle(f, 0, 0.5).x;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(target * 0.2);
  });

  it('re-zeroes on calibrate', () => {
    const f = createTiltFilter();
    f.update(0, 0);
    settle(f, 0, 0.5);
    f.calibrate();
    expect(settle(f, 0, 0.5)).toEqual({ x: 0, y: 0 });
  });
});
