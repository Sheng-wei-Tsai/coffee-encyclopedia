import { describe, expect, it } from '@jest/globals';

import { addSplat, createFluid, foamCentroid, step, totalFoam } from '../fluid';

const DT = 1 / 60;

describe('latte-sim fluid core', () => {
  it('adds exactly the poured amount of foam', () => {
    const s = createFluid(64);
    addSplat(s, { x: 0.5, y: 0.5, radius: 0.05, amount: 120 });
    expect(totalFoam(s)).toBeCloseTo(120, 2);
  });

  it('conserves foam mass after injection', () => {
    const s = createFluid(64);
    addSplat(s, { x: 0.4, y: 0.5, radius: 0.06, amount: 200, vx: 0.8, vy: 0.2 });
    const poured = totalFoam(s);
    for (let i = 0; i < 180; i++) step(s, { dt: DT, gravity: { x: 0.3, y: -0.2 } });
    expect(totalFoam(s)).toBeCloseTo(poured, 1);
  });

  it('moves the foam toward the low side when the cup is tilted', () => {
    const s = createFluid(64);
    addSplat(s, { x: 0.5, y: 0.5, radius: 0.08, amount: 200 });
    const before = foamCentroid(s)!;
    // Tilt right: +x is downhill.
    for (let i = 0; i < 60; i++) step(s, { dt: DT, gravity: { x: 1, y: 0 } });
    const after = foamCentroid(s)!;
    expect(after.x).toBeGreaterThan(before.x + 0.05);
    expect(Math.abs(after.y - before.y)).toBeLessThan(0.02);
  });

  it('stays put on a level cup with no pour velocity', () => {
    const s = createFluid(32);
    addSplat(s, { x: 0.5, y: 0.5, radius: 0.1, amount: 50 });
    const before = foamCentroid(s)!;
    for (let i = 0; i < 60; i++) step(s, { dt: DT });
    const after = foamCentroid(s)!;
    expect(after.x).toBeCloseTo(before.x, 3);
    expect(after.y).toBeCloseTo(before.y, 3);
  });

  it('rejects a bad grid size', () => {
    expect(() => createFluid(2)).toThrow();
    expect(() => createFluid(10.5)).toThrow();
  });
});
