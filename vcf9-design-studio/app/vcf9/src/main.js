// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// VCF Design Studio page: keeps the design, turns every control into an operation (ops.ts), recalculates (engine.ts) and redraws the
// cards and panels (cards/index.ts). The design is saved in this browser as you work; nothing leaves it.
import { newDesign, POLICY_DEFAULTS, POLICY_KEYS } from "./design.js";
                                                        
import { apply, load } from "./ops.js";
                                   
import { design as evaluate } from "./engine.js";
                                          
import { CARDS, PANELS } from "./cards/index.js";
                                                             
import { esc, setFold, vwinOf, setVwin, VBUF } from "./ui.js";
import { drawSections, resetFields } from "./patch.js";
import { layout, svg as netSvg, PRINT } from "./network.js";
import { buildReport, workbookSheets } from "./report.js";
import { plan, NAMING_PRESETS } from "./ipplan.js";
import { reportPage } from "./print.js";

                                                                                                                                                                       

const KEY = "vcloudone.vcf9.design";
const $ = (id        ) => document.getElementById(id) ;

const lib            = {
  list() {
    const P = window.VC_POLICIES; if (!P) return [{ id: "general", name: "General purpose", builtin: true, version: 1, tierMode: "allowed", values: { ...POLICY_DEFAULTS } }];
    return [...P.builtins("vcf", POLICY_DEFAULTS, POLICY_KEYS).map(p => ({ ...p, builtin: true })), ...P.load().map(p => ({ ...p, builtin: false, version: 0 }))];
  },
  assign(id) {
    const p = lib.list().find(x => x.id === id); if (!p) return null;
    const values                         = {}; for (const k of POLICY_KEYS) values[k] = k in p.values ? p.values[k] : POLICY_DEFAULTS[k];
    return { id: p.id, name: p.name, ver: p.version || 0, tier: (p.tierMode                        ) || "allowed", values };
  },
};

let d        , r        ;
const history           = [];
function store() { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage blocked: the design lives in this page */ } }
function start()         {
  try { const t = localStorage.getItem(KEY); if (t) { const x = load(JSON.parse(t), newDesign); if (!x.note) return x.design; } } catch { /* ignore */ }
  return newDesign();
}
const view = ()       => ({ d, r, lib });
function status(t        , bad = false) { const s = $("status"); s.textContent = t; s.classList.toggle("bad", bad); }

/** Run operations: on success the design changes, is saved, and everything redraws. */
export function run(ops      , o                                     = {}) {
  const a = apply(d, ops);
  if (a.errors.length) { status(a.errors.join(" "), true); if (o.form !== false) { renderForm(); resetFields($("form")); } return a; }
  if (!o.keep) { history.push(d); if (history.length > 60) history.shift(); }
  d = a.design; r = evaluate(d); store(); status("");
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
let ppwLog = "";   // the last workbook fill's report, kept across redraws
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

function valueOf(el                                                            )          {
  const t = el.dataset.t;
  if (t === "bool") return (el                    ).checked;
  if (t === "int" || t === "num") return el.value === "" ? undefined : Number(el.value);
  if (t === "policy") return el.value ? lib.assign(el.value) : null;
  return el.value;
}
function opFor(el                                                            )            {
  const id = el.dataset.id, key = el.dataset.key; if (!id || !key) return null;
  const v = valueOf(el); if (v === undefined) return null;
  if (el.dataset.t === "nic") { const [n, g] = String(v).split("x").map(Number); return { op: "update", id, values: { nics: n, nicGbps: g } }; }
  if (el.dataset.t === "net") return { op: "update", id: "plan", values: { net: { key: el.dataset.net, [el.dataset.f ]: el.value } } };
  if (el.dataset.t === "bgp") return { op: "update", id: "plan", values: { bgp: { cluster: el.dataset.cl, [el.dataset.f ]: el.value } } };
  if (el.dataset.t === "bool" && key === "supp") return { op: "update", id, values: { supp: v ? {} : null } };
  if (el.dataset.t === "policy" && id === "policy") return v ? { op: "update", id, values: { policy: v } } : null;
  // "set.cpuRatio" -> { set: { cpuRatio: v } }
  const values                          = {}; let o = values; const parts = key.split(".");
  parts.slice(0, -1).forEach(p => { o = (o[p] = {})                           ; }); o[parts[parts.length - 1]] = v;
  return { op: "update", id, values };
}

function download(name        , data                            , type = "application/json") {
  const a = document.createElement("a"); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data            ], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** an SVG as PNG bytes, drawn at twice its size */
function svgToPng(s        )                                                                 {
  return new Promise((res, rej) => {
    const m = s.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/), w = m ? +m[1] : 800, h = m ? +m[2] : 600, img = new Image();
    img.onload = () => { const c = document.createElement("canvas"); c.width = w * 2; c.height = h * 2; const x = c.getContext("2d") ; x.scale(2, 2); x.drawImage(img, 0, 0, w, h);
      c.toBlob(b => { if (!b) { rej(new Error("no PNG")); return; } b.arrayBuffer().then(ab => res({ png: new Uint8Array(ab), w, h, blob: b })); }, "image/png"); };
    img.onerror = () => rej(new Error("the diagram couldn't be drawn"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s);
  });
}
const today = () => new Date().toISOString().slice(0, 10);
const base = () => `VCF_Design_${(d.project.customer || "design").replace(/[^\w-]+/g, "_").slice(0, 40)}_${today()}`;
async function output(act        ) {
  const msg = document.getElementById("outmsg"), say = (t        ) => { if (msg) msg.textContent = t; };
  try {
    const L = layout(d, r), pic = netSvg(L, PRINT);
    if (act === "net:svg") download(`${base()}_network.svg`, pic, "image/svg+xml");
    if (act === "net:png") download(`${base()}_network.png`, (await svgToPng(pic)).blob);
    if (act === "out:xlsx") { const { workbook } = await import("../../studio/src/export/xlsx.js"); download(`${base()}.xlsx`, workbook(workbookSheets(d, r, L)), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"); say("Workbook saved."); }
    if (act === "out:docx") {
      const { hldDocx } = await import("../../studio/src/export/docx.js"), images                                                            = {};
      try { const p = await svgToPng(pic); images.network = { png: p.png, w: p.w, h: p.h }; } catch { /* the document says the diagram downloads separately */ }
      download(`${base()}.docx`, hldDocx(buildReport(d, r, L, today()), images), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"); say("Design document saved.");
    }
    if (act === "out:ppw") ($("ppwfile")                    ).click();
    if (act === "out:installer") {
      const { installerSpec } = await import("./installer.js"), X = installerSpec(d, r, L);
      if (!X.spec) { say(X.notes[0]); return; }
      download(`${base()}_vcf-installer.json`, JSON.stringify(X.spec, null, 2)); say("VCF Installer spec saved.");
      ppwLog = `<details class="hint" open><summary>About the installer spec</summary><ul style="margin:4px 0">${X.notes.map(t => `<li>${esc(t)}</li>`).join("")}</ul></details>`;
      const g = document.getElementById("ppwlog"); if (g) g.innerHTML = ppwLog;
    }
    if (act === "out:pdf") {
      const { hldHtml } = await import("../../studio/src/export/html.js"), h = buildReport(d, r, L, today());
      const f = document.createElement("iframe"); f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"; document.body.appendChild(f);
      const doc = f.contentDocument ; doc.open(); doc.write(reportPage(hldHtml(h, { network: pic }), `${h.customer}: ${h.title}`, { brand: h.brand, footer: `${h.customer}: ${h.title}` })); doc.close(); doc.title = base();
      setTimeout(() => { f.contentWindow .focus(); f.contentWindow .print(); setTimeout(() => f.remove(), 60000); }, 300);
      say("Opening the print dialog: choose Save as PDF.");
    }
  } catch (e) { say(`Couldn't make it: ${e instanceof Error ? e.message : String(e)}`); }
}
/** Fill the user's copy of the Planning and Preparation Workbook and download it, with a short report of what went in. */
async function fillWorkbook(file      ) {
  const msg = document.getElementById("outmsg"), say = (t        ) => { if (msg) msg.textContent = t; };
  say("Filling the workbook…");
  try {
    const { ppwFields, fillPpw } = await import("./ppw.js"), L = layout(d, r), F = ppwFields(d, r, L);
    if (!F.fields.length) { say(F.notes[0] || "Nothing to fill yet."); return; }
    const out = await fillPpw(new Uint8Array(await file.arrayBuffer()), F.fields, F.notes);
    const name = file.name.replace(/\.xlsx$/i, "") + "_filled.xlsx";
    download(name, out.bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    say(`Saved ${name}: ${out.filled.length} cells filled${out.skipped.length ? `, ${out.skipped.length} skipped` : ""}.`);
    const by = new Map                (); for (const x of out.filled) by.set(x.sheet, (by.get(x.sheet) || 0) + 1);
    ppwLog = `<details class="hint"><summary>What went into the workbook</summary><ul style="margin:4px 0">${[...by].map(([s, n]) => `<li>${esc(s)}: ${n} cells</li>`).join("")}
      ${out.skipped.map(x => `<li>Not filled: ${esc(x.what)} (${esc(x.why)})</li>`).join("")}${out.notes.map(t => `<li>${esc(t)}</li>`).join("")}
      <li>Excel recalculates the workbook when it opens; check its "Value Missing" flags for what's still to enter.</li></ul></details>`;
    const g = document.getElementById("ppwlog"); if (g) g.innerHTML = ppwLog;
  } catch (e) { say(`Couldn't fill it: ${e instanceof Error ? e.message : String(e)}`); }
}
const fileName = () => `VCF_Design_${(d.project.customer || "design").replace(/[^\w-]+/g, "_").slice(0, 40)}.json`;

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
      el.files[0].text().then(t => { let x; try { x = JSON.parse(t); } catch { status("That file isn't a design file (it isn't JSON).", true); return; }
        const l = load(x, newDesign); if (l.note) { status(l.note, true); return; } history.push(d); d = l.design; r = evaluate(d); store(); renderForm(); renderResults(); status("Opened the design file."); });
      return;
    }
    if (!el.dataset.id) return;
    if (el.type === "number" && snap) { if (snap !== d) history.push(snap); snap = d; }
    const op = opFor(el); if (op) run([op], { keep: el.type === "number" }); else renderForm();
  });
  form.addEventListener("click", (e) => {
    const b = (e.target               ).closest             ("[data-add],[data-remove],[data-act]"); if (!b) return;
    if (b.dataset.remove) { run([{ op: "remove", id: b.dataset.remove }]); return; }
    if (b.dataset.add) {
      const kind = b.dataset.add           ;
      if (kind === "role"          ) { run([{ op: "add", kind: "role", starter: !!b.dataset.starter }]); return; }
      if (kind === "site"          ) { run([{ op: "add", kind: "site", witness: !!b.dataset.witness }]); return; }
      if (kind === "array"           && b.dataset.from) { run([{ op: "add", kind: "array", from: b.dataset.from }]); return; }
      if (kind === "hostType"          ) { const sel = b.dataset.templateFrom ? ($(b.dataset.templateFrom)                     ).value : undefined; run([{ op: "add", kind: "hostType", template: sel, from: b.dataset.from }]); return; }
      const a = run([{ op: "add", kind, to: b.dataset.to }      ]);
      const id = a.added[0], el = id && document.querySelector(`[data-clrow="${id}"],[data-dom="${id}"],[data-inst="${id}"],[data-fleet="${id}"]`);
      if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      return;
    }
    const act = b.dataset.act;
    if (act === "plan:keep") { const P = plan(d, r, layout(d, r)); run([{ op: "update", id: "plan", values: { kept: P.planned } }]); status("Planned values kept: later design changes won't move them."); }
    if (act === "plan:preset") { const B = NAMING_PRESETS[b.dataset.preset || ""]; if (B) { run([{ op: "update", id: "plan", values: { ...B, namesReplace: true } }]); status("Naming set to Broadcom's convention."); } }
    if (act === "plan:release") { run([{ op: "update", id: "plan", values: { kept: null } }]); status("The planner updates the values again."); }
    if (act === "project:save") { download(fileName(), JSON.stringify(d, null, 2)); status("Saved the design file."); }
    if (act === "project:open") ($("openfile")                    ).click();
    // the Fleet design tree: fold every instance, domain and cluster to its header, or open them all
    if (act === "tree:fold" || act === "tree:open") {
      const on = act === "tree:open";
      for (const f of d.fleets) for (const i of f.instances) { setFold(`inst:${i.id}`, on); for (const m of i.domains) { setFold(`dom:${m.id}`, on); for (const c of m.clusters) setFold(`cl:${c.id}`, on); } }
      for (const x of document.querySelectorAll                    ("#card-fleet details[data-fold]")) x.open = on;
      renderForm();
    }
    if (act === "project:new") { history.push(d); d = newDesign(); r = evaluate(d); store(); renderForm(); renderResults(); status("Started a new design. Undo brings the last one back."); }
  });
  $("results").addEventListener("change", (e) => {
    const el = e.target                    ;
    if (el.dataset.id) { const op = opFor(el); if (op) run([op]); return; }   // a choice in a panel (the workbook's workload domain)
    if (el.id !== "ppwfile" || !el.files || !el.files[0]) return;
    const file = el.files[0]; el.value = ""; fillWorkbook(file);
  });
  $("results").addEventListener("click", (e) => {
    const b = (e.target               ).closest             ("[data-act]"); if (!b) return;
    if (b.dataset.act === "project:save") { download(fileName(), JSON.stringify(d, null, 2)); status("Saved the design file."); return; }
    output(b.dataset.act );
  });
  $("undo").addEventListener("click", () => { const p = history.pop(); if (!p) return; d = p; r = evaluate(d); store(); renderForm(); renderResults(); ($("undo")                     ).disabled = !history.length; status("Undone."); });
  // tooltips: the i buttons
  let box                     = null;
  const show = (t             ) => { hide(); box = document.createElement("div"); box.className = "tipbox"; box.textContent = t.dataset.tip || ""; document.body.appendChild(box);
    const q = t.getBoundingClientRect(), w = box.offsetWidth; box.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, q.left - w / 2))}px`; box.style.top = `${q.bottom + 6}px`; };
  const hide = () => { if (box) box.remove(); box = null; };
  document.addEventListener("mouseover", (e) => { const t = (e.target               ).closest             (".tip"); if (t) show(t); else hide(); });
  document.addEventListener("focusin", (e) => { const t = (e.target               ).closest             (".tip"); if (t) show(t); });
  window.addEventListener("scroll", hide, { passive: true });
}

d = start(); r = evaluate(d);
renderForm(); renderResults(true); bind();
(window                                ).vcf9 = { run, get design() { return d; }, get result() { return r; } };
