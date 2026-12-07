import { describe, expect, it } from '@jest/globals';

import { foamAt, totalFoam } from '../fluid';
import {
  CPU_DRAG,
  createCup,
  createPourState,
  fillLevel,
  floatShare,
  GPU_DRAG,
  isFull,
  pack,
  planPour,
  pour,
  settle,
  type Cup,
  type PourInput,
} from '../pour';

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

describe('spreading and browning', () => {
  /** Share of the cup surface with visible foam. */
  const coverage = (cup: Cup) => {
    let hit = 0;
    let all = 0;
    for (let y = 0.02; y < 1; y += 0.02) {
      for (let x = 0.02; x < 1; x += 0.02) {
        if ((x - 0.5) ** 2 + (y - 0.5) ** 2 > 0.25) continue;
        all++;
        if (foamAt(cup.fluid, x, y) > 0.5) hit++;
      }
    }
    return hit / all;
  };

  it('a low pour held still grows a white blob outward, far wider than the stream', () => {
    const cup = createCup();
    for (let i = 0; i < 30; i++) {
      pour(cup, centre(0, 0.6), DT);
      settle(cup, DT, { x: 0, y: 0 });
    }
    const early = coverage(cup);
    for (let i = 0; i < 90; i++) {
      pour(cup, centre(0, 0.6), DT);
      settle(cup, DT, { x: 0, y: 0 });
    }
    const later = coverage(cup);
    expect(later).toBeGreaterThan(early * 2);
    // Stream radius is ~0.035 cup widths; the blob should reach well past it.
    expect(foamAt(cup.fluid, 0.5 + 0.12, 0.5)).toBeGreaterThan(0.5);
    expect(foamAt(cup.fluid, 0.5, 0.5 - 0.12)).toBeGreaterThan(0.5);
  });

  it('pouring into the middle pushes earlier foam outward', () => {
    const cup = createCup();
    /** Rightmost x on the centre line with visible foam. */
    const edge = () => {
      let x = 0.5;
      for (let t = 0.5; t < 1; t += 0.005) if (foamAt(cup.fluid, t, 0.5) > 0.5) x = t;
      return x;
    };
    const side = { ...centre(0, 0.6), x: 0.62 };
    for (let i = 0; i < 20; i++) {
      pour(cup, side, DT);
      settle(cup, DT, { x: 0, y: 0 });
    }
    const before = edge();
    for (let i = 0; i < 60; i++) {
      pour(cup, centre(0, 0.6), DT);
      settle(cup, DT, { x: 0, y: 0 });
    }
    expect(before).toBeGreaterThan(0.62);
    expect(edge()).toBeGreaterThan(before + 0.04);
  });

  it('a high pour browns the crema around the stream, not the far side', () => {
    const cup = createCup();
    const left = { ...centre(1, 0.8), x: 0.3 };
    for (let i = 0; i < 60; i++) {
      pour(cup, left, DT);
      settle(cup, DT, { x: 0, y: 0 });
    }
    const { m, tint } = cup.fluid;
    const at = (x: number) => tint[Math.round(x * m + 0.5) + (m + 2) * Math.round(0.5 * m + 0.5)];
    expect(at(0.3)).toBeGreaterThan(0.3);
    expect(at(0.8)).toBeLessThan(at(0.3) * 0.2);
  });
});

describe('pack', () => {
  const small = { gridSize: 16, dyeScale: 2, capacityMl: 300, espressoMl: 40, maxFlowMlPerS: 45 };

  it('packs foam in red and milkiness in green on the dye grid', () => {
    const cup = createCup(small);
    const out = new Uint8Array(32 * 32 * 4);
    pack(cup, out);
    expect(Array.from(out.slice(0, 4))).toEqual([0, 0, 0, 255]);

    cup.fluid.foam.fill(2);
    cup.fluid.tint.fill(0.5);
    pack(cup, out);
    expect(Array.from(out.slice(0, 4))).toEqual([255, 127, 0, 255]);
  });

  it('rejects a short buffer', () => {
    const cup = createCup(small);
    expect(() => pack(cup, new Uint8Array(10))).toThrow();
  });
});

describe('planPour (shared by both solvers)', () => {
  const input: PourInput = { x: 0.4, y: 0.6, height: 0.1, flow: 0.6, vx: 1, vy: 0 };

  it('accounts volume once and describes the stream in cup units', () => {
    const state = createPourState();
    const plan = planPour(state, input, 1 / 60)!;
    expect(state.volumeMl).toBeCloseTo(40 + 0.6 * 45 / 60);
    expect(plan.splat.x).toBe(0.4);
    expect(plan.splat.y).toBe(0.6);
    expect(plan.splat.foam).toBeGreaterThan(0);
    expect(plan.splat.spread).toBeGreaterThan(0);
  });

  it('drags the surface harder on the fine GPU grid than on the CPU grid', () => {
    const vx = (drag: typeof CPU_DRAG) => {
      const state = createPourState();
      // A sudden sideways move: the wiggle part of the motion.
      let v = 0;
      for (let i = 0; i < 3; i++) v = planPour(state, input, 1 / 60, drag)!.splat.vx;
      return v;
    };
    expect(vx(GPU_DRAG)).toBeGreaterThan(vx(CPU_DRAG));
  });

  it('pours nothing into a full cup', () => {
    const state = createPourState();
    state.volumeMl = state.config.capacityMl;
    expect(planPour(state, input, 1 / 60)).toBeNull();
  });
});
