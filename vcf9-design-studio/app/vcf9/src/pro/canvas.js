// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The diagram canvas: zoom and pan over an SVG, an overview map, and semantic zoom (the diagram is drawn again with more detail as you
// zoom in, only for the part on screen). Mouse: drag to pan, the wheel zooms around the pointer; trackpad: swipe to pan, pinch to zoom;
// a click never zooms;
// Keys: + and − zoom, 0 fits, 1 is 100%, arrows pan.
                                               

                             
                                                                           
                                        
                                                                                                                                 
                                                                                           
                                                                    
                 
                                                                                  
                          
                                                                        
                             
 
const MIN = 0.1, MAX = 8;
/** Whether a wheel event zooms: a mouse wheel does (it turns in clicks: whole lines, or steps of 120 in wheelDelta, or a big jump with
 *  no sideways part), and so does a trackpad pinch (the browser sends it with Ctrl held) or Ctrl/⌘ + wheel; a trackpad's two-finger
 *  swipe (small, smooth steps) moves the diagram. */
export function wheelZooms(e                                                                                                                 )          {
  if (e.ctrlKey || e.metaKey || e.deltaMode !== 0) return true;
  if (e.deltaX !== 0) return false;
  if (e.wheelDeltaY) return e.wheelDeltaY % 120 === 0;
  return Math.abs(e.deltaY) >= 40;
}
const clamp = (z        ) => Math.min(MAX, Math.max(MIN, z));

export class Canvas {
           el                ;
          stage                ;         miniEl                ;         miniBox             ;
          z = 1;         x = 0;         y = 0;         w = 0;         h = 0;
          drawnAt                                     = null;
          frame = 0;         settle = 0;         miniT = 0;         fitted = false;
          o            ;
  constructor(o            ) {
    this.o = o;
    this.el = document.createElement("div"); this.el.className = "canvas"; this.el.tabIndex = 0;
    this.el.setAttribute("aria-label", "Diagram: drag to move, the mouse wheel zooms");
    this.stage = document.createElement("div"); this.stage.className = "stage";
    this.miniEl = document.createElement("div"); this.miniEl.className = "mini"; this.miniEl.title = "Overview: click to go there";
    this.miniBox = document.createElement("i");
    this.el.append(this.stage, this.miniEl);
    this.bind();
  }
  get zoom() { return this.z; }
  /** the part of the diagram on screen, in diagram units */
  view()      { const W = this.el.clientWidth, H = this.el.clientHeight; return { x: -this.x / this.z, y: -this.y / this.z, w: W / this.z, h: H / this.z }; }
  /** Draw again (the design changed): keep the zoom and place, unless this is the first drawing, which fits. */
  refresh() {
    const v = this.view(); this.put(this.o.draw(this.z, v)); this.drawnAt = { zoom: this.z, view: v };
    // the overview map is a second drawing: it waits for a quiet moment, so the change itself answers first
    clearTimeout(this.miniT); this.miniT = setTimeout(() => { this.miniEl.innerHTML = this.o.mini(); this.miniEl.append(this.miniBox); this.moveMini(); }, 250)                     ;
    if (!this.fitted && this.el.clientWidth) { this.fitted = true; this.fit(); } else this.apply();
  }
          put(svg        ) {
    this.stage.innerHTML = svg;
    const m = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/); this.w = m ? +m[1] : 1000; this.h = m ? +m[2] : 800;
  }
  fit() {
    const W = this.el.clientWidth, H = this.el.clientHeight; if (!W || !this.w) return;
    this.z = clamp(Math.min((W - 40) / this.w, (H - 40) / this.h, 1.5));
    this.x = (W - this.w * this.z) / 2; this.y = Math.max(20, (H - this.h * this.z) / 2); this.apply(true);
  }
  /** zoom to z around a point on screen (the centre by default) */
  zoomTo(z        , px = this.el.clientWidth / 2, py = this.el.clientHeight / 2) {
    z = clamp(z); const k = z / this.z; this.x = px - (px - this.x) * k; this.y = py - (py - this.y) * k; this.z = z; this.apply(true);
  }
  zoomBy(f        , px         , py         ) { this.zoomTo(this.z * f, px, py); }
  panBy(dx        , dy        ) { this.x += dx; this.y += dy; this.apply(); }
  /** bring a point of the diagram to the middle of the screen */
  centre(dx        , dy        ) { this.x = this.el.clientWidth / 2 - dx * this.z; this.y = this.el.clientHeight / 2 - dy * this.z; this.apply(); }
  /** the whole diagram at full detail, for a download */
          apply(zoomed = false) {
    // keep some of the diagram on screen
    const W = this.el.clientWidth, H = this.el.clientHeight, sw = this.w * this.z, sh = this.h * this.z;
    this.x = Math.min(W - 60, Math.max(60 - sw, this.x)); this.y = Math.min(H - 60, Math.max(60 - sh, this.y));
    if (!this.frame) this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.stage.style.transform = `translate(${this.x}px, ${this.y}px) scale(${this.z})`;
      this.moveMini();
    });
    if (zoomed) this.o.onZoom(this.z);
    // once it's still, draw the detail the new zoom and place call for
    clearTimeout(this.settle); this.settle = setTimeout(() => this.detail(), 140)                     ;
  }
          detail() {
    const next = { zoom: this.z, view: this.view() };
    if (this.drawnAt && !this.o.redrawFor(this.drawnAt, next)) return;
    this.put(this.o.draw(next.zoom, next.view)); this.drawnAt = next;
  }
          moveMini() {
    const W = this.el.clientWidth, H = this.el.clientHeight; if (!this.w) return;
    const mw = 170, k = mw / this.w, mh = Math.min(130, this.h * k);
    this.miniEl.style.width = `${mw}px`; this.miniEl.style.height = `${mh}px`;
    const v = this.view();
    Object.assign(this.miniBox.style, { left: `${Math.max(0, v.x * k)}px`, top: `${Math.max(0, v.y * k)}px`, width: `${Math.min(mw, v.w * k)}px`, height: `${Math.min(mh, v.h * k)}px` });
    this.miniEl.hidden = v.x <= 0 && v.y <= 0 && v.w >= this.w && v.h >= this.h || W < 500 || H < 300;
  }
          bind() {
    const el = this.el;
    el.addEventListener("wheel", (e) => {
      e.preventDefault();
      const q = el.getBoundingClientRect(), px = e.clientX - q.left, py = e.clientY - q.top;
      if (wheelZooms(e)) this.zoomBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0022)), px, py);
      else this.panBy(-e.deltaX, -e.deltaY);
    }, { passive: false });
    let drag                                                              = null;
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || (e.target               ).closest(".mini")) return;
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false }; el.focus({ preventScroll: true });
    });
    el.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      if (!drag.moved) { drag.moved = true; el.setPointerCapture(e.pointerId); el.classList.add("drag"); }
      drag.x = e.clientX; drag.y = e.clientY; this.panBy(dx, dy);
    });
    const end = (e              ) => {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved; drag = null; el.classList.remove("drag");
      if (!moved && this.o.onJump) { const j = (e.target           ).closest("[data-jump]"); if (j) this.o.onJump(j); }
    };
    el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
    // no double-click zoom: the browser pairs quick clicks (even ones meant separately) into double-clicks, and the diagram jumped
    el.addEventListener("keydown", (e) => {
      const k = e.key, step = 80;
      if (k === "+" || k === "=") this.zoomBy(1.25); else if (k === "-") this.zoomBy(0.8); else if (k === "0") this.fit(); else if (k === "1") this.zoomTo(1);
      else if (k === "ArrowLeft") this.panBy(step, 0); else if (k === "ArrowRight") this.panBy(-step, 0); else if (k === "ArrowUp") this.panBy(0, step); else if (k === "ArrowDown") this.panBy(0, -step);
      else return;
      e.preventDefault();
    });
    this.miniEl.addEventListener("click", (e) => { const q = this.miniEl.getBoundingClientRect(), k = (q.width) / this.w; this.centre((e.clientX - q.left) / k, (e.clientY - q.top) / k); });
    if (typeof ResizeObserver === "function") new ResizeObserver(() => { if (!this.fitted && this.el.clientWidth && this.w) { this.fitted = true; this.fit(); } else this.apply(); }).observe(el);
  }
}
