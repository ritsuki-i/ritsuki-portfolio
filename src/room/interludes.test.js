import { blocked, cabinet, exit, fallingWord, interludes } from "./interludes";

test("Impact swings on its left corner, drops, bounces and settles before pickup", () => {
  expect(fallingWord(0, 100)).toEqual({ angle: 0, drop: 0 });
  expect(fallingWord(0.85, 100).angle).toBeGreaterThan(fallingWord(1.28, 100).angle);
  expect(fallingWord(2.3, 100).drop).toBe(0);
  expect(fallingWord(3.04, 100).drop).toBeCloseTo(100);
  expect(fallingWord(3.2, 100).drop).toBeLessThan(100);
  expect(fallingWord(6, 100).drop).toBeCloseTo(100);
});

const measure = () => ({ length: 3, direction: -1.4 });

test("morning and night never trigger a visit", () => {
  for (const mode of [0, 2]) {
    const advance = interludes(mode);
    for (let t = 0; t < 300; t++) expect(advance(1, true, measure)).toBeNull();
  }
});

test("the cabinet, table, closed gate and wall block travel", () => {
  expect(blocked(cabinet.x, cabinet.z, 1)).toBe(true);
  expect(blocked(0.1, 1.56, 1)).toBe(true);
  expect(blocked(exit.x, exit.z, 0)).toBe(true);
  expect(blocked(exit.x, exit.z, 1)).toBe(false);
  expect(blocked(exit.x - 0.32, exit.z, 1)).toBe(true);
});

test.each([1, 3, 9])("continuous steps through the gate, outside length %s", length => {
  const advance = interludes(1);
  const layout = () => ({ length, direction: -1.4 });
  let state = advance(9, true, layout);
  let prev = state, passes = 0, maxLift = 0, lastBend = 0;
  const bends = [];
  for (let i = 0; i < 2400 && state; i++) {
    const { x, z, feet } = state.step;
    expect(blocked(x, z, state.gate)).toBe(false);
    if (state.out > 0 !== prev.out > 0) {
      passes++;
      expect(Math.abs(feet - prev.step.feet) * 0.4).toBeCloseTo(0.82 / 40, 4);
    }
    expect(Math.hypot(x - prev.step.x, z - prev.step.z) +
      Math.abs(state.out - prev.out) * length).toBeLessThan(0.022);
    if (state.work > 1.29 && state.work < 2.2) bends.push(state.bend);
    if (state.work > 4 && state.work < 5) {
      maxLift = Math.max(maxLift, state.lift);
      lastBend = state.bend;
    }
    prev = state;
    state = advance(0.025, true, layout);
  }
  expect(state).toBeNull();
  expect(passes).toBe(2);
  expect(Math.min(...bends)).toBeLessThan(0.88);
  expect(bends[bends.length - 1]).toBeGreaterThan(0.99);
  expect(maxLift).toBe(1);
  expect(lastBend).toBe(0);
  expect(prev.standing).toBe(0);
});

test("manual controls cancel the visit", () => {
  const advance = interludes(1);
  expect(advance(19, true, measure).out).toBeGreaterThan(0);
  expect(advance(1, false, measure)).toBeNull();
  expect(advance(8, true, measure)).toBeNull();
  expect(advance(1, true, measure)).toMatchObject({ time: 0, out: 0 });
});
