import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";

// Only move the mask while hovering. The WebGL preview is already registered
// with the current view, including the orbit and zoom chosen by the visitor.
export function useLens({ expanded, status, next, promote }) {
  const section = useRef(null);
  const overlay = useRef(null);
  const ring = useRef(null);
  const activate = useRef(null);
  useEffect(() => {
    if (status === "loading") return;
    const host = section.current,
      peek = overlay.current,
      rim = ring.current;
    let hold = null,
      timer,
      wipe,
      busy = false,
      x = 0,
      y = 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const size = () => rim.offsetWidth / 2;
    function place(clientX, clientY) {
      const rect = peek.getBoundingClientRect();
      x = clientX - rect.left;
      y = clientY - rect.top;
      rim.style.transform = "translate(" + x + "px," + y + "px) translate(-50%,-50%)";
      peek.style.clipPath = "circle(" + size() + "px at " + x + "px " + y + "px)";
      host.classList.add("peeking");
    }
    function hide() {
      host.classList.remove("peeking");
    }
    function cancel() {
      clearTimeout(timer);
      hold = null;
      rim.classList.remove("charging");
    }
    function enter() {
      if (busy) return;
      busy = true;

      cancel();
      const end = Math.hypot(Math.max(x, peek.clientWidth - x), Math.max(y, peek.clientHeight - y));
      const finish = () => {
        // Commit the new background and 3D frame before removing the mask.
        // Otherwise the old, brighter time can appear for a frame.
        flushSync(() => promote(next));
        hide();
      };
      if (reduced.matches) return finish();
      wipe = peek.animate(
        [{ clipPath: peek.style.clipPath }, { clipPath: "circle(" + end + "px at " + x + "px " + y + "px)" }],
        { duration: 875, easing: "cubic-bezier(.65,0,.25,1)", fill: "forwards" },
      );
      host.classList.add("wiping");
      rim.style.opacity = "0";
      wipe.onfinish = finish;
    }
    activate.current = () => {
      const box = peek.getBoundingClientRect();
      place(box.left + box.width * (expanded ? 0.5 : 0.65), box.top + box.height * 0.5);
      enter();
    };
    const control = (e) => e.target.closest("a,button,.room-tools");
    function down(e) {
      if (busy || !e.isPrimary || e.button !== 0 || control(e)) return;
      hold = { id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType };
      place(e.clientX, e.clientY);
      rim.classList.add("charging");
      timer = setTimeout(enter, 1000);
    }
    function move(e) {
      if (busy || !e.isPrimary) return;
      if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 5) cancel();
      if ((e.buttons && !hold) || control(e)) return hide();
      if (e.pointerType === "mouse" || hold) place(e.clientX, e.clientY);
    }
    function up(e) {
      if (!hold || hold.id !== e.pointerId) return;
      cancel();
      if (e.pointerType !== "mouse") hide();
    }
    function leave() {
      if (!busy) {
        cancel();
        hide();
      }
    }
    function menu(e) {
      if (hold || busy) e.preventDefault();
    }
    const listeners = {
      pointerdown: down,
      pointermove: move,
      pointerleave: leave,
      pointercancel: leave,
      contextmenu: menu,
    };
    Object.entries(listeners).forEach(([event, cb]) => host.addEventListener(event, cb));
    window.addEventListener("pointerup", up);
    window.addEventListener("blur", leave);
    window.addEventListener("scroll", leave, { passive: true });
    return () => {
      Object.entries(listeners).forEach(([event, cb]) => host.removeEventListener(event, cb));
      window.removeEventListener("pointerup", up);
      window.removeEventListener("blur", leave);
      window.removeEventListener("scroll", leave);
      cancel();
      wipe?.cancel();
      hide();
      host.classList.remove("wiping");
      rim.style.opacity = "";
    };
  }, [expanded, status, next, promote]);
  return { section, overlay, ring, activate };
}
