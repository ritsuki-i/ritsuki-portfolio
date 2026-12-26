import React, { useEffect, useRef, useState } from "react";
import * as T from "three";
import { avatarPoses, headScale } from "./room/avatar";
import { animateActor } from "./room/activities";
import { meshBatches, prepareActor } from "./room/model";
import "./AvatarCompare.css";

const angles = { front: 0, left: -Math.PI / 2, back: Math.PI, right: Math.PI / 2, top: 0, oblique: Math.PI / 4 };
const labels = { front: "正面", left: "左側面", back: "背面", right: "右側面", top: "真上", oblique: "斜め" };

// Crop centre in each of the four views of the original 1448px sheet.
const cropCentre = {front: 196, left: 188, back: 190, right: 173};
const faceHeight = 264;
function Viewer({ angle, framing, blink, smile, light, wireframe }) {
  const canvas = useRef();
  const drawView = useRef();
  useEffect(() => {
    const renderer = new T.WebGLRenderer({ canvas: canvas.current, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = T.SRGBColorSpace;
    const scene = new T.Scene();
    const shared = new T.MeshLambertMaterial();
    const { batch, character, batches } = meshBatches(shared);
    character.uniforms.tint.value.set(1, 1, 1);
    const group = (p, x, y, z, a = 0) => { const g = new T.Group(); p.add(g); g.position.set(x,y,z); g.rotation.y = a; return g; };
    const part = (p, geometry, color, x, y, z) => {
      const mesh = new T.Mesh(geometry, shared);
      mesh.userData.tint = color;
      p.add(mesh);
      mesh.position.set(x, y, z);
      return mesh;
    };
    const ball = (p,c,x,y,z,w,h=w,d=w) => { const mesh=part(p,new T.SphereGeometry(1,16,12),c,x,y,z); mesh.scale.set(w,h,d); return mesh; };
    const rod = (p,c,a,b,r) => { const v=new T.Vector3(...a), end=new T.Vector3(...b), delta=end.clone().sub(v); const mesh=part(p,new T.CylinderGeometry(r,r,delta.length(),12),c,...v.add(end).multiplyScalar(.5).toArray()); mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize()); return mesh; };
    const { actor, night } = avatarPoses(scene, { group, part, ball, rod });
    night.visible = false;
    prepareActor(actor, batch, character, batches);
    const obj = () => new T.Group();
    const props = { keys: Array.from({length:4},obj), page:obj(), chair:obj(), guitar:obj(), notes:[], instrument:obj(), table:obj(), stool:obj() };
    animateActor(actor, props, 0, {action:"walk", time:0, step:{x:0,z:0,heading:0,stride:0,phase:0}});
    actor.g.position.setScalar(0);
    actor.g.scale.setScalar(1);
    actor.face.rotation.set(0, 0, 0);
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
    const element = canvas.current;
    let render;
    drawView.current = (view, frame, blink, smile, light, wireframe) => {
      character.uniforms.blink.value = blink / 100;
      character.uniforms.smile.value = smile / 100;
      character.uniforms.keyLight.value.set(light / 100, 0.65, 0.62).normalize();
      character.wireframe = wireframe;
      actor.face.traverse(mesh => {
        if (mesh.isMesh && mesh.material !== character) mesh.visible = !wireframe;
      });
      render = () => {
        const {width, height} = element.getBoundingClientRect();
        if (!width || !height) return;
        renderer.setSize(width, height, false);
        actor.g.rotation.y = angles[view];
        const close = frame === "face";
        const span = view === "top" ? (close ? 0.72 : 1.25) : close ? faceHeight * headScale : 2.65;
        const half = span * width / height / 2;
        Object.assign(camera, {left: -half, right: half, top: span / 2, bottom: -span / 2});
        camera.updateProjectionMatrix();
        const x = 0.036 * Math.sin(angles[view]);
        const y = close ? 1.231 : 0.26;
        camera.up.set(0, 1, 0);
        camera.position.set(x, y, 8);
        camera.lookAt(x, y, 0);
        if (view === "top") {
          camera.position.set(0, 8, 0.036);
          camera.up.set(0, 0, -1);
          camera.lookAt(0, 0, 0.036);
        }
        renderer.render(actor.g, camera);
      };
      render();
    };
    const observer = new ResizeObserver(() => render?.());
    observer.observe(element);
    return () => {
      observer.disconnect();
      scene.traverse(o => {
        o.geometry?.dispose();
        if (o.material && o.material !== shared && o.material !== character) o.material.dispose();
      });
      shared.dispose();
      character.dispose();
      renderer.dispose();
    };
  }, []);
  useEffect(() => drawView.current(angle, framing, blink, smile, light, wireframe),
    [angle, framing, blink, smile, light, wireframe]);
  return <canvas ref={canvas} className="compare-canvas" aria-label="現在の3Dアバター" />;
}

export default function AvatarCompare() {
  const portrait = new URLSearchParams(window.location.search).has("portrait");
  const [angle,setAngle]=useState("front"), [framing,setFraming]=useState(portrait ? "face" : "full");
  const [opacity,setOpacity]=useState(portrait ? 0 : 50), [scale,setScale]=useState(100), [x,setX]=useState(0), [y,setY]=useState(0);
  const [blink, setBlink] = useState(0);
  const [smile, setSmile] = useState(0);
  const [light, setLight] = useState(-47);
  const [wireframe, setWireframe] = useState(false);
  const reference = ["front","left","back","right"].includes(angle);
  return <main className="avatar-comparison">
    <a href={process.env.PUBLIC_URL + "/"}>← ポートフォリオへ</a>
    <h1>アバター比較</h1>
    <p>原画と現在の3Dモデルを重ねて、形やバランスを確認できます。</p>
    <div className="compare-buttons" role="group" aria-label="見る方向">{Object.keys(angles).map(a=><button key={a} aria-pressed={angle===a} onClick={()=>setAngle(a)}>{labels[a]}</button>)}</div>
    <div className="compare-buttons" role="group" aria-label="表示範囲">{[["full","全身"],["face","顔"]].map(([v,label])=><button key={v} aria-pressed={framing===v} onClick={()=>setFraming(v)}>{label}</button>)}</div>
    <div className={'compare-stage '+(framing==='face'||angle==='top'?'face':'')}>
      <Viewer angle={angle} framing={framing} blink={blink} smile={smile} light={light} wireframe={wireframe}/>
      {reference && <div className="reference-frame" style={{opacity:wireframe ? 0 : opacity/100,transform:`translate(${x}%, ${y}%) scale(${scale/100})`}}><img style={{
        height: framing === "face" ? (1010 / faceHeight * 100) + "%" : "100%",
        clipPath: angle === "left" || angle === "right" ? "inset(0 9%)" : undefined,
        transform: "translateX(-" + (100 * cropCentre[angle] / ({front:376,left:370,back:380,right:365}[angle])) + "%)"
      }} src={process.env.PUBLIC_URL + '/avatar-reference/'+angle+'.webp'} alt={labels[angle]+'の原画'} /></div>}
    </div>
    {!reference && <p>この角度の原画はありません。3Dモデルのみ表示しています。</p>}
    <fieldset className="compare-controls portrait-controls">
      <legend>表情と照明</legend>
      <label>まばたき <input type="range" min="0" max="100" value={blink} onChange={e=>setBlink(+e.target.value)}/><output>{blink}%</output></label>
      <label>笑顔 <input type="range" min="0" max="100" value={smile} onChange={e=>setSmile(+e.target.value)}/><output>{smile}%</output></label>
      <label>光の向き <input type="range" min="-100" max="100" value={light} onChange={e=>setLight(+e.target.value)}/><output>{light < 0 ? "左" : light > 0 ? "右" : "中央"}{Math.abs(light) || ""}</output></label>
      <div className="compare-buttons">
        <button aria-pressed={wireframe} onClick={()=>setWireframe(!wireframe)}>ワイヤーフレーム</button>
        <button onClick={()=>{setBlink(0);setSmile(0);setLight(-47);setWireframe(false)}}>表情と照明を戻す</button>
      </div>
    </fieldset>
    <div className="compare-controls" hidden={wireframe}>
      <label>原画の不透明度 <input type="range" min="0" max="100" value={opacity} onChange={e=>setOpacity(+e.target.value)} disabled={!reference}/><output>{opacity}%</output></label>
      <label>原画の大きさ <input type="range" min="60" max="150" value={scale} onChange={e=>setScale(+e.target.value)} disabled={!reference}/><output>{scale}%</output></label>
      <label>左右の位置 <input type="range" min="-40" max="40" value={x} onChange={e=>setX(+e.target.value)} disabled={!reference}/><output>{x}</output></label>
      <label>上下の位置 <input type="range" min="-40" max="40" value={y} onChange={e=>setY(+e.target.value)} disabled={!reference}/><output>{y}</output></label>
      <button onClick={()=>{setScale(100);setX(0);setY(0);setOpacity(50)}}>位置をリセット</button>
    </div>
    <p className="compare-note">箱庭と同じシェーダーで、時間帯による色の変化を除いた立ち姿を表示しています。</p>
  </main>;
}
