import { describe, expect, it } from '@jest/globals';

import { totalFoam } from '../fluid';
import { createCup, fillLevel, floatShare, isFull, paint, pour, settle, type PourInput } from '../pour';

const DT = 1 / 60;
const centre = (height: number, flow = 1): PourInput => ({ x: 0.5, y: 0.5, height, flow, vx: 0, vy: 0 });

describe('pour model', () => {
  it('floats milk from a low pour and sinks it from a high pour', () => {
    expect(floatShare(0)).toBe(1);
    expect(floatShare(1)).toBe(0);
    expect(floatShare(0.2)).toBeGreaterThan(floatShare(0.8));
  });

  it('a high pour lightens the crema but draws no foam', () => {
    const cup = createCup();
    for (let i = 0; i < 60; i++) pour(cup, centre(1), DT);
    expect(totalFoam(cup.fluid)).toBeCloseTo(0, 5);
    expect(cup.tint).toBeGreaterThan(0);
  });

  it('a low pour draws foam', () => {
    const cup = createCup();
    for (let i = 0; i < 30; i++) pour(cup, centre(0), DT);
    expect(totalFoam(cup.fluid)).toBeGreaterThan(10);
  });

  it('stops at the rim', () => {
    const cup = createCup();
    let poured = 0;
    for (let i = 0; i < 60 * 30; i++) poured += pour(cup, centre(0.5), DT);
    expect(isFull(cup)).toBe(true);
    expect(fillLevel(cup)).toBe(1);
    expect(cup.volumeMl).toBeCloseTo(cup.config.capacityMl, 6);
    expect(poured).toBeCloseTo(cup.config.capacityMl - cup.config.espressoMl, 6);
    expect(pour(cup, centre(0), DT)).toBe(0);
  });

  it('keeps foam after the pour while the liquid settles', () => {
    const cup = createCup();
    for (let i = 0; i < 30; i++) pour(cup, centre(0), DT);
    const before = totalFoam(cup.fluid);
    for (let i = 0; i < 120; i++) settle(cup, DT, { x: 0.2, y: 0 });
    expect(totalFoam(cup.fluid)).toBeCloseTo(before, 1);
  });
});

describe('paint', () => {
  it('paints crema where there is no foam and white where it is thick', () => {
    const cup = createCup({ gridSize: 16, capacityMl: 300, espressoMl: 40, maxFlowMlPerS: 45 });
    const out = new Uint8Array(16 * 16 * 4);
    paint(cup, out);
    expect(Array.from(out.slice(0, 4))).toEqual([122, 74, 38, 255]);

    cup.fluid.foam.fill(2);
    paint(cup, out);
    expect(Array.from(out.slice(0, 4))).toEqual([252, 247, 238, 255]);
  });

  it('rejects a short buffer', () => {
    const cup = createCup({ gridSize: 16, capacityMl: 300, espressoMl: 40, maxFlowMlPerS: 45 });
    expect(() => paint(cup, new Uint8Array(10))).toThrow();
  });
});
