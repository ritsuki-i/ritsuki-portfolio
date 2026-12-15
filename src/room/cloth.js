import * as T from "three";

const { sin, cos, PI, exp } = Math;
const smooth = T.MathUtils.smoothstep;
const bell = (x) => exp(-x * x);
const down = new T.Vector3(0, -1, 0);
const around = 36,
  lengthwise = 56;

// A tube of cloth spans both bones. The longitudinal coordinate is fixed
// to the garment, so folds and yarn do not slide over it as the pose changes.
export function makeGarment(leg, side, color) {
  const geo = new T.BufferGeometry();
  const rings = [],
    section = [];
  const indices = [],
    pigment = [],
    grain = [];
  const base = new T.Color(color),
    cuff = new T.Color(0xedd8cf);
  for (let j = 0; j < around; j++) {
    const angle = (j * 2 * PI) / around;
    section.push([cos(angle), sin(angle)]);
  }
  // A rounded shoulder/seat, the main panel and a turned-in edge.
  for (let i = 0; i < 7; i++) {
    const a = ((i + 0.1) * PI) / 14;
    rings.push({ t: 0, extra: -(leg ? 0.078 : 0.118) * cos(a), scale: sin(a) });
  }
  for (let i = 0; i <= lengthwise; i++) rings.push({ t: i / lengthwise, extra: 0, scale: 1 });
  rings.push(
    { t: 1, extra: 0.009, scale: 0.97 },
    { t: 1, extra: 0.021, scale: 0.74 },
    { t: 1, extra: 0.027, scale: 0.025 },
  );
  rings.forEach((ring, i) => {
    const { t, scale } = ring;
    const hem = smooth(t, 0.836, 0.952);
    const width = leg
      ? 0.122 + 0.026 * smooth(t, 0.015, 0.36) + 0.007 * bell((t - 0.8) / 0.24) - 0.018 * smooth(t, 0.87, 1)
      : 0.113 + 0.048 * smooth(t, 0, 0.66) - 0.017 * smooth(t, 0.7, 0.867) - 0.059 * hem;
    ring.samples = [];
    section.forEach(([x, z], j) => {
      const a = (2 * PI * j) / around;
      const k = i * around + j,
        next = i * around + ((j + 1) % around);
      if (i) indices.push(k - around, next - around, k, next - around, next, k);
      // Lengthwise flutes and oblique compression lines. Folds fade
      // around the circumference, rather than forming rings.
      const bias = x * side;
      const along =
        0.005 * sin(3 * a + 2 * t + 0.53 * side) + 0.004 * cos(5 * a - 2.6 * t) + 0.002 * sin(7 * a + 4 * t);
      const gathered = leg
        ? -0.028 * bell((t - 0.825 - 0.062 * bias - 0.01 * side) / 0.033) * (0.5 + 0.5 * z) +
          0.021 * bell((t - 0.78 + 0.026 * z) / 0.061) * (0.72 + 0.28 * bias) +
          0.022 * bell((t - 0.881 + 0.036 * z) / 0.045) * (1 - 0.6 * bias) -
          0.021 * bell((t - 0.925 + 0.044 * z) / 0.027) * (0.55 + 0.45 * bias)
        : -0.021 * bell((t - 0.754 - 0.074 * z) / 0.045) * (0.5 + 0.5 * bias) +
          0.012 * bell((t - 0.839 + 0.048 * bias) / 0.071) * (0.6 + 0.4 * z);
      const drag = leg
        ? -0.009 * bell((t - 0.63 + 0.086 * bias) / 0.06) * (0.5 + 0.5 * z)
        : -0.022 * bell((t - 0.51 - 0.086 * bias + 0.046 * z) / 0.054) * (0.55 - 0.45 * bias) -
          0.013 * bell((t - 0.656 + 0.083 * bias) / 0.036) * (0.5 + 0.5 * z);
      // An outseam and a small folded pocket follow the outer thigh.
      const patch = leg ? smooth(bias, 0.74, 0.88) * smooth(t, 0.167, 0.187) * (1 - smooth(t, 0.309, 0.328)) : 0;
      const rim = patch * (bell((t - 0.19) / 0.012) + bell((t - 0.305) / 0.017) + bell((bias - 0.85) / 0.055));
      const r =
        scale *
        (width +
          0.009 * patch +
          0.005 * rim +
          (along + gathered + drag) * (1 - (leg ? smooth(t, 0.917, 0.995) : hem)) * smooth(t, 0, 0.21));
      const depth = leg ? 0.87 + 0.24 * smooth(t, 0.1, 0.34) : 0.955;
      const elbow = bell((t - 0.47 + 0.063 * bias + 0.025 * z) / 0.048);
      const crease = 0.009 * bell((t - 0.555 - 0.05 * z) / 0.058) - 0.021 * elbow;
      ring.samples.push({ x: r * x, z: r * z * depth, crease });
      grain.push(0.14 * x, t * (leg ? 1.07 : 0.8) + ring.extra, 0.14 * z);
      const c = base.clone();
      if (!leg) c.lerp(cuff, hem);
      const seam = leg
        ? 0.19 * bell(z / 0.095) * Math.max(0, bias)
        : 0.145 * bell((t - 0.343 + 0.033 * bias) / 0.014);
      c.multiplyScalar(1 + (gathered + drag) * (leg ? 8.6 : 5.4) + along * 3 - seam - 0.19 * rim + 0.067 * patch);
      pigment.push(c.r, c.g, c.b);
    });
  });
  const position = new T.BufferAttribute(new Float32Array(grain.length), 3).setUsage(T.DynamicDrawUsage);
  geo.setIndex(indices);
  geo.setAttribute("position", position);
  geo.setAttribute(
    "normal",
    new T.BufferAttribute(new Float32Array(grain.length), 3).setUsage(T.DynamicDrawUsage),
  );
  geo.setAttribute("grain", new T.Float32BufferAttribute(grain, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(pigment, 3));
  const count = position.count;
  geo.setAttribute("surface", new T.BufferAttribute(new Float32Array(count).fill(leg ? 4 : 3), 1));
  geo.setAttribute("ease", new T.BufferAttribute(new Float32Array(count), 1));
  geo.setAttribute("brow", new T.BufferAttribute(new Float32Array(2 * count), 2));

  const u = new T.Vector3(),
    v = new T.Vector3(),
    axis = new T.Vector3();
  const X = new T.Vector3(),
    Z = new T.Vector3(),
    tangent = new T.Vector3(),
    radial = new T.Vector3();
  const normal = new T.Vector3(),
    center = new T.Vector3(),
    rot = new T.Quaternion();
  const innerStart = new T.Vector3(),
    innerEnd = new T.Vector3(),
    offset = new T.Vector3();
  const previous = [new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3()];
  function fit(start, joint, end, gravity = down) {
    // Avoid normal and bounds updates for still limbs (e.g. when typing).
    if (
      previous[0].equals(start) &&
      previous[1].equals(joint) &&
      previous[2].equals(end) &&
      previous[3].equals(gravity)
    )
      return;
    previous[0].copy(start);
    previous[1].copy(joint);
    previous[2].copy(end);
    previous[3].copy(gravity);
    const first = u.subVectors(joint, start).length(),
      second = v.subVectors(end, joint).length();
    u.normalize();
    v.normalize();
    axis.crossVectors(u, v);
    const angle = Math.atan2(axis.length(), u.dot(v));
    axis.normalize();
    // Parallel transport a single frame through the bend. A separate
    // frame on each bone causes a visible twist near straight poses.
    X.set(1, 0, 0).applyQuaternion(rot.setFromUnitVectors(down, u));
    Z.crossVectors(u, X);
    const range = 0.285;
    const bend = Math.sin(angle * 0.5);
    // Intersection of the two offset lines on the inside of a bend.
    innerStart.crossVectors(axis, u);
    innerEnd.crossVectors(axis, v);
    const tuck = Math.min(Math.tan(angle * 0.5), (0.71 * Math.min(first, second)) / 0.15);
    let k = 0;
    for (const { t, extra, samples } of rings) {
      const s = 2 * t - 1;
      const w = T.MathUtils.clamp((s + range) / (2 * range), 0, 1);
      const back = s < -range ? -s : range * (1 - w) ** 2;
      const front = s > range ? s : range * w * w;
      center
        .copy(joint)
        .addScaledVector(u, -first * back)
        .addScaledVector(v, second * front);
      rot.setFromAxisAngle(axis, w * angle);
      tangent.copy(u).applyQuaternion(rot);
      normal.crossVectors(axis, tangent);
      const fall = (leg ? 0.011 : 0.024) * sin(PI * t) * (1 - tangent.dot(gravity) ** 2);
      center.addScaledVector(tangent, extra).addScaledVector(gravity, fall);
      for (const sample of samples) {
        radial.copy(X).multiplyScalar(sample.x).addScaledVector(Z, sample.z).applyQuaternion(rot);
        const inside = radial.dot(normal);
        const compress = Math.max(0, inside) * tuck;
        if (inside > 0) {
          // Blend the two offsets on the concave side. On the convex
          // side preserve a round arc and leave clearance for the joint.
          offset
            .copy(innerStart)
            .multiplyScalar(inside * (1 - w))
            .addScaledVector(innerEnd, inside * w)
            .addScaledVector(u, compress * (back - 1 + w))
            .addScaledVector(v, compress * (w - front));
          radial.addScaledVector(normal, -inside).add(offset);
        } else {
          const lift = range * (first + second) * 0.155 * bend * 16 * w * w * (1 - w) * (1 - w);
          radial.addScaledVector(normal, -lift * smooth(-inside, 0, 0.099));
        }
        const wrinkle = sample.crease * (bend * 1.25) * smooth(inside, -0.055, 0.115);
        radial.addScaledVector(normal, wrinkle);
        radial.add(center);
        position.setXYZ(k++, radial.x, radial.y, radial.z);
      }
    }
    position.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }
  return { geometry: geo, fit };
}

// Cut two armholes into the chest grid. Each shoulder strip shares the
// border indices of the chest and of its sleeve, including during animation.
export function sewHoodie(body, sleeves, steps, bottom, top) {
  const geo = new T.BufferGeometry();
  const indices = [],
    colors = [],
    yarn = [],
    ease = [],
    rest = [];
  const joins = [];
  const half = (around - (top - bottom)) / 2;
  const shoulderRow = 7 + Math.round(0.29 * lengthwise);
  const underarm = shoulderRow * around;
  const at = (i, j) => i * steps + ((j + steps) % steps);
  function append(source, k) {
    const { position, color, grain = position, ease: travel } = source.attributes;
    for (const [src, dest] of [
      [position, rest],
      [color, colors],
      [grain, yarn],
    ])
      dest.push(src.getX(k), src.getY(k), src.getZ(k));
    ease.push(travel.getX(k));
    return ease.length - 1;
  }
  const map = new Map();
  const center = (s) => (s === 1 ? steps / 4 : (3 * steps) / 4);
  const rows = body.attributes.position.count / steps;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < steps; j++) {
      const dist = Math.min(...sleeves.map(({ s }) => Math.abs(j - center(s))));
      if (i > bottom && i < top && dist < half) continue;
      const k = at(i, j);
      map.set(k, append(body, k));
    }
  }
  for (let i = 1; i < rows; i++) {
    for (let j = 0; j < steps; j++) {
      if (i > bottom && i <= top && sleeves.some(({ s }) => Math.abs(j + 0.5 - center(s)) < half)) continue;
      const a = map.get(at(i - 1, j)),
        b = map.get(at(i - 1, j + 1)),
        c = map.get(at(i, j)),
        d = map.get(at(i, j + 1));
      indices.push(a, b, c, b, d, c);
    }
  }
  const chestCount = ease.length;
  const layers = 7;
  for (const { s, sleeve } of sleeves) {
    const outer = center(s);
    const panel = sleeve.mesh.geometry;
    const rim = [];
    function stitch(y, x) {
      rim.push(map.get(at(y, outer + s * x)));
    }
    for (let x = 0; x < half; x++) stitch(top, -x);
    for (let y = top; y > bottom; y--) stitch(y, -half);
    for (let x = -half; x < half; x++) stitch(bottom, x);
    for (let y = bottom; y < top; y++) stitch(y, half);
    for (let x = half; x > 0; x--) stitch(top, x);
    // The other sleeve starts on the opposite side of the same radial frame.
    const edge = (j) => rim[(s > 0 ? j : 3 * around - j) % (2 * around)];
    const start = ease.length;
    for (let i = 1; i < layers; i++) {
      const t = i / layers;
      for (let j = 0; j < around; j++) {
        const a = edge(j * 2);
        for (let k = 0; k < 3; k++) {
          colors.push(
            T.MathUtils.lerp(colors[a * 3 + k], panel.attributes.color.array[(underarm + j) * 3 + k], t),
          );
          yarn.push(T.MathUtils.lerp(yarn[a * 3 + k], panel.attributes.grain.array[(underarm + j) * 3 + k], t));
          rest.push(0);
        }
        ease.push(ease[a] * (1 - t));
      }
    }
    const offset = ease.length;
    for (let k = underarm; k < panel.attributes.position.count; k++) append(panel, k);
    const ringCount = (ease.length - start) / around;
    for (let j = 0; j < around; j++) {
      const n = (j + 1) % around;
      const a = edge(j * 2),
        b = edge(j * 2 + 1),
        c = edge(j * 2 + 2);
      indices.push(a, b, start + j, b, start + n, start + j, b, c, start + n);
      for (let i = 1; i < ringCount; i++) {
        const k = start + (i - 1) * around;
        indices.push(k + j, k + n, k + j + around, k + n, k + n + around, k + j + around);
      }
    }
    joins.push({ s, start, offset, edge, source: panel.attributes.position });
  }
  const position = new T.BufferAttribute(new Float32Array(rest), 3).setUsage(T.DynamicDrawUsage);
  geo.setIndex(indices);
  geo.setAttribute("position", position);
  geo.setAttribute("normal", new T.BufferAttribute(new Float32Array(rest.length), 3).setUsage(T.DynamicDrawUsage));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute("grain", new T.Float32BufferAttribute(yarn, 3));
  geo.setAttribute("surface", new T.BufferAttribute(new Float32Array(ease.length).fill(3), 1));
  geo.setAttribute("ease", new T.Float32BufferAttribute(ease, 1));
  geo.setAttribute("brow", new T.BufferAttribute(new Float32Array(2 * ease.length), 2));
  const a = new T.Vector3(),
    b = new T.Vector3(),
    control = new T.Vector3(),
    p = new T.Vector3();
  function fit(torso) {
    torso.updateMatrix();
    for (let k = 0; k < chestCount; k++) {
      p.fromArray(rest, k * 3).applyMatrix4(torso.matrix);
      position.setXYZ(k, p.x, p.y, p.z);
    }
    for (const { s, start, offset, edge, source } of joins) {
      position.array.set(source.array.subarray(underarm * 3), offset * 3);
      for (let j = 0; j < around; j++) {
        a.fromBufferAttribute(position, edge(2 * j));
        b.fromBufferAttribute(source, underarm + j);
        const outer = s * cos((2 * PI * j) / around),
          front = sin((2 * PI * j) / around);
        control.fromBufferAttribute(source, 10 * around + j);
        control.lerp(a, 0.14);
        control.y += 0.134 * Math.max(0, outer) + 0.03 * Math.abs(front);
        control.z += 0.06 * front;
        if (outer < 0) control.lerp(p.copy(a).lerp(b, 0.44), -outer);
        for (let i = 1; i < layers; i++) {
          const t = i / layers;
          p.copy(a)
            .multiplyScalar((1 - t) ** 2)
            .addScaledVector(control, 2 * t * (1 - t))
            .addScaledVector(b, t * t);
          position.setXYZ(start + (i - 1) * around + j, p.x, p.y, p.z);
        }
      }
    }
    position.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }
  return { geometry: geo, fit, chestCount };
}
