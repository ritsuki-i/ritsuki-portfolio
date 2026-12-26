import * as T from "three";

const { sin, cos, PI } = Math;
const up = new T.Vector3(0, 1, 0);
const gravity = new T.Vector3(),
  inverse = new T.Quaternion();
const delta = new T.Vector3();
const activities = ["study", "walk", "pushup", "guitar"];
const lerp = T.MathUtils.lerp;
const smooth = T.MathUtils.smoothstep;

// This polyline runs between the chair and bed, then around the low table.
// Destinations are distances along the aisle, so a walk never cuts across furniture.
const aisle = new T.CurvePath();
const stops = [
  [-0.69, -1.27],
  [-0.478, -0.66],
  [-0.49, 0.32],
  [-0.538, 0.96],
  [-0.86, 1.408],
  [-1.39, 1.944],
];
for (let i = 1; i < stops.length; i++)
  aisle.add(new T.LineCurve(new T.Vector2(...stops[i - 1]), new T.Vector2(...stops[i])));
const length = aisle.getLength();

function makeWalk(random) {
  let from = 0.71,
    to = 0.71,
    begin = 0,
    arrive = 0,
    depart = 0,
    heading = 0.77,
    previous = 0.77;
  return (time) => {
    if (time >= depart) {
      from = to;
      const options = [0.02, 0.25, 0.48, 0.71, 0.99].filter((d) => Math.abs(d - from) > 0.3);
      to = options[Math.floor(random() * options.length)];
      previous = heading;
      begin = time + 0.52;
      arrive = begin + (Math.abs(to - from) * length) / 0.68;
      depart = arrive + 1.6 + random() * 2.4;
    }
    const f = T.MathUtils.clamp((time - begin) / (arrive - begin), 0, 1);
    const progress = lerp(from, to, f);
    const point = aisle.getPoint(progress);
    const tangent = aisle
      .getPoint(Math.min(1, progress + 0.06))
      .sub(aisle.getPoint(Math.max(0, progress - 0.06)))
      .multiplyScalar(Math.sign(to - from));
    const angle = Math.atan2(tangent.x, tangent.y);
    const turn = angle - previous;
    heading = previous + Math.atan2(sin(turn), cos(turn)) * smooth(time, begin - 0.52, begin);
    const stride = smooth(time, begin, begin + 0.27) * (1 - smooth(time, arrive - 0.27, arrive));
    return { x: point.x, z: point.y, heading, stride, phase: (time - begin) * 5.75 };
  };
}

// Advance only the foreground clock. Drawing the magnifier's preview must
// never consume random choices or advance a walk.
export function activityClock(random = Math.random) {
  const duration = () => 20 + 15 * random();
  let action = "study",
    elapsed = 0,
    until = duration(),
    walk;
  return {
    select(next) {
      if (!activities.includes(next)) return;
      action = next;
      elapsed = 0;
      until = Infinity;
      walk = next === "walk" ? makeWalk(random) : undefined;
    },
    resume() { until = elapsed + duration(); },
    get studying() { return action === "study"; },
    get elapsed() { return elapsed; },
    advance(dt) {
      elapsed += dt;
      while (elapsed >= until) {
        elapsed -= until;
        const previousAction = action;
        const choices = activities.filter((a) => a !== previousAction);
        action = choices[Math.floor(random() * choices.length)];
        until = duration();
        if (action === "walk") walk = makeWalk(random);
      }
      return { action, time: elapsed, step: action === "walk" ? walk(elapsed) : null };
    },
  };
}

// The clock chooses activities; this wrapper lets each change finish before
// advancing that clock again. Routes use the aisle and go around the bed.
export function activitySequence(clock) {
  let current = clock.advance(0), transition = null;
  let request = null;
  const position = (state, mode) => {
    if (state.action === "walk") return [state.step.x, state.step.z];
    if (state.action === "study") return mode === 1 ? [-1.331, 0.293] : [-0.368, 0.978];
    if (state.action === "guitar") return [2.58, -1.32];
    return [0.17, 1.64];
  };
  const route = (from, to, mode) => {
    const a = position(from, mode), b = position(to, mode);
    const aisleA = [-0.69, Math.max(-0.66, Math.min(1.5, a[1]))];
    const aisleB = [-0.69, Math.max(-0.66, Math.min(1.5, b[1]))];
    const right = p => p[0] > 1.7;
    const points = [a];
    if (right(a)) points.push([2.58, 2.55], [-0.69, 2.55]);
    else points.push(aisleA);
    if (right(b)) points.push([-0.69, 2.55], [2.58, 2.55]);
    else points.push(aisleB);
    points.push(b);
    return points.filter((p, i) => !i || Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) > 0.02);
  };
  return {
    select(next) { if (next === "auto") { request = null; clock.resume(); } else request = next; },
    get studying() { return !transition && current.action === "study"; },
    get elapsed() { return clock.elapsed; },
    advance(dt, mode) {
      if (transition) {
        transition.time += dt;
        if (transition.time < transition.duration) return transition;
        current = transition.to;
        transition = null;
      }
      let next;
      if (request) {
        clock.select(request);
        request = null;
        next = clock.advance(0);
      } else next = clock.advance(dt);
      if (next.action !== current.action) {
        const points = route(current, next, mode);
        const distance = points.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
        transition = { action: "transition", from: current, to: next, points, time: 0,
          duration: 2.2 + distance / 0.64 + (current.action === "guitar" ? 1.6 : 0) + (next.action === "guitar" ? 1.6 : 0) };
        return transition;
      }
      current = next;
      return current;
    },
  };
}

function bone(joint, start, end) {
  joint.position.set(...start);
  delta.set(...end).sub(joint.position);
  joint.scale.y = delta.length() / joint.userData.length;
  joint.quaternion.setFromUnitVectors(up, delta.normalize());
}
function legs(side, knee, ankle, tilt = 0, yaw = 0) {
  bone(side.thigh, [side.s * 0.124, 0.154, 0], knee);
  bone(side.calf, knee, ankle);
  side.foot.position.set(...ankle);
  side.foot.rotation.set(tilt, yaw, 0);
}
function arms(side, elbow, wrist, pitch = 0, yaw = 0, roll = 0) {
  bone(side.lower, elbow, wrist);
  side.hand.position.set(...wrist);
  side.hand.rotation.set(pitch, yaw, roll);
}

function study({ g, torso, face, sides }, page, t) {
  const f = smooth(t % 6.4, 3.3, 4.82),
    reach = sin(PI * f);
  page.rotation.z = 0.048 + f * (PI - 0.096);
  g.position.set(-0.368, 0.069, 0.978);
  g.rotation.y = 0.756;
  torso.rotation.x = 0.073 + 0.013 * sin(t * 1.84);
  face.rotation.set(
    -0.364 + 0.062 * sin(1.78 * t) + 0.105 * reach,
    -0.035 + 0.071 * sin(0.96 * t) - 0.15 * reach,
    0.032 * sin(t * 1.1),
  );
  for (const side of sides) {
    const s = side.s,
      m = s === 1 ? reach : 0;
    const wrist = [s * 0.244 - m * 0.31 * f, 0.633 + 0.247 * m, 0.508 + 0.051 * m];
    arms(side, [s * 0.354 - 0.08 * m, 0.474 + 0.113 * m, 0.155], wrist, -0.16 * m, -s * 0.237 - 0.436 * m);
    legs(side, [s * 0.365, 0.217, 0.349], [-s * 0.091, 0.114, 0.533 + s * 0.08], 0, (-s * PI) / 2);
  }
}
// The caps are in room space after batching. Aim the middle fingers at
// their actual positions, so moving the keyboard also moves the hands.
function typeAtDesk({ g, torso, face, sides }, keys, t) {
  g.position.set(-1.331, 0.725, 0.293);
  g.rotation.y = -1.397;
  const pause = smooth(t % 5.7, 4.44, 4.72) * (1 - smooth(t % 5.7, 5.39, 5.7));
  torso.rotation.x = 0.148 + 0.012 * sin(t * 1.84) - 0.041 * pause;
  face.rotation.set(
    -0.132 + 0.043 * sin(t * 1.78) + 0.186 * smooth(sin(t * 1.53), 0.64, 1),
    0.075 + 0.09 * sin(t * 0.93),
    0.022 * sin(t * 1.1),
  );
  const beat = t * 3.28 + 0.12 * sin(3.4 * t);
  for (const side of sides) {
    const s = side.s;
    const phase = beat + (s < 0 ? 0.5 : 0);
    const tap = (1 - pause) * Math.max(0, sin(phase * 2 * PI)) ** 2;
    const outer = smooth(-cos(phase * PI - PI * 0.25), -0.68, 0.68);
    const innerKey = keys[s > 0 ? 1 : 2],
      outerKey = keys[s > 0 ? 0 : 3];
    const key = outer > 0.5 ? outerKey : innerKey;
    key.position.y -= 0.014 * smooth(tap, 0.56, 1);
    const wrist = g.worldToLocal(new T.Vector3().lerpVectors(innerKey.position, outerKey.position, outer));
    wrist.x += 0.016;
    wrist.y += 0.141 - 0.045 * tap;
    wrist.z -= 0.184;
    arms(side, [s * 0.32, 0.496 + 0.022 * (1 - tap), 0.256], wrist.toArray(), 0.14 * tap, 0, -s * 0.038);
    legs(side, [s * 0.172, 0.097, 0.565], [s * 0.192, -0.616, 0.667]);
  }
}
function stand(side, phase, stride) {
  const s = side.s;
  const swing = ((s * 2) / PI) * Math.asin(sin(phase)) * stride;
  const lift = Math.max(0, s * cos(phase)) * stride;
  legs(
    side,
    [s * 0.14, -0.362 + 0.042 * lift, 0.065 + 0.16 * swing + 0.136 * lift],
    [s * 0.147, -0.887 + 0.121 * lift - 0.022 * stride * (1 - Math.cos(phase * 2)), 0.221 * swing],
    0.195 * lift,
    0.088 * s,
  );
}
function walk({ g, torso, face, sides }, t, { x, z, heading, stride, phase }) {
  const onRug = 1 - smooth(Math.hypot(x - 0.635, z - 1.368), 1.239, 1.46);
  g.position.set(x, 0.84 * (0.979 + 0.022 * stride * (1 - cos(2 * phase))) + 0.064 * onRug, z);
  g.rotation.y = heading;
  torso.rotation.set(0.033 * stride, 0.083 * stride * sin(phase), 0.042 * stride * cos(phase));
  face.rotation.set(
    -0.078 * stride + 0.031 * stride * sin(phase * 2),
    0.24 * sin(t * 1.32) * (1 - stride),
    0.124 * sin(0.81 * t) * (1 - stride),
  );
  for (const side of sides) {
    const s = side.s,
      wave = -s * stride * sin(phase);
    stand(side, phase, stride);
    arms(
      side,
      [s * lerp(0.303, 0.395, stride), lerp(0.342, 0.434, stride), 0.018 + 0.13 * wave],
      [
        s * lerp(0.211, 0.395, stride),
        lerp(0.253, 0.106, stride) + 0.054 * wave * wave,
        lerp(0.142, 0.119, stride) + 0.31 * wave,
      ],
      lerp(-0.14, 1.23, stride) - 0.35 * wave,
      -1.91 * s * (1 - stride),
      -0.14 * s,
    );
  }
}

function visit(actor, props, state) {
  const { g, face, sides, torso } = actor;
  const { time, step, reach, lift, bend, out, returning, turn, strain, yaw, swivel, load } = state;
  if (state.standing < 1) {
    const weight = 1 - state.standing;
    g.scale.setScalar(1);
    face.position.z = 0.052;
    typeAtDesk(actor, props.keys, state.studyTime);
    g.rotation.y *= 1 - swivel;
    g.position.z += 0.24 * swivel;
    for (const side of sides) {
      const s = side.s;
      const relax = smooth(swivel, 0, 0.48);
      const blend = (joint, to) => joint.position.toArray().map((v, i) => lerp(v, to[i], relax));
      arms(side, blend(side.lower, [s * 0.31, 0.39, 0.14]), blend(side.hand, [s * 0.23, 0.29, 0.42]));
    }
    const pivots = [g, torso, face, ...sides.flatMap(s => [s.lower, s.hand, s.calf, s.foot])];
    const seated = pivots.map(p => [p.position.clone(), p.quaternion.clone()]);
    walk(actor, time, step);
    pivots.forEach((p, i) => {
      p.position.lerp(seated[i][0], weight);
      p.quaternion.slerp(seated[i][1], weight);
    });
    g.scale.setScalar(lerp(0.84, 1, weight));
    torso.rotation.x += 0.26 * sin(PI * weight);
    for (const side of sides) {
      bone(side.thigh, [side.s * 0.124, 0.154, 0], side.calf.position.toArray());
      bone(side.calf, side.calf.position.toArray(), side.foot.position.toArray());
      bone(side.lower, side.lower.position.toArray(), side.hand.position.toArray());
    }
    if (time <= 3.55) {
      const look = smooth(time, 0.3, 1.1) * weight;
      face.rotation.x += look * (-0.24 + 0.47 * smooth(time, 2.35, 3.08));
      face.rotation.y += look * 0.52;
      face.rotation.z += look * 0.12 * sin(time * 3);
    }
    return;
  }
  walk(actor, time, step);
  const { stairs, dx, dy, initial, unit } = state.route;
  step.climb = stairs ? smooth(out * stairs, 0, 1.3) * step.stride : 0;
  const tread = step.climb ? step.climb / (stairs * lerp(initial, unit, out)) : 0;
  step.crouch = Math.min(0.21, -dy * tread * 0.52);
  // During support the ankle travels back by exactly the distance the
  // pelvis advances. The other shoe lifts and passes it on the swing.
  for (const side of sides) {
    const s = side.s;
    const cycle = (step.feet + (s > 0 ? 1 : 0)) % 2;
    const swing = Math.max(0, cycle - 1);
    const rise = sin(PI * swing) * step.stride;
    const offset = cycle <= 1 ? 0.5 - cycle : 2 * smooth(swing, 0, 1) - swing - 0.5;
    const z = offset * (step.stepLength / 0.84 * (step.stride - step.climb) + Math.abs(dx) * tread);
    const level = step.crouch - dy * tread * offset * (1 - 2 * returning);
    const ankle = [s * (0.14 + bend * 0.05), -0.887 + level + rise * 0.15 + bend * 0.48
      - 0.022 * step.stride * (1 - cos(2 * step.phase)), z];
    const height = 0.154 - ankle[1];
    const span = Math.hypot(height, z);
    const flex = Math.sqrt(Math.max(0, 0.524 ** 2 - span * span / 4));
    legs(side, [s * (0.14 + 0.14 * bend), 0.154 - height / 2 + flex * z / span,
      z / 2 + flex * height / span], ankle, 0.2 * rise, 0.09 * s);
  }
  if (!out) return;
  const bearing = lerp(state.route.direction, Math.sign(dx) * 1.64, step.climb);
  const heading = bearing * (1 - turn) + (bearing > 0 ? bearing - PI : bearing + PI) * returning;
  const start = step.heading - yaw;
  const delta = heading - start;
  g.rotation.y = start + Math.atan2(sin(delta), cos(delta)) * smooth(out, 0, 0.38);
  torso.rotation.x += 0.52 * bend - 0.115 * lift + 0.08 * reach;
  torso.rotation.z += 0.035 * load + strain;
  face.rotation.set(0.18 * bend - 0.29 * lift - 0.08 * reach,
    0.045 * sin(time * 2), -0.08 * load + 0.04 * sin(time * 3));
  if (!reach) return;
  for (const side of sides) {
    const s = side.s;
    const elbow = [s * 0.46, 0.42 + lift * 0.57, 0.25 + bend * 0.22];
    const wrist = [s * 0.42, 0.62 - 0.5 * bend + lift * 0.8 + strain * s, 0.56 - 0.23 * lift];
    const blend = (joint, to) => joint.position.toArray().map((v, i) => lerp(v, to[i], reach));
    arms(side, blend(side.lower, elbow), blend(side.hand, wrist), -reach * lift,
      -s * 0.28, -s * reach * 0.18);
  }
}

function pushup({ g, face, sides }, t) {
  // Pivot a straight back about the toes. The palms stay planted and
  // the elbows fold back as the shoulders lower.
  const high = 0.5 + 0.5 * cos(t * 2.94);
  const slope = 0.084 + 0.223 * high;
  const yaw = 1.835;
  const radius = 0.906 * cos(slope);
  g.position.set(
    -0.566 + 0.84 * radius * sin(yaw),
    0.064 + 0.84 * (0.229 + 0.906 * sin(slope)),
    1.837 + 0.84 * radius * cos(yaw),
  );
  g.rotation.set(PI / 2 - slope, yaw, 0, "YXZ");
  face.rotation.x = -0.135 + 0.057 * high;
  const local = (x, y, z) => {
    const dy = y - (g.position.y - 0.064) / 0.84,
      dz = z - radius;
    return [x, dy * sin(slope) + dz * cos(slope), -dy * cos(slope) + dz * sin(slope)];
  };
  for (const side of sides) {
    const s = side.s;
    legs(side, [s * 0.158, -0.384, 0.016], [s * 0.182, -0.906, 0], -0.34);
    const wrist = local(s * 0.406, 0.094, 1.712);
    const elbow = local(s * (0.491 - 0.085 * high), 0.254 + 0.176 * high, 1.308 + 0.185 * high);
    arms(side, elbow, wrist, slope - PI / 2);
  }
}

function play({ g, face, torso, sides }, notes, t) {
  g.position.set(2.58, 0.867, -1.32);
  g.rotation.y = 2.9;
  const beat = t * 7.1;
  torso.rotation.z = 0.024 * sin(beat * 0.5);
  face.rotation.set(0.062 + 0.053 * sin(beat), 0.11 + 0.13 * sin(beat * 0.25), -0.056);
  for (const side of sides) {
    stand(side, 0, 0);
    if (side.s === -1)
      arms(side, [-0.449, 0.626, 0.252], [-0.248, 0.482 + 0.13 * sin(beat), 0.477], 0.48 * sin(beat), 1.21, -0.6);
    else arms(side, [0.387, 0.393, 0.18], [0.531, 0.64 + 0.031 * sin(beat * 0.25), 0.324], -0.85, 0.42, 0.35);
  }
  notes.forEach((note, i) => {
    const u = (t * 0.61 + i / notes.length) % 1;
    note.position.set(0.728 + 0.15 * sin(4 * u + i * 3) + 0.228 * u, 1.028 + u * 0.91, 0.16);
    note.rotation.z = -0.19 + 0.26 * sin(i + u * 6);
    note.scale.setScalar(Math.sqrt(sin(PI * u)));
  });
}

export function animateActor(actor, props, mode, state) {
  if (state.action === "transition") {
    transitionActor(actor, props, mode, state);
    return;
  }
  const { g, face, torso } = actor;
  const { keys, page, guitar, notes } = props;
  const { action, time, step } = state;
  const desk = mode === 1 && action === "study",
    music = mode !== 2 && action === "guitar";
  g.visible = mode !== 2;
  page.visible = mode === 0 && action === "study";
  props.chair.rotation.set(0, PI / 2 + 0.174 + (state.swivel ?? 0) * (PI / 2 - 0.174), 0);
  props.chair.position.x =
    mode !== 2 && action === "walk" ? -1.478 : -1.313;
  keys.forEach((key) => {
    key.position.y = 1.17;
  });
  guitar.visible = !music;
  props.instrument.visible = music;
  notes.forEach((n) => (n.visible = music));
  // Clear the rug for exercise. Move the assembled table with its book
  // and cup, and keep the pigeon on its cushion at the edge of the rug.
  const exercising = mode !== 2 && action === "pushup";
  props.table.position.set(exercising ? -1.265 : 0.481, exercising ? 0 : 0.058, exercising ? 1.754 : 1.568);
  props.stool.position.set(exercising ? 0.501 : 1.426, 0.211, exercising ? 2.298 : 1.874);
  if (mode === 2) return;
  g.rotation.set(0, 0, 0, "YXZ");
  g.scale.setScalar(action === "study" ? 1 : 0.84);
  torso.rotation.set(0, 0, 0);
  face.rotation.set(0, 0, 0);
  face.position.set(0, 1.101, desk ? 0.052 : 0.036);

  if (desk) typeAtDesk(actor, keys, time);
  else if (action === "study") {
    page.position.set(0.253, 0.738, 1.513);
    page.rotation.order = "YXZ";
    study(actor, page, time);
    page.rotation.y = g.rotation.y;
  } else if (action === "walk") walk(actor, time, step);
  else if (action === "repair") visit(actor, props, state);
  else if (action === "pushup") pushup(actor, time);
  else play(actor, notes, time);

  gravity.set(0, -1, 0).applyQuaternion(inverse.copy(g.quaternion).invert());
  for (const { s, sleeve, pant, upper, lower, hand, thigh, calf, foot } of actor.sides) {
    // Keep the shoulder socket inside the moving chest as it leans and twists.
    const shoulder = delta
      .set(0.228 * s, 0.595, 0.015)
      .applyQuaternion(torso.quaternion)
      .add(torso.position);
    bone(upper, shoulder.toArray(), lower.position.toArray());
    sleeve.fit(upper.position, lower.position, hand.position, gravity);
    pant.fit(thigh.position, calf.position, foot.position, gravity);
  }
  actor.top.fit(torso);
}

function transitionActor(actor, props, mode, state) {
  const { from, to, points, time, duration } = state;
  const nodes = [actor.g, actor.torso, actor.face, ...actor.sides.flatMap(s => [s.upper, s.lower, s.hand, s.thigh, s.calf, s.foot])];
  const save = () => nodes.map(n => [n.position.clone(), n.quaternion.clone(), n.scale.clone()]);
  const restore = pose => nodes.forEach((n, i) => {
    n.position.copy(pose[i][0]); n.quaternion.copy(pose[i][1]); n.scale.copy(pose[i][2]);
  });
  const blend = (a, b, f) => nodes.forEach((n, i) => {
    n.position.lerpVectors(a[i][0], b[i][0], f);
    n.quaternion.copy(a[i][1]).slerp(b[i][1], f);
    n.scale.lerpVectors(a[i][2], b[i][2], f);
  });
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  const total = lengths.reduce((a, b) => a + b, 0);
  const departure = 1.1 + (from.action === "guitar" ? 1.6 : 0);
  const arrival = 1.1 + (to.action === "guitar" ? 1.6 : 0);
  const progress = T.MathUtils.clamp((time - departure) / Math.max(0.001, duration - departure - arrival), 0, 1);
  let distance = progress * total, index = 0;
  while (index < lengths.length - 1 && distance > lengths[index]) distance -= lengths[index++];
  const a = points[index], b = points[index + 1] || a;
  const f = lengths[index] ? distance / lengths[index] : 0;
  const heading = Math.atan2(b[0] - a[0], b[1] - a[1]);
  const stride = smooth(progress, 0, 0.08) * (1 - smooth(progress, 0.92, 1));
  const step = { x: lerp(a[0], b[0], f), z: lerp(a[1], b[1], f), heading, stride, phase: progress * total * 8.5 };
  const atStart = time < departure;
  const atEnd = time > duration - arrival;
  const endpoint = atStart ? from : to;
  animateActor(actor, props, mode, endpoint);
  const pose = save();
  animateActor(actor, props, mode, { action: "walk", time, step });
  const walking = save();
  if (atStart) blend(pose, walking, smooth(time, departure - 1.1, departure));
  else if (atEnd) blend(walking, pose, smooth(time, duration - arrival, duration - arrival + 1.1));
  else restore(walking);
  // Keep the same guitar mesh during the reach and placement.
  const transfer = from.action === "guitar" && time < 1.6 ? 1 - smooth(time, 0.2, 1.5)
    : to.action === "guitar" && time > duration - 1.6 ? smooth(time, duration - 1.5, duration - 0.2) : 0;
  const handling = (from.action === "guitar" && time < 1.6) || (to.action === "guitar" && time > duration - 1.6);
  props.instrument.visible = false;
  props.guitar.visible = true;
  props.notes.forEach(n => n.visible = false);
  if (from.action === "pushup" || to.action === "pushup") {
    props.table.position.set(-1.265, 0, 1.754);
    props.stool.position.set(0.501, 0.211, 2.298);
  }
  if (handling) {
    actor.g.updateMatrixWorld(true);
    props.instrument.updateMatrixWorld(true);
    const held = props.instrument.matrixWorld.clone();
    const p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3();
    held.decompose(p, q, s);
    props.guitar.position.copy(props.guitar.userData.restPosition).lerp(p, transfer);
    props.guitar.quaternion.copy(props.guitar.userData.restQuaternion).slerp(q, transfer);
    props.guitar.scale.copy(props.guitar.userData.restScale).lerp(s, transfer);
    actor.g.updateMatrixWorld(true);
    const target = actor.g.worldToLocal(props.guitar.position.clone());
    const reach = from.action === "guitar" ? 1 - smooth(time, 1.15, 1.6) : smooth(time, duration - 1.6, duration - 1.15);
    for (const side of actor.sides) {
      const hand = [target.x + side.s * 0.14, target.y + 0.26 + (side.s > 0 ? 0.24 : 0), target.z];
      const elbow = [side.s * 0.36, 0.4, 0.2];
      const mix = (joint, dest) => joint.position.toArray().map((v, i) => lerp(v, dest[i], reach));
      arms(side, mix(side.lower, elbow), mix(side.hand, hand), -0.3, 0, -0.2 * side.s);
    }
  } else {
    props.guitar.position.copy(props.guitar.userData.restPosition);
    props.guitar.quaternion.copy(props.guitar.userData.restQuaternion);
    props.guitar.scale.copy(props.guitar.userData.restScale);
  }
  gravity.set(0, -1, 0).applyQuaternion(inverse.copy(actor.g.quaternion).invert());
  for (const side of actor.sides) {
    const shoulder = delta.set(0.228 * side.s, 0.595, 0.015).applyQuaternion(actor.torso.quaternion).add(actor.torso.position);
    bone(side.upper, shoulder.toArray(), side.lower.position.toArray());
    bone(side.thigh, side.thigh.position.toArray(), side.calf.position.toArray());
    bone(side.calf, side.calf.position.toArray(), side.foot.position.toArray());
    bone(side.lower, side.lower.position.toArray(), side.hand.position.toArray());
    side.sleeve.fit(side.upper.position, side.lower.position, side.hand.position, gravity);
    side.pant.fit(side.thigh.position, side.calf.position, side.foot.position, gravity);
  }
  actor.top.fit(actor.torso);
}
