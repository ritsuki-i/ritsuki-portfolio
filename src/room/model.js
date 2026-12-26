import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { animateActor } from "./activities";
import { exit, cabinet } from "./interludes";
import { makeCovers } from "./bedding";
import { portraitMaterial } from "./portrait";
import { avatarPoses, skin } from "./avatar";
import { artwork, monitor } from "./art";

const PI = Math.PI;
const wood = 0xa88870,
  oak = 0xe0c4a1,
  dark = 0x69574d,
  honey = 0xc8a681;
const ink = 0x403b3e,
  paper = 0xf8eedb,
  milk = 0xfffbf5,
  gold = 0xc09b71;
const green = 0x999c86,
  clay = 0xbeaca0;
const spines = [green, paper, clay, 0x676364, 0xe6dacc, 0x919388, 0xe9d5c5, 0x736358, paper, milk];

// Work in local coordinates, with the front of each piece facing +Z.
// Bake static transforms and colours into one draw call for the solid miniatures.
export function furnish(scene, onLoad) {
  let seed = 431;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const solids = new T.Group();
  const shapes = new Map();
  const shared = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
  function shape(key, build) {
    if (!shapes.has(key)) shapes.set(key, build());
    return shapes.get(key);
  }
  function at(parent, item, x, y, z) {
    parent.add(item);
    item.position.set(x, y, z);
    return item;
  }
  function group(parent, x, y, z, angle = 0) {
    const g = at(parent, new T.Group(), x, y, z);
    g.rotation.y = angle;
    return g;
  }
  function part(parent, geometry, color, x, y, z) {
    const m = at(parent, new T.Mesh(geometry, shared), x, y, z);
    m.userData.tint = color;
    return m;
  }
  function box(p, c, x, y, z, w, h, d, r = 0) {
    // Wood, electronics and moulding have a narrow machined edge.
    r = Math.min(0.005, r);
    const geo = shape([w, h, d, r].join(), () =>
      r ? new RoundedBoxGeometry(w, h, d, r > 0.055 ? 3 : 1, r) : new T.BoxGeometry(w, h, d),
    );
    return part(p, geo, c, x, y, z);
  }
  // Sewn edges: the centre of each pillow is fuller than the corners.
  function pillowMesh(p, c, x, y, z, w, h, d) {
    const shape = new T.BoxGeometry(w, h, d, 36, 6, 24);
    const points = shape.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const u = (points.getX(i) * 2) / w,
        v = (points.getZ(i) * 2) / d;
      const fullness = 0.19 + 0.84 * Math.pow(Math.max(0, (1 - u * u) * (1 - v * v)), 0.41);
      points.setXYZ(
        i,
        points.getX(i) * (1 - 0.066 * v * v),
        points.getY(i) * fullness,
        points.getZ(i) * (1 - 0.046 * u * u),
      );
    }
    shape.computeVertexNormals();
    return part(p, shape, c, x, y, z);
  }
  function ball(p, c, x, y, z, w, h = w, d = w) {
    const m = part(
      p,
      shape("orb", () => new T.SphereGeometry(1, 16, 12)),
      c,
      x,
      y,
      z,
    );
    m.scale.set(w, h, d);
    return m;
  }
  function cyl(p, c, x, y, z, r, h, base = r) {
    const m = part(
      p,
      shape("c" + base / r, () => new T.CylinderGeometry(1, base / r, 1, r > 0.3 ? 64 : 24)),
      c,
      x,
      y,
      z,
    );
    m.scale.set(r, h, r);
    return m;
  }
  function rod(p, c, a, b, r) {
    const v = new T.Vector3(...a),
      u = new T.Vector3(...b);
    const m = cyl(p, c, ...v.clone().lerp(u, 0.5).toArray(), r, v.distanceTo(u));
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), u.sub(v).normalize());
    return m;
  }
  function ring(p, c, x, y, z, r, t) {
    const geo = shape("t" + [r, t], () => new T.TorusGeometry(r, t, 8, 64));
    return part(p, geo, c, x, y, z);
  }
  // Printed surfaces and lights keep their materials so they can change with the sky.
  const artMaps = artwork(onLoad);
  const skies = artMaps.maps;
  function surface(p, map, x, y, z, w, h, region, lit = false) {
    const material = lit ? new T.MeshBasicMaterial({ map }) : new T.MeshLambertMaterial({ map });
    const plane = at(p, new T.Mesh(new T.PlaneGeometry(w, h), material), x, y, z);
    if (region) artMaps.apply(plane, region);
    plane.receiveShadow = !lit;
    return plane;
  }

  function books(p, x, y, z, count, size = 1) {
    const row = group(p, x, y, z);
    row.scale.setScalar(size);
    let offset = 0;
    for (let i = 0; i < count; i++) {
      const w = 0.075 + random() * 0.093,
        h = 0.39 + random() * 0.2,
        d = 0.34 + random() * 0.06;
      box(row, pick(spines), offset + w / 2, h / 2, 0, w, h, d, 0.009);
      for (const b of [0.07, h - 0.072, h - 0.104])
        box(row, paper, offset + w / 2, b, d / 2, w * 0.78, 0.013, 0.005, 0);
      offset += w;
    }
  }
  function stack(p, x, y, z, n) {
    for (let i = 0; i < n; i++) {
      const book = group(p, x, y + 0.056 + 0.115 * i, z, random() * 0.45 - 0.22);
      const cover = pick(spines);
      box(book, paper, 0, 0, 0, 0.54, 0.092, 0.39, 0.01);
      for (const s of [-1, 1]) box(book, cover, 0, s * 0.05, 0, 0.56, 0.014, 0.42, 0.005);
      box(book, cover, 0, 0, 0.197, 0.56, 0.11, 0.035, 0.01);
      box(book, paper, 0.03, 0, 0.216, 0.26, 0.015, 0.004, 0);
    }
  }
  const greens = [0x535d43, 0x78805c, 0x92945d, 0xabaf79, 0x64704b];
  const leafShape = new T.BufferGeometry();
  leafShape.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [0, 0, 0, -0.37, 0.34, 0, -0.32, 0.68, -0.09, 0, 1, -0.26, 0.32, 0.68, -0.09, 0.37, 0.34, 0, 0, 0.49, 0.14],
      3,
    ),
  );
  leafShape.setIndex([0, 6, 1, 1, 6, 2, 2, 6, 3, 3, 6, 4, 4, 6, 5, 5, 6, 0]);
  leafShape.computeVertexNormals();
  function plant(p, x, y, z, size = 1, pot = milk, trail = 0, kind = "fern") {
    const g = group(p, x, y, z);
    g.scale.setScalar(size);
    cyl(g, pot, 0, 0.14, 0, 0.188, 0.28, 0.135);
    cyl(g, pot, 0, 0.275, 0, 0.202, 0.058);
    cyl(g, 0x492924, 0, 0.306, 0, 0.17, 0.01);
    if (kind === "cactus") {
      ball(g, 0x6b7952, 0, 0.51, 0, 0.14, 0.267, 0.123);
      for (const sign of [-1, 1]) {
        ball(g, 0x919462, sign * 0.128, 0.55 + sign * 0.08, 0, 0.084, 0.167, 0.073).rotation.z = sign * -0.65;
        ball(g, clay, sign * 0.21, 0.681 + sign * 0.08, 0, 0.045);
      }
      ball(g, gold, 0, 0.795, 0, 0.063);
    } else if (kind === "tree") {
      rod(g, dark, [0, 0.23, 0], [-0.034, 0.94, 0], 0.023);
      for (let i = 0; i < 16; i++) {
        const a = i * 2.4,
          y = 0.54 + i * 0.043,
          r = 0.29 + random() * 0.12 - i * 0.011;
        const tip = [Math.sin(a) * r, y, Math.cos(a) * r];
        rod(g, greens[0], [-0.016, y * 0.73, 0], tip, 0.012);
        const leaf = part(g, leafShape, pick(greens), ...tip);
        leaf.scale.set(0.281, 0.244, 0.244);
        leaf.rotation.order = "YXZ";
        leaf.rotation.set(1.02 + random() * 0.84, a, 0);
        for (const side of [-1, 1]) {
          const shoot = part(g, leafShape, greens[(i + 3) % 5], tip[0] * 0.83, y - 0.021, tip[2] * 0.83);
          shoot.scale.set(0.18, 0.223, 0.18);
          shoot.rotation.order = "YXZ";
          shoot.rotation.set(0.97 + 0.38 * Math.cos(i), a + side * 1.21, 0.24 * side);
        }
      }
    } else
      for (let i = 0; i < 15; i++) {
        const a = i * 2.4,
          spread = 0.09 + 0.28 * random(),
          h = 0.45 + (0.39 - spread) * 1.5 + random() * 0.17;
        const tip = [Math.sin(a) * spread, h, Math.cos(a) * spread];
        rod(g, 0x747452, [0, 0.29, 0], tip, 0.011);
        const leaf = part(g, leafShape, pick(greens), ...tip);
        leaf.scale.set(0.126, 0.18, 0.18);
        leaf.rotation.order = "YXZ";
        leaf.rotation.set(spread * 3.8, a, 0);
      }
    for (let k = 0; k < trail; k++) {
      let last = [0, 0.4, 0];
      for (let i = 0; i < 8 + k * 3; i++) {
        const pos = [(k - 1) * 0.18 + 0.055 * Math.sin(i), 0.32 - i * 0.087, 0.33 + Math.sin(i * 0.7) * 0.045];
        rod(g, greens[0], last, pos, 0.012);
        last = pos;
        ball(g, pick(greens), pos[0] + 0.06 * (i % 2 ? 1 : -1), pos[1], pos[2], 0.075, 0.109, 0.044).rotation.z =
          i % 2 ? 0.7 : -0.7;
      }
    }
  }
  function pigeon(p, x, y, z, angle, size = 1) {
    const g = group(p, x, y, z, angle);
    g.scale.setScalar(size);
    for (const s of [-1, 1]) ball(g, gold, 0.072 * s, 0.043, 0.05, 0.045, 0.04, 0.094);
    ball(g, milk, 0, 0.21, 0, 0.191, 0.175, 0.25);
    ball(g, milk, 0, 0.316, 0.102, 0.137, 0.178, 0.123);
    ball(g, milk, 0, 0.441, 0.138, 0.121, 0.128, 0.12);
    box(g, milk, 0, 0.21, -0.23, 0.19, 0.058, 0.29, 0.027).rotation.x = 0.36;
    for (const s of [-1, 1]) {
      ball(g, 0xe1d9ca, 0.149 * s, 0.23, -0.063, 0.062, 0.122, 0.19).rotation.x = -0.21;
      ball(g, ink, 0.085 * s, 0.468, 0.216, 0.018);
      ball(g, milk, 0.09 * s, 0.475, 0.231, 0.005);
    }
    ball(g, 0xcc9270, 0, 0.431, 0.264, 0.036, 0.022, 0.068);
  }

  // Plinth, staggered floorboards, plaster and timber trim
  box(solids, 0xeee7da, 0, -0.23, 0, 6.68, 0.37, 5.88, 0.09);
  box(solids, 0xc2b4a6, 0, -0.4, 0, 6.48, 0.09, 5.68, 0.035);
  for (let i = 0; i < 16; i++) {
    let start = -3.3;
    for (let j = 0; j < 4 && start < 3.3; j++) {
      const end = Math.min(3.3, start + (j ? 2.45 : 1 + (i % 3) * 0.73));
      box(
        solids,
        pick([0xdabda1, 0xe1c8af, 0xe6cfb8, 0xdcc2a3]),
        (start + end) / 2,
        -0.05,
        -2.71875 + i * 0.3625,
        end - start,
        0.1,
        0.3625,
        0.012,
      );
      start = end;
    }
  }
  const left = group(solids, -3.12, 0, 0, PI / 2);
  box(left, 0xf6eee5, 0, 1.86, -0.1, 5.8, 3.72, 0.2);
  box(left, milk, 0, 3.73, -0.1, 5.86, 0.09, 0.25);
  box(left, milk, -2.9, 1.86, -0.1, 0.085, 3.75, 0.25);
  box(left, wood, 0, 0.105, 0, 5.77, 0.21, 0.09);
  const back = group(solids, 0, 0, -2.7);
  const wall = 0xf0e9df;
  for (const [x, y, w, h] of [
    [-1.61, 1.86, 3.02, 3.72],
    [2.85, 1.86, 0.94, 3.72],
    [1.14, 0.68, 2.48, 1.36],
    [1.14, 3.45, 2.48, 0.54],
  ]) {
    box(back, wall, x, y, -0.1, w, h, 0.2, 0);
  }
  box(back, milk, 0.1, 3.73, -0.1, 6.5, 0.09, 0.25);
  box(back, milk, 3.32, 1.86, -0.1, 0.085, 3.75, 0.25);
  box(back, wood, 0.1, 0.105, 0, 6.42, 0.21, 0.09);
  const windowPane = surface(back, skies[0], 1.14, 2.27, -0.17, 2.53, 1.85, "window", true);
  for (const x of [-0.1, 1.14, 2.38]) box(back, oak, x, 2.27, -0.042, 0.054, 1.94, 0.169);
  for (const y of [1.36, 2.32, 3.18]) box(back, oak, 1.14, y, -0.042, 2.58, 0.049, 0.164);
  box(back, honey, 1.14, 1.35, 0.094, 2.94, 0.105, 0.48);
  rod(back, dark, [-0.53, 3.4, 0.19], [2.81, 3.4, 0.19], 0.032);
  for (const s of [-1, 1]) {
    ball(back, wood, 1.14 + s * 1.67, 3.4, 0.19, 0.072);
    for (let i = 0; i < 6; i++) {
      const x = 1.14 + s * (1.1 + i * 0.073);
      ring(back, wood, x, 3.4, 0.19, 0.061, 0.014).rotation.y = PI / 2;
      const fold = cyl(back, i % 2 ? 0xefe6db : 0xfffcf5, x, 2.413, 0.18 + (i % 2) * 0.06, 0.077, 1.93, 0.097);
      fold.rotation.z = s * (0.056 - i * 0.012);
    }
  }
  plant(back, 0.25, 1.41, 0.21, 0.67, clay, 0, "cactus");
  plant(back, 1.921, 1.41, 0.26, 0.5);

  // A slack cord of small glass bulbs
  const lights = [];
  let last;
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const point = [-2.817 + 2.38 * t, 3.62 - 0.285 * Math.sin(t * PI), 0.166];
    if (last) rod(left, dark, last, point, 0.009);
    if (i % 4 === 0) {
      const [x, y, z] = point;
      cyl(left, dark, x, y - 0.044, z, 0.031, 0.098);
      const material = new T.MeshBasicMaterial({ color: 0xfff4cb });
      const sphere = at(left, new T.Mesh(new T.SphereGeometry(0.061, 12, 8), material), x, y - 0.118, z);
      sphere.scale.y = 1.2;
      lights.push(material);
    }
    last = point;
  }

  // Reading corner
  const shelf = group(back, -2.17, 0, 0.345);
  box(shelf, dark, 0, 1.41, -0.27, 1.71, 2.76, 0.07);
  for (const s of [-1, 1]) box(shelf, wood, s * 0.86, 1.4, 0, 0.1, 2.8, 0.62);
  for (let i = 0; i <= 4; i++) {
    const y = 0.12 + i * 0.67;
    box(shelf, honey, 0, y, 0, 1.83, 0.09, 0.65);
    if (i === 4) break;
    books(shelf, -0.79, y + 0.045, 0.045, i % 2 ? 7 : 6, 0.93);
    if (i % 2) stack(shelf, 0.5, y + 0.045, 0.07, 4);
    else books(shelf, 0.1, y + 0.045, 0.04, 5, 0.92);
  }
  plant(shelf, -0.48, 2.85, 0.1, 0.91, clay, 3);
  stack(shelf, 0.27, 2.85, 0, 2);
  pigeon(shelf, 0.32, 3.08, 0.01, 0.94, 0.84);
  const art = group(back, -0.72, 2.45, 0.05);
  box(art, dark, 0, 0, 0, 0.85, 1.15, 0.076);
  box(art, milk, 0, 0, 0.04, 0.78, 1.08, 0.012);
  surface(art, skies[2], 0, 0, 0.05, 0.688, 0.92, "painting");

  const screens = [monitor(false), monitor(true)];
  // Workstation
  const desk = group(left, -0.45, 0, 0.64);
  box(desk, honey, 0, 1.02, 0, 3.77, 0.135, 1.24, 0.04);
  for (const x of [-1.61, 1.61]) {
    for (const z of [-0.48, 0.48]) box(desk, dark, x, 0.49, z, 0.107, 0.98, 0.107);
    box(desk, dark, x, 0.2, 0, 0.086, 0.094, 1);
  }
  box(desk, wood, -1.42, 0.48, 0, 0.68, 0.93, 1);
  for (let i = 0; i < 3; i++) {
    box(desk, oak, -1.42, 0.19 + 0.293 * i, 0.52, 0.65, 0.267, 0.057);
    box(desk, dark, -1.42, 0.21 + 0.293 * i, 0.57, 0.22, 0.04, 0.045);
  }
  for (const s of [-1, 1]) {
    const screen = group(desk, s * 0.657, 1.095, -0.22, -s * 0.165);
    box(screen, ink, 0, 0.028, 0, 0.57, 0.055, 0.326);
    box(screen, ink, 0, 0.27, -0.082, 0.112, 0.51, 0.082);
    box(screen, ink, 0, 0.63, 0, 1.286, 0.822, 0.09, 0.043);
    surface(screen, screens[s === 1 ? 1 : 0], 0, 0.637, 0.053, 1.238, 0.774, null, true);
    ball(screen, 0x7bffb1, 0.54, 0.238, 0.047, 0.01);
  }
  box(desk, 0x3c444d, 0.12, 1.098, 0.32, 1.8, 0.018, 0.54);
  const keyboard = group(desk, 0, 0, 0);
  const keys = [];
  box(keyboard, 0x918e91, 0, 1.132, 0.32, 1.01, 0.05, 0.36);
  for (let i = 0; i < 13; i++)
    for (let j = 0; j < 4; j++) {
      if (j === 1 && [3, 4, 8, 9].includes(i)) {
        const key = group(keyboard, (i - 6) * 0.076, 1.17, 0.196 + j * 0.078);
        box(key, paper, 0, 0, 0, 0.068, 0.04, 0.07, 0.008);
        keys.push(key);
        continue;
      }
      box(
        keyboard,
        i === 0 || i === 12 ? clay : paper,
        (i - 6) * 0.076,
        1.17,
        0.196 + j * 0.078,
        0.068,
        0.04,
        0.07,
        0.008,
      );
    }
  ball(desk, milk, 0.71, 1.15, 0.32, 0.074, 0.06, 0.113);
  plant(desk, 1.63, 1.09, -0.225, 0.72);
  cyl(desk, green, 1.46, 1.22, 0.31, 0.103, 0.26);
  for (let i = 0; i < 5; i++)
    rod(desk, pick(spines), [1.46, 1.19, 0.31], [1.34 + i * 0.06, 1.48 + random() * 0.1, 0.33], 0.015);
  cyl(desk, ink, -1.61, 1.13, -0.17, 0.19, 0.07);
  rod(desk, ink, [-1.61, 1.14, -0.17], [-1.78, 1.84, -0.27], 0.032);
  rod(desk, ink, [-1.78, 1.84, -0.27], [-1.691, 2.248, -0.167], 0.032);
  ball(desk, ink, -1.78, 1.84, -0.27, 0.067);
  const lamp = group(desk, -1.676, 2.173, -0.167);
  lamp.rotation.z = 0.38;
  cyl(lamp, 0x413b39, 0, 0, 0, 0.073, 0.188, 0.181);
  cyl(lamp, 0x413b39, 0, 0.13, 0, 0.07, 0.085);
  const bulb = at(
    lamp,
    new T.Mesh(new T.SphereGeometry(0.116, 16, 12), new T.MeshBasicMaterial({ color: 0xffef99 })),
    0,
    -0.092,
    0,
  );
  bulb.scale.y = 0.6;
  stack(desk, -1.43, 1.09, 0.288, 2);
  const chair = group(left, -0.293, 0, 1.807, 0.174);
  cyl(chair, ink, 0, 0.34, 0, 0.078, 0.56);
  for (let i = 0; i < 5; i++) {
    const leg = group(chair, 0, 0, 0, i * PI * 0.4);
    rod(leg, ink, [0, 0.21, 0], [0, 0.117, 0.47], 0.041);
    ball(leg, ink, 0, 0.089, 0.47, 0.064, 0.084, 0.084);
  }
  box(chair, 0xa28f7f, 0, 0.669, 0, 0.91, 0.132, 0.85, 0.1);
  box(chair, 0xb6aba2, 0, 1.15, 0.405, 0.87, 0.87, 0.095, 0.103).rotation.x = 0.11;
  for (const s of [-1, 1]) {
    box(chair, paper, 0.47 * s, 0.809, 0.035, 0.047, 0.343, 0.071);
    box(chair, paper, 0.47 * s, 0.97, 0.024, 0.109, 0.086, 0.5);
  }
  box(chair, 0xf3e9df, 0, 1.026, 0.52, 0.105, 0.69, 0.067).rotation.x = 0.11;
  box(chair, 0xf3e9df, 0, 1.31, 0.552, 0.49, 0.106, 0.062);

  // A rail of travel snapshots and a book ledge
  box(left, honey, -0.03, 2.79, 0.22, 2.83, 0.094, 0.48);
  books(left, -1.22, 2.84, 0.218, 7, 0.84);
  plant(left, 1.14, 2.84, 0.27, 0.78, 0xe9cf96, 3);
  const photo = (p, x, y, z, r, w, i) => {
    const g = group(p, x, y, z);
    g.rotation.z = r;
    box(g, paper, 0, 0, 0, w, w * 1.15, 0.018, 0.004);
    surface(g, skies[i], 0, 0.035, 0.012, w * 0.86, w * 0.82, ["postcard", "painting", "photo"][i]);
    box(g, 0xe8ae5a, 0, w * 0.56, 0.015, w * 0.36, 0.081, 0.007, 0).rotation.z = 0.16;
  };
  photo(left, -2.54, 2.75, 0.04, -0.15, 0.39, 1);
  photo(left, -1.97, 2.53, 0.039, 0.13, 0.48, 0);
  photo(left, -2.48, 2.08, 0.044, 0.05, 0.435, 2);
  photo(left, -0.53, 2.46, 0.032, -0.09, 0.32, 1);
  photo(left, -0.07, 2.43, 0.032, 0.08, 0.34, 0);
  plant(left, -0.175, 2.84, 0.194, 0.56, clay, 0, "cactus");
  const clock = group(left, 0.393, 3.14, 0.21);
  cyl(clock, dark, 0, 0, 0, 0.303, 0.1).rotation.x = PI / 2;
  cyl(clock, paper, 0, 0, 0.052, 0.26, 0.013).rotation.x = PI / 2;
  for (let i = 0; i < 12; i++) {
    const a = (i * PI) / 6;
    box(clock, dark, 0.212 * Math.cos(a), 0.212 * Math.sin(a), 0.062, 0.048, 0.014, 0.006, 0).rotation.z = a;
  }
  rod(clock, ink, [0, 0, 0.073], [-0.11, 0.082, 0.073], 0.014);
  rod(clock, ink, [0, 0, 0.077], [0.16, 0.099, 0.077], 0.011);
  ball(clock, clay, 0, 0, 0.087, 0.021);

  // Bedside light and bedding
  const nightstand = group(back, -0.685, 0, 0.49);
  box(nightstand, wood, 0, 0.419, 0, 0.861, 0.815, 0.75);
  box(nightstand, oak, 0, 0.814, 0, 0.93, 0.096, 0.82);
  for (const y of [0.27, 0.59]) {
    box(nightstand, honey, 0, y, 0.38, 0.805, 0.29, 0.065);
    ball(nightstand, dark, 0, y, 0.45, 0.052);
  }
  cyl(nightstand, wood, 0, 0.91, 0, 0.198, 0.1);
  cyl(nightstand, dark, 0, 1.15, 0, 0.04, 0.46);
  at(
    nightstand,
    new T.Mesh(new T.CylinderGeometry(0.21, 0.332, 0.363, 32), new T.MeshBasicMaterial({ color: 0xffefd1 })),
    0,
    1.443,
    0,
  );
  ball(nightstand, wood, 0, 1.645, 0, 0.05);
  const bed = group(back, 1.015, 0, 1.772);
  for (const s of [-1, 1])
    for (const k of [-1, 1]) box(bed, wood, s * 0.886, 0.204, k * 1.506, 0.183, 0.408, 0.182);
  box(bed, honey, 0, 0.361, 0, 2.161, 0.332, 3.373, 0.055);
  box(bed, wood, 0, 0.69, -1.637, 2.19, 1.238, 0.147, 0.072);
  box(bed, milk, 0, 0.61, 0, 2.058, 0.378, 3.191, 0.165);
  for (const s of [-1, 1]) {
    const pillow = pillowMesh(bed, paper, s * 0.474, 0.947, -1.122, 0.942, 0.332, 0.695);
    pillow.rotation.set(0.239, s * 0.098, s * 0.032);
  }
  const madeBed = group(bed, 0, 0, 0);
  const quilt = new T.BoxGeometry(2.158, 0.358, 2.428, 48, 8, 48);
  const fabric = quilt.attributes.position;
  for (let i = 0; i < fabric.count; i++) {
    const x = fabric.getX(i),
      z = fabric.getZ(i),
      y = fabric.getY(i);
    const crease = 0.017 * Math.sin(11 * z + Math.sin(x * 5)) + 0.009 * Math.sin(16 * x + 4 * z);
    const fall = 0.142 * Math.pow(Math.abs(x) / 1.079, 12) + 0.07 * Math.pow(Math.max(0, z) / 1.214, 16);
    fabric.setY(i, y + crease - fall);
  }
  quilt.computeVertexNormals();
  part(madeBed, quilt, 0xfffaf6, 0, 0.812, 0.446);
  const cushion = pillowMesh(bed, 0x8d9281, 0.605, 1.13, -0.879, 0.619, 0.247, 0.525);
  cushion.rotation.set(0.614, -0.16, -0.11);
  pillowMesh(madeBed, 0xf8efe9, 0, 1.018, -0.548, 2.141, 0.159, 0.466);
  // The sleeper pulls the pillow towards the turned-down edge of the quilt.
  const support = group(bed, 0, 0, 0);
  const pillowTop = pillowMesh(support, paper, -0.227, 1.017, -0.985, 1.26, 0.358, 0.813);
  pillowTop.rotation.set(0.21, -0.042, -0.055);
  const blanket = group(madeBed, 0, 1.005, 1.04);
  box(blanket, 0x868878, 0, 0, 0, 2.219, 0.117, 0.751, 0.055);
  for (const s of [-1, 1]) {
    box(blanket, 0x868878, s * 1.066, -0.22, 0, 0.092, 0.51, 0.75, 0.046);
    for (let i = 0; i < 14; i++) cyl(blanket, paper, s * 1.067, -0.5, i * 0.052 - 0.339, 0.012, 0.12);
  }
  for (let i = -7; i <= 7; i++) {
    for (const dx of [-0.018, 0.018]) box(blanket, 0xc6c5b2, 0.14 * i + dx, 0.061, 0, 0.009, 0.006, 0.709, 0);
  }
  for (const z of [-0.291, -0.25, -0.125, 0, 0.125, 0.25, 0.291]) {
    box(blanket, paper, 0, 0.06, z, 2.12, 0.008, 0.012, 0);
    for (const s of [-1, 1]) box(blanket, paper, s * 1.114, -0.219, z, 0.008, 0.462, 0.012, 0);
  }

  // Record player, LPs and speakers
  const stereo = group(left, -cabinet.z, 0, 3.12 + cabinet.x, -PI / 2);
  stereo.scale.x = cabinet.width / 2.48;
  for (const s of [-1, 1]) {
    for (const k of [-1, 1]) cyl(stereo, dark, s * 1.057, 0.105, k * 0.239, 0.076, 0.21);
    box(stereo, wood, s * 1.185, 0.5, 0, 0.1, 0.75, 0.76);
    box(stereo, wood, s * 0.426, 0.5, 0, 0.066, 0.68, 0.72);
  }
  box(stereo, dark, 0, 0.5, -0.342, 2.39, 0.69, 0.057);
  for (const y of [0.18, 0.855]) box(stereo, honey, 0, y, 0, 2.48, 0.111, 0.788);
  for (const s of [-1, 1]) {
    for (let j = 0; j < 12; j++) {
      box(stereo, pick(spines), s * (0.479 + j * 0.055), 0.499, 0.075, 0.052, 0.528, 0.535, 0.005);
    }
    const speaker = group(stereo, s * 0.875, 1.18, 0.013);
    box(speaker, wood, 0, 0, 0, 0.361, 0.535, 0.392);
    box(speaker, ink, 0, 0, 0.2, 0.317, 0.503, 0.012);
    for (const y of [-0.083, 0.137]) {
      cyl(speaker, 0x53505a, 0, y, 0.224, y < 0 ? 0.13 : 0.067, 0.042).rotation.x = PI / 2;
      ball(speaker, ink, 0, y, 0.244, 0.045);
    }
  }
  box(stereo, ink, 0, 0.985, 0, 1.02, 0.155, 0.682);
  cyl(stereo, 0xa9aaa5, -0.093, 1.076, 0, 0.305, 0.049);
  cyl(stereo, ink, -0.093, 1.104, 0, 0.287, 0.016);
  cyl(stereo, clay, -0.093, 1.115, 0, 0.094, 0.011);
  rod(stereo, paper, [0.373, 1.148, -0.246], [0.224, 1.15, 0.191], 0.025);
  box(stereo, 0x636164, 0.221, 1.151, 0.178, 0.094, 0.059, 0.107);
  stack(left, -2.425, 0, 3.427, 3);
  plant(left, -2.425, 0.345, 3.427, 0.61, clay, 0, "cactus");
  stack(stereo, 0, 0.24, 0.026, 3);

  // Acoustic guitar
  const guitar = group(back, 2.699, 0.48, 0.662, -0.438);
  guitar.rotation.x = -0.231;
  guitar.rotation.z = -0.161;
  const outline = new T.Shape();
  outline.moveTo(0, -0.413);
  outline.bezierCurveTo(0.391, -0.413, 0.533, -0.092, 0.302, 0.176);
  outline.bezierCurveTo(0.157, 0.341, 0.4, 0.443, 0.246, 0.614);
  outline.quadraticCurveTo(0.18, 0.707, 0, 0.707);
  outline.quadraticCurveTo(-0.18, 0.707, -0.246, 0.614);
  outline.bezierCurveTo(-0.4, 0.443, -0.157, 0.341, -0.302, 0.176);
  outline.bezierCurveTo(-0.533, -0.092, -0.391, -0.413, 0, -0.413);
  part(guitar, new T.ExtrudeGeometry(outline, { depth: 0.221, bevelEnabled: false }), dark, 0, 0, -0.089);
  part(guitar, new T.ShapeGeometry(outline), 0xb48660, 0, 0, 0.134);
  ring(guitar, wood, 0, 0.291, 0.143, 0.146, 0.018);
  cyl(guitar, 0x41241a, 0, 0.291, 0.135, 0.137, 0.024).rotation.x = PI / 2;
  box(guitar, dark, 0, 1.187, 0.109, 0.169, 1.488, 0.123);
  box(guitar, wood, 0, 1.936, 0.107, 0.227, 0.368, 0.104);
  box(guitar, dark, 0, -0.078, 0.216, 0.315, 0.078, 0.027);
  for (let i = 0; i < 13; i++) box(guitar, oak, 0, 0.68 + i * 0.085, 0.172, 0.171, 0.012, 0.008, 0);
  for (let i = 0; i < 6; i++) {
    rod(guitar, paper, [(i - 2.5) * 0.023, -0.076, 0.233], [(i - 2.5) * 0.021, 1.98, 0.17], 0.004);
    ball(guitar, paper, i % 2 ? 0.14 : -0.14, 1.836 + Math.floor(i / 2) * 0.104, 0.1, 0.04);
  }
  photo(back, 2.976, 2.742, 0.056, 0.118, 0.449, 1);
  // Slippers by the bed
  for (const s of [-1, 1]) {
    const shoe = group(back, 2.574 + s * 0.169, 0.069, 2.513 + s * 0.068, 0.19 + s * 0.128);
    box(shoe, wood, 0, 0, 0, 0.277, 0.091, 0.596, 0.044);
    box(shoe, paper, 0, 0.047, 0, 0.263, 0.055, 0.572, 0.027);
    box(shoe, clay, 0, 0.108, -0.114, 0.281, 0.136, 0.362, 0.066);
    box(shoe, paper, 0, 0.177, -0.065, 0.241, 0.009, 0.044, 0.004);
  }

  // Woven rug, low table and the second resident
  const rug = group(solids, 0.635, 0, 1.368);
  cyl(rug, 0xfaf1e7, 0, 0.033, 0, 1.34, 0.051);
  for (const r of [1.02, 1.151, 1.19, 1.29]) ring(rug, 0xd1bca5, 0, 0.06, 0, r, 0.013).rotation.x = PI / 2;
  for (let i = 0; i < 65; i++) {
    const a = (i * 2 * PI) / 65;
    box(rug, 0xc7af9d, 1.077 * Math.sin(a), 0.063, 1.077 * Math.cos(a), 0.032, 0.006, 0.072, 0).rotation.y =
      a + 0.45;
  }
  const table = group(rug, -0.154, 0.058, 0.2);
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * PI) / 3;
    rod(
      table,
      wood,
      [0.342 * Math.sin(a), 0.5, 0.342 * Math.cos(a)],
      [0.464 * Math.sin(a), 0, 0.464 * Math.cos(a)],
      0.057,
    );
  }
  cyl(table, honey, 0, 0.497, 0, 0.662, 0.12);
  cyl(table, oak, 0, 0.55, 0, 0.657, 0.045);
  const journal = group(table, -0.228, 0.602, -0.055, 0.756);
  for (const s of [-1, 1]) {
    box(journal, green, s * 0.166, 0, 0, 0.34, 0.046, 0.425);
    box(journal, milk, s * 0.158, 0.038, 0, 0.314, 0.062, 0.408).rotation.z = -s * 0.061;
    for (let i = 0; i < 7; i++)
      box(
        journal,
        0xbcb1a1,
        s * 0.161,
        0.071,
        -0.121 + i * 0.037,
        0.18 + random() * 0.06,
        0.004,
        0.009,
        0,
      ).rotation.z = -s * 0.061;
  }
  rod(table, ink, [-0.046, 0.59, 0.288], [0.22, 0.59, 0.353], 0.014);
  cyl(table, milk, 0.304, 0.686, -0.068, 0.122, 0.224, 0.107);
  cyl(table, dark, 0.304, 0.798, -0.068, 0.102, 0.005);
  ring(table, milk, 0.428, 0.703, -0.068, 0.076, 0.02);
  const stool = group(rug, 0.791, 0.211, 0.506);
  ball(stool, green, 0, 0, 0, 0.449, 0.16, 0.449);
  for (let i = 0; i < 22; i++) {
    const a = (i * PI) / 11;
    ball(stool, 0x969580, 0.306 * Math.sin(a), 0.02, 0.306 * Math.cos(a), 0.094, 0.162, 0.169).rotation.y = a;
  }
  pigeon(stool, 0, 0.153, 0, -0.51, 1.07);
  plant(solids, 2.901, 0, 1.404, 1.546, paper, 0, "tree");

  // Fold each leaf around a central vein. A handful of triangles per leaf
  // keeps the hanging vines and the little daisies affordable on phones.

  const foliage = [0xb3b584, 0x999c6c, 0x82835b, 0xb6b784, 0x919869, 0xc2c596, 0x808255];
  function leaf(p, x, y, z, length, yaw, tilt, color) {
    const m = part(p, leafShape, color, x, y, z);
    m.rotation.order = "YXZ";
    m.rotation.set(tilt, yaw, (random() - 0.5) * 0.62);
    m.scale.setScalar(length);
  }
  function shrub(p, x, y, z, size, flowers = false) {
    const g = group(p, x, y, z);
    g.scale.setScalar(size);
    for (let j = 0; j < 64; j++) {
      const a = j * 2.4,
        h = random(),
        r = 0.175 * (1 - h * 0.84);
      leaf(
        g,
        r * Math.sin(a),
        0.21 * h,
        r * Math.cos(a),
        0.12 + random() * 0.127,
        a,
        1.92 - h * 1.44,
        pick(foliage),
      );
    }
    if (!flowers) return;
    for (let j = 0; j < 15; j++) {
      const a = j * 2.4;
      const pt = [Math.sin(a) * random() * 0.26, 0.344 + random() * 0.227, Math.cos(a) * random() * 0.245];
      rod(g, greens[1], [0, 0, 0], pt, 0.005);
      const flower = group(g, ...pt, a);
      flower.rotation.x = -0.58 - random() * 0.7;
      ball(flower, 0xdcb361, 0, 0, 0, 0.027);
      for (let k = 0; k < 8; k++) {
        const petal = group(flower, 0, 0, 0);
        petal.rotation.z = (k * PI) / 4;
        leaf(petal, 0, 0.012, 0, 0.059, 0, 0.12, milk);
      }
    }
  }
  function vine(p, x, y, z, count) {
    let prev = [x, y, z];
    for (let j = 0; j < count; j++) {
      const u = x + 0.046 * Math.sin(j * 0.65),
        v = y - 0.077 * j,
        w = z + 0.022 * Math.cos(j * 0.45);
      if (j) rod(p, greens[0], prev, [u, v, w], 0.007);
      prev = [u, v, w];
      for (const sign of [-1, 1])
        leaf(p, u, v, w, 0.166 + random() * 0.071 - j * 0.0035, 0.98 * sign, 2.32 + random() * 0.4, pick(foliage));
    }
  }
  // Patches of ivy catch the light along the open roof and the low parapet.
  for (let i = 0; i < 19; i++) shrub(left, -1.32 + i * 0.226, 3.74, -0.101, 0.62 + random() * 0.56);
  for (let i = 0; i < 7; i++) shrub(back, -2.93 + i * 0.244, 3.74, -0.102, 0.75 + random() * 0.44);
  for (const [x, n] of [
    [-0.95, 8],
    [-0.76, 4],
    [0.2, 5],
    [0.36, 8],
    [1.36, 15],
    [1.56, 9],
    [2.42, 8],
  ])
    vine(left, x, 3.89, 0.09, n);
  for (const [x, n] of [
    [-2.61, 6],
    [-1.95, 11],
    [-1.75, 14],
    [-1.61, 6],
  ])
    vine(back, x, 3.83, 0.115, n);
  for (let i = 0; i < 9; i++) shrub(left, -2.93, 0.27 + i * 0.161, 0.29, 0.95);
  vine(left, -2.99, 1.531, 0.636, 14);
  const front = group(solids, 0, 0, 2.89);
  const edge = group(solids, 3.303, 0, 0, PI / 2);
  const gate = group(scene, exit.x, 0, exit.z);
  for (const [p, a, b] of [
    [front, -3.315, exit.x - exit.width / 2],
    [front, exit.x + exit.width / 2, 3.315],
    [edge, -2.885, 2.885],
    [gate, -exit.width / 2, exit.width / 2],
  ]) {
    box(p, 0xebe4da, (a + b) / 2, 0.146, 0, b - a, 0.62, 0.147, 0.015);
    box(p, milk, (a + b) / 2, 0.462, 0, b - a, 0.041, 0.16, 0.012);
  }
  box(front, 0xebe4da, exit.x, -0.232, 0, exit.width, 0.444, 0.145, 0.01);
  for (let i = 0; i < 13; i++) shrub(edge, -2.735 + i * 0.176, 0.46, -0.114, 0.55 + random() * 0.34);
  for (let i = 0; i < 10; i++) shrub(front, 1.43 + i * 0.2, 0.465, -0.077, 0.54 + random() * 0.47);
  for (const x of [1.688, 2.741, 2.9, 3.17]) vine(front, x, 0.581, 0.11, 6 + Math.round(random() * 7));
  for (const x of [-2.74, -2.06, -1.83]) vine(edge, x, 0.587, 0.12, 5 + Math.round(random() * 9));
  for (let i = 0; i < 5; i++) shrub(front, -3.02 + i * 0.189, 0.456, -0.039, 0.682);
  vine(front, -2.858, 0.586, 0.119, 11);
  vine(front, -2.577, 0.587, 0.111, 7);
  shrub(front, -1.62, 0.366, -0.04, 1.35, true);
  shrub(front, -1.25, 0.381, -0.04, 1.04, true);
  shrub(front, 0.867, 0.378, -0.174, 0.83);
  photo(front, 0.213, 0.496, 0.119, -0.068, 0.588, 1);
  shrub(shelf, -0.27, 2.968, 0.26, 0.77, true);
  shrub(back, 1.913, 1.569, 0.274, 0.53, true);
  shrub(desk, 1.627, 1.379, -0.19, 0.65);
  shrub(left, 0.916, 2.875, 0.367, 0.64);
  for (let i = 0; i < 7; i++) shrub(left, -1.07 + i * 0.249, 2.207, 0.18, 0.54);
  // Suspended planter
  const hanging = group(back, 0.107, 2.635, 0.538);
  for (const s of [-1, 1]) rod(hanging, dark, [0, 0.819, -0.349], [0.163 * s, 0.041, 0], 0.008);
  cyl(hanging, paper, 0, 0, 0, 0.189, 0.191, 0.116);
  shrub(hanging, 0, 0.099, 0, 0.86);
  vine(hanging, -0.089, 0.129, 0.149, 6);
  vine(hanging, 0.087, 0.15, 0.117, 4);

  // Warm pinpoints at the bedside, on the sill, and among the flowers.
  // Their halos face the camera; the metalwork and glass stay in world space.
  const haloCanvas = document.createElement("canvas");
  haloCanvas.width = haloCanvas.height = 128;
  const brush = haloCanvas.getContext("2d");
  const gradient = brush.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [offset, color] of [
    [0, "#fff5cf"],
    [0.11, "#ffd58ccc"],
    [0.27, "#ffc06f61"],
    [0.62, "#ffa55919"],
    [1, "#ffb56500"],
  ]) {
    gradient.addColorStop(offset, color);
  }
  brush.fillStyle = gradient;
  brush.fillRect(0, 0, 128, 128);
  const haloTexture = new T.CanvasTexture(haloCanvas);
  const haloMaterial = new T.SpriteMaterial({
    map: haloTexture,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const glass = new T.MeshBasicMaterial({ color: 0xffe3ae, transparent: true, opacity: 0.27, depthWrite: false });
  const flame = new T.MeshBasicMaterial({ color: 0xffefb8 });
  function lantern(p, x, y, z, wire = 0) {
    const g = group(p, x, y, z);
    if (wire) rod(g, dark, [0, 0.303, 0], [0, wire, 0], 0.01);
    cyl(g, dark, 0, 0.297, 0, 0.052, 0.064, 0.068);
    cyl(g, wood, 0, 0.255, 0, 0.082, 0.039);
    if (!wire) cyl(g, wood, 0, 0.038, 0, 0.123, 0.072);
    const globe = at(g, new T.Mesh(new T.SphereGeometry(0.105, 16, 12), glass), 0, 0.149, 0);
    globe.scale.y = 1.25;
    at(g, new T.Mesh(new T.SphereGeometry(0.055, 12, 8), flame), 0, 0.133, 0).scale.y = 1.42;
    const halo = at(g, new T.Sprite(haloMaterial), 0, 0.142, 0.083);
    halo.scale.set(1.27, 1.27, 1);
  }
  lantern(back, -1.225, 2.82, 0.507, 0.906);
  lantern(back, -0.317, 1.981, 0.387, 1.455);
  lantern(back, 1.446, 1.405, 0.238);
  lantern(back, 2.412, 0.01, 3.819);
  lantern(desk, -1.489, 1.323, 0.314);
  lantern(front, 0.553, 0.011, -0.483);
  lantern(stereo, 0.568, 0.916, 0.267);
  // Eye reflections, eyelets and fingertips are much smaller than the
  // furniture. Use a lighter tessellation for these repeated details.
  function detail(p, c, x, y, z, w, h = w, d = w) {
    const m = part(
      p,
      shape("detail", () => new T.SphereGeometry(1, 8, 6)),
      c,
      x,
      y,
      z,
    );
    m.scale.set(w, h, d);
    return m;
  }
  function segment(p, c, a, b, r) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b);
    const m = part(
      p,
      shape("detailRod", () => new T.CylinderGeometry(1, 1, 1, 8)),
      c,
      ...start.clone().lerp(end, 0.5).toArray(),
    );
    m.scale.set(r, start.distanceTo(end), r);
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), end.sub(start).normalize());
    return m;
  }
  const { actor, night, covered } = avatarPoses(scene, { group, part, ball: detail, rod: segment });
  const [duvet, throwLayer] = makeCovers(bed, covered, part, group);
  const tints = [
    [1.02, 1.01, 1.02],
    [1, 0.855, 0.835],
    [0.47, 0.49, 0.68],
  ];
  const { batch, character, separate, batches } = meshBatches(shared);
  const page = group(scene, 0, 0, 0);
  const paperSheet = new T.PlaneGeometry(0.313, 0.404, 16, 4);
  paperSheet.rotateX(-PI / 2);
  const vertices = paperSheet.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i) + 0.1565;
    vertices.setXYZ(i, x, 0.024 * Math.sin((x * PI) / 0.313), vertices.getZ(i));
  }
  paperSheet.computeVertexNormals();
  part(page, paperSheet, 0xfffbed, 0, 0, 0);
  for (let i = 0; i < 7; i++)
    box(page, 0xaea49c, 0.152, 0.026, -0.118 + i * 0.037, 0.139 + (i % 3) * 0.018, 0.002, 0.007);
  const instrument = guitar.clone();
  actor.g.add(instrument);
  instrument.position.set(-0.292, 0.412, 0.316);
  instrument.rotation.set(0, 0, -1.236);
  instrument.scale.setScalar(0.655);
  const notes = Array.from({ length: 3 }, (_, i) => {
    const note = group(actor.g, 0, 0, 0);
    const color = [0xc47746, 0x789b8f, 0xb06569][i];
    ball(note, color, -0.038, 0, 0, 0.064, 0.043, 0.024).rotation.z = 0.39;
    rod(note, color, [0.017, 0, 0], [0.017, 0.203, 0], 0.012);
    rod(note, color, [0.017, 0.2, 0], [0.103, 0.154, 0], 0.017);
    return note;
  });
  const props = { keys, page, guitar, notes, instrument, table, stool, chair };
  prepareActor(actor, batch, character, batches);
  for (const obj of [page, instrument, gate, ...notes]) batch(obj);
  for (const obj of [...keys, guitar, keyboard, table, stool, chair, madeBed, support, duvet, throwLayer]) {
    scene.attach(obj);
    batch(obj);
  }
  guitar.userData.restPosition = guitar.position.clone();
  guitar.userData.restQuaternion = guitar.quaternion.clone();
  guitar.userData.restScale = guitar.scale.clone();
  batch(night, night, character);
  batch(solids, scene);
  // Geometry establishes the depth of each layer even from low camera angles.
  [night, duvet, throwLayer].forEach((layer, i) => {
    layer.renderOrder = i + 1;
  });
  return {
    actor,
    setTime(i, state = { action: "study", time: 0 }) {
      madeBed.visible = i !== 2;
      night.visible = support.visible = duvet.visible = throwLayer.visible = i === 2;
      character.uniforms.tint.value.fromArray(tints[i]);
      character.uniforms.keyLight.value.set(i === 0 ? -0.47 : 0.68, 0.65, 0.62).normalize();
      character.uniforms.smile.value = i !== 2 && state.action === "guitar"
        ? 0.45 + 0.19 * Math.sin(state.time * 1.6) : 0;
      const gait = state.step?.stride ?? 0;
      const phase = state.step?.phase ?? 0;
      const motion = i === 2 ? 0 : 1;
      const beat = (state.time + 0.35 * Math.sin(state.time * 0.73)) % 4.76;
      character.uniforms.blink.value =
        motion * T.MathUtils.smoothstep(beat, 3.05, 3.14) * (1 - T.MathUtils.smoothstep(beat, 3.165, 3.31));
      character.uniforms.sway.value.set(
        motion * (0.002 * Math.sin(state.time * 1.45) + 0.005 * gait * Math.sin(phase - 0.42)),
        motion * (0.001 * Math.sin(state.time * 1.9) + 0.003 * gait * Math.sin(2 * phase - 0.65)),
      );
      animateActor(actor, props, i, state);
      gate.scale.y = 1 - 0.999 * (state.gate ?? 0);
      haloMaterial.opacity = [0.32, 0.81, 0.96][i];
      windowPane.material.map = skies[i];
      lights.forEach((m) => m.color.setScalar(i ? 3.2 : 1.25));
    },
    dispose() {
      artMaps.dispose();
      screens.forEach((map) => map.dispose());
      haloTexture.dispose();
      for (const mesh of [...batches, ...separate]) {
        if (!mesh.isSprite) mesh.geometry.dispose();
        if (mesh.material !== shared && mesh.material !== character) mesh.material.dispose();
      }
      character.dispose();
      shared.dispose();
    },
  };
}

export function meshBatches(shared) {
  // The rigid pieces are merged in local space. Preserve the pivots that
  // move independently (notably the head relative to the shoulders).
  const separate = [],
    batches = [];
  const character = portraitMaterial();
  function batch(root, output = root, material = shared) {
    root.updateWorldMatrix(true, true);
    const inverse = output.matrixWorld.clone().invert();
    const list = [],
      extras = [];
    root.traverse((m) => {
      if (!m.isMesh && !m.isSprite) return;
      if (m.material !== shared) {
        extras.push(m);
        return;
      }
      const geo = m.geometry.clone();
      geo.deleteAttribute("uv");
      if (!geo.index) {
        const indices = Array.from({ length: geo.attributes.position.count }, (_, i) => i);
        geo.setIndex(indices);
      }
      geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, m.matrixWorld));
      if (!geo.hasAttribute("color")) {
        const colors = new Float32Array(geo.attributes.position.count * 3);
        const tint = new T.Color(m.userData.tint);
        for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
        geo.setAttribute("color", new T.BufferAttribute(colors, 3));
      }
      if (material === character) {
        const count = geo.attributes.position.count;
        if (!geo.hasAttribute("grain")) geo.setAttribute("grain", geo.attributes.position.clone());
        const kind = m.userData.surface ?? (m.userData.tint === skin ? 1 : 0);
        geo.setAttribute("surface", new T.BufferAttribute(new Float32Array(count).fill(kind), 1));
        if (!geo.hasAttribute("ease")) geo.setAttribute("ease", new T.BufferAttribute(new Float32Array(count), 1));
      }
      list.push(geo);
    });
    extras.forEach((m) => {
      output.attach(m);
      separate.push(m);
    });
    root.children.slice().forEach((child) => {
      if (!extras.includes(child)) root.remove(child);
    });
    const mesh = new T.Mesh(mergeGeometries(list), material);
    mesh.castShadow = mesh.receiveShadow = true;
    output.add(mesh);
    batches.push(mesh);
    return mesh;
  }

  return { batch, character, separate, batches };
}

export function prepareActor(actor, batch, character, batches) {
  const { face, torso, sides } = actor;
  face.removeFromParent();
  batch(torso, torso, character);
  torso.add(face);
  face.traverse((mesh) => {
    if (mesh.name === "cornea") mesh.material.uniforms.keyLight = character.uniforms.keyLight;
  });
  batch(face, face, character);
  // One continuous hood, body and two sleeves, plus two trouser panels.
  for (const { mesh } of [actor.top, ...sides.map((side) => side.pant)]) {
    mesh.material = character;
    mesh.castShadow = true;
    batches.push(mesh);
  }
  for (const { upper, lower, hand, thigh, calf, foot } of sides) {
    for (const pivot of [upper, lower, hand, thigh, calf, foot]) batch(pivot, pivot, character);
  }
}
