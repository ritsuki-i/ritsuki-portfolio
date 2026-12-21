import * as T from "three";

const { sin, cos, PI } = Math;
const { lerp, clamp, smoothstep: ramp } = T.MathUtils;
export const exit = { x: -0.52, z: 2.89, width: 0.96 };
export const cabinet = { x: -1.98, z: 2.452, width: 1.83 };
const radius = 0.29;
const speed = 0.82;
const stride = 0.4;
const doorstep = exit.z + 0.5;

// Horizontal capsule clearance for the standing rig. The chair swivels
// first, so the route starts in front of the seat, clear of its armrests.
export function blocked(x, z, gate) {
  const rect = (cx, cz, w, d) =>
    Math.hypot(Math.max(0, Math.abs(x - cx) - w / 2), Math.max(0, Math.abs(z - cz) - d / 2)) < radius;
  return rect(cabinet.x, cabinet.z, cabinet.width, 0.788) ||
    rect(-2.48, 0.45, 1.24, 3.77) || rect(-1.313, 0.293, 0.94, 0.85) ||
    Math.hypot(x - 0.481, z - 1.568) < 0.662 + radius ||
    (Math.abs(z - exit.z) < radius + 0.08 &&
      (gate < 0.99 || Math.abs(x - exit.x) + radius > exit.width / 2));
}

const path = new T.CatmullRomCurve3([
  [-1.313, 1.08], [-0.87, 1.21], [-0.65, 1.59],
  [-0.59, 2.04], [exit.x, 2.52], [exit.x, doorstep],
].map(([x, z]) => new T.Vector3(x, 0, z)));
const inside = path.getLength();
const entrySteps = 2 * Math.ceil(inside / (2 * stride));

// Ramp the first and last half-step only. Crossing the canvas boundary
// consumes no extra time and never restarts the gait.
function distanceAt(t, length) {
  const ease = 0.42;
  const duration = length / speed + ease;
  const u = clamp(Math.min(t, duration - t), 0, duration / 2);
  const d = speed * (u < ease ? u * u / (2 * ease) : u - ease / 2);
  return t < duration / 2 ? d : length - d;
}

export function interludes(mode, immediate = false) {
  let delay = immediate ? 0 : 9, time = 0, route;
  return (dt, enabled, measure) => {
    if (mode !== 1 || !enabled) {
      if (time) delay = 9;
      time = 0;
      route = null;
      return null;
    }
    if (delay > 0) {
      delay -= dt;
      if (delay > 0) return null;
      dt = -delay;
    }
    if (!route) route = measure();
    time += dt;
    const length = inside + route.length;
    const travel = length / speed + 0.42;
    const arrival = 5.6 + travel;
    const work = time - arrival;
    const back = work - 6.5;
    const home = back - travel;
    if (home >= 2.3) {
      delay = 27;
      time = 0;
      route = null;
      return null;
    }
    const swivel = ramp(time, 3.35, 4.45) - ramp(home, 1.12, 2.22);
    const standing = ramp(time, 4.45, 5.35) - ramp(home, 0.25, 1.12);
    const returning = ramp(back, -0.67, 0) - ramp(home, -0.2, 0.32);
    const distance = back > 0 ? length - distanceAt(back, length) : distanceAt(time - 5.6, length);
    const u = clamp(distance / inside, 0, 1);
    const point = path.getPointAt(u);
    const tangent = path.getTangentAt(u);
    const gate = ramp(point.z, 1.67, 2.37);
    if (blocked(point.x, point.z, gate)) {
      route = null;
      delay = 27;
      time = 0;
      return null;
    }
    const out = clamp((distance - inside) / route.length, 0, 1);
    const moving = ramp(Math.min(distance, length - distance), 0, 0.23);
    const feet = route.stairs
      ? 0.5 + (back > 0 ? 1 - out : out) * route.stairs
        + (back > 0 ? 1 : -1) * Math.max(0, inside - distance) / stride + entrySteps
      : (back > 0 ? length - distance : distance) / stride;
    const turn = ramp(work, -0.39, 0.16);
    // Settle low, test the weight once, then straighten the knees before
    // the arms finish the press. A small sag separates the two efforts.
    const grip = ramp(work, 0.22, 1.14) - ramp(work, 5.12, 5.78);
    const test = sin(PI * ramp(work, 1.45, 2.12));
    const bend = ramp(work, 0.32, 1.29) - 0.16 * test - ramp(work, 2.18, 3.56);
    const load = ramp(work, 1.31, 1.65) - ramp(work, 4.71, 5.02);
    const strain = load * (0.012 * sin(work * 23) + 0.006 * sin(work * 31));
    const lift = 0.38 * ramp(work, 2.64, 3.51) - 0.1 * ramp(work, 3.51, 3.85)
      + 0.72 * ramp(work, 3.91, 4.87) - ramp(work, 5.14, 5.82);
    return {
      action: "repair", time, work, standing, swivel, gate, out, returning, turn,
      bend, lift, reach: grip, strain, load, route,
      step: {
        x: point.x, z: point.z, feet, stepLength: stride, phase: PI * feet,
        heading: Math.atan2(tangent.x, tangent.z) * ramp(time, 5.05, 5.64) * (1 - ramp(home, -0.3, 0.24))
          + PI * returning,
        stride: moving,
      },
    };
  };
}

// Angle about the remaining top-left fixing, then free fall and two rebounds.
export function fallingWord(t, distance) {
  const fall = ramp(t, 2.35, 3.04);
  const u = clamp((t - 2.35) / 0.69, 0, 1);
  const bounce = (start, length) => sin(PI * clamp((t - start) / length, 0, 1));
  return {
    angle: (26 * ramp(t, 0.14, 0.61) + 13 * sin((t - 0.61) * 7) * ramp(t, 0.4, 0.8)
      + 13 * ramp(t, 1.9, 2.35)) * (1 - fall) + 4 * fall - 6 * bounce(3.04, 0.32),
    drop: distance * (u * u - 0.088 * bounce(3.04, 0.32) - 0.024 * bounce(3.36, 0.19)),
  };
}

// The same rig leaves the room pass at the front edge. Project its footing
// through the room camera so both views meet at the same pixel.
export function foreground(canvas, actor, renderer) {
  const host = canvas.closest(".studio");
  const word = host.querySelector("#hero-title .impact");
  const layer = document.createElement("canvas");
  layer.className = "visitor";
  layer.setAttribute("aria-hidden", "true");
  const ctx = layer.getContext("2d");
  const flat = new T.OrthographicCamera(-1.6, 1.6, 1.6, -1.6, 0.1, 30);

  let active = false;
  function clear() {
    if (!active) return;
    layer.remove();
    host.classList.remove("repairing");
    word.style.transform = "";
    active = false;
  }
  function measure(camera) {
    const h = host.getBoundingClientRect(), w = word.getBoundingClientRect();
    const r = canvas.getBoundingClientRect();
    const unit = Math.min(w.width / 1.8, (h.bottom - w.bottom) / 2.75, r.width / 4);
    const x = w.left + w.width / 2 - h.left, y = w.bottom - w.height * 0.18 - h.top;
    const start = new T.Vector3(exit.x, 0, doorstep).project(camera);
    const left = r.left - h.left + (start.x + 1) * r.width / 2;
    const top = r.top - h.top + (1 - start.y) * r.height / 2;
    const initial = 0.84 * r.width / (camera.right - camera.left);
    const dx = x - left, dy = y + 2.51 * unit - top;
    const length = Math.max(0.48, 2 * Math.hypot(dx, dy) / (unit + initial));
    const stairs = dy < -Math.abs(dx) * 0.5 ? Math.ceil(length / stride) : 0;
    return { x, y, unit, left, top, initial, length, stairs, dx, dy, direction: Math.atan2(dx, dy) };
  }
  // Paint nearby treads in the same coordinate frame as the feet. The
  // treads stay fixed in page space as the foreground canvas moves.
  function footing(state, cx, cy, scale, size) {
    const { stairs, left, top, dx, dy, initial, unit } = state.route;
    const cursor = state.out * stairs;
    ctx.save();
    ctx.translate(size / 2, size / 2);
    const ratio = size / (3.2 * scale);
    ctx.scale(ratio, ratio);
    for (let i = Math.max(0, Math.floor(cursor) - 2); i <= Math.min(stairs, cursor + 2); i++) {
      const f = stairs ? i / stairs : state.out;
      const width = lerp(initial, unit, f);
      const px = left + f * dx - cx, py = top + f * dy - cy;
      if (stairs) {
        ctx.globalAlpha = (1 - ramp(Math.abs(i - cursor), 0.6, 1.92)) * ramp(cursor, 0, 1);
        ctx.fillStyle = "#ae8168";
        ctx.fillRect(px - width * 0.46, py, width * 0.92, width * 0.063);
        ctx.fillStyle = "#ffe4c6";
        ctx.fillRect(px - width * 0.46, py - width * 0.035, width * 0.92, width * 0.053);
      }
      ctx.fillStyle = "#66383337";
      ctx.beginPath();
      ctx.ellipse(px, py, width * 0.31, width * 0.045, 0, 0, PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  function before(state, pitch) {
    if (state?.action !== "repair") return clear();
    active = true;
    const { out, time, work, bend, lift, strain, step } = state;
    const { x, y, unit, left, top, initial } = state.route;
    const { angle, drop } = fallingWord(time, unit * 1.89);
    const carry = ramp(work, 1.26, 1.48);
    const place = ramp(work, 4.74, 4.98);
    const press = sin(PI * ramp(work, 4.94, 5.26));
    let tx = 0, ty = drop;
    host.classList.toggle("repairing", (time > 0.25 && time < 3.5) || (out > 0.5 && work < 7.5));
    if (out) {
      const size = Math.min(canvas.width, canvas.height, 640);
      if (!layer.isConnected) host.prepend(layer);
      if (layer.width !== size || layer.height !== size) layer.width = layer.height = size;
      const scale = lerp(initial, unit, out);
      const bob = step.stride * 0.022 * (1 - cos(2 * step.phase));
      const cx = lerp(left, x, out) + scale * (strain + 0.021 * step.stride * sin(step.phase));
      const tilt = pitch * (1 - out) * (1 - step.climb);
      const cy = lerp(top, y + unit * 2.51, out)
        - (0.979 + bob - 0.48 * bend - step.crouch + 0.04 * press) * scale * cos(tilt);
      layer.style.width = layer.style.height = 3.2 * scale + "px";
      layer.style.transform = 'translate(' + (cx - 1.6 * scale) + 'px,' + (cy - 1.6 * scale) + 'px)';
      flat.position.setFromSphericalCoords(6, PI / 2 - tilt, 0);
      flat.lookAt(0, 0, 0);
      actor.g.position.setScalar(0);
      actor.g.scale.setScalar(1);
      renderer.setViewport(0, 0, size, size);
      renderer.render(actor.g, flat);
      renderer.setViewport(0, 0, canvas.width, canvas.height);
      ctx.clearRect(0, 0, size, size);
      footing(state, cx, cy, scale, size);
      ctx.drawImage(canvas, 0, canvas.height - size, size, size, 0, 0, size, size);
      const fingers = new T.Vector3();
      for (const side of actor.sides) {
        fingers.add(side.hand.localToWorld(new T.Vector3(0, 0, 0.108)).project(flat));
      }
      tx = (cx - x + fingers.x * 0.8 * scale) * carry;
      ty = lerp(ty, cy - y - fingers.y * 0.8 * scale, carry);
      actor.g.visible = false;
    } else layer.remove();
    const rotation = angle * (1 - carry) + (strain * 45 - 2 * sin(PI * lift)) * carry * (1 - place);
    word.style.transform = work > 5.26 ? "" :
      'translate(' + tx * (1 - place) + 'px,' + (ty * (1 - place) - press * 2) + 'px) rotate(' + rotation + 'deg)';
  }
  return { clear, measure, before };
}
