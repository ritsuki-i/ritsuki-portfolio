import * as T from "three";

// Bed-local coordinates. Sample the actual clothes, knees and feet once when
// the room is built. The head, pillow and exposed forearm stay above the bedding.
export function makeCovers(bed, body, part, group) {
  const n = 128,
    width = 2.18,
    length = 2.315,
    start = -0.645;
  const grid = (i, j) => j * (n + 1) + i;
  const heights = new Float32Array((n + 1) ** 2).fill(0.81);
  bed.updateWorldMatrix(true, false);
  body.updateWorldMatrix(true, true);
  const local = bed.matrixWorld.clone().invert();
  const v = new T.Vector3();
  body.traverse((m) => {
    if (!m.isMesh) return;
    const matrix = local.clone().multiply(m.matrixWorld);
    const vertices = m.geometry.attributes.position;
    const count = m.userData.coveredVertices ?? vertices.count;
    for (let k = 0; k < count; k++) {
      v.fromBufferAttribute(vertices, k).applyMatrix4(matrix);
      const x = Math.round((v.x / width + 0.5) * n),
        z = Math.round(((v.z - start) / length) * n);
      if (z < 0 || z > n || x < 0 || x > n || v.y < 0.81) continue;
      const key = grid(x, z);
      heights[key] = Math.max(heights[key], v.y);
    }
  });
  // Bridge the spaces between the limbs with a soft envelope. A wider
  // filter on the upper layer keeps the weave from cutting through folds.
  const top = heights.slice();
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const h = heights[grid(i, j)];
      if (h <= 0.82) continue;
      for (let b = Math.max(0, j - 32); b <= Math.min(n, j + 32); b++)
        for (let a = Math.max(0, i - 32); a <= Math.min(n, i + 32); a++) {
          const k = grid(a, b);
          top[k] = Math.max(top[k], h - 2.25 * ((((a - i) * width) / n) ** 2 + (((b - j) * length) / n) ** 2));
        }
    }
  function smooth(source) {
    const out = source.slice();
    for (const stride of [1, n + 1]) {
      const prev = out.slice();
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n; j++) {
          let sum = 0,
            weight = 0;
          const k = grid(i, j),
            axis = stride === 1 ? i : j;
          for (let r = -6; r <= 6; r++) {
            if (axis + r < 0 || axis + r > n) continue;
            sum += prev[k + r * stride] * (7 - Math.abs(r));
            weight += 7 - Math.abs(r);
          }
          out[k] = sum / weight;
        }
    }
    return out;
  }
  const down = smooth(top),
    wool = smooth(down);
  function level(x, z, upper) {
    const u = T.MathUtils.clamp((x / width + 0.5) * n, 0, n - 0.001),
      v = T.MathUtils.clamp(((z - start) / length) * n, 0, n - 0.001);
    const i = Math.floor(u),
      j = Math.floor(v);
    const h = upper ? wool : down;
    const row = (b) => T.MathUtils.lerp(h[grid(i, b)], h[grid(i + 1, b)], u - i);
    const rise = T.MathUtils.lerp(row(j), row(j + 1), v - j);
    const sag = 0.2 * (Math.abs(x) / 1.09) ** 14 + 0.124 * Math.max(0, z / 1.67) ** 18;
    const folds =
      0.011 * Math.sin(14 * x + 4 * z) + 0.008 * Math.cos(17 * z - 5 * x) + 0.009 * Math.sin(8 * z + 19 * x);
    return rise + 0.116 - sag + folds + (upper ? 0.064 : 0);
  }
  function layer(upper) {
    const root = group(bed, 0, 0, 0);
    const w = upper ? 1.99 : width,
      d = upper ? 1.826 : length;
    const fabric = new T.BoxGeometry(w, 1, d, 96, 2, 104);
    const p = fabric.attributes.position;
    const colors = [];
    for (let k = 0; k < p.count; k++) {
      const u = p.getX(k) / w,
        v = p.getZ(k) / d;
      const x = u * w + (upper ? 0.045 : 0),
        z = v * d + (upper ? 0.615 : 0.5125) + 0.019 * Math.sin(6 * x + 0.9);
      const hem = Math.max((Math.abs(u) * 2) ** 32, (Math.abs(v) * 2) ** 32);
      const y = level(x, z, upper) - (0.5 - p.getY(k)) * (upper ? 0.047 : 0.16) - hem * (upper ? 0.008 : 0.043);
      p.setXYZ(k, x, y, z);
      const c = new T.Color(upper ? 0x919685 : 0xfff5e9);
      if (upper) {
        const stripe = (a, period) => Math.abs(a / period - Math.round(a / period));
        const border = Math.min(0.5 - Math.abs(v), 0.5 - Math.abs(u));
        if (stripe(u, 0.125) < 0.07 || stripe(v, 0.125) < 0.05) c.lerp(new T.Color(0xd9d3ba), 0.39);
        if (border < 0.009 || Math.abs(border - 0.037) < 0.005) c.set(0xe7dbbf);
      }
      c.multiplyScalar(1 - hem * 0.09);
      colors.push(c.r, c.g, c.b);
    }
    fabric.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    fabric.computeVertexNormals();
    part(root, fabric, 0xffffff, 0, 0, 0);
    return root;
  }
  return [layer(false), layer(true)];
}
