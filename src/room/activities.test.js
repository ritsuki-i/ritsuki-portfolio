import { Group, Vector3 } from "three";
import { activityClock, activitySequence, animateActor } from "./activities";
import { interludes } from "./interludes";

test("activities change every 20–35 seconds without consecutive repeats", () => {
  let seed = 1234;
  const clock = activityClock(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
  let prev = clock.advance(0);
  const actions = new Set([prev.action]);
  for (let second = 1; second <= 600; second++) {
    const next = clock.advance(1);
    if (next.time < prev.time) {
      const duration = prev.time + 1 - next.time;
      expect(duration).toBeGreaterThanOrEqual(20);
      expect(duration).toBeLessThanOrEqual(35);
      expect(next.action).not.toBe(prev.action);
      actions.add(next.action);
    }
    prev = next;
  }
  expect(actions).toEqual(new Set(["study", "walk", "guitar", "pushup"]));
});

test("the walker turns, walks, stops at a destination and heads out again", () => {
  const clock = activityClock(() => 0);
  expect(clock.advance(19).action).toBe("study");
  const first = clock.advance(1);
  expect(first.action).toBe("walk");
  expect(first.step.stride).toBe(0);
  const walking = clock.advance(1.1);
  expect(walking.step.stride).toBe(1);
  expect(walking.step.z).not.toBe(first.step.z);
  const stop = clock.advance(3.8);
  expect(stop.step.stride).toBe(0);
  const paused = clock.advance(0.6);
  expect(paused.step.x).toBeCloseTo(stop.step.x);
  expect(paused.step.z).toBeCloseTo(stop.step.z);
  clock.advance(1);
  expect(clock.advance(1).step.stride).toBe(1);
});

function makeRig() {
  const joint = () => {
    const obj = new Group();
    obj.userData.length = 0.4;
    return obj;
  };
  const sides = [-1, 1].map((s) => ({
    s,
    sleeve: { fit: () => {} },
    pant: { fit: () => {} },
    upper: joint(),
    lower: joint(),
    thigh: joint(),
    calf: joint(),
    hand: joint(),
    foot: joint(),
  }));
  const actor = { top: { fit: () => {} }, g: joint(), torso: joint(), face: joint(), sides };
  sides.forEach((side) => actor.g.add(side.hand));
  const keys = [3, 4, 8, 9].map((i) => {
    const key = joint();
    key.position.set(-2.206, 1.17, 0.45 - (i - 6) * 0.076);
    return key;
  });
  const props = {
    keys,
    page: joint(),
    chair: joint(),
    guitar: joint(),
    notes: [],
    instrument: joint(),
    table: joint(),
    stool: joint(),
  };
  return { actor, props, keys, sides };
}

test("manual activity changes travel to the guitar and return before the next action", () => {
  const sequence = activitySequence(activityClock(() => 0));
  const { actor, props } = makeRig();
  props.guitar.userData.restPosition = props.guitar.position.clone();
  props.guitar.userData.restQuaternion = props.guitar.quaternion.clone();
  props.guitar.userData.restScale = props.guitar.scale.clone();
  sequence.select("guitar");
  let state = sequence.advance(0, 1);
  expect(state.action).toBe("transition");
  const positions = [];
  while (state.action === "transition") {
    animateActor(actor, props, 1, state);
    positions.push(actor.g.position.clone());
    expect(positions.at(-1).toArray().every(Number.isFinite)).toBe(true);
    state = sequence.advance(0.1, 1);
  }
  expect(state.action).toBe("guitar");
  expect(positions.some(p => p.x > 2.4 && p.z < -1)).toBe(true);
  sequence.select("pushup");
  state = sequence.advance(0, 1);
  expect(state.from.action).toBe("guitar");
  expect(state.to.action).toBe("pushup");
  expect(state.points[0]).toEqual([2.58, -1.32]);
});

test("one shoe stays on a tread during each full stair step in both directions", () => {
  const { actor, props, sides } = makeRig();
  const advance = interludes(1);
  const route = { length: 6, stairs: 15, dx: 180, dy: -240, initial: 42, unit: 58, direction: 2.5 };
  const samples = [0, 0];
  for (let state = advance(9, true, () => route); state; state = advance(0.05, true, () => route)) {
    animateActor(actor, props, 1, { ...state, studyTime: 9, yaw: 0.77 });
    const { step, out, returning } = state;
    if (step.climb !== 1) continue;
    const scale = route.initial + out * (route.unit - route.initial);
    const hip = out * route.dy - (0.979 + 0.022 * (1 - Math.cos(2 * step.phase)) - step.crouch) * scale;
    const errors = sides.map(({ foot }) => {
      const sole = hip - (foot.position.y - 0.092) * scale;
      const tread = sole * route.stairs / route.dy;
      return Math.abs(tread - Math.round(tread));
    });
    expect(Math.min(...errors)).toBeLessThan(0.001);
    samples[returning]++;
  }
  expect(Math.min(...samples)).toBeGreaterThan(80);
});

test("the desk hands hit alternate keys and the morning book keeps its own animation", () => {
  const { actor, props, keys, sides } = makeRig();
  const study = (mode, time) => animateActor(actor, props, mode, { action: "study", time });
  const pressed = new Set();
  for (let frame = 0; frame < 60; frame++) {
    study(1, frame / 60);
    expect(props.page.visible).toBe(false);
    keys.forEach((key, i) => {
      if (key.position.y > 1.158) return;
      pressed.add(i);
      const tip = sides[i < 2 ? 1 : 0].hand.localToWorld(new Vector3(-0.016, -0.056, 0.191));
      const cap = key.position.clone();
      cap.y += 0.02;
      expect(tip.distanceTo(cap)).toBeLessThan(0.016);
    });
  }
  expect(pressed.size).toBe(4);
  study(1, 5);
  expect(keys.every((k) => k.position.y === 1.17)).toBe(true);
  study(0, 4.06);
  expect(props.page.visible).toBe(true);
  expect(props.page.rotation.z).toBeCloseTo(Math.PI / 2);
  study(2, 0);
  expect(actor.g.visible).toBe(false);
  expect(props.page.visible).toBe(false);
});
