import * as T from "three";

// The front elevation uses pixels of the character sheet. x increases from
// nose to temple on both sides, z points towards the viewer.
const { lerp, smoothstep, clamp } = T.MathUtils;
const arch = (u) => Math.max(0, Math.sin(Math.PI * u)) ** 0.78;
const upper = (u) => -18.3 + 7.7 * arch(u) - 0.65 * u;
const lower = (u) => -18.3 - 10.15 * arch(u) - 0.65 * u;
const closed = (u) => lerp(upper(u), lower(u), 0.68);
const irisX = 30.8, irisY = -18.1, radiusX = 10.65, radiusY = 12.1;

// Open the front of the head between the bridge, temples and cheekbones.
// Match each quarter of the socket to a chain of the existing face edges.
export function openSockets(jaw, rows, steps) {
  const bottom = rows.findIndex(([y]) => y === -33);
  const middle = rows.findIndex(([y]) => y === -22);
  const top = rows.findIndex(([y]) => y === 0);
  const inner = 2, outer = 22;
  const indices = jaw.index.array, keep = [];
  for (let k = 0; k < indices.length; k += 6) {
    const row = Math.floor(indices[k] / steps);
    const col = indices[k] % steps;
    const offset = Math.min(col, steps - 1 - col);
    if (row >= bottom && row < top && offset >= inner && offset < outer) continue;
    for (let i = k; i < k + 6; i++) keep.push(indices[i]);
  }
  jaw.setIndex(keep);
  const vertex = (row, col, side) => new T.Vector3().fromBufferAttribute(
    jaw.attributes.position, row * steps + (steps + side * col) % steps,
  );
  // 48 intervals per lid. Include every boundary vertex exactly, even
  // where the bottom of the socket has an extra contour near the nose.
  return (side, above, u) => {
    const row = above ? top : bottom;
    const k = Math.round(u * 48);
    if (k < 4 || k > 44) {
      const col = k < 4 ? inner : outer;
      const step = Math.min(k, 48 - k);
      const a = above ? lerp(middle, top, step / 4) : middle - [0, 1, 2, 2.5][step];
      return vertex(Math.floor(a), col, side).lerp(vertex(Math.ceil(a), col, side), a % 1);
    }
    const col = inner + (k - 4) / 2;
    return vertex(row, Math.floor(col), side).lerp(vertex(row, Math.ceil(col), side), col % 1);
  };
}

function grid(cols, rows, sample) {
  const positions = [], colors = [], data = [], triangles = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const [point, color, params] = sample(i / cols, j / rows);
      positions.push(...point);
      colors.push(color.r, color.g, color.b);
      data.push(...params);
      const k = j * (cols + 1) + i;
      if (i && j) triangles.push(k, k - 1, k - cols - 2, k, k - cols - 2, k - cols - 1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("grain", new T.Float32BufferAttribute(data, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return geometry;
}

// The transparent cap is depth tested against the lashes, lids and fringe.
// Its two reflections slide over the pupil as the view moves around the head.
function corneaMaterial() {
  return new T.ShaderMaterial({
    uniforms: { keyLight: { value: new T.Vector3(-0.47, 0.65, 0.62).normalize() } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      attribute vec3 grain;
      varying vec3 lens, eye;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        lens=normalMatrix*vec3(grain.xy*.76,1.);
        eye=isOrthographic?vec3(0.,0.,1.):-p.xyz;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 lens, eye;
      uniform vec3 keyLight;
      void main(){
        vec3 ray=reflect(-normalize(eye),normalize(lens));
        float windowLight=length(ray-normalize(vec3(keyLight.xy*.72,1.)));
        float bounce=length(ray- normalize(vec3(.7,-.43,1.)));
        float edge=clamp(fwidth(windowLight),.005,.09);
        float glint=1.-smoothstep(.105,.156+edge,windowLight);
        float fill=1.-smoothstep(.032,.082+edge,bounce);
        float sheen=.21*exp(-8.*windowLight*windowLight);
        gl_FragColor=vec4(1.,.978,.955,min(.97,.93*glint+.78*fill+sheen));
        #include <colorspace_fragment>
      }`,
  });
}

export function makeEye(face, side, depth, part, socketBoundary) {
  const offset = side * 1.65 - 0.35;
  const point = (x, y, z) => [side * x, y + offset, z];
  const cheek = (x, y) => depth(side * x, y + offset);
  const radius = (x, y) => Math.hypot((x - irisX) / radiusX, (y - irisY) / radiusY);
  // An oblique ellipsoidal cap fills the socket and blends into the canthi.
  function globe(x, y) {
    const dx = x - irisX, dy = y - irisY;
    const cap = 54.1 - 0.46 * dx - 0.026 * dx * dx - 0.033 * dy * dy;
    const floor = cheek(x, y) + 0.72;
    const u = (x - 12) / 41;
    return lerp(floor, Math.max(floor, cap), smoothstep(Math.min(u, 1 - u), 0, 0.29));
  }
  const lens = (x, y) => globe(x, y) + 0.38 + 1.95 * Math.max(0, 1 - radius(x, y) ** 2);
  function add(name, geometry, surface) {
    const mesh = part(face, geometry, 0xffffff, 0, 0, 0);
    mesh.name = name;
    mesh.userData.surface = surface;
  }

  const white = new T.Color(0xfff9f6), corner = new T.Color(0xdaaba2);
  add("sclera", grid(48, 20, (u, v) => {
    const x = 12 + 41 * u, y = lerp(upper(u), lower(u), v);
    const r = radius(x, y);
    const z = globe(x, y) - 2.5 * Math.max(0, 1 - r * r);
    const color = white.clone().lerp(corner, 0.65 * (1 - arch(u)) + 0.4 * v ** 10);
    return [point(x, y, z), color, [v, 0, 0]];
  }), 0.24);

  // Intersect each vertical slice of the iris with the open eyelids.
  function disc(cols, rows, sample) {
    return grid(cols, rows, (u, v) => {
      const dx = 2 * u - 1, x = irisX + radiusX * dx;
      const extent = radiusY * Math.sqrt(Math.max(0, 1 - dx * dx));
      const t = (x - 12) / 41;
      const y = lerp(Math.min(upper(t), irisY + extent), Math.max(lower(t), irisY - extent), v);
      return sample(x, y, (upper(t) - y) / (upper(t) - lower(t)), dx, (y - irisY) / radiusY);
    });
  }
  const iris = new T.Color(0x9c9090), limbus = new T.Color(0x543933);
  const pupil = new T.Color(0x392a29), amber = new T.Color(0xffebd9);
  add("iris", disc(56, 36, (x, y, v, dx, dy) => {
    const r = Math.hypot(dx, dy);
    const aperture = 1 - smoothstep(Math.hypot(dx, dy * 0.77), 0.13, 0.22);
    const z = globe(x, y) + 0.2 - 1.26 * (1 - r * r) - 0.52 * aperture;
    const color = iris.clone().lerp(amber, 0.56 * v * v + 0.16 * Math.exp(-(((r - 0.64) / 0.1) ** 2)) * v);
    color.multiplyScalar(0.99 + 0.036 * Math.cos(39 * Math.atan2(dy, dx) + 3 * r));
    color.lerp(limbus, 0.96 * smoothstep(r, 0.77, 0.99)).lerp(pupil, aperture);
    return [point(x, y, z), color, [v, 0, 0]];
  }), 0.26);
  const cap = disc(32, 20, (x, y, v, dx, dy) => [
    point(x, y, lens(x, y)), white, [side * dx, dy, 0],
  ]);
  const cornea = new T.Mesh(cap, corneaMaterial());
  cornea.name = "cornea";
  face.add(cornea);

  // Cache a quadratic path for each lid vertex. Both lids meet on the
  // same curve and sweep forward over the cornea halfway through a blink.
  function moving(name, cols, rows, sample, surface = 0.12) {
    add(name, grid(cols, rows, (u, v) => {
      const [start, color] = sample(u, v, 0);
      const [mid] = sample(u, v, 0.5);
      const [end] = sample(u, v, 1);
      return [start, color, [end[1] - start[1], end[2] - start[2], mid[2] - (start[2] + end[2]) / 2]];
    }), surface);
  }
  const skin = new T.Color(0xffeae1), fold = new T.Color(0xd99889), rose = new T.Color(0xff9687);
  for (const top of [true, false]) {
    const edge = top ? upper : lower;
    const boundary = Array.from({length: 49}, (_, i) => socketBoundary(side, top, i / 48));
    moving(top ? "upper lid" : "lower lid", 48, 16, (u, v, blink) => {
      const outer = boundary[Math.round(48 * u)];
      const q = Math.max(0, (v * 16 - 1) / 15);
      const x = lerp(12 + 41 * u, side * outer.x, q);
      const edgeY = lerp(edge(u), closed(u), blink);
      const y = lerp(edgeY, outer.y - offset, q);
      const limit = edge(clamp((x - 12) / 41, 0, 1));
      const distance = (y - limit) * (top ? 1 : -1);
      const falloff = Math.max(smoothstep(distance, 0, top ? 6 : 4.5) * smoothstep(arch(u), 0, 0.22), smoothstep(q, 0.82, 1));
      const support = lerp(cheek(x, y), outer.z, smoothstep(q, 0.7, 1));
      let z = lerp(lens(x, y) + 0.63 + blink * 0.8 * Math.sin(q * Math.PI), support, falloff);
      if (v === 0) z = globe(x, y) - 2.2;
      const blush = Math.exp(-(((x - 36) / 19) ** 2 + ((y + offset + 35) / 13) ** 2));
      const tint = skin.clone().lerp(rose, 0.37 * blush * smoothstep(z, 8, 39));
      const crease = top ? 0.44 * Math.exp(-(((q - 0.28) / 0.041) ** 2)) * arch(u) : 0;
      tint.lerp(fold, (top ? 0.58 : 0.7) * (1 - q) ** 6 + crease);
      return [point(x, y, z), tint];
    }, 0.16);
  }
  const ink = new T.Color(0x432622);
  moving("lash", 48, 8, (u, v, blink) => {
    const x = 12 + 41 * u;
    const width = 0.08 + arch(u) * (1.69 - 0.32 * blink) + 0.69 * u;
    const y = lerp(upper(u), closed(u), blink) - Math.cos(Math.PI * v) * width;
    const taper = Math.sin(Math.PI * v);
    const z = lens(x, y) + 0.83 + width * (0.35 + 0.5 * taper + 0.32 * blink);
    return [point(x, y, z), ink];
  });
  for (let i = 0; i < 3; i++) {
    moving("outer lash", 10, 1, (t, v, blink) => {
      const x = 47 + (9 - i) * t, u = clamp((x - 12) / 41, 0, 1);
      const y = lerp(upper(u), closed(u), blink) + (4.8 - 1.05 * i) * t + (v - 0.5) * 1.22 * (1 - t);
      return [point(x, y, lens(x, y) + 1.5 + 1.8 * t), ink];
    });
  }
}
