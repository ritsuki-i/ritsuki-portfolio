import { CanvasTexture, SRGBColorSpace, TextureLoader } from "three";

// The original illustrations share a 1402 x 1122 layout. Map the corners of
// each small print directly onto its 3D frame, so the views survive the move
// from the illustration to the model.
const corners = {
  window: [
    [1011, 260],
    [1210, 358],
    [1011, 410],
    [1210, 519],
  ],
  painting: [
    [377, 260],
    [458, 222],
    [377, 346],
    [458, 303],
  ],
  postcard: [
    [218, 347],
    [261, 322],
    [218, 394],
    [261, 373],
  ],
  photo: [
    [317, 312],
    [347, 295],
    [317, 347],
    [347, 332],
  ],
};

export function artwork(onLoad) {
  const loader = new TextureLoader();
  let active = true;
  const maps = ["day", "evening", "night"].map((name) => {
    const map = loader.load(
      process.env.PUBLIC_URL + "/img/hero/" + name + ".webp",
      () => {
        if (active) onLoad();
      },
      undefined,
      () => {
        if (active) onLoad();
      },
    );
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  });
  return {
    maps,
    apply(plane, region) {
      const uv = plane.geometry.attributes.uv;
      corners[region].forEach(([x, y], i) => uv.setXY(i, x / 1402, 1 - y / 1122));
    },
    dispose() {
      active = false;
      maps.forEach((map) => map.dispose());
    },
  };
}

// Native 16:10 textures, independent of the perspective in the illustrations.
export function monitor(wallpaper) {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 600;
  const c = canvas.getContext("2d");
  function rect(color, x, y, w, h) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function type(text, x, y, color) {
    c.fillStyle = color;
    c.fillText(text, x, y);
  }
  if (!wallpaper) {
    rect("#191b24", 0, 0, 960, 600);
    rect("#232630", 0, 0, 181, 600);
    rect("#32333e", 0, 0, 960, 39);
    c.font = "16px monospace";
    type("EXPLORER", 24, 26, "#dddce2");
    type("room.js     ×     index.html     style.css", 209, 26, "#dfc9aa");
    [
      "⌄  portfolio",
      "  ⌄  src",
      "     ⌄  room",
      "        art.js",
      "        model.js",
      "        room.js",
      "     index.html",
      "     style.css",
    ].forEach((file, i) => type(file, 14, 82 + i * 28, "#9fb4bd"));
    c.font = "19px monospace";
    const lines = [
      "import * as THREE from 'three';",
      "",
      "const scene = new THREE.Scene();",
      "const camera = new THREE.OrthographicCamera(",
      "  -width, width, height, -height, 0.1, 30",
      ");",
      "",
      "function createRoom(time) {",
      "  const room = new THREE.Group();",
      "  const light = new THREE.HemisphereLight(",
      "    0xfff9ef, 0xe4c9bd, 1.8",
      "  );",
      "",
      "  scene.add(room, light);",
      "  camera.lookAt(0, 1.8, 0);",
      "  renderer.render(scene, camera);",
      "}",
      "",
      "createRoom('morning');",
    ];
    lines.forEach((line, i) => {
      let x = 257;
      type(String(i + 1).padStart(2), 199, 72 + i * 26, "#737882");
      for (const token of line.split(/(\s+|[.(),;])/)) {
        type(
          token,
          x,
          72 + i * 26,
          /^(const|import|function|new|from)$/.test(token)
            ? "#db9bc1"
            : /^[A-Z]/.test(token)
              ? "#8cded9"
              : /['0-9]/.test(token)
                ? "#ddbb8e"
                : "#d6dbec",
        );
        x += c.measureText(token).width;
      }
    });
    rect("#435878", 0, 576, 960, 24);
  } else {
    const sky = c.createLinearGradient(0, 0, 0, 427);
    ["#5d658e", "#b299ae", "#ffcc98", "#fff0c1"].forEach((color, i) => sky.addColorStop(i / 3, color));
    rect(sky, 0, 0, 960, 600);
    const sun = c.createRadialGradient(584, 297, 27, 584, 297, 201);
    sun.addColorStop(0, "#fff9dd");
    sun.addColorStop(1, "#ffddaa00");
    rect(sun, 0, 0, 960, 600);
    for (let i = 0; i < 6; i++) {
      const color = ["#d09984", "#ad7c78", "#936d74", "#62566a", "#494761", "#292d44"][i];
      for (let x = 0; x < 960; x++) {
        let y =
          327 +
          43 * i -
          Math.abs(540 - x) * 0.19 +
          Math.sin(x * 0.012 + i * 16) * 34 +
          Math.sin(x * 0.039 + i * 12) * 8 +
          Math.sin(x * 0.156) * 3;
        rect(color, x, y, 1, 600 - y);
        if (i > 2 && x % 9 === 0) {
          const h = (8 + Math.abs(Math.sin(x * 22)) * 29) * (i - 2);
          for (let j = 1; j < h; j++) rect(color, x - j * 0.12, y - h + j, j * 0.24, 2);
        }
      }
    }
    for (let i = 0; i < 110; i++) rect("#ffe9bc", 300 + Math.sin(i * 24) * 243, 441 + Math.sin(i * 31) * 32, 3, 2);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
