import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, Hand, Maximize, Minimize, Search, RotateCcw, Plus, Minus } from "lucide-react";
import { useLens } from "./room/useLens";
import "./HeroTime.css";

const times = ["朝", "夕方", "夜"];
function Introduction({ preview = false }) {
  return (
    <div className="intro">
      <div className="identity">AI Engineer</div>
      <h1 id={preview ? undefined : "hero-title"}>
        Curiosity <span>×</span> <span className="impact">Impact</span>
      </h1>
      <p className="intro-message">
        「おもしろい」と心が動くものをつくり、
        <br />
        その体験を「価値に変える」ことを大切にしています。
      </p>
      <a href="#works">
        作品を見る <ArrowDown size={18} />
      </a>
    </div>
  );
}

function Atmosphere() {
  return (
    <div className="motes" aria-hidden="true">
      {Array.from({ length: 48 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 37.71) % 100) + "%",
            top: ((i * 57.42) % 100) + "%",
            animationDelay: -(i % 13) + "s",
            animationDuration: 9 + (i % 8) + "s",
          }}
        />
      ))}
    </div>
  );
}

export default function HeroTime() {
  const [initialTime] = useState(() => {
    const hour = new Date().getHours();
    return hour >= 7 && hour < 17 ? 0 : hour >= 17 && hour < 21 ? 1 : 2;
  });
  const [time, setTime] = useState(initialTime);
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState("loading");
  const [devAction, setDevAction] = useState("auto");
  const canvas = useRef(null);
  const preview = useRef(null);
  const view = useRef(null);
  const drag = useRef(null);
  const next = (time + 1) % 3;
  const promote = useCallback((i) => {
    drag.current = null;
    setDevAction("auto");
    setTime(i);
    view.current?.setTime(i);
  }, []);
  const lens = useLens({ expanded, status, next, promote });

  useEffect(() => {
    let cancelled = false;
    const element = canvas.current;
    const fallback = () => {
      if (cancelled) return;
      setExpanded(false);
      setStatus("static");
      view.current?.dispose();
      view.current = null;
    };
    element.addEventListener("webglcontextlost", fallback);
    import("./room/view")
      .then(({ createRoom }) => {
        if (cancelled) return;
        view.current = createRoom(element, preview.current, () => setStatus("ready"));
        if (!view.current) return fallback();
        view.current.setTime(initialTime);
      })
      .catch(fallback);
    return () => {
      cancelled = true;
      element.removeEventListener("webglcontextlost", fallback);
      view.current?.dispose();
    };
  }, [initialTime]);

  useEffect(() => {
    if (!expanded) return;
    const siblings = document.querySelectorAll(".site-header, .site-footer, main > :not(.studio), .intro");
    siblings.forEach((node) => (node.inert = true));
    const escape = (e) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", escape);
    document.documentElement.classList.add("room-open");
    return () => {
      siblings.forEach((node) => (node.inert = false));
      document.documentElement.classList.remove("room-open");
      window.removeEventListener("keydown", escape);
      view.current?.reset();
    };
  }, [expanded]);

  const onKey = (event) => {
    if (!view.current) return;
    const delta = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.09], ArrowDown: [0, -0.09] }[
      event.key
    ];
    if (!delta) return;
    event.preventDefault();
    view.current.rotate(...delta);
  };

  return (
    <section ref={lens.section} className="studio" data-time={time} aria-labelledby="hero-title">
      <Introduction />
      {["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname) && (
        <div className="dev-controls">
          <label htmlFor="dev-action">主人公の動作</label>
          <select id="dev-action" value={devAction} disabled={status !== "ready"} onChange={(event) => {
            const action = event.target.value;
            if (action === "repair" && time !== 1) promote(1);
            else if (action === "sleep" && time !== 2) promote(2);
            else if (!["sleep", "auto"].includes(action) && time === 2) promote(0);
            setDevAction(action);
            view.current?.selectActivity(action);
          }}>
            <option value="auto">自動</option>
            <option value="study">勉強・タイピング</option>
            <option value="walk">歩く</option>
            <option value="pushup">腕立て</option>
            <option value="guitar">ギター</option>
            <option value="sleep">眠る</option>
            <option value="repair">Impactを直す</option>
          </select>
          <button type="button" disabled={status !== "ready"} onClick={() => view.current?.selectActivity(devAction)}>もう一度</button>
        </div>
      )}
      <div className="room-slot">
        <div className={expanded ? "stage expanded" : "stage"}>
          <div className="model">
            {status === "static" && (
              <img
                className="room-preview"
                alt="白い鳩のいる作業部屋"
                src={process.env.PUBLIC_URL + "/img/hero/room-" + time + ".webp"}
              />
            )}
            <canvas
              ref={canvas}
              tabIndex={status === "ready" ? 0 : -1}
              aria-hidden={status !== "ready"}
              aria-label="白い鳩のいる3Dの部屋。ドラッグまたは矢印キーで回転"
              onKeyDown={onKey}
              onPointerDown={(event) => {
                if (event.button !== 0 || !event.isPrimary) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = {
                  start: performance.now(),
                  pointerId: event.pointerId,
                  x: event.clientX,
                  y: event.clientY,
                  moved: false,
                };
              }}
              onPointerMove={(event) => {
                if (drag.current?.pointerId !== event.pointerId) return;
                const point = drag.current;
                const dx = point.x - event.clientX;
                const dy = event.clientY - point.y;
                if (!point.moved && Math.hypot(dx, dy) < 5) return;
                point.moved = true;
                point.x = event.clientX;
                point.y = event.clientY;
                const speed = 3 / Math.min(event.currentTarget.clientWidth, 950);
                view.current?.rotate(dx * speed, dy * speed);
              }}
              onPointerUp={(event) => {
                if (
                  !expanded ||
                  drag.current?.pointerId !== event.pointerId ||
                  drag.current.moved ||
                  performance.now() - drag.current.start > 450
                )
                  return;
                const rect = event.currentTarget.getBoundingClientRect();
                view.current?.focus(
                  (event.clientX - rect.left) / rect.width - 0.5,
                  0.5 - (event.clientY - rect.top) / rect.height,
                );
              }}
              onLostPointerCapture={() => (drag.current = null)}
            />
          </div>
          {status === "ready" && (
            <span className="rotate-hint">
              <Hand size={16} />
              {expanded ? "タップでズーム・ドラッグで視点移動" : "ドラッグで回転"}
            </span>
          )}
          <div className="room-tools" role="group" aria-label="部屋の表示">
            <button
              type="button"
              className="time-next"
              title={times[next] + "の時間へ移る"}
              aria-label={times[next] + "の時間へ移る"}
              disabled={status === "loading"}
              onClick={() => lens.activate.current?.()}
            >
              <Search />
              <span>{times[next]}へ</span>
            </button>
            {status === "ready" && (
              <>
                <i />
                {expanded && (
                  <>
                    <button type="button" title="縮小" onClick={() => view.current.zoom(1 / 1.2)}>
                      <Minus />
                    </button>
                    <button type="button" title="拡大" onClick={() => view.current.zoom(1.2)}>
                      <Plus />
                    </button>
                  </>
                )}
                <button type="button" title="視点を戻す" onClick={() => view.current.reset()}>
                  <RotateCcw />
                </button>
                <button
                  type="button"
                  title={expanded ? "部屋を閉じる" : "部屋を大きく見る"}
                  aria-expanded={expanded}
                  onClick={() => setExpanded(!expanded)}
                >
                  {expanded ? <Minimize /> : <Maximize />}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      <div
        ref={lens.overlay}
        className={"next-world" + (expanded ? " wide" : "")}
        data-time={next}
        aria-hidden="true"
        inert=""
      >
        <Introduction preview />
        <div className="room-slot">
          <div className="stage">
            <div className="model">
              {status === "static" && (
                <img
                  className="room-preview"
                  src={process.env.PUBLIC_URL + "/img/hero/room-" + next + ".webp"}
                  alt=""
                />
              )}
              <canvas ref={preview} aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>
      <div className="lens-position" aria-hidden="true">
        <div className="time-lens" ref={lens.ring}>
          <svg viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="50" pathLength="1" />
          </svg>
          <span>長押しで{times[next]}へ</span>
        </div>
      </div>
      <Atmosphere />
    </section>
  );
}
