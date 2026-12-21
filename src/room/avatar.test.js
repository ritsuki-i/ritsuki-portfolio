import { DoubleSide, Group, Mesh, Raycaster, Vector3 } from "three";
import { avatarPoses } from "./avatar";

function makeActor() {
  const group = (parent, x, y, z, yaw = 0) => {
    const obj = new Group();
    obj.position.set(x, y, z);
    obj.rotation.y = yaw;
    parent.add(obj);
    return obj;
  };
  const part = (parent, geometry) => {
    const obj = new Mesh(geometry);
    obj.material.side = DoubleSide;
    parent.add(obj);
    return obj;
  };
  const { actor } = avatarPoses(new Group(), { group, part, ball: group, rod: () => {} });
  return actor;
}

test("each iris sits between the recessed white and the transparent cornea", () => {
  const { face } = makeActor();
  const layers = ["sclera", "iris", "cornea"].map(name => face.getObjectsByProperty("name", name));
  for (const meshes of layers) expect(meshes).toHaveLength(2);
  for (const side of [0, 1]) {
    const [sclera, iris, cornea] = layers.map(pair => pair[side]);
    expect(cornea.material.transparent).toBe(true);
    expect(cornea.material.depthTest).toBe(true);
    const ray = new Raycaster(new Vector3(side ? 30.8 : -30.8, side ? -16.8 : -20.1, 100), new Vector3(0, 0, -1));
    const hits = ray.intersectObjects([sclera, iris, cornea], false);
    expect([...new Set(hits.map(hit => hit.object.name))]).toEqual(["cornea", "iris", "sclera"]);
  }
});

test("both eyelids meet at full blink and stay anchored at the socket", () => {
  const { face } = makeActor();
  const lids = ["upper lid", "lower lid"].map(name => face.getObjectsByProperty("name", name));
  for (const side of [0, 1]) {
    const pair = lids.map(meshes => meshes[side].geometry.attributes);
    for (const { position, grain } of pair) {
      expect(position.array.every(Number.isFinite)).toBe(true);
      expect(grain.array.every(Number.isFinite)).toBe(true);
      for (let i = position.count - 49; i < position.count; i++) {
        expect(new Vector3().fromBufferAttribute(grain, i).length()).toBeLessThan(1e-5);
      }
    }
    for (let i = 49; i < 98; i++) {
      const [a, b] = pair.map(({ position, grain }) =>
        new Vector3().fromBufferAttribute(position, i).add(new Vector3(0, grain.getX(i), grain.getY(i))));
      expect(a.distanceTo(b)).toBeLessThan(1e-5);
    }
  }
});

test("each garment is continuous through the bend, with the weave anchored to the same vertices", () => {
  const { sleeve, pant } = makeActor().sides[0];
  for (const panel of [sleeve, pant]) {
    const { geometry } = panel.mesh;
    const { grain, position, normal } = geometry.attributes;
    const start = new Vector3(),
      joint = new Vector3(0, -0.42, 0);
    panel.fit(start, joint, new Vector3(0, -0.83, 0));
    const rest = position.array.slice(),
      pattern = grain.array.slice();
    const edges = new Map();
    const addEdge = (a, b) => {
      const edge = Math.min(a, b) * position.count + Math.max(a, b);
      edges.set(edge, (edges.get(edge) || 0) + 1);
    };
    const indices = geometry.index.array;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i],
        b = indices[i + 1],
        c = indices[i + 2];
      addEdge(a, b);
      addEdge(b, c);
      addEdge(c, a);
    }
    // The only open boundaries are at the very ends of the panel.
    const openAt = new Set();
    for (const [edge, count] of edges) {
      if (count === 1) openAt.add(grain.getY(edge % position.count));
    }
    expect(openAt.size).toBe(2);
    panel.fit(start, joint, new Vector3(0, -0.42, 0.41));
    expect(position.array.every(Number.isFinite)).toBe(true);
    expect(normal.array.every(Number.isFinite)).toBe(true);
    expect(position.array.some((v, i) => Math.abs(v - rest[i]) > 0.1)).toBe(true);
    expect(grain.array.every((v, i) => v === pattern[i])).toBe(true);
  }
});

test("sleeves and trousers clear the underlying limbs when straight and bent", () => {
  const { upper, lower, thigh, calf, sleeve, pant } = makeActor().sides[0];
  const ray = new Raycaster(),
    axis = new Vector3(),
    point = new Vector3();
  for (const [a, b, panel] of [
    [upper, lower, sleeve],
    [thigh, calf, pant],
  ]) {
    const root = new Vector3(),
      joint = new Vector3(0, -a.userData.length, 0);
    for (const bend of [0, Math.PI / 2]) {
      const end = joint
        .clone()
        .addScaledVector(new Vector3(0, -Math.cos(bend), Math.sin(bend)), b.userData.length);
      panel.fit(root, joint, end, new Vector3(0, 0, 1));
      let clearance = Infinity;
      for (const [bone, start, finish] of [
        [a, root, joint],
        [b, joint, end],
      ]) {
        const core = bone.getObjectByName("limb").geometry.attributes.position;
        axis.subVectors(finish, start).normalize();
        // Sample each body ring along four opposite radii.
        for (let i = 0; i < core.count; i += 4) {
          point.fromBufferAttribute(core, i);
          if (point.y <= 0 || point.y >= bone.userData.length - 0.001) continue;
          ray.ray.origin.copy(start).addScaledVector(axis, point.y);
          ray.ray.direction.set(point.x, -axis.z * point.z, axis.y * point.z).normalize();
          const [hit] = ray.intersectObject(panel.mesh, false);
          expect(hit).toBeDefined();
          clearance = Math.min(clearance, hit.distance - Math.hypot(point.x, point.z));
        }
      }
      expect(clearance).toBeGreaterThan(0.001);
    }
  }
});

test("the hood, chest and sleeves share a single surface with only neck, hem and cuffs open", () => {
  const { top, torso, sides } = makeActor();
  for (const { s, sleeve } of sides) {
    sleeve.fit(
      new Vector3(0.228 * s, 0.725, 0.015),
      new Vector3(0.32 * s, 0.315, 0.018),
      new Vector3(0.211 * s, 0.253, 0.142),
    );
    expect(sleeve.mesh.parent).toBeNull();
  }
  top.fit(torso);
  const {
    index,
    attributes: { position, normal },
  } = top.mesh.geometry;
  expect(position.array.every(Number.isFinite)).toBe(true);
  expect(normal.array.every(Number.isFinite)).toBe(true);
  const links = Array.from({ length: position.count }, () => new Set());
  const directed = new Set();
  for (let i = 0; i < index.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = index.getX(i + j),
        b = index.getX(i + ((j + 1) % 3));
      links[a].add(b);
      links[b].add(a);
      directed.add(a * position.count + b);
    }
  }
  // Opposite windings on shared edges. A repeated half-edge would
  // produce an inconsistent normal at one of the joins.
  expect(directed.size).toBe(index.count);
  const visit = new Set([0]);
  for (const a of visit) for (const b of links[a]) visit.add(b);
  expect(visit.size).toBe(position.count);
  const boundary = new Map();
  for (const key of directed) {
    const b = key % position.count,
      a = (key - b) / position.count;
    if (!directed.has(b * position.count + a)) boundary.set(a, b);
  }
  const lengths = [];
  while (boundary.size) {
    const start = boundary.keys().next().value;
    let k = start,
      count = 0;
    do {
      const next = boundary.get(k);
      if (!boundary.delete(k)) throw new Error("Disconnected garment edge");
      k = next;
      count++;
    } while (k !== start);
    lengths.push(count);
  }
  expect(lengths.sort((a, b) => a - b)).toEqual([36, 36, 80, 80]);
});
