import * as T from "three";

import { makeEye, openSockets } from "./eyes";
import { makeGarment, sewHoodie } from "./cloth";

export const headScale = 0.00272;
export const skin = 0xffeae1;
const jumper = 0xfff2ea,
  lining = 0xe5aaa5,
  rib = 0xe3cabc,
  trousers = 0xc6b7b1;

// Ring profiles give the jaw, hair locks, sleeves and trouser legs their own
// silhouettes. Each pose is batched independently of the furniture.
export function avatarPoses(root, { group, part, ball, rod }) {
  function profile(parent, color, rows, steps = 40) {
    const coords = [],
      faces = [];
    rows.forEach(([y, w, d, z = 0, x = 0], i) => {
      for (let j = 0; j < steps; j++) {
        const a = (j * Math.PI * 2) / steps;
        coords.push(x + w * Math.sin(a), y, z + d * Math.cos(a));
        if (i === 0) continue;
        const k = (i - 1) * steps + j,
          n = (i - 1) * steps + ((j + 1) % steps);
        faces.push(k, n, k + steps, n, n + steps, k + steps);
      }
    });
    const mesh = new T.BufferGeometry();
    mesh.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
    mesh.setIndex(faces);
    mesh.computeVertexNormals();
    const piece = part(parent, mesh, color, 0, 0, 0);
    if (color === jumper) piece.userData.surface = 3;
    if (color === trousers) piece.userData.surface = 4;
    return piece;
  }
  // Body geometry follows the joints. Clothing is a separate continuous
  // surface with its own deformation across both joints.
  function limb(axis, l, leg, distal) {
    const radius = leg ? 0.087 : 0.065;
    const anatomy = [
      [-0.012, 0.001, 0.001],
      [0, radius * 0.85, radius * 0.85],
      [l * 0.28, radius, radius],
      [l * 0.74, radius * 0.8, radius * 0.82],
      [l, radius * (distal ? 0.57 : 0.76), radius * (distal ? 0.57 : 0.76)],
      [l + 0.012, 0.001, 0.001],
    ];
    const body = profile(axis, skin, anatomy, 16);
    body.name = "limb";
  }
  function garment(parent, leg, s) {
    const color = leg ? trousers : jumper;
    const { geometry, fit } = makeGarment(leg, s, color);
    const mesh = part(parent, geometry, color, 0, 0, 0);
    mesh.userData.surface = leg ? 4 : 3;
    return { mesh, fit };
  }
  function bodyCore(parent) {
    profile(
      parent,
      skin,
      [
        [0.015, 0.15, 0.11],
        [0.14, 0.191, 0.122],
        [0.32, 0.161, 0.104],
        [0.52, 0.194, 0.123],
        [0.63, 0.222, 0.119],
        [0.672, 0.214, 0.098],
        [0.718, 0.122, 0.082],
        [0.765, 0.082, 0.072],
      ],
      28,
    ).name = "torso";
  }
  function pullover(parent, sleeves, sleeping = false) {
    const pattern = [
      [-0.097, 0.286, 0.2],
      [-0.092, 0.288, 0.202],
      [-0.044, 0.289, 0.205],
      [0.008, 0.296, 0.233],
      [0.058, 0.302, 0.229],
      [0.129, 0.297, 0.216],
      [0.21, 0.29, 0.208],
      [0.28, 0.285, 0.192],
      [0.435, 0.282, 0.196],
      [0.535, 0.291, 0.192],
      [0.634, 0.307, 0.169],
      [0.704, 0.276, 0.158],
      [0.735, 0.178, 0.103],
      [0.755, 0.105, 0.084],
    ];
    const panels = 4;
    const seam = new T.CatmullRomCurve3(pattern.map((v) => new T.Vector3(...v)));
    const rows = seam.getPoints((pattern.length - 1) * panels).map((v) => v.toArray());
    // Continue the cloth over the shoulder, down the outside of the hood,
    // then turn it back in to the lining. Front, side and back have
    // different heights to give the opening its V and let the back hang.
    const foldStart = 11 * panels + 1;
    rows.length = foldStart;
    const folds = [
      // half-width, front and rear depth, heights at front/side/back, dye
      [0.255, 0.175, 0.178, 0.655, 0.714, 0.65, 0xf7e3d9],
      [0.25, 0.191, 0.212, 0.643, 0.724, 0.59, 0xead1c4],
      [0.265, 0.209, 0.259, 0.65, 0.738, 0.519, rib],
      [0.284, 0.22, 0.281, 0.663, 0.753, 0.505, jumper],
      [0.29, 0.223, 0.354, 0.673, 0.79, 0.548, jumper],
      [0.271, 0.212, 0.359, 0.681, 0.818, 0.623, jumper],
      [0.25, 0.202, 0.318, 0.688, 0.836, 0.718, jumper],
      [0.238, 0.196, 0.236, 0.691, 0.84, 0.786, jumper],
      [0.224, 0.191, 0.215, 0.69, 0.832, 0.794, 0xf1d4cc],
      [0.198, 0.176, 0.184, 0.691, 0.817, 0.84, lining],
      [0.156, 0.151, 0.171, 0.695, 0.847, 0.873, 0xedaaa5],
      [0.117, 0.125, 0.14, 0.725, 0.848, 0.867, 0xffdbcd],
      [0.102, 0.096, 0.091, 0.747, 0.811, 0.819, 0xe9a99f],
      [0.066, 0.068, 0.057, 0.759, 0.76, 0.76, 0xd99b90],
    ];
    // Interpolate between the folds to round the turned hem of the hood.
    const hood = [];
    for (let h = 0; h < folds.length; h++) {
      hood.push(folds[h]);
      if (h === folds.length - 1) break;
      const left = folds[Math.max(0, h - 1)],
        right = folds[Math.min(h + 2, folds.length - 1)];
      const mid = folds[h].slice(0, 6).map((v, i) => (9 * (v + folds[h + 1][i]) - left[i] - right[i]) / 16);
      mid.push(new T.Color(folds[h][6]).lerp(new T.Color(folds[h + 1][6]), 0.5));
      hood.push(mid);
    }
    for (const [width, front, , , height] of hood) rows.push([height, width, front]);
    const steps = 80;
    const fabric = profile(parent, jumper, rows, steps);
    const pos = fabric.geometry.attributes.position;
    const ease = [],
      tones = [];
    rows.forEach(([y], i) => {
      for (let j = 0; j < steps; j++) {
        const a = (2 * Math.PI * j) / steps,
          k = i * steps + j;
        const side = Math.sin(a);
        const bias = Math.cos(a);
        if (i >= foldStart) {
          const h = i - foldStart;
          const [w, d, b, frontY, sideY, rearY, dye] = hood[h];
          const front = Math.max(bias, 0);
          const back = Math.max(-bias, 0);
          const dip = front ** 2 * (1 - Math.abs(side) * 0.37);
          const height =
            sideY +
            (frontY - sideY) * dip +
            (rearY - sideY) * back ** 2 +
            0.011 * side ** 2 * Math.sin((Math.PI * h) / (hood.length - 1));
          const crease = Math.sin((Math.PI * h) / (hood.length - 1)) * 0.015 * Math.sin(4 * a + 0.4);
          pos.setXYZ(k, w * side, height + crease, bias * (bias > 0 ? d : b) + 0.006);
          const shade = 1 - 0.205 * back ** 2 * Math.exp(-((side * 35) ** 2)) + 3 * crease;
          const c = new T.Color(dye).multiplyScalar(shade);
          tones.push(c.r, c.g, c.b);
          ease.push(0);
          continue;
        }
        const drape =
          (0.006 * Math.sin(5 * a + 3 * y) + 0.005 * Math.cos(7 * a - 4 * y)) *
          T.MathUtils.smoothstep(y, -0.05, 0.06);
        const pleat = Math.sin(9 * a + 7 * y + 0.5 * Math.sin(4 * a)) * Math.exp(-(((y - 0.047) / 0.085) ** 2));
        const tension =
          Math.exp(-(((Math.abs(side) - 0.62 - 0.33 * y + 0.038 * bias) / 0.116) ** 2)) *
          Math.exp(-(((y - 0.405) / 0.235) ** 2));
        const crease = 0.009 * Math.sin(4 * a + 6 * y) * Math.exp(-(((y - 0.22 - 0.093 * side) / 0.073) ** 2));
        const r = drape + 0.015 * pleat - 0.014 * tension + crease;
        const dye = new T.Color(jumper).multiplyScalar(
          (1 - 0.092 * tension + 0.064 * pleat + crease * 3) *
            (0.88 + 0.12 * T.MathUtils.smoothstep(y, -0.032, 0.012)),
        );
        tones.push(dye.r, dye.g, dye.b);
        pos.setXYZ(
          k,
          pos.getX(k) + r * Math.sin(a),
          y +
            0.012 * pleat -
            0.017 * bias * (1 - y) +
            0.039 * bias ** 2 * (1 - T.MathUtils.smoothstep(y, -0.05, 0.12)),
          pos.getZ(k) + r * Math.cos(a),
        );
        ease.push(0.014 * (1 - T.MathUtils.smoothstep(y, 0.08, 0.65)));
      }
    });
    fabric.geometry.setAttribute("color", new T.Float32BufferAttribute(tones, 3));
    fabric.geometry.computeVertexNormals();
    fabric.geometry.setAttribute("ease", new T.Float32BufferAttribute(ease, 1));
    // Build the pouch on the draped panel itself. Both bend together.
    if (!sleeping) {
      const pocket = [],
        stitches = [],
        index = [],
        travel = [];
      const bottom = 3 * panels - 1,
        height = 4 * panels + 1;
      for (let i = 0; i <= height; i++) {
        const t = i / height;
        const w = 13 - 0.9 * t - 4.55 * T.MathUtils.smoothstep(t, 0.25, 1);
        for (let j = -10; j <= 10; j++) {
          const f = steps + (j * w) / 10;
          const k = (i + bottom) * steps;
          const a = k + (Math.floor(f) % steps),
            b = k + (Math.ceil(f) % steps);
          const v = new T.Vector3()
            .fromBufferAttribute(pos, a)
            .lerp(new T.Vector3().fromBufferAttribute(pos, b), f % 1);
          v.z += 0.009 + 0.022 * (1 - (j / 10) ** 2) * Math.sin(t * Math.PI);
          pocket.push(...v.toArray());
          travel.push(ease[a]);
          const edging = new T.Color(0xfff0e7).lerp(
            new T.Color(0xd4aea5),
            i === height || Math.abs(j) === 10 ? 0.59 : 0.035,
          );
          stitches.push(edging.r, edging.g, edging.b);
          const n = travel.length - 1;
          if (i && j > -10) index.push(n - 22, n - 21, n, n - 22, n, n - 1);
        }
      }
      const pouch = new T.BufferGeometry();
      pouch.setIndex(index);
      pouch.setAttribute("color", new T.Float32BufferAttribute(stitches, 3));
      pouch.setAttribute("position", new T.Float32BufferAttribute(pocket, 3));
      pouch.setAttribute("ease", new T.Float32BufferAttribute(travel, 1));
      pouch.computeVertexNormals();
      part(parent, pouch, 0xf9e7de, 0, 0, 0).userData.surface = 3;
      hoodie(parent);
    }
    fabric.removeFromParent();
    const result = sewHoodie(fabric.geometry, sleeves, steps, 8 * panels, 11 * panels);
    const mesh = part(parent.parent, result.geometry, jumper, 0, 0, 0);
    mesh.userData.surface = 3;
    if (sleeping) mesh.userData.coveredVertices = result.chestCount;
    return { mesh, fit: result.fit };
  }
  // Model the head in the front view's coordinates (centre x=220, brow y=152).
  // The same geometry is used in all three poses, including the rear view.
  function head(parent, asleep = false) {
    const face = group(parent, 0, 0, 0);
    face.scale.setScalar(asleep ? 0.00328 : headScale);
    // Corresponding contours on the front and left elevations of the
    // reference sheet. Each row gives height, left/right cheek x, then
    // front/back x in profile. Separate the nose relief from cheek volume.
    const contours = [
      [229.3, 221, 221, 499, 499],
      [229, 219.8, 223.2, 498.5, 501],
      [228, 216, 226, 497.7, 503],
      [227, 212, 229, 495, 508],
      [226, 209, 232, 494, 513],
      [225, 206, 234, 493, 517],
      [224, 203, 236, 492.7, 522],
      [223, 199, 238.4, 492, 527],
      [222, 195, 241, 491.6, 532],
      [221, 192.6, 242.3, 491.2, 535],
      [220, 189.4, 245.8, 491, 539],
      [219, 188, 247.3, 490.2, 542],
      [218, 186, 249.7, 489.7, 545],
      [216, 183.2, 253.2, 488, 551],
      [214, 181, 256.2, 486, 557],
      [212, 179, 259, 484.9, 562],
      [210, 177, 261.6, 484.3, 567],
      [209, 176, 262.4, 484, 569],
      [208, 175.4, 263.4, 482, 571, 1.5],
      [207, 175, 264.3, 481, 573, 2],
      [206, 174.2, 265, 480.4, 575, 2.5],
      [205, 173.9, 266, 480.2, 576, 2.4],
      [202, 172.5, 267.9, 479.8, 580, 2],
      [200, 171.6, 269, 478, 584, 3.7],
      [198, 170.4, 269.4, 476.1, 587, 5.3],
      [196, 170, 270.2, 474.7, 590, 6.8],
      [195, 169.7, 270.3, 474.1, 592, 7.5],
      [194, 169, 271, 473.6, 593, 8],
      [193, 168.7, 271.3, 473.2, 595, 8.6],
      [192, 168.3, 271.7, 473.4, 597, 8.6],
      [191, 167.8, 272, 474.3, 598, 7.9],
      [190, 167.4, 272.4, 475.9, 600, 6.5],
      [188, 166.8, 273.9, 478.75, 602, 4.2],
      [186, 166, 274.9, 481.2, 604, 2.15],
      [185, 165.7, 275.6, 482.1, 605, 1.4],
      [183, 165, 275.5, 483.6, 606],
      [180, 164, 276, 484, 608],
      [174, 163, 277, 483.6, 609],
      [165, 161, 279, 483, 610],
      [152, 158, 282, 483, 610],
      [129, 156, 284, 486, 606],
      [104, 167, 273, 499, 597],
      [85, 195, 245, 524, 572],
      [81, 219, 221, 547, 549],
    ];
    const outlines = contours.map(([y, left, right, front, back, relief = 0]) => [
      152 - y,
      (right - left) / 2,
      (back - front - relief) / 2,
      548 - (front + relief + back) / 2,
      (left + right) / 2 - 220,
    ]);
    // Filter the left/right tracing errors over a small arc of the jaw,
    // leaving the chin, eye plane and nose profile at their measured depth.
    const rows = outlines.map((row, i) => {
      if (i < 2 || row[0] > -30) return row;
      const smoothed = row.slice();
      for (const col of [1, 2, 3, 4]) {
        let total = 0,
          sum = 0;
        for (const point of outlines) {
          const weight = Math.exp(-(((point[0] - row[0]) / (col === 1 || col === 4 ? 4.6 : 2.35)) ** 2));
          sum += weight * point[col];
          total += weight;
        }
        smoothed[col] = T.MathUtils.lerp(row[col], sum / total, 0.94);
      }
      return smoothed;
    });
    const steps = 112;
    const jaw = profile(face, skin, rows, steps);
    jaw.userData.surface = 1.25;
    const points = jaw.geometry.attributes.position;
    // A recessed orbital plane lets the outer canthus turn into the temple.
    function socket(x, y) {
      return 8.1 * Math.exp(-(((Math.abs(x) - 30) / 18) ** 2 + ((y + 17) / 15) ** 2));
    }
    // Preserve the drawing's coordinates through batching for the face shadow.
    jaw.geometry.setAttribute("grain", points.clone());
    const cheeks = [];
    const rose = new T.Color(0xff9687),
      base = new T.Color(skin),
      shadow = new T.Color(0xe4a69e);
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i),
        y = points.getY(i),
        z = points.getZ(i);
      const row = Math.floor(i / steps);
      if (z > 0) points.setZ(i, z - socket(x, y));
      const relief = contours[row][5];
      if (relief && z > 40) {
        const width = y < -49 ? 9 : 4.6;
        points.setZ(i, z + relief * (y < -49 ? 0.74 : 0.85) * Math.exp(-(((x - rows[row][4]) / width) ** 2)));
      }
      const blush = Math.exp(-(((Math.abs(x) - 36) / 19) ** 2 + ((y + 35) / 13) ** 2));
      const c = base.clone().lerp(rose, T.MathUtils.smoothstep(z, 8, 39) * blush * 0.37);
      if (z > 59 && relief) c.lerp(rose, 0.022 * relief * Math.exp(-((x / 5) ** 2)));
      c.lerp(shadow, 0.16 * T.MathUtils.smoothstep(-y, 60, 78));
      cheeks.push(c.r, c.g, c.b);
    }
    // Smooth the lighting across the traced scanlines without moving
    // any vertices on the silhouette.
    jaw.geometry.computeVertexNormals();
    const normals = jaw.geometry.attributes.normal;
    const raw = normals.clone();
    const vector = new T.Vector3(),
      blend = new T.Vector3();
    for (let i = 0; i < points.count; i++) {
      blend.setScalar(0);
      for (let j = i % steps; j < points.count; j += steps) {
        const dy = points.getY(i) - points.getY(j);
        if (Math.abs(dy) > 14) continue;
        blend.addScaledVector(vector.fromBufferAttribute(raw, j), Math.exp((-dy * dy) / 54));
      }
      blend.normalize();
      if (points.getZ(i) > 10) {
        vector.set(points.getX(i) * 0.009, points.getY(i) * 0.004, 1).normalize();
        blend.lerp(vector, 0.8 * T.MathUtils.smoothstep(points.getZ(i), 10, 54)).normalize();
      }
      normals.setXYZ(i, blend.x, blend.y, blend.z);
    }
    // A fine outline that follows the jaw as the room rotates.
    const hull = jaw.geometry.clone();
    const edges = hull.attributes.position;
    for (let i = 0; i < edges.count; i++) {
      const width = 0.87 * (1 - 0.4 * T.MathUtils.smoothstep(points.getZ(i), 61, 72));
      vector.fromBufferAttribute(edges, i).addScaledVector(blend.fromBufferAttribute(normals, i), width);
      edges.setXYZ(i, vector.x, vector.y, vector.z);
    }
    face.add(new T.Mesh(hull, new T.MeshBasicMaterial({ color: 0x7c514e, side: T.BackSide })));
    jaw.geometry.setAttribute("color", new T.Float32BufferAttribute(cheeks, 3));
    const socketBoundary = !asleep && openSockets(jaw.geometry, rows, steps);
    // Distance to the cheek at the eye line. Draw the lids and irises on that curve.
    function depth(x, y) {
      const i = rows.findIndex((row) => row[0] > y);
      const a = rows[i - 1],
        b = rows[i],
        t = (y - a[0]) / (b[0] - a[0]);
      const w = T.MathUtils.lerp(a[1], b[1], t),
        d = T.MathUtils.lerp(a[2], b[2], t);
      return (
        T.MathUtils.lerp(a[3], b[3], t) +
        d * Math.sqrt(Math.max(0.02, 1 - ((x - T.MathUtils.lerp(a[4], b[4], t)) / w) ** 2)) - socket(x, y)
      );
    }
    // A continuous stroke follows the eye plane and narrows at the ends.
    function stroke(color, sample, radius, segments = 32) {
      const v = [],
        index = [];
      for (let i = 0; i <= segments; i++) {
        const t = i / segments,
          [x, y, z] = sample(t),
          r = radius(t);
        v.push(x, y - r, z, x, y + r, z);
        const k = 2 * i;
        if (i) index.push(k - 2, k - 1, k, k, k - 1, k + 1);
      }
      const strip = new T.BufferGeometry();
      strip.setAttribute("position", new T.Float32BufferAttribute(v, 3));
      strip.setIndex(index);
      strip.computeVertexNormals();
      return part(face, strip, color, 0, 0, 0);
    }
    for (const s of [-1, 1]) {
      const ear = group(face, s * 62, -30 + s * 3, -17 - 3 * s, s * 0.79);
      ear.rotation.z = -s * 0.36;
      // A rolled rim and a shallow concha form a single ear surface.
      const auricle = profile(
        ear,
        skin,
        [
          [-10, 1, 1],
          [-7, 14, 15],
          [-2, 20.5, 21],
          [3, 20, 20.6],
          [7, 18, 19.4],
          [9, 16, 17],
          [9.2, 14, 15],
          [7, 13, 14],
          [4, 12, 12.5],
          [3, 8, 9],
          [3, 0, 0],
        ],
        40,
      );
      auricle.rotation.x = Math.PI / 2;
      auricle.userData.surface = 1.4;
      const earColor = [],
        earPoints = auricle.geometry.attributes.position;
      for (let j = 0; j < earPoints.count; j++) {
        const ring = Math.floor(j / 40),
          h = -earPoints.getZ(j);
        const dye = new T.Color(
          [0xf1bcb0, 0xf6bcb0, 0xb76960, 0xffd0bd, skin, skin, 0xffe6d8, 0xf7b9ae, 0xd57269, 0xe58272, 0xffb5a5][
            ring
          ],
        );
        if (ring >= 7) dye.lerp(new T.Color(0xffddc7), 0.69 * T.MathUtils.smoothstep(-h, -2, 10));
        earColor.push(dye.r, dye.g, dye.b);
        earPoints.setX(j, earPoints.getX(j) * (1 + 0.011 * h));
      }
      auricle.geometry.setAttribute("color", new T.Float32BufferAttribute(earColor, 3));
      auricle.geometry.computeVertexNormals();
      ball(ear, 0xffcaba, -s * 12, -5, 6, 3.5, 4.4, 2.8);
      const curl = new T.CatmullRomCurve3(
        [
          [-14, 6, 7],
          [-6, 5, 7],
          [0.4, 1, 6],
          [1, -5, 5],
        ].map(([x, y, z]) => new T.Vector3(x * s, y, z)),
      );
      part(ear, new T.TubeGeometry(curl, 12, 1.02, 6, false), 0xffb4a1, 0, 0, 0);
      const eyePos = (x, y, d = 1) => {
        const h = y + s * 1.65 - 0.35;
        return [s * x, h, depth(s * x, h) + d];
      };
      const brow = (t) => eyePos(11.5 + 36 * t, 8.6 + 3.3 * Math.sin(t * Math.PI) - 2.1 * t, 0.9);
      stroke(0x9c7266, brow, (t) => 0.98 * Math.sin(t * Math.PI) ** 0.45, 24);
      if (asleep) {
        stroke(
          0x412321,
          (t) => eyePos(12 + 41 * t, -19 - 4.4 * Math.sin(Math.PI * t) - 1.4 * t, 1.6),
          (t) => 0.08 + Math.sin(Math.PI * t) * 1.85 + 0.76 * t,
        );
        continue;
      }
      makeEye(face, s, depth, part, socketBoundary);
    }
    // Contoured upper lip, lip seam and lower lip. Store the difference
    // between relaxed and smiling positions in the space of the face.
    const lips = [], lipTint = [], smileDelta = [], lipFaces = [];
    const lipRows = [
      [-2.4, -0.7, 0xffeae1], [-1.4, 0.36, 0xffdfd4], [-0.52, 0.45, 0xffc1b4],
      [-0.32, 0.25, 0x9a564d], [0.27, 0.28, 0x884c48], [0.51, 0.46, 0xedb6ab],
      [1.1, 0.32, 0xffd8cb], [2.4, -0.65, 0xffeae1],
    ];
    for (const [j, [dy, dz, pigment]] of lipRows.entries()) {
      for (let i = 0; i <= 32; i++) {
        const t = i / 16 - 1, fullness = Math.sqrt(Math.max(0, 1 - t * t));
        const lip = (smile) => {
          const x = t * (8.95 + 2.9 * smile);
          const y = -53.85 + 0.27 * t + (0.2 + 2.95 * smile) * t * t + dy * fullness;
          const relief = 1.7 * Math.exp(-((x / 9) ** 2)) + 0.36;
          return new T.Vector3(x, y, depth(x, y) + relief + dz * fullness);
        };
        const rest = lip(asleep ? 0.1 : 0);
        lips.push(...rest.toArray());
        smileDelta.push(...lip(1).sub(rest).toArray());
        lipTint.push(...new T.Color(pigment).toArray());
        const k = 33 * j + i;
        if (i && j) lipFaces.push(k, k - 1, k - 34, k, k - 34, k - 33);
      }
    }
    const mouth = new T.BufferGeometry();
    mouth.setAttribute("position", new T.Float32BufferAttribute(lips, 3));
    mouth.setAttribute("color", new T.Float32BufferAttribute(lipTint, 3));
    mouth.setAttribute("grain", new T.Float32BufferAttribute(smileDelta, 3));
    mouth.setIndex(lipFaces);
    mouth.computeVertexNormals();
    const mouthMesh = part(face, mouth, 0xffffff, 0, 0, 0);
    mouthMesh.userData.surface = 0.36;
    mouthMesh.name = "lips";
    partedHair(face);
  }

  // Hair follows the centre part from the forehead down to the nape.
  // Each guide controls a lock. Interpolating between guides leaves a
  // continuous surface at the roots, with only the very tips separated.
  function partedHair(p) {
    profile(
      p,
      0xa37e73,
      [
        [-67, 1, 1, -31],
        [-63, 14, 8, -31],
        [-57, 29, 15, -31],
        [-48, 43, 23, -32],
        [-38, 54, 33, -29],
        [-27, 59, 43, -20],
        [-13, 64, 53, -12],
        [-6, 79, 55, -11],
        [4, 86, 60, -10],
        [23, 82, 58, -14],
        [52, 67, 50, -5],
        [77, 56, 46, -6],
        [95, 27, 27, -3],
        [100, 0, 0, 0],
      ],
      40,
    );
    // Join the part to the forehead under the two overhanging locks.
    profile(p, 0x865e53, [
      [47, 1, 1, 47],
      [50, 17, 8, 47],
      [53, 22, 13, 46],
      [59, 23, 15, 42],
      [65, 21, 15, 37],
      [71, 15, 12, 33],
      [77, 1, 1, 28],
    ]);
    // Short fan-shaped locks underneath the centre part.
    for (const side of [-1, 1]) {
      for (let layer = 0; layer < 3; layer++) {
        const verts = [],
          tri = [],
          colors = [];
        for (let i = 0; i <= 18; i++) {
          const t = i / 18;
          for (let j = 0; j <= 8; j++) {
            const u = j / 8;
            const x = side * (t * 20 - 0.25);
            const y = 47 + layer * 4.4 + u * 5.7 + Math.sin(Math.PI * t * 1.5) * (1.2 + 2.5 * layer) + t + side * t;
            const z = 55 + 4 * Math.sin(Math.PI * t) + 2 * layer + Math.sin(u * Math.PI) * 1.3;
            verts.push(x, y, z);
            const c = new T.Color(0x865c52).lerp(new T.Color(0xad8271), 0.3 * Math.sin(u * Math.PI) + 0.27 * t);
            colors.push(c.r, c.g, c.b);
            const k = i * 9 + j;
            if (i && j) tri.push(k, k - 1, k - 10, k, k - 10, k - 9);
          }
        }
        const lock = new T.BufferGeometry();
        lock.setIndex(tri);
        lock.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
        lock.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
        lock.computeVertexNormals();
        part(p, lock, 0xffffff, 0, 0, 0).userData.surface = 2;
      }
    }
    const guides = [
      [
        [0, 102, 53],
        [7, 84, 61],
        [14, 111, 67],
        [15, 131, 68],
        [13, 151, 66],
        [6, 162, 65],
      ],
      [
        [0, 97, 48],
        [12, 81, 58],
        [24, 97, 71],
        [26, 130, 72],
        [19, 151, 69],
        [8, 163, 67],
      ],
      [
        [0, 92, 43],
        [16, 72, 63],
        [35, 92, 68],
        [35, 130, 73],
        [30, 143, 64],
        [17, 158, 66],
      ],
      [
        [0, 83, 39],
        [22, 65, 52],
        [40, 93, 63],
        [47, 125, 60],
        [45, 151, 58],
        [42, 157, 52],
      ],
      [
        [0, 68, 33],
        [24, 57, 44],
        [50, 87, 56],
        [55, 124, 52],
        [56, 154, 39],
        [53, 177, 19],
      ],
      [
        [0, 59, 23],
        [28, 51, 36],
        [60, 74, 46],
        [69, 110, 43],
        [63, 146, 27],
        [55, 178, 13],
      ],
      [
        [0, 52, 14],
        [31, 49, 23],
        [66, 72, 36],
        [81, 110, 25],
        [81, 143, 18],
        [71, 162, 2],
      ],
      [
        [0, 51, 4],
        [33, 47, 9],
        [68, 71, 16],
        [87, 117, 10],
        [88, 151, 5],
        [72, 170, 1],
      ],
      [
        [0, 51, -8],
        [38, 49, -9],
        [71, 72, -4],
        [89, 116, -8],
        [85, 152, -9],
        [73, 171, -13],
      ],
      [
        [0, 52, -17],
        [36, 49, -21],
        [69, 78, -30],
        [86, 120, -29],
        [78, 156, -27],
        [67, 177, -27],
      ],
      [
        [0, 53, -25],
        [35, 54, -37],
        [63, 85, -52],
        [76, 125, -51],
        [66, 162, -48],
        [51, 201, -44],
      ],
      [
        [0, 55, -33],
        [30, 56, -48],
        [55, 82, -66],
        [58, 129, -69],
        [49, 169, -60],
        [32, 206, -43],
      ],
      [
        [0, 64, -39],
        [23, 61, -54],
        [36, 81, -74],
        [41, 129, -81],
        [35, 169, -72],
        [20, 213, -44],
      ],
      [
        [0, 66, -43],
        [13, 62, -59],
        [20, 85, -82],
        [23, 123, -87],
        [14, 176, -76],
        [7, 216, -46],
      ],
      [
        [0, 60, -45],
        [0, 65, -62],
        [0, 86, -83],
        [0, 127, -87],
        [0, 173, -77],
        [0, 218, -49],
      ],
    ];
    // Interpolate a smooth scalp across the guides. Each sweep spans
    // several guides and narrows independently towards a displaced tip.
    for (const s of [-1, 1]) {
      const paths = guides.map(
        (row, i) =>
          new T.CatmullRomCurve3(
            row.map(
              ([x, y, z], j) =>
                new T.Vector3(s * x, 152 - y + (x ? s * 2.3 * Math.sin(0.85 * i + 0.5 * j) : 0), z),
            ),
          ),
      );
      function section(t) {
        return new T.CatmullRomCurve3(
          paths.map((c) => c.getPoint(t)),
          false,
          "catmullrom",
          0.36,
        );
      }
      // Unequal locks. The two sides share a part but break at different
      // points over the temples, ears and nape.
      const splits =
        s < 0 ? [0, 1.33, 2.91, 4.54, 6.32, 9.06, 11.07, 14] : [0, 1.55, 3.27, 4.8, 7.45, 9.22, 11.85, 14];
      const ends =
        s < 0 ? [0.24, 1.74, 4.53, 5.78, 7.44, 10.23, 12.81] : [0.44, 1.68, 4.44, 6.08, 8.77, 10.9, 12.54];
      const n = 19,
        m = 36;
      const sections = Array.from({ length: m + 1 }, (_, j) => section(j / m));
      const root = new T.Color(0x79564f),
        light = new T.Color(0xf4d8c8);
      for (let lock = 0; lock < ends.length; lock++) {
        const vertices = [],
          indices = [],
          colors = [];
        const amplitude = 2.22 + 0.89 * Math.cos(2.41 * lock + s);
        for (let j = 0; j <= m; j++) {
          const t = j / m;
          const flowing = Math.sin(Math.PI * t);
          const tip = T.MathUtils.smoothstep(t, 0.744 + 0.031 * Math.sin(lock * 2 + s) - (lock >= 4 ? 0.084 : 0), 1);
          const strand = sections[j];
          for (let i = 0; i <= n; i++) {
            const u = i / n;
            const side = T.MathUtils.lerp(splits[lock], splits[lock + 1], u);
            const drift =
              0.29 * flowing * Math.sin(2.6 * t + 0.47 * side + s * 0.32) * Math.sin((Math.PI * side) / 14);
            const a = T.MathUtils.lerp(side + drift, ends[lock], tip * (lock < 3 ? 0.98 : 0.95));
            const pnt = strand.getPoint(T.MathUtils.clamp(a / 14, 0, 1));
            const out = pnt
              .clone()
              .sub(new T.Vector3(0, 6, -7))
              .normalize();
            const arch = Math.sin(Math.PI * u);
            const lift = amplitude * arch * flowing + 3.7 * flowing + tip * (1.3 + arch - (lock > 4 ? 4 : 0));
            pnt.addScaledVector(out, lift);
            // Close the part at the roots, leaving the fringe open below.
            pnt.x -= s * 2.4 * (1 - T.MathUtils.smoothstep(t, 0, 0.27)) * Math.sin((a * Math.PI) / 14);
            pnt.y -= tip * (lock === 0 ? 4 : lock === 1 ? 7 : lock === 2 ? 5 : 5 + 3 * Math.cos(lock + s));
            // The part changes the direction of growth, not the overall dome.
            const high = T.MathUtils.smoothstep(pnt.y, 8, 64);
            const depth = T.MathUtils.smoothstep(Math.abs(pnt.z), 20, 80);
            pnt.z *= 1 + depth * (pnt.z > 0 ? 0.32 : 0.17);
            const radius = Math.hypot(pnt.x / 93, (pnt.y - 12) / 91, pnt.z / 110);
            const rounding = 1 + high * 0.83 * (1 / radius - 1);
            pnt.x *= rounding;
            pnt.y = 12 + (pnt.y - 12) * rounding + high * (0.8 * arch - 1.5 * Math.exp(-((pnt.x / 5) ** 2)));
            pnt.z *= rounding;
            const back = T.MathUtils.smoothstep(-pnt.z, 0, 85);
            pnt.y += back * high * 4.4;
            pnt.z += back * T.MathUtils.smoothstep(-pnt.y, 27, 66) * 18;
            // Turn the ends of the fringe in towards the brow in profile.
            if (a < 5) pnt.z -= (5 + 18 * T.MathUtils.smoothstep(a, 1, 4)) * T.MathUtils.smoothstep(t, 0.7, 1);
            if (a > 8) pnt.y -= tip * 4;

            if (a < 4) pnt.z += 3.1 * flowing;
            if (a > 9) pnt.z += T.MathUtils.smoothstep(-pnt.z, 70, 105) * 2;
            if (lock > 4) pnt.y += tip * 5;
            pnt.x *= 1 + 0.035 * Math.exp(-(((pnt.y + 10) / 15) ** 2)) * Math.min(1, Math.abs(pnt.x) / 80);
            // Let the part open into the forehead in two round arches.
            if (lock < 2) {
              pnt.x += s * Math.exp(-(((pnt.y - 40) / 28) ** 2)) * 2.1 * flowing;
              pnt.y -= 1.7 * Math.exp(-((pnt.x / 3.6) ** 2)) * Math.exp(-(((pnt.y - 60) / 12) ** 2));
            }
            if (lock === 1) pnt.y -= 2.4 * tip * (0.2 + 0.8 * u);
            if (lock === 2) pnt.x -= s * 1.3 * tip;
            if (lock < 2) pnt.z -= T.MathUtils.smoothstep(t, 0.86, 1) * 9;
            if (a > 4.8 && a < 9.6) {
              const lift = Math.sin(((a - 4.8) * Math.PI) / 4.8);
              pnt.y += lift * tip * 9;
              pnt.x += s * lift * 2.2 * tip;
            }
            if (a < 3.5) {
              pnt.x += s * 1.4 * tip;
              pnt.z += 6.8 * T.MathUtils.smoothstep(t, 0.72, 0.91) * (1 - 0.53 * tip);
              pnt.y -= tip * (lock === 0 ? 2.2 : 3.8) * (0.88 + 0.46 * s);
            }
            // Tuck the nape inwards and keep the fringe clear of the eyelids.
            const nape = T.MathUtils.smoothstep(-pnt.z, 6, 45) * T.MathUtils.smoothstep(-pnt.y, 8, 59);
            pnt.x *= 1 - 0.08 * nape;
            pnt.y += nape * (Math.abs(pnt.x) * 0.18 - 2);
            if (a < 3.6) pnt.y += 4.3 * tip;
            // Carry the part into a whorl instead of a perfectly straight centre seam.
            const crown = T.MathUtils.smoothstep(pnt.y, 58, 98);
            pnt.x += crown * (3.8 * Math.sin(pnt.z * 0.055) - 1.2);
            pnt.y += crown * (1.6 * Math.sin(0.067 * pnt.z + s * Math.min(1, Math.abs(pnt.x) / 15)) - 2.4 * Math.exp(-((pnt.x / 6) ** 2)));
            if (lock === 0) pnt.x -= s * 3.8 * Math.exp(-(((pnt.y - 12) / 22) ** 2));
            if (lock === 3 || lock === 4) {
              const overEar = T.MathUtils.smoothstep(t, 0.52, 0.93);
              pnt.y += overEar * 6 * Math.exp(-(((pnt.z + 13) / 22) ** 2));
            }
            if (lock >= 4) {
              const drape = T.MathUtils.smoothstep(t, 0.56, 0.96);
              pnt.z -= drape * 8 * back;
              pnt.y -= drape * (3 + 6 * back + 2 * Math.sin(a * 2.3));
            }
            const c = new T.Color(0xc79e8e);
            const shade = 0.088 + 0.65 * Math.exp(-t * 13) + 0.15 * tip + 0.39 * Math.exp(-arch * 10);
            c.lerp(root, shade);
            if (t < 0.08) c.multiplyScalar(0.65 + 4.375 * t);
            const band = (pnt.y - 45 + 6 * Math.sin(a * 0.86 + t + s * 0.8)) / 17;
            c.lerp(light, (0.15 + 0.164 * arch) * Math.exp(-band * band) + 0.061 * arch);
            c.multiplyScalar(
              0.986 +
                0.028 * Math.cos(a * 16 + t * 5) -
                0.035 * Math.exp(-((Math.sin(2 * Math.PI * u + 0.13 * t) / 0.085) ** 2)),
            );
            colors.push(c.r, c.g, c.b);
            vertices.push(pnt.x, pnt.y, pnt.z);
            if (i && j) {
              const k = j * (n + 1) + i;
              indices.push(k, k - 1, k - n - 2, k, k - n - 2, k - n - 1);
            }
          }
        }
        const geo = new T.BufferGeometry();
        geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
        geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
        geo.setIndex(indices);
        geo.computeVertexNormals();
        const lockMesh = part(p, geo, 0xffffff, 0, 0, 0);
        lockMesh.userData.surface = 2.25;
        const flow = [];
        for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) flow.push(i / n, j / m, lock + 0.29 * s);
        geo.setAttribute("grain", new T.Float32BufferAttribute(flow, 3));
      }
      // The lighter top layer splits into curved, offset points over the
      // brow and ear. Each lock has its own tapered width and outward axis.
      function locklet(path, width, normal, seed, dark = false) {
        const axis = new T.Vector3(s * normal[0], normal[1], normal[2]).normalize();
        const curve = new T.CatmullRomCurve3(
          path.map(([x, y, z], i) => new T.Vector3(s * x, 152 - y + s * 1.35 * Math.sin(seed + i), z)),
        );
        const pts = [],
          tint = [],
          flow = [],
          idx = [];
        // Give the larger curls a rounded underside instead of a flat
        // ribbon edge where the profile turns back towards the temple.
        const solid = width > 5 && seed < 50;
        const steps = solid ? 24 : 18,
          across = solid ? 12 : width > 6 ? 6 : 3;
        const color = new T.Color(dark ? 0xb58c7b : 0xc29c89);
        for (let j = 0; j <= steps; j++) {
          const t = j / steps,
            point = curve.getPoint(t);
          const tangent = curve.getTangent(t);
          const sideways = new T.Vector3().crossVectors(tangent, axis).normalize();
          const outward = new T.Vector3().crossVectors(sideways, tangent).normalize();
          const w = width * (0.006 + 0.994 * Math.sin(t * 2.5)) * (1 - t ** 2.4);
          for (let i = 0; i <= across; i++) {
            const theta = 2 * Math.PI * i / across;
            const u = solid ? 0.5 - 0.5 * Math.cos(theta) : i / across;
            const arch = solid ? Math.sin(theta) : Math.sin(Math.PI * u);
            const v = point
              .clone()
              .addScaledVector(sideways, w * (2 * u - 1))
              .addScaledVector(outward, (0.29 + 0.055 * Math.sin(seed + 3 * t)) * w * arch);
            const c = color.clone().lerp(light, 0.26 * Math.exp(-(((v.y - 45) / 21) ** 2)) * Math.max(0, arch));
            c.multiplyScalar(0.78 + 0.205 * arch + 0.07 * t);
            pts.push(v.x, v.y, v.z);
            tint.push(c.r, c.g, c.b);
            flow.push(u, t, seed);
            const k = j * (across + 1) + i;
            if (i && j) idx.push(k, k - 1, k - across - 2, k, k - across - 2, k - across - 1);
          }
        }
        const layer = new T.BufferGeometry();
        for (const [key, values, size] of [
          ["position", pts, 3],
          ["color", tint, 3],
          ["grain", flow, 3],
        ])
          layer.setAttribute(key, new T.Float32BufferAttribute(values, size));
        layer.setIndex(idx);
        layer.computeVertexNormals();
        part(p, layer, 0xffffff, 0, 0, 0).userData.surface = 2.25;
      }
      // Line the underside of the overhanging bangs. Each individual
      // tapered curl returns from the outer arc to the temple.
      locklet(
        [
          [13, 99, 55],
          [21, 115, 65],
          [28, 135, 71],
          [24, 151, 76],
          [19, 161, 72],
        ],
        15,
        [1, 0, 0],
        46,
        true,
      );
      locklet(
        [
          [24, 96, 49],
          [33, 112, 63],
          [37, 136, 69],
          [36, 147, 69],
          [38, 155, 49],
        ],
        18,
        [1, 0, 0.2],
        47,
        true,
      );
      locklet(
        [
          [9, 99, 54],
          [15, 114, 74],
          [16, 138, 79],
          [14, 151, 77],
          [9, 162, 70],
        ],
        11,
        [1, 0, 0],
        48,
        true,
      );
      // Short, offset sweeps cross the crown parting before merging into
      // the larger locks. These use the same face-space guides as the fringe.
      const offset = s * 4;
      locklet(
        [[-3, 55, 6], [6, 50, 11 + offset], [23, 50, 18 + offset], [46, 60, 28], [61, 78, 39]],
        1.8 + 0.6 * s, [0, 1, 0.2], 18 + s,
      );
      locklet(
        [[-4, 56, -15], [5, 50, -18 + offset], [24, 49, -24 + offset], [43, 60, -34], [55, 78, -48]],
        1.9 - 0.5 * s, [0, 1, -0.25], 22 + s,
      );
      locklet(
        [[-1, 62, -35], [9, 56, -37 + offset], [25, 59, -48 + offset], [41, 69, -59], [51, 89, -68]],
        2.1, [0, 1, -0.55], 26 + s,
      );
      // Under the open fringe the roots curl out over the forehead. Stagger
      // the tips to keep the profile soft from oblique angles.
      locklet(
        [
          [14, 85, 46],
          [22, 92, 67],
          [23, 120, 81],
          [17, 145, 73],
          [7, 161, 69],
        ],
        8,
        [0.25, 0, 1],
        21,
        true,
      );
      locklet(
        [
          [16, 84, 44],
          [28, 97, 66],
          [32, 118, 74],
          [29, 143, 67],
          [19, 155, 63],
        ],
        13,
        [0.4, 0, 1],
        22,
      );
      locklet(
        [
          [24, 90, 42],
          [44, 112, 57],
          [45, 137, 56],
          [47, 155, 44],
          [51, 164, 35],
        ],
        15,
        [0.65, 0, 1],
        23,
      );
      locklet(
        [
          [32, 98, 33],
          [50, 118, 49],
          [55, 144, 35],
          [56, 167, 24],
          [51, 186, 26],
        ],
        12,
        [0.81, 0, 0.6],
        24,
        true,
      );
      locklet(
        [
          [49, 111, 25],
          [59, 141, 25],
          [58, 160, 20],
          [53, 184, 24],
          [46, 191, 34],
        ],
        4,
        [0.92, 0, 0.5],
        25,
      );
      locklet(
        [
          [44, 81, 37],
          [62, 112, 57],
          [66, 131, 46],
          [66, 147, 19],
          [66, 155, -12],
        ],
        9,
        [1, 0, 0.05],
        26,
      );
      locklet(
        [
          [68, 105, 24],
          [81, 130, 26],
          [86, 151, 21],
          [77, 171, 20],
        ],
        7,
        [1, 0, 0.24],
        27,
      );
      locklet(
        [
          [10, 92, 70],
          [22, 111, 96],
          [22, 140, 98],
          [15, 157, 90],
          [9, 168, 76],
        ],
        2,
        [0.2, 0, 1],
        28,
      );
      locklet(
        [
          [15, 90, 55],
          [28, 108, 81],
          [31, 141, 86],
          [25, 157, 79],
          [14, 164, 73],
        ],
        7,
        [0.23, 0, 1],
        29,
      );
      locklet(
        [
          [61, 107, 27],
          [75, 140, 16],
          [81, 155, 11],
          [78, 164, 6],
          [68, 177, 3],
        ],
        9,
        [0.9, 0, 0.18],
        30,
      );
      locklet(
        [
          [50, 113, 37],
          [56, 141, 26],
          [59, 153, 13],
          [58, 158, -9],
        ],
        13,
        [1, 0, 0.1],
        31,
        true,
      );
      // A narrow lower layer fills the space between the temple and the ear.
      locklet([[61, 96, 28], [76, 126, 25], [80, 146, 16], [77, 160, 11], [71, 170, 9]],
        14, [1, 0, 0.26], 75, true);
      locklet([[70, 104, 14], [86, 127, 7], [88, 146, 3], [83, 157, -4], [79, 166, -11]],
        12, [1, 0, 0.08], 76);
      locklet([[57, 97, 40], [68, 123, 47], [70, 146, 41], [62, 163, 30], [57, 173, 24]],
        9, [0.74, 0, 0.67], 77);
      // Longer strands drift over the brow and kick out above the ear.
      locklet([[7, 74, 55], [14, 84, 80], [17, 122, 97], [13, 151, 94], [4, 166 + s * 3, 81]],
        4.2, [0.1, 0, 1], 52);
      locklet([[7, 94, 53], [15, 103, 75], [13, 131, 82], [10, 149, 79], [3 + s, 161, 68]],
        1.3, [0.1, 0, 1], 53);
      locklet([[22, 64, 49], [46, 83, 82], [50, 109, 92], [48, 143, 83], [52, 161 + s, 65]],
        5.7, [0.59, 0, 0.85], 35);
      locklet([[47, 72, 51], [62, 90, 68], [73, 119, 62], [76, 142, 38], [69, 157, 8]],
        7.4, [0.85, 0, 0.5], 36);
      locklet(
        [
          [0, 70, 53],
          [16, 71, 76],
          [28, 95, 97],
          [31, 134, 106],
          [28, 148, 105],
          [19, 166, 94],
        ],
        1.4,
        [0.2, 0, 1],
        40,
      );
      locklet(
        [
          [0, 71, 55],
          [13, 72, 75],
          [20, 93, 95],
          [21, 134, 104],
          [17, 155, 102],
          [9, 171, 89],
        ],
        1.2,
        [0.25, 0, 1],
        41,
      );
      locklet(
        [
          [26, 80, 60],
          [39, 113, 94],
          [43, 134, 96],
          [44, 150, 92],
          [40, 168, 85],
        ],
        2.5,
        [0.28, 0, 1],
        42,
      );
      locklet(
        [
          [45, 98, 64],
          [55, 125, 78],
          [59, 149, 66],
          [54, 171, 44],
          [49, 180, 38],
        ],
        3.2,
        [0.8, 0, 0.55],
        43,
      );
      locklet(
        [
          [51, 78, 55],
          [70, 116, 68],
          [78, 132, 45],
          [83, 139, 23],
          [79, 143, -13],
        ],
        3.1,
        [1, 0, 0.35],
        44,
      );
      locklet(
        [
          [30, 70, 47],
          [54, 86, 71],
          [70, 113, 66],
          [89, 128, 48],
          [103, 130, 31],
        ],
        2,
        [1, 0, 0.5],
        45,
      );
      locklet(
        [
          [17, 106, 72],
          [19, 116, 96],
          [17, 144, 97],
          [10, 157, 92],
          [4, 163, 81],
        ],
        3,
        [0.2, 0, 1],
        1,
      );
      locklet(
        [
          [23, 91, 68],
          [32, 119, 95],
          [30, 139, 95],
          [24, 154, 92],
          [15, 165, 83],
        ],
        4,
        [0.3, 0, 1],
        2,
      );
      locklet(
        [
          [33, 99, 68],
          [42, 123, 84],
          [43, 143, 80],
          [39, 160, 72],
        ],
        3.3,
        [0.4, 0, 1],
        3,
      );
      locklet(
        [
          [42, 99, 64],
          [51, 127, 77],
          [53, 151, 67],
          [49, 171, 52],
        ],
        4.2,
        [0.5, 0, 1],
        4,
      );
      locklet(
        [
          [49, 91, 50],
          [65, 123, 64],
          [61, 148, 55],
          [54, 168, 44],
        ],
        4,
        [0.6, 0, 1],
        5,
      );
      locklet(
        [
          [54, 100, 48],
          [65, 139, 41],
          [62, 164, 21],
          [57, 181, 18],
          [49, 189, 27],
        ],
        6,
        [1, 0, 0.4],
        6,
        true,
      );
      locklet(
        [
          [49, 77, 27],
          [67, 110, 55],
          [73, 133, 41],
          [72, 144, 27],
          [70, 149, -5],
        ],
        11,
        [1, 0, 0.3],
        7,
      );
      locklet(
        [
          [52, 81, 22],
          [74, 110, 46],
          [78, 135, 22],
          [74, 144, 0],
        ],
        6,
        [1, 0, 0.25],
        8,
      );
      locklet(
        [
          [59, 80, -12],
          [88, 118, -15],
          [91, 145, -13],
          [82, 169, -10],
        ],
        6,
        [0.8, 0, -0.45],
        9,
      );
      for (let i = 0; i < 11; i++) {
        const a = ((i + 0.24) * Math.PI) / 22,
          dx = Math.sin(a),
          dz = -Math.cos(a);
        const end = 222 - 22 * dx ** 1.85 - 3.4 * Math.sin(3.7 * i + s);
        locklet(
          [
            [69 * dx, 130, 90 * dz - 9],
            [78 * dx, 156 - 12 * dx, 82 * dz - 10],
            [73 * dx, 180 - 16 * dx, 69 * dz - 16],
            [56 * dx, end - 14, 46 * dz - 17],
            [50 * dx + 3 * Math.sin(i + s), end, 23 * dz - 12],
          ],
          13 + 3 * Math.sin(i * 4.7),
          [dx, 0, dz],
          10 + i,
          true,
        );
      }
      // Fine locks cross the undercut along the curve behind each ear.
      for (let i = 0; i < 8; i++) {
        const f = (i + 0.43) / 8;
        const phase = 4.2 * i + s;
        const tip = 224 - 16 * f ** 1.6 + 3.1 * Math.sin(phase);
        locklet([
          [75 * f, 147, -96 + 49 * f * f],
          [70 * f + 4, 171 - 10 * f, -90 + 49 * f * f],
          [59 * f + 5, tip - 20, -67 + 37 * f * f],
          [49 * f + 3, tip - 6, -48 + 24 * f * f],
          [44 * f + 3 * Math.cos(phase), tip, -30 + 15 * f * f],
        ], 6.3 + 2.5 * Math.cos(phase), [0.7 * f, 0, -1], 60 + i, true);
      }
      // Fine sweeps along the back follow the curvature of the larger locks.
      for (let i = 0; i < 5; i++) {
        const a = (i + 0.66) * 0.29,
          x = Math.sin(a),
          z = Math.cos(a);
        locklet(
          [
            [62 * x, 102, -81 * z],
            [83 * x, 132, -100 * z],
            [84 * x, 150, -97 * z],
            [74 * x, 175 - 8 * x, -86 * z - 4],
            [56 * x, 190 - 14 * x, -69 * z - 6],
          ],
          4.8 + 1.5 * Math.sin(i + s),
          [x, 0, -z],
          32 + i,
        );
      }
      // A few tapered strands across the larger sweeps.
      const wisps = [
        [
          [0, 55, 8],
          [17, 48, 14],
          [44, 59, 18],
          [76, 88, 31],
          [92, 140, 21],
          [82, 175, 13],
        ],
        [
          [2, 68, 45],
          [21, 60, 53],
          [43, 83, 70],
          [50, 132, 65],
          [49, 161, 53],
        ],
        [
          [48, 75, -34],
          [78, 90, -39],
          [92, 117, -38],
          [95, 147, -29],
          [82, 175, -16],
        ],
        [
          [18, 116, 86],
          [20, 132, 90],
          [18, 151, 90],
          [11, 162, 84],
        ],
        [
          [0, 56, 19],
          [18, 47, 27],
          [55, 66, 34],
          [91, 125, 30],
          [104, 134, 30],
        ],
        [
          [2, 93, 62],
          [13, 82, 64],
          [19, 112, 101],
          [18, 145, 103],
          [6, 166, 86],
        ],
        [
          [32, 76, 54],
          [55, 99, 69],
          [63, 142, 57],
          [60, 169, 26],
          [51, 185, 18],
        ],
        [
          [1, 53, -24],
          [24, 55, -45],
          [72, 88, -54],
          [92, 127, -36],
          [88, 155, -17],
        ],
      ];
      for (const [idx, path] of wisps.entries()) {
        const curve = new T.CatmullRomCurve3(
          path.map(([x, y, z], i) => new T.Vector3(s * x, 152 - y + s * 3 * Math.sin(i + idx), z)),
        );
        const strand = new T.TubeGeometry(curve, 28, 1, 4, false);
        const pts = strand.attributes.position;
        const delta = new T.Vector3();
        for (let j = 0; j <= 28; j++) {
          const center = curve.getPointAt(j / 28);
          const r = (0.39 + 0.15 * Math.sin(idx * 4 + j / 19)) * (1 - (j / 28) ** 6);
          for (let i = 0; i < 5; i++) {
            const k = j * 5 + i;
            delta.fromBufferAttribute(pts, k).sub(center).multiplyScalar(r).add(center);
            pts.setXYZ(k, delta.x, delta.y, delta.z);
          }
        }
        part(p, strand, 0x956f60, 0, 0, 0).userData.surface = 2;
      }
    }
  }

  // A short, continuous taper from the clavicles into the base of the
  // skull. The spine stays with the torso when the head turns.
  function neck(parent, y, z, lean) {
    const rows = [];
    const colors = [];
    const steps = 32;
    const shade = new T.Color(0xd99688),
      light = new T.Color(skin);
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const flare = 0.035 * Math.exp(-t * 12) + 0.028 * t ** 3;
      rows.push([0.287 * t, 0.062 + flare, 0.063 + flare * 0.87, lean * t]);
      for (let j = 0; j < steps; j++) {
        const front = Math.cos((j * 2 * Math.PI) / steps);
        // The jaw sits around halfway up the neck. Its shadow wraps up
        // towards the ears and fades into the open neckline below.
        const underJaw = T.MathUtils.smoothstep(t + 0.065 * front, 0.26, 0.57);
        const c = light.clone().lerp(shade, 0.055 + 0.72 * underJaw + 0.06 * (1 - front));
        colors.push(c.r, c.g, c.b);
      }
    }
    const stem = profile(parent, skin, rows, steps);
    stem.position.set(0, y, z);
    stem.geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  }

  function hoodie(torso) {
    // A separate undershirt shows in the V of the folded hood.
    profile(torso, 0xf4c0b6, [
      [0.67, 0.154, 0.126, 0.017],
      [0.74, 0.13, 0.103, 0.012],
      [0.764, 0.115, 0.097, 0.01],
      [0.764, 0.085, 0.08, 0.01],
    ]);
    for (const s of [-1, 1]) {
      const x = s * 0.087;
      ball(torso, 0xc48e83, x, 0.694, 0.213, 0.014, 0.013, 0.008);
      rod(torso, 0xe99b94, [x, 0.694, 0.22], [x, 0.459, 0.244], 0.007);
      rod(torso, 0xab7963, [x, 0.459, 0.244], [x, 0.429, 0.247], 0.007);
    }
  }

  function sneaker(g, s) {
    const shoe = group(g, 0, 0, 0, -0.04 * s);
    shoe.scale.set(1.13, 1, 1.085);
    profile(
      shoe,
      0xd1afa0,
      [
        [-0.093, 0.095, 0.181, 0.073],
        [-0.085, 0.105, 0.187, 0.074],
        [-0.028, 0.109, 0.191, 0.074],
      ],
      24,
    );
    profile(
      shoe,
      0xfff6ea,
      [
        [-0.087, 0.105, 0.188, 0.074],
        [-0.079, 0.108, 0.192, 0.074],
        [-0.036, 0.109, 0.193, 0.074],
        [-0.032, 0.103, 0.187, 0.074],
        [-0.006, 0.103, 0.183, 0.072],
        [0.037, 0.101, 0.133, 0.029],
        [0.089, 0.088, 0.095, 0.002],
      ],
      24,
    );
    for (let i = 0; i < 3; i++) {
      const y = 0.014 + i * 0.019,
        z = 0.189 - 0.027 * i;
      for (const side of [-1, 1]) {
        ball(shoe, 0xbe8874, side * 0.059, y - 0.004, z, 0.011, 0.009, 0.009);
        rod(shoe, 0xf6d9c9, [side * 0.059, y, z], [0, y + 0.017, z + 0.02], 0.0075);
      }
    }
  }

  // The rigid skeleton drives the body and the continuous clothing panels.
  function awake() {
    const g = group(root, 0, 0, 0);
    const torso = group(g, 0, 0.13, 0);
    bodyCore(torso);
    profile(torso, trousers, [
      [-0.082, 0.089, 0.072],
      [-0.024, 0.207, 0.117],
      [0.048, 0.231, 0.143],
      [0.109, 0.202, 0.121],
    ]);

    neck(torso, 0.76, 0.008, 0.028);
    const face = group(torso, 0, 1.101, 0.036);
    head(face);
    const sides = [-1, 1].map((s) => {
      const segment = (length, leg, distal) => {
        const joint = group(g, 0, 0, 0);
        limb(joint, length, leg, distal);
        joint.userData.length = length;
        return joint;
      };
      const upper = segment(0.389, false, false),
        lower = segment(0.414, false, true);
      const thigh = segment(0.51, true, false),
        calf = segment(0.53, true, true);
      const sleeve = garment(g, false, s),
        pant = garment(g, true, s);
      const foot = group(g, 0, 0, 0);
      sneaker(foot, s);
      const hand = group(g, 0, 0, 0);
      ball(hand, skin, 0, -0.018, 0.094, 0.066, 0.039, 0.089);
      for (let i = 0; i < 4; i++) {
        const x = s * (i - 1.5);
        const tip = [x * 0.032, -0.042 - i * 0.002, [0.18, 0.191, 0.184, 0.164][i]];
        const knuckle = [x * 0.031, -0.024, tip[2] - 0.027];
        const radius = i === 3 ? 0.011 : 0.0135;
        rod(hand, skin, [x * 0.029, -0.018, 0.114], knuckle, radius);
        ball(hand, skin, ...knuckle, radius);
        rod(hand, skin, knuckle, tip, radius * 0.9);
        ball(hand, 0xffd9cb, ...tip, radius * 0.91);
      }
      rod(hand, skin, [-s * 0.043, -0.025, 0.064], [-s * 0.092, -0.034, 0.134], 0.021);
      return { s, upper, lower, thigh, calf, hand, foot, sleeve, pant };
    });
    const top = pullover(torso, sides);
    for (const { sleeve } of sides) sleeve.mesh.removeFromParent();
    return { g, torso, face, sides, top };
  }
  const actor = awake();
  // The positive Y axis runs from the shoulders to the crown, parallel
  // to the mattress. Roll around that axis to rest one cheek on the pillow.
  const night = group(root, 0.704, 1.354, -1.967, 0);
  const spine = group(night, 0, 0, 0);
  spine.rotation.set(-1.235, -0.13, -0.072, "YZX");
  const asleep = group(spine, 0, 0, 0, 1.083);
  asleep.rotation.x = 0.082;
  head(asleep, true);
  neck(spine, -0.334, -0.003, 0.004);
  const covered = group(spine, 0, 0, 0);
  const shoulders = group(covered, 0, -1.114, 0, 0.96);
  bodyCore(shoulders);
  shoulders.scale.x = 0.82;
  // The waist, bent legs and feet support the duvet from underneath.
  // Legs bend along the mattress rather than following the pitched upper back.
  const legs = group(covered, 0, 0, 0);
  legs.quaternion.copy(spine.quaternion).invert();
  ball(legs, trousers, 0.005, -0.329, 1.022, 0.214, 0.218, 0.265);
  for (const s of [-1, 1]) {
    const hip = [0.012 + 0.054 * s, -0.33 + 0.081 * s, 1.04];
    const knee = [0.302 + 0.077 * s, -0.354 + 0.081 * s, 1.53 - 0.088 * s];
    const ankle = [0.111 + 0.076 * s, -0.39 + 0.075 * s, 2.081 - 0.095 * s];
    const path = [hip, knee, ankle].map((point) => new T.Vector3(...point));
    for (let i = 0; i < 2; i++) {
      const bone = group(legs, ...path[i].toArray());
      const d = new T.Vector3().subVectors(path[i + 1], path[i]);
      limb(bone, d.length(), true, i === 1);
      bone.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
    }
    garment(legs, true, s).fit(...path);
    ball(legs, rib, ankle[0] + 0.068, ankle[1], ankle[2] + 0.075, 0.138, 0.084, 0.098);
  }
  // Sew the exposed arm in the same local frame as the standing pattern.
  // Sample only the chest panel when fitting the quilt underneath the arm.
  spine.updateMatrix();
  shoulders.updateMatrix();
  const bedToShirt = spine.matrix.clone().multiply(shoulders.matrix).invert();
  const shoulder = new T.Vector3(-0.228, 0.595, 0.015);
  const elbow = new T.Vector3(0.397, 0.014, 0.605).applyMatrix4(bedToShirt);
  const wrist = new T.Vector3(0.327, -0.061, 0.308).applyMatrix4(bedToShirt);
  const sleeve = garment(shoulders, false, -1);
  sleeve.mesh.removeFromParent();
  sleeve.fit(shoulder, elbow, wrist, new T.Vector3(0, -1, 0).transformDirection(bedToShirt));
  const shirtFrame = group(shoulders, 0, 0, 0);
  const shirt = pullover(shirtFrame, [{ s: -1, sleeve }], true);
  shirt.fit(shirtFrame);
  const arm = new T.CatmullRomCurve3([shoulder, elbow, wrist]);
  part(shoulders, new T.TubeGeometry(arm, 32, 0.045, 16, false), skin, 0, 0, 0);
  ball(night, skin, 0.308, -0.1, 0.235, 0.068, 0.052, 0.092);
  for (let i = 0; i < 4; i++) {
    const x = 0.268 + i * 0.025;
    ball(night, skin, x, -0.122, 0.168 + 0.005 * i, 0.016, 0.021, 0.055);
  }
  return { actor, night, covered };
}
