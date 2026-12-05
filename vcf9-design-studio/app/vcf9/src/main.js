// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// VCF Design Studio page: keeps the design, turns every control into an operation (ops.ts), recalculates (engine.ts) and redraws the
// cards and panels (cards/index.ts). The design is saved in this browser as you work; nothing leaves it.
                                          
import { apply } from "./ops.js";
                                   
import { design as evaluate } from "./engine.js";
                                          
import { CARDS, PANELS } from "./cards/index.js";
                                    
import { setFold, vwinOf, setVwin, VBUF } from "./ui.js";
import { drawSections, resetFields } from "./patch.js";
import { lib, store as save, start, opFor, output as make, fillWorkbook as fill, openFile, formClick, tooltips, ask } from "./app.js";
import { fcQuestion } from "./fcswitch.js";
                                       

const $ = (id        ) => document.getElementById(id) ;

let d        , r        ;
const history           = [];
const store = () => save(d);
const view = ()       => ({ d, r, lib });
function status(t        , bad = false) { const s = $("status"); s.textContent = t; s.classList.toggle("bad", bad); }

/** Run operations: on success the design changes, is saved, and everything redraws. */
export function run(ops      , o                                                      = {})                           {
  const a = apply(d, ops);
  if (a.errors.length) { status(a.errors.join(" "), true); if (o.form !== false) { renderForm(); resetFields($("form")); } return a; }
  // a cluster turning to Fibre Channel storage in racks without FC switches: ask first, then keep the change either way
  const q = o.asked ? null : fcQuestion(d, r, a.design);
  if (q) { ask(q.text, "Yes, add them", "No").then(yes => run(yes ? ops : [...ops, ...q.ids.map(id => ({ op: "update", id, values: { fcSw: false } })      )], { ...o, asked: true })); return a; }
  if (!o.keep) { history.push(d); if (history.length > 60) history.shift(); }
  d = a.design; r = evaluate(d); store(); status(a.notes.join(" "));
  if (o.form !== false) renderForm(); renderResults(); ($("undo")                     ).disabled = !history.length;
  return a;
}

// Drawing: the cards and panels are patched in place (patch.ts): only the ones whose content changed are touched, and the elements that
// stay keep their focus, cursor, scroll and fold state. The cards draw at once; the results panels on the next frame, so the field
// being edited answers first (a newer change replaces a panel redraw still waiting).
// Cards and panels well off screen aren't redrawn on a change: they're marked and drawn when they come near the screen.
const near = new Set        (), stale = new Set        (), makers = new Map                      ();
const watched = new WeakSet         ();
const io = typeof IntersectionObserver === "function" ? new IntersectionObserver(es => {
  const due            = [];
  for (const e of es) { const id = (e.target               ).id; if (e.isIntersecting) { near.add(id); if (stale.has(id)) due.push(e.target); } else near.delete(id); }
  for (const el of due) { stale.delete((el               ).id); redrawOne((el               ).id); }
}, { rootMargin: "800px 0px" }) : null;
/** Draw one card or panel again from the latest design (the others are left as they are). */
function redrawOne(id        ) {
  const el = document.getElementById(id), mk = makers.get(id); if (!el || !mk || !el.parentElement) return;
  drawSections(el.parentElement, [...el.parentElement.children].map(x => ({ id: x.id, html: x.id === id ? mk() : null })));
}
// Long tables (vbody in ui.ts) hold only the rows near the screen: as you scroll, each one's window follows and what holds it is
// redrawn (a frame at most per scroll); row heights are measured from the rows on the page.
let vtFrame = 0;
function moveWindows() {
  vtFrame = 0;
  const vh = innerHeight, redo = new Set        ();
  for (const tb of document.querySelectorAll                         ("tbody[data-vt]")) {
    const key = tb.dataset.vt , n = +tb.dataset.n , s = +tb.dataset.s , e = +tb.dataset.e , r = tb.getBoundingClientRect();
    if (r.bottom < -vh || r.top > 2 * vh || !(tb.closest("details")                             )?.open) continue;
    const real = [...tb.rows].filter(x => !x.classList.contains("vsp")), w = vwinOf(key);
    const h = real.length > 1 ? (real[real.length - 1].getBoundingClientRect().bottom - real[0].getBoundingClientRect().top) / real.length : w?.h || 44;
    const y0 = Math.max(0, -r.top), start = Math.max(0, Math.floor(y0 / h) - VBUF), end = Math.min(n, Math.ceil((y0 + vh) / h) + VBUF);
    if (!w || Math.abs(start - s) > VBUF / 2 || Math.abs(end - e) > VBUF / 2 || Math.abs(w.h - h) > 3) { setVwin(key, { start, end, h }); const sec = tb.closest("section.card"); if (sec) redo.add(sec.id); }
  }
  for (const id of redo) redrawOne(id);
}
const windowsSoon = () => { if (!vtFrame) vtFrame = requestAnimationFrame(moveWindows); };
// On the first load only the first cards and panels are drawn; the rest start as empty placeholders and are drawn as they come near the
// screen. Whatever is still waiting is drawn in idle time, one at a time, so the page is complete soon after without holding it up.
const EAGER = 2;
function draw(host             , items                                      ) {
  for (const x of items) makers.set(x.id, x.make);
  drawSections(host, items.map((x, i) => {
    const there = !!document.getElementById(x.id), now = !io || near.has(x.id) || (!there && i < EAGER);
    if (now) { stale.delete(x.id); return { id: x.id, html: x.make() }; }
    stale.add(x.id); return { id: x.id, html: there ? null : `<section class="card ph" id="${x.id}"></section>` };
  }));
  if (io) for (const el of host.children) if (!watched.has(el)) { watched.add(el); io.observe(el); }
  idleSoon();
}
let idleId = 0;
const idle = (f            ) => typeof requestIdleCallback === "function" ? requestIdleCallback(f, { timeout: 2000 }) : setTimeout(f, 200)                     ;
function idleSoon() { if (!idleId && stale.size) idleId = idle(idleStep); }
function idleStep() { idleId = 0; const id = stale.values().next().value; if (id === undefined) return; stale.delete(id); redrawOne(id); idleSoon(); }
function renderForm() {
  const ae = document.activeElement                      , focusKey = ae && ae.dataset && ae.dataset.id ? `[data-id="${ae.dataset.id}"][data-key="${ae.dataset.key}"]` : "";
  const v = view(); draw($("form"), CARDS.map(c => ({ id: `card-${c.id}`, make: () => c.render(v) })));
  // a field the patch had to replace gets its focus back
  if (focusKey && (!ae || !ae.isConnected)) { const el = document.querySelector             (`#form ${focusKey}`); if (el) el.focus({ preventScroll: true }); }
}
function drawResults() {
  const v = view(); draw($("results"), PANELS.map(p => ({ id: `p-${p.id}`, make: () => p.render(v) })));
  const g = document.getElementById("ppwlog"); if (g && g.innerHTML !== ppwLog) g.innerHTML = ppwLog;
}
let resultsFrame = 0;
function renderResults(now = false) {
  if (resultsFrame) { cancelAnimationFrame(resultsFrame); resultsFrame = 0; }
  if (now || typeof requestAnimationFrame !== "function") { drawResults(); return; }
  resultsFrame = requestAnimationFrame(() => { resultsFrame = 0; drawResults(); });
}
// a folded section's content is built when it's opened: remember the state and draw what holds it (once per frame for many)
let foldFrame = 0, foldForm = false, foldResults = false;
function onToggle(e       ) {
  const x = e.target                      ; if (!(x instanceof HTMLDetailsElement) || !x.dataset.fold) return;
  setFold(x.dataset.fold, x.open);
  if (!x.open || x.children.length > 1) return;
  if (x.closest("#form")) foldForm = true; else foldResults = true;
  if (!foldFrame) foldFrame = requestAnimationFrame(() => { foldFrame = 0; if (foldForm) renderForm(); if (foldResults) renderResults(true); foldForm = foldResults = false; windowsSoon(); });
}

let ppwLog = "";   // the last workbook fill's report, kept across redraws
const say = (t        ) => { const msg = document.getElementById("outmsg"); if (msg) msg.textContent = t; };
const outCtx = ()         => ({ d, r, say, log: (h) => { ppwLog = h; const g = document.getElementById("ppwlog"); if (g) g.innerHTML = ppwLog; }, pickWorkbook: () => ($("ppwfile")                    ).click() });
function replace(x        , msg        ) { history.push(d); d = x; r = evaluate(d); store(); renderForm(); renderResults(); ($("undo")                     ).disabled = false; status(msg); }

function bind() {
  const form = $("form");
  document.addEventListener("toggle", onToggle, true);
  document.addEventListener("scroll", windowsSoon, { passive: true, capture: true });
  addEventListener("resize", windowsSoon, { passive: true });
  // typing in a number updates the results; leaving the field (change) redraws the cards too
  form.addEventListener("input", (e) => {
    const el = e.target                    ; if (el.type !== "number" || !el.dataset.id) return;
    const op = opFor(el); if (op) run([op], { form: false, keep: true });
  });
  // a number field's edits are one undo step: the design as it was when the field got focus
  let snap                = null;
  form.addEventListener("focusin", (e) => { const el = e.target                    ; snap = el.type === "number" && el.dataset.id ? d : null; });
  form.addEventListener("change", (e) => {
    const el = e.target                    ;
    if (el.id === "openfile" && el.files && el.files[0]) {
      openFile(el.files[0]).then(x => { if (x.note) status(x.note, true); else replace(x.design , `Opened the design file.${x.info ? ` ${x.info}` : ""}`); });
      return;
    }
    if (!el.dataset.id) return;
    if (el.type === "number" && snap) { if (snap !== d) history.push(snap); snap = d; }
    const op = opFor(el); if (op) run([op], { keep: el.type === "number" }); else renderForm();
  });
  form.addEventListener("click", (e) => {
    const b = (e.target               ).closest             ("[data-op],[data-add],[data-remove],[data-act]"); if (!b) return;
    formClick(b, { d: () => d, r: () => r, run, status, renderForm, replace, openPicker: () => ($("openfile")                    ).click() });
  });
  $("results").addEventListener("change", (e) => {
    const el = e.target                    ;
    if (el.dataset.id) { const op = opFor(el); if (op) run([op]); return; }   // a choice in a panel (the workbook's workload domain)
    if (el.id !== "ppwfile" || !el.files || !el.files[0]) return;
    const file = el.files[0]; el.value = ""; fill(file, outCtx());
  });
  $("results").addEventListener("click", (e) => {
    const b = (e.target               ).closest             ("[data-act]"); if (!b) return;
    if (b.dataset.act === "project:save") { formClick(b, { d: () => d, r: () => r, run, status, renderForm, replace, openPicker: () => {} }); return; }
    make(b.dataset.act , outCtx());
  });
  $("undo").addEventListener("click", () => { const p = history.pop(); if (!p) return; d = p; r = evaluate(d); store(); renderForm(); renderResults(); ($("undo")                     ).disabled = !history.length; status("Undone."); });
  tooltips();
}

d = start(); r = evaluate(d);
renderForm(); renderResults(true); bind();
(window                                ).vcf9 = { run, get design() { return d; }, get result() { return r; } };
