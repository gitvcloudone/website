// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// VCF Design Studio Pro: the desktop app. Same design, engine, cards and outputs as the classic page (app.ts, cards/, panels.ts), in a
// console-style shell: a side menu of sections (nav.ts), one section's form at a time, a summary strip and tabs (views.ts) over a
// zoom and pan canvas (canvas.ts) for the diagrams (diagrams/). Themes are token files (themes.ts). The engine is reached through an
// adapter (adapter.ts), so it can move to a server later. The design is the one saved in this browser, shared with the classic page.
                                           
import { walk, blankDesign } from "../design.js";
import { wireAi } from "./ai.js";
import { apply } from "../ops.js";
                                             
                                           
                                     
import { esc, setFold, vwinOf, setVwin, VBUF } from "../ui.js";
import { drawSections, resetFields, patchInner } from "../patch.js";
import { lib, store, start, setFresh, opFor, output, fillWorkbook, openFile, formClick, tooltips, download, svgToPng, baseName, ask } from "../app.js";
import { fcQuestion } from "../fcswitch.js";
                                              
import { local } from "./adapter.js";
                                                  
import { NAV } from "./nav.js";
import { TABS, strip } from "./views.js";
import { grid, gridRows, EDIT_COLS } from "./ipgrid.js";
                                           
import { plan } from "../ipplan.js";
import { layout } from "../network.js";
import { outputPanel } from "../panels.js";
                                      
import { Canvas } from "./canvas.js";
                                                        
import { icon } from "./icons.js";
import { THEMES, theme, setTheme, nextTheme } from "./themes.js";

const $ = (id        ) => document.getElementById(id) ;
const engine                = local;

// ---- layout, remembered in this browser ----
                                                                                                                       
const UIKEY = "vcloudone.pro.layout";
const ui     = { nav: true, form: true, formw: 480, section: NAV[0].card.id, tab: TABS[0].id, pins: {} };
try { Object.assign(ui, JSON.parse(localStorage.getItem(UIKEY) || "{}")); } catch { /* defaults */ }
if (!NAV.some(n => n.card.id === ui.section)) ui.section = NAV[0].card.id;
if (!TABS.some(t => t.id === ui.tab)) ui.tab = TABS[0].id;
const keepUi = () => { try { localStorage.setItem(UIKEY, JSON.stringify(ui)); } catch { /* not remembered */ } };

// ---- the design ----
let d        , r        ;
const back           = [], fwd           = [];
const view = ()       => ({ d, r, lib });
let msgTimer = 0;
function status(t        , bad = false) {
  const s = $("status"); s.textContent = t; s.className = `msg${bad || !t ? "" : " ok"}`; s.title = t;
  clearTimeout(msgTimer); if (t && !bad) msgTimer = setTimeout(() => { s.textContent = ""; }, 6000)                     ;
}
function evaluate() {
  const t0 = performance.now(), x = engine.evaluate(d);
  if (x instanceof Promise) { x.then(res => { r = res; afterEval(performance.now() - t0); }); return; }
  r = x; afterEval(performance.now() - t0);
}
let took = 0;
function afterEval(ms        ) { took = ms; }

/** Run operations: on success the design changes, is saved, and what shows redraws. */
function run(ops      , o                                                      = {})          {
  const a = apply(d, ops);
  if (a.errors.length) { status(a.errors.join(" "), true); if (o.form !== false) { renderForm(); resetFields($("form")); } return a; }
  // a cluster turning to Fibre Channel storage in racks without FC switches: ask first, then keep the change either way
  const q = o.asked ? null : fcQuestion(d, r, a.design);
  if (q) { ask(q.text, "Yes, add them", "No").then(yes => run(yes ? ops : [...ops, ...q.ids.map(id => ({ op: "update", id, values: { fcSw: false } })      )], { ...o, asked: true })); return a; }
  if (!o.keep) { back.push(d); if (back.length > 100) back.shift(); fwd.length = 0; }
  d = a.design; evaluate(); store(d); status(a.notes.join(" "));
  if (o.form !== false) renderForm(); renderRight();
  return a;
}
function replace(x        , msg        ) { back.push(d); fwd.length = 0; d = x; evaluate(); store(d); renderAll(); status(msg); }
function undo() { const p = back.pop(); if (!p) return; fwd.push(d); d = p; evaluate(); store(d); renderAll(); status("Undone."); }
function redo() { const n = fwd.pop(); if (!n) return; back.push(d); d = n; evaluate(); store(d); renderAll(); status("Redone."); }

// ---- the shell ----
function renderHeader() {
  const p = d.project.customer.trim();
  patchInner($("proj"), `<b>${esc(p || "Untitled design")}</b> · VCF ${esc(d.project.version)}`);
  const th = nextTheme();
  patchInner($("hdrbtns"), [
    hb("undo", "undo", "Undo", "Take back the last change (Ctrl+Z)", !back.length),
    hb("redo", "redo", "Redo", "Put it back (Ctrl+Shift+Z)", !fwd.length),
    hb("new", "plus", "New", "Start a new design (Undo brings this one back)"),
    hb("open", "open", "Open", "Open a design file"),
    hb("save", "save", "Save", "Save the design file (Ctrl+S)"),
    hb("export", "export", "Export ▾", "Design document, workbook, installer spec, diagrams"),
    hb("theme", THEMES.find(t => t.id === theme())?.icon || "sun", "", `Switch to the ${th.name.toLowerCase()} theme`),
    hb("help", "help", "", "Keys and tips"),
  ].join(""));
}
const hb = (act        , ic        , label        , title        , off = false) =>
  `<button type="button" class="hb" data-hb="${act}" title="${esc(title)}" aria-label="${esc(label || title)}"${off ? " disabled" : ""}>${icon(ic)}${label ? `<span>${label}</span>` : ""}</button>`;

function renderNav() {
  const v = view();
  patchInner($("side"), NAV.map(n => { const c = n.count(v);
    return `<button type="button" class="it${n.card.id === ui.section ? " on" : ""}" data-sec="${n.card.id}" title="${esc(n.card.title)}">${icon(n.icon)}<span>${esc(n.card.title)}</span>${c ? `<em${c.bad ? ` class="bad"` : ""}>${esc(c.t)}</em>` : ""}</button>`; }).join("")
    + `<div class="grow"></div><div class="ft"><button type="button" class="it" data-ui="nav" title="${ui.nav ? "Collapse the menu" : "Expand the menu"}">${icon(ui.nav ? "left" : "right")}<span>Collapse</span></button>
      <button type="button" class="it" data-ui="form" title="${ui.form ? "Hide the form pane (Ctrl+\\)" : "Show the form pane (Ctrl+\\)"}">${icon("menu")}<span>${ui.form ? "Hide form" : "Show form"}</span></button></div>`);
  const b = $("body"); b.classList.toggle("navmin", !ui.nav); b.classList.toggle("formoff", !ui.form);
  b.style.setProperty("--formw", `${ui.formw}px`);
}

function renderForm() {
  const n = NAV.find(x => x.card.id === ui.section) , ae = document.activeElement                      ;
  const focusKey = ae && ae.dataset && ae.dataset.id ? `[data-id="${ae.dataset.id}"][data-key="${ae.dataset.key}"]` : "";
  $("formtitle").textContent = n.card.title;
  drawSections($("form"), [{ id: `card-${n.card.id}`, html: n.card.render(view()) }]);
  if (focusKey && (!ae || !ae.isConnected)) { const el = document.querySelector             (`#form ${focusKey}`); if (el) el.focus({ preventScroll: true }); }
}

// the right side: strip, tabs, and the active view (a diagram on the canvas, or a page of panels)
const canvases = new Map                ();
let pageEl                        = null;
const tabOf = () => TABS.find(t => t.id === ui.tab) ;
function renderTabs() {
  const v = view(), t = tabOf();
  patchInner($("tabs"), TABS.map(x => { const b = x.badge?.(v);
    return `<button type="button" role="tab" class="tab${x.id === ui.tab ? " on" : ""}" aria-selected="${x.id === ui.tab}" data-tab="${x.id}">${esc(x.title)}${b ? `<em${b.warn ? ` class="warn"` : ""}>${esc(b.t)}</em>` : ""}</button>`; }).join("")
    + `<span class="tools"><button type="button" data-tool="full" title="Full screen (F)">${icon("full")}</button></span>`);
  if (t.diagram && toolsEl) patchInner(toolsEl, diagramTools(t));
}
let toolsEl                        = null;
function diagramTools(t     ) {
  const dg = t.diagram , c = canvases.get(dg.id), z = c ? c.zoom : 1, pin = ui.pins[dg.id] || 0;
  return `<button type="button" data-tool="out" title="Zoom out (−)">${icon("minus")}</button><span class="z" id="zread">${Math.round(z * 100)}%</span>
    <button type="button" data-tool="in" title="Zoom in (+)">${icon("plus")}</button><button type="button" data-tool="fit" title="Fit to the screen (0)">${icon("fit")}</button>
    <button type="button" data-tool="100" title="Actual size (1)">100%</button><span class="sep"></span>
    ${dg.layers.length > 1 ? `<label title="Detail: by zoom, or keep a level of detail on at any zoom (and in downloads)">${icon("layers")}<select data-tool="pin" aria-label="Detail">
      <option value="0"${pin ? "" : " selected"}>Detail by zoom</option>${dg.layers.slice(1).map((l, i) => `<option value="${i + 1}"${pin === i + 1 ? " selected" : ""}>Up to ${esc(l.name)}</option>`).join("")}</select></label><span class="sep"></span>` : ""}
    <button type="button" data-tool="svg" title="Download as SVG, at the detail shown">SVG</button><button type="button" data-tool="png" title="Download as PNG, at the detail shown">PNG</button>`;
}
const layerOn = (t     , zoom        ) => { const pin = ui.pins[t.diagram .id] || 0; return (id        ) => { const i = t.diagram .layers.findIndex(l => l.id === id); return i >= 0 && (i <= pin || zoom >= t.diagram .layers[i].minZoom); }; };
const ctxFor = (t     , zoom        , viewBox            , print = false)          => ({ on: layerOn(t, zoom), view: viewBox, print });
function canvasFor(t     )         {
  let c = canvases.get(t.id); if (c) return c;
  const dg = t.diagram ;
  const shown = (zoom        ) => dg.layers.filter((l, i) => i <= (ui.pins[dg.id] || 0) || zoom >= l.minZoom).length;
  c = new Canvas({
    draw: (zoom, vb) => dg.draw(view(), ctxFor(t, zoom, vb)),
    // a new layer shows (or hides), or a deep layer's part on screen moved by a good share of the screen
    redrawFor: (a, b) => shown(a.zoom) !== shown(b.zoom) || (shown(b.zoom) > 1 && (Math.abs(a.view.x - b.view.x) > b.view.w * 0.4 || Math.abs(a.view.y - b.view.y) > b.view.h * 0.4 || a.zoom > b.zoom * 1.6)),
    mini: () => dg.draw(view(), { on: (id) => id === dg.layers[0].id, view: null, print: false }).replace(/ width="[\d.]+" height="[\d.]+"/, ` width="170"`),
    onZoom: (z) => { const zr = document.getElementById("zread"); if (zr) zr.textContent = `${Math.round(z * 100)}%`; layersNote(t, z); },
    onJump: jump,
  });
  canvases.set(t.id, c); return c;
}
let layersEl                        = null;
function layersNote(t     , z        ) {
  if (!layersEl || !t.diagram || t.diagram.layers.length < 2) { if (layersEl) layersEl.hidden = true; return; }
  const on = layerOn(t, z), next = t.diagram.layers.find(l => !on(l.id));
  layersEl.hidden = false;
  layersEl.innerHTML = `${icon("layers")}${t.diagram.layers.map(l => `<span class="${on(l.id) ? "on" : ""}" title="${esc(l.hint)}${l.minZoom ? ` (from ${Math.round(l.minZoom * 100)}%)` : ""}">${esc(l.name)}</span>`).join(" · ")}${next ? `<span>Zoom to ${Math.round(next.minZoom * 100)}% for ${esc(/^[A-Z][a-z]/.test(next.name) ? next.name[0].toLowerCase() + next.name.slice(1) : next.name)}</span>` : ""}`;
}
let shownTab = "", drawnFor                = null;
let hadFleets = true;
function renderView(force = false) {
  const t = tabOf(), host = $("view"), v = view();
  // a blank design: no diagram yet, one prompt to create the first fleet; that fleet's diagram then draws in (once)
  if (t.diagram && !d.fleets.length) {
    if (shownTab !== `empty:${t.id}`) { const e = document.createElement("div"); e.className = "firstrun";
      e.innerHTML = `<div><h2>Start with your first fleet</h2><p>A VCF fleet with one instance: its management domain and management cluster. The ${esc(t.title.toLowerCase())} design draws itself as you build.</p><div class="row" style="justify-content:center"><button type="button" class="primary" data-add="fleet">Create fleet</button><button type="button" class="ghost" data-open-ai>Build it with the AI assistant</button></div><p class="hint" style="margin:12px 0 0">The assistant reads RVTools exports, the Planning and Preparation Workbook and other files, asks what it needs, and proposes the design.</p></div>`;
      host.replaceChildren(e); pageEl = null; }
    shownTab = `empty:${t.id}`; drawnFor = r; hadFleets = false; return;
  }
  const wow = !hadFleets && d.fleets.length > 0; hadFleets = d.fleets.length > 0;
  if (t.diagram) {
    const c = canvasFor(t);
    if (shownTab !== t.id) {
      layersEl = document.createElement("div"); layersEl.className = "layers";
      toolsEl = document.createElement("div"); toolsEl.className = "tools ctools"; toolsEl.innerHTML = diagramTools(t);
      host.replaceChildren(c.el, layersEl, toolsEl); pageEl = null; c.refresh();
    }
    else if (force || drawnFor !== r) c.refresh();
    layersNote(t, c.zoom);
    if (wow && !matchMedia("(prefers-reduced-motion: reduce)").matches) { c.el.classList.remove("wow"); void c.el.offsetWidth; c.el.classList.add("wow"); setTimeout(() => c.el.classList.remove("wow"), 900); }
  } else {
    if (shownTab !== t.id || !pageEl) { pageEl = document.createElement("div"); pageEl.className = "page"; pageEl.id = "results"; host.replaceChildren(pageEl); }
    drawSections(pageEl, t.panels .map(p => ({ id: `p-${p.id}`, html: p.render(v) })));
    const g = document.getElementById("ppwlog"); if (g && g.innerHTML !== ppwLog) g.innerHTML = ppwLog;
  }
  shownTab = t.id; drawnFor = r;
}
// The right side redraws in the next frame, but not while a click is under way or a dropdown's list is open: a big diagram can keep
// the page busy long enough that the list shows late (and the next click shuts it). It waits, up to 3 seconds, then draws.
let rightFrame = 0, rightWait = 0, pressed = false;
const inUse = () => { if (pressed) return true; try { return !!document.querySelector("select:open"); } catch { return false; } };
function renderRight(now = false) {
  if (rightFrame) { cancelAnimationFrame(rightFrame); rightFrame = 0; }
  if (rightWait) { clearTimeout(rightWait); rightWait = 0; }
  const go = () => { patchInner($("strip"), strip(view())); renderTabs(); renderView(); renderNav(); renderHeader(); footer(); renderExport(); };
  if (now) { go(); return; }
  const since = performance.now();
  const tryGo = () => { rightFrame = rightWait = 0; if (inUse() && performance.now() - since < 3000) { rightWait = setTimeout(tryGo, 100)                     ; return; } go(); };
  rightFrame = requestAnimationFrame(tryGo);
}
function footer() {
  $("saved").innerHTML = `<b>●</b> Saved in this browser`;
  $("took").textContent = `Worked out in ${took < 10 ? took.toFixed(1) : Math.round(took)} ms (${engine.name})`;
}
function renderAll() { renderHeader(); renderNav(); renderForm(); renderRight(true); }

// ---- going from the diagram to the form ----
function jump(el         ) {
  const sec0 = (el               ).dataset.jump || "fleet";
  // a component: its rows in the IP and DNS plan (Addresses), the first one brought into view and lit
  if (sec0 === "ip") {
    // data-gt: which of the plan's lists (addresses by default; networks, BGP); data-addr: the rows to show (none: the whole list)
    let keys           = []; try { keys = JSON.parse((el               ).dataset.addr || "[]"); } catch { keys = []; }
    const gt = ((el               ).dataset.gt || "addrs")           ;
    // data-site: one site's rows (the physical diagram's "same VLANs and subnets in every rack" line)
    Object.assign(grid, { tab: gt, site: (el               ).dataset.site || "", kind: "", q: "", only: keys.length ? { keys, label: (el               ).dataset.label || "the component" } : null });
    ui.tab = "ipplan"; keepUi(); renderTabs(); renderView(true);
    requestAnimationFrame(() => { const row = [...document.querySelectorAll             (".pgrid tr[data-row]")].find(tr => keys.includes(tr.dataset.row || ""));
      if (row) { row.scrollIntoView({ block: "center", behavior: "smooth" }); row.classList.add("flash"); setTimeout(() => row.classList.remove("flash"), 1600); } });
    return;
  }
  const [kind, id] = ((el               ).dataset.el || "").split(":"), sec = sec0;
  // a storage system (in Storage) or a whole section (Identity and access): open it, and light the system
  // a DR protection: its row in Disaster recovery
  if (kind === "arr" || kind === "sec" || kind === "pr" || kind === "fed") {
    if (!ui.form) { ui.form = true; keepUi(); renderNav(); afterResize(); }
    section(sec);
    const target = kind === "arr" ? document.querySelector             (`[data-array="${id}"]`) : kind === "pr" ? document.querySelector             (`#card-dr [data-row="${id}"]`) : kind === "fed" ? document.querySelector             (`#card-federation [data-row="${id}"]`) : null;
    if (target) { target.scrollIntoView({ block: "center", behavior: "smooth" }); target.classList.add("flash"); setTimeout(() => target.classList.remove("flash"), 1600); }
    return;
  }
  const w = walk(d).find(x => kind === "cl" ? x.cl.id === id : kind === "dom" ? x.dom.id === id : x.inst.id === id); if (!w) return;
  setFold(`inst:${w.inst.id}`, true); setFold(`dom:${w.dom.id}`, true); if (kind === "cl") setFold(`cl:${id}`, true);
  // opening the form pane narrows the canvas from the left: move the diagram back so what was clicked stays under the pointer
  if (!ui.form) { const c = canvases.get(ui.tab), x0 = c ? c.el.getBoundingClientRect().left : 0; ui.form = true; keepUi(); renderNav(); if (c) c.panBy(x0 - c.el.getBoundingClientRect().left, 0); }
  section(sec);
  const target = document.querySelector             (kind === "cl" ? `[data-clrow="${id}"]` : `[data-dom="${id}"]`);
  if (target) { target.scrollIntoView({ block: "start", behavior: "smooth" }); target.classList.add("flash"); setTimeout(() => target.classList.remove("flash"), 1600); }
}
function section(id        ) {
  if (ui.section !== id) { ui.section = id; keepUi(); $("form").scrollTop = 0; }
  renderNav(); renderForm();
}

// ---- outputs ----
let ppwLog = "";
const say = (t        ) => { const m = document.getElementById("outmsg"); if (m) m.textContent = t; else status(t); };
const outCtx = ()         => ({ d, r, say, log: (h) => { ppwLog = h; const g = document.getElementById("ppwlog"); if (g) g.innerHTML = ppwLog; }, pickWorkbook: () => (document.getElementById("ppwfile")                           )?.click() });
/** download a diagram (the one on screen by default) at the detail it shows: its zoom, or its "Detail" pick */
async function diagramOut(kind               , id = tabOf().id) {
  const t = TABS.find(x => x.id === id); if (!t || !t.diagram) return;
  const pic = t.diagram.draw(view(), ctxFor(t, canvases.get(t.id)?.zoom ?? 1, null, true)), name = `${baseName(d)}_${t.diagram.id}`;
  if (kind === "svg") download(`${name}.svg`, pic, "image/svg+xml");
  else try { download(`${name}.png`, (await svgToPng(pic)).blob); } catch (e) { status(`Couldn't make the PNG: ${e instanceof Error ? e.message : String(e)}`, true); }
}

// ---- the Export menu: every output in one place, from any section or tab ----
let exportEl                        = null;
function renderExport() {
  if (!exportEl || exportEl.hidden) return;
  const dgs = TABS.filter(t => t.diagram).map(t => `<div class="row" style="gap:6px;align-items:center"><span style="min-width:90px">${esc(t.title)} diagram</span>
    <button type="button" class="ghost" data-dg="${t.id}:svg">SVG</button><button type="button" class="ghost" data-dg="${t.id}:png">PNG</button></div>`).join("");
  drawSections(exportEl, [{ id: "p-output", html: outputPanel.render(view()).replace("<h3>Design output</h3>", "<h3>Export</h3>") },
    { id: "p-exdg", html: `<section class="card" id="p-exdg"><header><h3>Diagrams</h3><span class="hint">at the detail each one shows</span></header>${dgs}</section>` }]);
  const g = document.getElementById("ppwlog"); if (g && g.innerHTML !== ppwLog) g.innerHTML = ppwLog;
}
function toggleExport(open = !exportEl || exportEl.hidden) {
  if (!exportEl) {
    exportEl = document.createElement("div"); exportEl.className = "exportpop"; exportEl.id = "exportpop"; exportEl.hidden = true; exportEl.setAttribute("role", "dialog"); exportEl.setAttribute("aria-label", "Export");
    document.body.append(exportEl);
    exportEl.addEventListener("click", (e) => {
      const b = (e.target               ).closest             ("[data-act],[data-dg]"); if (!b) return;
      if (b.dataset.dg) { const [id, k] = b.dataset.dg.split(":"); diagramOut(k         , id); return; }
      if (b.dataset.act === "project:save") { saveFile(); return; }
      output(b.dataset.act , outCtx());
    });
    exportEl.addEventListener("change", (e) => {
      const el = e.target                    ;
      if (el.id === "ppwfile" && el.files && el.files[0]) { const f = el.files[0]; el.value = ""; fillWorkbook(f, outCtx()); return; }
      if (el.dataset.id) { const op = opFor(el); if (op) run([op]); }
    });
    document.addEventListener("pointerdown", (e) => { if (exportEl && !exportEl.hidden && !(e.target               ).closest("#exportpop,[data-hb=export]")) toggleExport(false); });
    addEventListener("keydown", (e) => { if (e.key === "Escape" && exportEl && !exportEl.hidden) toggleExport(false); });
  }
  exportEl.hidden = !open; document.querySelector("[data-hb=export]")?.setAttribute("aria-expanded", String(open));
  if (open) renderExport();
}

/** grid cells already saved by Enter, so leaving them doesn't save the same value twice */
const sentByEnter = new WeakMap                          ();
// ---- pasting a block into the IP and DNS grid ----
/** Fill cells from a pasted block (rows by line, columns by tab) from the given cell, down the rows the grid shows and across its
 *  typing columns. Each value is checked on its own: good ones go in as one change (one Undo), bad ones are skipped and named. */
function pasteGrid(which                  , rowKey        , col        , text        )                               {
  const lines = text.replace(/\r/g, "").replace(/\n+$/, "").split("\n").map(l => l.split("\t"));
  const P = plan(d, r, layout(d, r)), rows = gridRows(P)[which], keys = rows.map(x => "key" in x && which === "nets" ? (x                   ).key : (x                    ).key || "");
  const r0 = keys.indexOf(rowKey), cols = EDIT_COLS[which], c0 = cols.indexOf(col);
  if (r0 < 0 || c0 < 0) return { ok: false, msg: "Couldn't find where to paste." };
  let cur = d; const good       = [], skipped           = []; let over = 0;
  lines.forEach((cells, i) => cells.forEach((raw, j) => {
    const ri = r0 + i, cj = c0 + j, v = raw.trim(); if (ri >= keys.length || cj >= cols.length) { if (v) over++; return; }
    const key = keys[ri]; if (!key) { if (v) skipped.push(`row ${i + 1}: an address VCF hands out itself`); return; }
    const op     = which === "nets" ? { op: "update", id: "plan", values: { net: { key, [cols[cj]]: v } } }
      : cols[cj] === "name" ? { op: "update", id: "plan", values: { host: { key, name: v } } } : { op: "update", id: "plan", values: { ip: { key, ip: v } } };
    const a = apply(cur, [op]); if (a.errors.length) { skipped.push(`row ${i + 1}: ${a.errors[0]}`); return; }
    cur = a.design; good.push(op);
  }));
  if (good.length) run(good);
  const why = skipped.slice(0, 2).map(t => t.replace(/[.?!]$/, "")).join("; ");
  const msg = `Pasted ${good.length} value${good.length === 1 ? "" : "s"}${skipped.length ? `; skipped ${skipped.length}: ${why}${skipped.length > 2 ? "…" : ""}` : ""}${over ? `; ${over} past the end of the table` : ""}.`;
  return { ok: !skipped.length, msg };
}

// ---- events ----
const host       = { d: () => d, r: () => r, run, status, renderForm, replace, openPicker: () => ($("openfile")                    ).click(),
  reveal: (el) => el.scrollIntoView({ block: "nearest", behavior: "smooth" }) };
let foldFrame = 0, foldForm = false, foldRight = false;
function bind() {
  const form = $("form");
  document.addEventListener("toggle", (e) => {
    const x = e.target                      ; if (!(x instanceof HTMLDetailsElement) || !x.dataset.fold) return;
    setFold(x.dataset.fold, x.open);
    if (!x.open || x.children.length > 1) return;
    if (x.closest("#form")) foldForm = true; else foldRight = true;
    if (!foldFrame) foldFrame = requestAnimationFrame(() => { foldFrame = 0; if (foldForm) renderForm(); if (foldRight) renderView(true); foldForm = foldRight = false; windowsSoon(); });
  }, true);
  document.addEventListener("scroll", windowsSoon, { passive: true, capture: true });
  // a click under way (a dropdown's own list is watched instead: its button-up can land outside the page)
  document.addEventListener("pointerdown", (e) => { pressed = !(e.target           ).closest?.("select"); }, true);
  for (const ev of ["pointerup", "pointercancel"]) document.addEventListener(ev, () => { pressed = false; }, true);
  addEventListener("blur", () => { pressed = false; });
  addEventListener("resize", windowsSoon, { passive: true });
  form.addEventListener("input", (e) => { const el = e.target                    ; if (el.type !== "number" || !el.dataset.id) return; const op = opFor(el); if (op) run([op], { form: false, keep: true }); });
  let snap                = null;
  form.addEventListener("focusin", (e) => { const el = e.target                    ; snap = el.type === "number" && el.dataset.id ? d : null; });
  form.addEventListener("change", (e) => {
    const el = e.target                    ; if (!el.dataset.id) return;
    if (el.type === "number" && snap) { if (snap !== d) { back.push(snap); fwd.length = 0; } snap = d; }
    const op = opFor(el); if (op) run([op], { keep: el.type === "number" }); else renderForm();
  });
  form.addEventListener("click", (e) => {
    // a link to another part of the form (data-goto: its card)
    const g = (e.target               ).closest             ("[data-goto]"); if (g) { e.preventDefault(); section(g.dataset.goto ); return; }
    const b = (e.target               ).closest             ("[data-op],[data-add],[data-remove],[data-act]"); if (b) formClick(b, host); });
  // the AI assistant section (the menu's first entry)
  wireAi(host, renderNav);
  $("openfile").addEventListener("change", (e) => {
    const el = e.target                    , f = el.files && el.files[0]; el.value = ""; if (!f) return;
    openFile(f).then(x => { if (x.note) status(x.note, true); else replace(x.design , `Opened the design file.${x.info ? ` ${x.info}` : ""}`); });
  });
  $("side").addEventListener("click", (e) => {
    const b = (e.target               ).closest             ("[data-sec],[data-ui]"); if (!b) return;
    if (b.dataset.sec) { if (!ui.form) { ui.form = true; keepUi(); } section(b.dataset.sec); return; }
    if (b.dataset.ui === "nav") ui.nav = !ui.nav; else ui.form = !ui.form;
    keepUi(); renderNav(); afterResize();
  });
  $("hideform").innerHTML = icon("left");
  $("hideform").addEventListener("click", () => { ui.form = false; keepUi(); renderNav(); afterResize(); });
  $("hdrbtns").addEventListener("click", (e) => {
    const b = (e.target               ).closest             ("[data-hb]"); if (!b) return;
    const a = b.dataset.hb;
    if (a === "undo") undo(); else if (a === "redo") redo();
    else if (a === "new") act("project:new");
    else if (a === "open") host.openPicker();
    else if (a === "save") saveFile();
    else if (a === "export") toggleExport();
    else if (a === "theme") { setTheme(nextTheme().id); renderHeader(); for (const c of canvases.values()) c.refresh(); }
    else if (a === "help") help();
  });
  const onTool = (e       ) => {
    const b = (e.target               ).closest             ("[data-tab],[data-tool]"); if (!b) return;
    if (b.dataset.tab) { ui.tab = b.dataset.tab; keepUi(); renderTabs(); renderView(); return; }
    const t = tabOf(), c = t.diagram ? canvases.get(t.id) : undefined, k = b.dataset.tool;
    if (k === "full") { const R = $("right"); if (document.fullscreenElement) document.exitFullscreen(); else R.requestFullscreen?.().catch(() => {}); return; }
    if (!c) return;
    if (k === "in") c.zoomBy(1.25); else if (k === "out") c.zoomBy(0.8); else if (k === "fit") c.fit(); else if (k === "100") c.zoomTo(1);
    else if (k === "svg" || k === "png") diagramOut(k);
  };
  $("tabs").addEventListener("click", onTool);
  const onPin = (e       ) => {
    const s = e.target                     ; if (s.dataset.tool !== "pin") return;
    const t = tabOf(); ui.pins[t.id] = +s.value; keepUi(); canvases.get(t.id)?.refresh(); layersNote(t, canvases.get(t.id)?.zoom || 1);
  };
  $("tabs").addEventListener("change", onPin);
  $("view").addEventListener("change", (e) => {
    const el = e.target                    ;
    if (el.dataset.tool) { onPin(e); return; }
    if (el.dataset.grid === "site" || el.dataset.grid === "kind") { grid[el.dataset.grid] = el.value; grid.only = null; renderView(true); return; }
    if (el.dataset.grid) return;
    if (el.dataset.id) { if (sentByEnter.get(el) === el.value) { sentByEnter.delete(el); return; } const op = opFor(el); if (op) run([op]); return; }
    if (el.id === "ppwfile" && el.files && el.files[0]) { const f = el.files[0]; el.value = ""; fillWorkbook(f, outCtx()); }
  });
  $("view").addEventListener("click", (e) => {
    if ((e.target               ).closest(".ctools")) { onTool(e); return; }
    if ((e.target               ).closest("[data-open-ai]")) { if (!ui.form) { ui.form = true; keepUi(); } section("ai"); return; }
    const gt = (e.target               ).closest             ("[data-grid-tab]");
    if (gt) { grid.tab = gt.dataset.gridTab           ; renderView(true); return; }
    if ((e.target               ).closest("[data-grid-clear]")) { grid.only = null; renderView(true); return; }
    const b = (e.target               ).closest             ("[data-op],[data-add],[data-remove],[data-act]"); if (!b) return;
    if (b.dataset.act === "project:save") { saveFile(); return; }
    // the plan's own buttons (keep, release, naming preset) and any card action; outputs live in the Export menu
    if (formClick(b, host)) return;
    output(b.dataset.act , outCtx());
  });
  // the grid's filters: site and network type at once, the find box as you type
  let findT = 0;
  $("view").addEventListener("input", (e) => {
    const el = e.target                    ; if (el.dataset.grid !== "q") return;
    clearTimeout(findT); findT = setTimeout(() => { grid.q = el.value; grid.only = null; renderView(true); }, 160)                     ;
  });
  // Enter in a grid cell: save it and move to the same column in the next row (Shift+Enter: the row above)
  $("view").addEventListener("keydown", (e) => {
    const el = e.target                    ; if (e.key !== "Enter" || !el.dataset.col || !el.closest(".pgrid")) return;
    e.preventDefault();
    const tr = el.closest("tr") , col = el.dataset.col, rowKey = tr.dataset.row;
    let next = (e.shiftKey ? tr.previousElementSibling : tr.nextElementSibling)                      ;
    while (next && next.classList.contains("vsp")) next = null;
    const nextKey = next?.dataset.row;
    el.dispatchEvent(new Event("change", { bubbles: true })); sentByEnter.set(el, el.value);   // the browser sends change again on leaving the cell
    requestAnimationFrame(() => { const t = nextKey ? document.querySelector                  (`#view tr[data-row="${CSS.escape(nextKey)}"] input[data-col="${col}"]`)
      : document.querySelector                  (`#view tr[data-row="${CSS.escape(rowKey || "")}"] input[data-col="${col}"]`); if (t) { t.focus(); t.select(); } });
  });
  // paste a block from Excel into a grid cell: it fills down the filtered rows and across the columns that take typing
  $("view").addEventListener("paste", (e) => {
    const el = e.target                    , tbl = el.closest             ("[data-grid-table]"); if (!el.dataset.col || !tbl) return;
    const text = e.clipboardData?.getData("text/plain") || ""; if (!/[\t\n]/.test(text.trim())) return;   // one value: an ordinary paste
    e.preventDefault();
    const which = tbl.dataset.gridTable                    , rowKey = el.closest("tr") .dataset.row ;
    const res = pasteGrid(which, rowKey, el.dataset.col, text);
    status(res.msg, !res.ok);
  });
  // resizing the form pane
  const grip = $("grip");
  grip.addEventListener("pointerdown", (e) => {
    const x0 = e.clientX, w0 = ui.formw; grip.setPointerCapture(e.pointerId); grip.classList.add("drag");
    const mv = (ev              ) => { ui.formw = Math.max(340, Math.min(900, w0 + ev.clientX - x0)); $("body").style.setProperty("--formw", `${ui.formw}px`); };
    const up = () => { grip.classList.remove("drag"); grip.removeEventListener("pointermove", mv); keepUi(); afterResize(); };
    grip.addEventListener("pointermove", mv); grip.addEventListener("pointerup", up, { once: true });
  });
  grip.addEventListener("keydown", (e) => { if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return; ui.formw = Math.max(340, Math.min(900, ui.formw + (e.key === "ArrowLeft" ? -20 : 20))); $("body").style.setProperty("--formw", `${ui.formw}px`); keepUi(); });
  // keys
  addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey, typing = (e.target               ).closest("input,select,textarea");
    if (mod && e.key.toLowerCase() === "z" && !typing) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if (mod && e.key.toLowerCase() === "y" && !typing) { e.preventDefault(); redo(); }
    else if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); saveFile(); }
    else if (mod && e.key === "\\") { e.preventDefault(); ui.form = !ui.form; keepUi(); renderNav(); afterResize(); }
    else if (!mod && !typing && e.key.toLowerCase() === "f" && tabOf().diagram) { const R = $("right"); if (document.fullscreenElement) document.exitFullscreen(); else R.requestFullscreen?.().catch(() => {}); }
  });
  tooltips();
}
function afterResize() { windowsSoon(); }
/** run a form action (app.ts formClick) without its button */
function act(name        ) { const b = document.createElement("button"); b.dataset.act = name; formClick(b, host); }
const saveFile = () => act("project:save");
function help() {
  let dl = document.getElementById("helpdlg")                            ;
  if (!dl) { dl = document.createElement("dialog"); dl.id = "helpdlg"; dl.className = "card helpdlg"; document.body.append(dl); }
  dl.innerHTML = `<header><h3>VCF Design Studio Pro</h3><button type="button" class="icon" aria-label="Close" onclick="this.closest('dialog').close()">✕</button></header>
    <p class="hint">The desktop version of VCF Design Studio: the same design, sizing and outputs as the <a href="/vcf9-design-studio/">classic page</a>, with a large diagram canvas. The design is saved in this browser and is the same one on both pages.</p>
    <table class="tbl"><tbody>
      <tr><td>Move the diagram</td><td>drag with the left mouse button; a two-finger swipe on a trackpad; arrow keys</td></tr><tr><td>Zoom</td><td>the mouse wheel (around the pointer), a trackpad pinch, + and −; clicks never zoom</td></tr>
      <tr><td>Fit / 100%</td><td>0 / 1</td></tr><tr><td>More detail</td><td>zoom in: each layer appears at its zoom, or pick "Detail" to keep it on (downloads use the detail shown)</td></tr>
      <tr><td>Go to a domain or cluster</td><td>click it on the Logical diagram</td></tr><tr><td>Undo / Redo</td><td>Ctrl+Z / Ctrl+Shift+Z</td></tr>
      <tr><td>Save the design file</td><td>Ctrl+S</td></tr><tr><td>Hide or show the form</td><td>Ctrl+\\</td></tr><tr><td>Full screen</td><td>F</td></tr>
    </tbody></table>
    <p class="hint">© 2026 David Chung (vCloudOne). All rights reserved. Free to use; the code and data may not be copied or redistributed.</p>
    <p class="hint">Independent tool, not affiliated with or endorsed by Broadcom. Clarity City font: SIL Open Font License (<a href="fonts/OFL.txt">license</a>).</p>`;
  dl.showModal();
}

// long tables hold only the rows near the screen (vbody in ui.ts); as a pane scrolls, each table's window follows
let vtFrame = 0;
function moveWindows() {
  vtFrame = 0;
  const vh = innerHeight; let form = false, right = false;
  for (const tb of document.querySelectorAll                         ("tbody[data-vt]")) {
    const key = tb.dataset.vt , n = +tb.dataset.n , s = +tb.dataset.s , e = +tb.dataset.e , q = tb.getBoundingClientRect();
    if (q.bottom < -vh || q.top > 2 * vh || !(tb.closest("details")                             )?.open) continue;
    const real = [...tb.rows].filter(x => !x.classList.contains("vsp")), w = vwinOf(key);
    const h = real.length > 1 ? (real[real.length - 1].getBoundingClientRect().bottom - real[0].getBoundingClientRect().top) / real.length : w?.h || 44;
    const y0 = Math.max(0, -q.top), st = Math.max(0, Math.floor(y0 / h) - VBUF), en = Math.min(n, Math.ceil((y0 + vh) / h) + VBUF);
    if (!w || Math.abs(st - s) > VBUF / 2 || Math.abs(en - e) > VBUF / 2 || Math.abs(w.h - h) > 3) { setVwin(key, { start: st, end: en, h }); if (tb.closest("#form")) form = true; else right = true; }
  }
  if (form) renderForm(); if (right) renderView(true);
}
const windowsSoon = () => { if (!vtFrame) vtFrame = requestAnimationFrame(moveWindows); };

// ---- start ----
setTheme(theme());
setFresh(blankDesign);
d = start(); evaluate();
renderAll(); bind();
(window                                  ).vcfpro = { run, get design() { return d; }, get result() { return r; }, canvases, ui };
