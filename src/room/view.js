import * as T from "three";
import { activityClock } from "./activities";
import { foreground, interludes } from "./interludes";
import { furnish } from "./model";

// 箱庭の初期表示と「視点を戻す」の俯角（度）。大きくすると、より上から見下ろします。
const INITIAL_PITCH_DEG = 14;

// Orthographic depth is linear. Estimate the normal from the nearer of
// each pair of neighbours so silhouettes don't borrow the background slope.
function lighting(target, indirect) {
  const uniforms = {
    sceneColor: { value: target.texture },
    depthMap: { value: target.depthTexture },
    indirectLight: { value: indirect.texture },
    span: { value: new T.Vector2() },
    pixel: { value: 1 },
    moving: { value: false },
  };
  const pass = (fragment) =>
    new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      depthTest: false,
      vertexShader: `
      varying vec2 st;
      void main() { st=uv; gl_Position=vec4(position.xy,0.,1.); }
    `,
      fragmentShader: `
      varying vec2 st;
      uniform sampler2D sceneColor,depthMap,indirectLight;
      uniform vec2 span;
      uniform float pixel;
      uniform bool moving;
      float depth(vec2 p){return -texture2D(depthMap,p).r*30.;}
      float noise(){return fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));}
      const mat2 turn=mat2(-.73737,.67549,-.67549,-.73737);
      ${fragment}
    `,
    });
  const sample = pass(`
    float slope(vec2 offset,float z){
      float a=z-depth(st-offset), b=depth(st+offset)-z;
      return abs(a)<abs(b)?a:b;
    }
    void main(){
      float z=depth(st);
      if(z< -29.99){gl_FragColor=vec4(0.);return;}
      vec2 texel=pixel/span;
      vec3 n=normalize(vec3(-slope(vec2(texel.x,0.),z),-slope(vec2(0.,texel.y),z),pixel));
      float ao=0., jitter=noise();
      vec3 haze=vec3(0.);
      vec2 dir=vec2(cos(jitter*6.283),sin(jitter*6.283));
      int count=moving?20:64;
      for(int i=0;i<64;i++){
        if(i>=count)break;
        float f=(float(i)+jitter)/float(count);
        vec2 stepXY=dir*(max(.006,pixel*1.6)+f*f*.69);
        vec3 v=vec3(stepXY,depth(st+stepXY/span)-z);
        float d=length(v);
        ao+=max(0.,dot(n,v)/d-.065)*(1.-smoothstep(.03,.91,d));
        if(i%2==0){
          vec3 halo=texture2D(sceneColor,st+dir*(.01+.48*f*f)/span).rgb;
          haze+=max(halo-.69,0.);
        }
        dir=turn*dir;
      }
      gl_FragColor=vec4(haze*2.,ao)/float(count);
    }
  `);
  // Filter only occlusion and glow. Keep eyelashes, hair and printed
  // surfaces at full resolution, and reject taps beyond the depth edge.
  const finish = pass(`
    void main(){
      vec4 col=texture2D(sceneColor,st);
      if(col.a<.001)discard;
      vec2 texel=pixel/span;
      float z=depth(st);
      vec4 lightField=texture2D(indirectLight,st);
      float sum=1.;
      if(!moving){
        for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
          if(i==0 && j==0)continue;
          vec2 p=st+vec2(float(i),float(j))*texel;
          float delta=(depth(p)-z)/max(pixel*2.2,.004);
          float weight=(i*j==0?.78:.52)/(1.+delta*delta);
          lightField+=texture2D(indirectLight,p)*weight;
          sum+=weight;
        }
      }
      lightField/=sum;
      vec3 light=col.rgb/col.a + lightField.rgb*.61;
      light*=exp(-lightField.a*vec3(2.95,3.37,3.52));
      light=light/(1.+max(light-.72,0.)*.75);
      light=mix(vec3(dot(light,vec3(.23,.65,.12))),light,.74);
      light+=vec3(.032,.026,.031);
      gl_FragColor=vec4(light,col.a);
      #include <colorspace_fragment>
      gl_FragColor.rgb=(gl_FragColor.rgb+.009*(noise()-.5))*col.a;
    }
  `);
  return { sample, finish, uniforms };
}

const modes = [
  // sky, bounce, sky strength, key colour, key strength, fill, desk, lamp, window
  [0xfff9ef, 0xe4c9bd, 1.865, 0xffeed6, 3.73, 1.55, 0.69, 0.92, 3.91],
  [0xffdccf, 0xe7afac, 1.636, 0xffbb78, 3.08, 1.01, 1.72, 3.68, 5.61],
  [0xb5bfed, 0x9b899d, 1.29, 0x96acfa, 1.47, 0.26, 2.62, 4.42, 1.42],
];

export function createRoom(canvas, preview, onReady) {
  const context = canvas.getContext("webgl2", { alpha: true, antialias: false });
  if (!context) return null;
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-5, 5, 5, -5, 0.1, 30.1);
  let pendingArt = 3;
  const room = furnish(scene, () => {
    pendingArt--;
    schedule();
  });
  function light(item, x, y, z) {
    scene.add(item);
    item.position.set(x, y, z);
    return item;
  }
  const sky = light(new T.HemisphereLight(), 0, 1, 0);
  const sun = light(new T.DirectionalLight(), 5, 7, -5);
  const fill = light(new T.DirectionalLight(0xfff5e0), -1, 3, 6);
  const desk = light(new T.PointLight(0xffba5a, 1, 2.3), -2.36, 1.78, 1.81);
  const lamp = light(new T.PointLight(0xff9934, 1, 3.12), -0.685, 1.41, -2.12);
  const windowLight = light(new T.PointLight(0xffdfa4, 1, 4.5), 1.14, 2.36, -2.24);
  const bulbs = light(new T.PointLight(0xff992c, 1, 1.9), -2.62, 3.21, 1.922);
  const candle = light(new T.PointLight(0xffb567, 1, 1.965), 2.398, 0.415, 0.953);
  const flowers = light(new T.PointLight(0xffbb72, 1, 2.25), 0.553, 0.461, 2.46);
  sun.castShadow = true;
  const shadowSize = Math.min(renderer.capabilities.maxTextureSize, window.innerWidth < 760 ? 2048 : 3072);
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.2, far: 20 });
  sun.shadow.radius = 3.1;
  sun.shadow.normalBias = 0.009;
  sun.shadow.bias = -0.00017;
  const target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
    samples: 4,
    type: renderer.extensions.has("EXT_color_buffer_float") ? T.HalfFloatType : T.UnsignedByteType,
  });
  const indirect = new T.WebGLRenderTarget(1, 1, { type: target.texture.type, depthBuffer: false });
  const post = lighting(target, indirect);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), post.sample);
  quad.frustumCulled = false;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  // Orbit, elevation, magnification and screen-space focus.
  const minPitch = 0.18;
  const maxPitch = 1.04;
  const initialPitch = T.MathUtils.clamp(T.MathUtils.degToRad(INITIAL_PITCH_DEG), minPitch, maxPitch);
  const home = [0.77, initialPitch, 1, 0, 0];
  let started = false,
    mode = 0;
  const copy = preview.getContext("2d");
  const visitor = foreground(canvas, room.actor, renderer);
  const measureRoute = () => visitor.measure(camera);
  let story = interludes(mode);
  let manual = false;
  function draw(i, state) {
    const [top, bottom, power, key, direct, ambient, a, b, c] = modes[i];
    sky.color.set(top);
    sky.groundColor.set(bottom);
    sky.intensity = power;
    sun.color.set(key);
    sun.intensity = direct;
    fill.intensity = ambient;
    desk.intensity = a;
    lamp.intensity = b;
    bulbs.intensity = i * 0.61;
    candle.intensity = [0.32, 0.91, 1.31][i];
    flowers.intensity = [0.26, 0.83, 1.12][i];
    windowLight.intensity = c;
    windowLight.color.set([0xffe8b7, 0xff8d33, 0x6d8dff][i]);
    room.setTime(i, state);
    camera.updateMatrixWorld();
    if (i === mode) visitor.before(state, current[1]);

    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    quad.material = post.sample;
    renderer.setRenderTarget(indirect);
    renderer.render(quad, camera);
    quad.material = post.finish;
    renderer.setRenderTarget(null);
    renderer.render(quad, camera);
  }
  let goal = [...home],
    current = [...home],
    frame = 0,
    width,
    height,
    previous = 0;
  let clock = activityClock(),
    lastTick = 0,
    lastAction = "study",
    visible = true,
    previewDirty = true;
  let fade;
  function endFade() {
    fade?.remove();
    fade = null;
  }
  function dissolve() {
    // Reuse the previous, already shaded frame for a short transition
    // between activities. Never take over input from the lens or camera.
    endFade();
    renderer.render(quad, camera);
    const still = document.createElement("canvas");
    still.width = canvas.width;
    still.height = canvas.height;
    still.style.pointerEvents = "none";
    still.setAttribute("aria-hidden", "true");
    still.style.visibility = "visible";
    still.getContext("2d").drawImage(canvas, 0, 0);
    canvas.after(still);
    fade = still;
    still.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 500,
      easing: "ease-in-out",
      fill: "forwards",
    }).onfinish = () => still.remove();
  }
  function render(now) {
    frame = 0;
    if (!width || !height || pendingArt) return;
    if (started && (!visible || document.hidden)) return;
    const animate = mode !== 2 && visible && !document.hidden && !reduce.matches;
    const adjusting = current.some((v, i) => v !== goal[i]);
    if (adjusting) {
      previewDirty = true;
      endFade();
    }
    // Cap the idle loop. Camera input is still handled at display rate.
    const elapsed = lastTick ? Math.max(0, now - lastTick) : 0;
    if (animate && !previewDirty && elapsed < 40 && lastTick) {
      schedule();
      return;
    }
    lastTick = animate ? now : 0;
    const dt = elapsed / 1000;
    const event = story(
      Math.min(0.1, dt),
      animate && (!manual || manual === "repair") && clock.studying && !adjusting && goal[2] === 1 && !canvas.closest(".expanded"),
      measureRoute,
    );
    const state = animate ? event || clock.advance(dt) : undefined;
    if (event) {
      event.yaw = current[0];
      event.studyTime = clock.elapsed;
    }
    const leavingStudy = event && lastAction === "study";
    const seated = state?.action === "study" && lastAction === "repair";
    if (animate && state.action !== lastAction && !previewDirty && !leavingStudy && !seated) dissolve();
    if (animate) lastAction = state.action;
    canvas.dataset.activity = mode === 2 ? "sleep" : state?.action || "study";
    const rate = reduce.matches || now - previous > 75 ? 1 : 1 - Math.exp(-(now - previous) / 56);
    previous = now;
    current = current.map((v, i) => (Math.abs(goal[i] - v) < 0.001 ? goal[i] : v + (goal[i] - v) * rate));
    const [yaw, pitch, zoom, x, y] = current;
    const scale = Math.max(9.85 / width, (5.26 * Math.cos(pitch) + 8.9 * Math.sin(pitch) + 0.21) / height) / zoom;
    const w = width * scale,
      h = height * scale;
    Object.assign(camera, { left: x - w / 2, right: x + w / 2, top: y + h / 2, bottom: y - h / 2 });
    camera.updateProjectionMatrix();
    const centerHeight = 1.79;
    camera.position.setFromSphericalCoords(14, Math.PI / 2 - pitch, yaw);
    camera.position.y += centerHeight;
    camera.lookAt(0, centerHeight, 0);
    post.uniforms.span.value.set(w, h);
    post.uniforms.pixel.value = w / target.width;
    const moving = current.some((v, i) => v !== goal[i]);
    post.uniforms.moving.value = moving;
    // A single context draws both times from exactly the same camera. Keep the
    // next time as a bitmap until the orbit settles or the viewport changes.
    if (!moving && previewDirty) {
      renderer.shadowMap.needsUpdate = true;
      draw((mode + 1) % 3);
      copy.clearRect(0, 0, preview.width, preview.height);
      copy.drawImage(canvas, 0, 0);
      previewDirty = false;
    }
    renderer.shadowMap.needsUpdate = true;
    draw(mode, state);
    if (!started) {
      started = true;
      onReady();
    }
    preview.dataset.ready = String(!moving);
    if (moving || animate) schedule();
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  function resize() {
    const nextWidth = canvas.clientWidth;
    const nextHeight = canvas.clientHeight;
    if (!nextWidth || !nextHeight) return;
    if (width === nextWidth && height === nextHeight) return;
    if (lastAction === "repair") story = interludes(mode);
    endFade();
    visitor.clear();
    previewDirty = true;
    width = nextWidth;
    height = nextHeight;
    const quality = Math.min(2, Math.max(1.5, window.devicePixelRatio), 1512 / Math.max(width, height));
    const w = Math.round(width * quality),
      h = Math.round(height * quality);
    renderer.setSize(w, h, false);
    preview.width = w;
    preview.height = h;
    target.setSize(w, h);
    indirect.setSize(w, h);
    schedule();
  }
  function resume() {
    lastTick = 0;
    if (!document.hidden && visible) schedule();
  }
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    resume();
  });
  intersection.observe(canvas);
  document.addEventListener("visibilitychange", resume);
  reduce.addEventListener("change", resume);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const clamp = T.MathUtils.clamp;
  return {
    selectActivity(action) {
      manual = action === "auto" ? false : action;
      clock = activityClock();
      if (manual && manual !== "repair") clock.select(manual);
      story = interludes(mode, manual === "repair");
      visitor.clear();
      lastTick = 0;
      endFade();
      schedule();
    },
    setTime(i) {
      // Keep the same image that was revealed by the lens over the first
      // live frame while the character settles into the new time of day.
      if (started && !reduce.matches && preview.dataset.ready === "true") {
        endFade();
        const still = document.createElement("canvas");
        still.width = preview.width;
        still.height = preview.height;
        still.style.pointerEvents = "none";
        still.style.visibility = "visible";
        still.setAttribute("aria-hidden", "true");
        still.getContext("2d").drawImage(preview, 0, 0);
        canvas.after(still);
        fade = still;
        still.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 700,
          easing: "ease-in-out",
          fill: "forwards",
        }).onfinish = () => {
          still.remove();
          if (fade === still) fade = null;
        };
      }
      mode = i;
      manual = false;
      visitor.clear();
      story = interludes(i);
      clock = activityClock();
      lastTick = 0;
      lastAction = "study";
      previewDirty = true;
      renderer.shadowMap.needsUpdate = true;
      if (started) {
        cancelAnimationFrame(frame);
        render(performance.now());
      } else schedule();
    },
    rotate(dx, dy) {
      if (goal[2] > 1) {
        goal[3] = clamp(goal[3] + dx * 2, -2.65, 2.65);
        goal[4] = clamp(goal[4] + dy * 2, -2.35, 2.35);
        schedule();
        return;
      }
      goal[0] = clamp(goal[0] + dx, 0.075, 1.49);
      goal[1] = clamp(goal[1] + dy, minPitch, maxPitch);
      schedule();
    },
    focus(x, y) {
      const [yaw, pitch, zoom] = current;
      const span = post.uniforms.span.value;
      goal =
        zoom > 1.05
          ? [yaw, pitch, 1, 0, 0]
          : [yaw, pitch, 2.1, clamp(x * span.x, -2.36, 2.36), clamp(y * span.y, -2, 2)];
      schedule();
    },
    zoom(factor) {
      goal[2] = clamp(goal[2] * factor, 1, 2.1);
      if (goal[2] === 1) goal[3] = goal[4] = 0;
      schedule();
    },
    reset() {
      goal = [...home];
      schedule();
    },
    dispose() {
      visitor.clear();
      observer.disconnect();
      intersection.disconnect();
      endFade();
      document.removeEventListener("visibilitychange", resume);
      reduce.removeEventListener("change", resume);
      cancelAnimationFrame(frame);
      room.dispose();
      sun.shadow.dispose();
      quad.geometry.dispose();
      post.sample.dispose();
      post.finish.dispose();
      indirect.dispose();
      target.dispose();
      renderer.dispose();
    },
  };
}
