// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// What every VCF Design Studio page shares, whatever its layout (the classic page, main.ts; the Pro desktop app, pro/main.ts): the
// sizing policy library, the design saved in this browser, turning a control into an operation, and the outputs (diagram downloads,
// workbook, design document, PDF, installer spec, the filled Planning and Preparation Workbook). Nothing here draws a page.
import { newDesign, newPlan, POLICY_DEFAULTS, POLICY_KEYS, walk } from "./design.js";
import { design as evaluate } from "./engine.js";
                                                        
import { load } from "./ops.js";
                                            
                                          
                                                       
import { esc, setFold } from "./ui.js";
import { layout, svg as netSvg, PRINT } from "./network.js";
import { buildReport, workbookSheets } from "./report.js";
import { reportPage } from "./print.js";
import { plan, NAMING_PRESETS, NAMING_LABEL, namingOf } from "./ipplan.js";

                                                                                                                                                                       

/** Where the design is kept in this browser: one key, so every edition and layout opens the same design. */
export const KEY = "vcloudone.vcf9.design";

export const lib            = {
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

/** A design saved with an external datastore as a share of VM storage (the older form) gets the TiB that share comes to today,
 *  rounded up, as the engine works it out; from then on it's sized in TiB like any other. */
export function convertOld(d        )         {
  if (!walk(d).some(w => w.cl.supp && !w.cl.ext)) return d;
  const r = evaluate(d), x         = JSON.parse(JSON.stringify(d));
  for (const w of walk(x)) if (w.cl.supp && !w.cl.ext) { const o = r.clusters.find(c => c.id === w.cl.id); if (o?.ext) w.cl.ext = o.ext.map(e => ({ ...e })); delete w.cl.supp; }
  return x;
}
/** what a new design is: the one-page designer starts from a fleet with a workload domain, the desktop app from a blank one */
let fresh               = newDesign;
export const setFresh = (f              ) => { fresh = f; };
export function store(d        ) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage blocked: the design lives in this page */ } }
/** The design saved in this browser, or a new one. */
export function start()         {
  try { const t = localStorage.getItem(KEY); if (t) { const x = load(JSON.parse(t), fresh); if (!x.note) return convertOld(x.design); } } catch { /* ignore */ }
  return fresh();
}

                                                                        
function valueOf(el       )          {
  const t = el.dataset.t;
  if (t === "bool") return (el                    ).checked;
  if (t === "int" || t === "num") return el.value === "" ? undefined : Number(el.value);
  if (t === "policy") return el.value ? lib.assign(el.value) : null;
  return el.value;
}
/** The operation a changed control asks for (its data-id, data-key and data-t say what it edits), or null. */
export function opFor(el       )            {
  const id = el.dataset.id, key = el.dataset.key; if (!id || !key) return null;
  const v = valueOf(el); if (v === undefined) return null;
  if (el.dataset.t === "nic") { const [n, g] = String(v).split("x").map(Number); return { op: "update", id, values: { nics: n, nicGbps: g } }; }
  if (el.dataset.t === "ip") return { op: "update", id: "plan", values: { ip: { key: el.dataset.ip, ip: el.value } } };
  if (el.dataset.t === "host") return { op: "update", id: "plan", values: { host: { key: el.dataset.host, name: el.value } } };
  if (el.dataset.t === "net") return { op: "update", id: "plan", values: { net: { key: el.dataset.net, [el.dataset.f ]: el.value } } };
  if (el.dataset.t === "bgp") return { op: "update", id: "plan", values: { bgp: { cluster: el.dataset.cl, [el.dataset.f ]: el.value } } };
  if (el.dataset.t === "policy" && id === "policy") return v ? { op: "update", id, values: { policy: v } } : null;
  // "set.cpuRatio" -> { set: { cpuRatio: v } }
  const values                          = {}; let o = values; const parts = key.split(".");
  parts.slice(0, -1).forEach(p => { o = (o[p] = {})                           ; }); o[parts[parts.length - 1]] = v;
  return { op: "update", id, values };
}

export function download(name        , data                            , type = "application/json") {
  const a = document.createElement("a"); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data            ], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** an SVG as PNG bytes, drawn at `scale` times its size (twice by default) */
export function svgToPng(s        , scale = 2)                                                                 {
  return new Promise((res, rej) => {
    const m = s.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/), w = m ? +m[1] : 800, h = m ? +m[2] : 600, img = new Image();
    img.onload = () => { const c = document.createElement("canvas"); c.width = w * scale; c.height = h * scale; const x = c.getContext("2d") ; x.scale(scale, scale); x.drawImage(img, 0, 0, w, h);
      c.toBlob(b => { if (!b) { rej(new Error("no PNG")); return; } b.arrayBuffer().then(ab => res({ png: new Uint8Array(ab), w, h, blob: b })); }, "image/png"); };
    img.onerror = () => rej(new Error("the diagram couldn't be drawn"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(s);
  });
}
export const today = () => new Date().toISOString().slice(0, 10);
const customer = (d        ) => (d.project.customer || "design").replace(/[^\w-]+/g, "_").slice(0, 40);
export const baseName = (d        ) => `VCF_Design_${customer(d)}_${today()}`;
export const fileName = (d        ) => `VCF_Design_${customer(d)}.json`;

/** How an output reports back: a one-line message, and a longer note (HTML) kept beside the outputs. */
                                                                                                                     

/** The disaster recovery diagram for the design document (when the design has protections), drawn in full for print. */
async function drPic(d        , r        )                  {
  if (!r.dr.protections.length) return "";
  const { drmap } = await import("./pro/diagrams/dr.js");
  return drmap.draw({ d, r, lib: { list: () => [], assign: () => null } }, { on: () => true, view: null, print: true });
}
/** Make one output: "net:svg", "net:png", "out:xlsx", "out:docx", "out:pdf", "out:installer" or "out:ppw" (asks for the workbook). */
export async function output(act        , { d, r, say, log, pickWorkbook }        ) {
  try {
    const L = layout(d, r), pic = netSvg(L, PRINT), base = baseName(d);
    if (act === "net:svg") download(`${base}_network.svg`, pic, "image/svg+xml");
    if (act === "net:png") download(`${base}_network.png`, (await svgToPng(pic)).blob);
    if (act === "out:xlsx") { const { workbook } = await import("../../studio/src/export/xlsx.js"); download(`${base}.xlsx`, workbook(workbookSheets(d, r, L)), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"); say("Workbook saved."); }
    if (act === "out:docx") {
      const { hldDocx } = await import("../../studio/src/export/docx.js"), images                                                            = {};
      try { const p = await svgToPng(pic); images.network = { png: p.png, w: p.w, h: p.h }; } catch { /* the document says the diagram downloads separately */ }
      const drp = await drPic(d, r); if (drp) try { const p = await svgToPng(drp); images.dr = { png: p.png, w: p.w, h: p.h }; } catch { /* as above */ }
      download(`${base}.docx`, hldDocx(buildReport(d, r, L, today()), images), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"); say("Design document saved.");
    }
    if (act === "out:ppw") pickWorkbook();
    if (act === "out:installer") {
      const { installerSpec } = await import("./installer.js"), X = installerSpec(d, r, L);
      if (!X.spec) { say(X.notes[0]); return; }
      download(`${base}_vcf-installer.json`, JSON.stringify(X.spec, null, 2)); say("VCF Installer spec saved.");
      log(`<details class="hint" open><summary>About the installer spec</summary><ul style="margin:4px 0">${X.notes.map(t => `<li>${esc(t)}</li>`).join("")}</ul></details>`);
    }
    if (act === "out:pdf") {
      const { hldHtml } = await import("../../studio/src/export/html.js"), h = buildReport(d, r, L, today());
      const f = document.createElement("iframe"); f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"; document.body.appendChild(f);
      const doc = f.contentDocument ; doc.open(); doc.write(reportPage(hldHtml(h, { network: pic, ...(await drPic(d, r).then(x => x ? { dr: x } : {})) }), `${h.customer}: ${h.title}`, { brand: h.brand, footer: `${h.customer}: ${h.title}` })); doc.close(); doc.title = base;
      setTimeout(() => { f.contentWindow .focus(); f.contentWindow .print(); setTimeout(() => f.remove(), 60000); }, 300);
      say("Opening the print dialog: choose Save as PDF.");
    }
  } catch (e) { say(`Couldn't make it: ${e instanceof Error ? e.message : String(e)}`); }
}

/** Fill the user's copy of the Planning and Preparation Workbook and download it, with a short report of what went in. */
export async function fillWorkbook(file      , { d, r, say, log }        ) {
  say("Filling the workbook…");
  try {
    const { ppwFields, fillPpw } = await import("./ppw.js"), L = layout(d, r), F = ppwFields(d, r, L);
    if (!F.fields.length) { say(F.notes[0] || "Nothing to fill yet."); return; }
    const out = await fillPpw(new Uint8Array(await file.arrayBuffer()), F.fields, F.notes);
    const name = file.name.replace(/\.xlsx$/i, "") + "_filled.xlsx";
    download(name, out.bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    say(`Saved ${name}: ${out.filled.length} cells filled${out.skipped.length ? `, ${out.skipped.length} skipped` : ""}.`);
    const by = new Map                (); for (const x of out.filled) by.set(x.sheet, (by.get(x.sheet) || 0) + 1);
    log(`<details class="hint"><summary>What went into the workbook</summary><ul style="margin:4px 0">${[...by].map(([s, n]) => `<li>${esc(s)}: ${n} cells</li>`).join("")}
      ${out.skipped.map(x => `<li>Not filled: ${esc(x.what)} (${esc(x.why)})</li>`).join("")}${out.notes.map(t => `<li>${esc(t)}</li>`).join("")}
      <li>Excel recalculates the workbook when it opens; check its "Value Missing" flags for what's still to enter.</li></ul></details>`);
  } catch (e) { say(`Couldn't fill it: ${e instanceof Error ? e.message : String(e)}`); }
}

/** Read a design file the user picked; the design, or a message saying why it can't be opened. */
export async function openFile(f      )                                                             {
  let x; try { x = JSON.parse(await f.text()); } catch { return { note: "That file isn't a design file (it isn't JSON)." }; }
  const l = load(x, fresh); return l.note ? { note: l.note } : { design: convertOld(l.design), info: l.info };
}

/** The i buttons' tooltips, for the whole page. */
export function tooltips() {
  let box                     = null;
  const show = (t             ) => { hide(); box = document.createElement("div"); box.className = "tipbox"; box.textContent = t.dataset.tip || ""; document.body.appendChild(box);
    const q = t.getBoundingClientRect(), w = box.offsetWidth; box.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, q.left - w / 2))}px`; box.style.top = `${q.bottom + 6}px`; };
  const hide = () => { if (box) box.remove(); box = null; };
  document.addEventListener("mouseover", (e) => { const t = (e.target               ).closest             (".tip"); if (t) show(t); else hide(); });
  document.addEventListener("focusin", (e) => { const t = (e.target               ).closest             (".tip"); if (t) show(t); });
  window.addEventListener("scroll", hide, { passive: true, capture: true });
}

/** What a page gives the shared form actions: the design, a way to run operations, and its own redraw and messages. */
                       
                           
                                                                  
                                         
                     
                                                                                  
                                        
                     
                                                       
                             
 
/** A click on a form button with data-op, data-add, data-remove or data-act; true when it was one of these. */
export function formClick(b             , h      )          {
  // a button that carries its operation (data-op: JSON), for anything a card adds without a handler of its own
  if (b.dataset.op) { let op    ; try { op = JSON.parse(b.dataset.op); } catch { return false; } h.run([op]); return true; }
  if (b.dataset.remove) { h.run([{ op: "remove", id: b.dataset.remove }]); return true; }
  if (b.dataset.add) {
    const kind = b.dataset.add           ;
    if (kind === "role"          ) { h.run([{ op: "add", kind: "role", starter: !!b.dataset.starter }]); return true; }
    if (kind === "site"          ) { h.run([{ op: "add", kind: "site", witness: !!b.dataset.witness }]); return true; }
    if (kind === "array"           && b.dataset.from) { h.run([{ op: "add", kind: "array", from: b.dataset.from }]); return true; }
    if (kind === "hostType"          ) { const sel = b.dataset.templateFrom ? (document.getElementById(b.dataset.templateFrom)                     ).value : undefined; h.run([{ op: "add", kind: "hostType", template: sel, from: b.dataset.from }]); return true; }
    const a = h.run([{ op: "add", kind, to: b.dataset.to }      ]);
    const id = a.added[0], el = id && document.querySelector(`[data-clrow="${id}"],[data-dom="${id}"],[data-inst="${id}"],[data-fleet="${id}"]`);
    if (el) (h.reveal || ((x         ) => x.scrollIntoView({ block: "nearest", behavior: "smooth" })))(el);
    return true;
  }
  const act = b.dataset.act; if (!act) return false;
  const d = h.d(), r = h.r();
  if (act === "plan:keep") { const P = plan(d, r, layout(d, r)); h.run([{ op: "update", id: "plan", values: { kept: P.planned } }]); h.status("Planned values kept: later design changes won't move them."); }
  else if (act === "plan:preset" || act === "plan:naming") {
    // a naming convention, either way; custom naming is replaced only after asking
    const id = b.dataset.preset || "", B = NAMING_PRESETS[id]; if (!B) return true;
    const go = () => { h.run([{ op: "update", id: "plan", values: { ...B, namesReplace: true } }]); h.status(`Naming set to ${NAMING_LABEL[id] || id}.`); };
    if (namingOf({ ...newPlan(), ...d.plan }) === "custom") void ask("Replace your custom naming pattern and short names?", "Replace them", "Keep mine").then(y => { if (y) go(); });
    else go();
  }
  else if (act === "plan:release") { h.run([{ op: "update", id: "plan", values: { kept: null } }]); h.status("The planner updates the values again."); }
  else if (act === "project:save") { download(fileName(d), JSON.stringify(d, null, 2)); h.status("Saved the design file."); }
  else if (act === "project:open") h.openPicker();
  // the Fleet design tree: fold every instance, domain and cluster to its header, or open them all
  else if (act === "tree:fold" || act === "tree:open") {
    const on = act === "tree:open";
    for (const f of d.fleets) for (const i of f.instances) { setFold(`inst:${i.id}`, on); for (const m of i.domains) { setFold(`dom:${m.id}`, on); for (const c of m.clusters) setFold(`cl:${c.id}`, on); } }
    for (const x of document.querySelectorAll                    ("#card-fleet details[data-fold]")) x.open = on;
    h.renderForm();
  }
  else if (act === "project:new") h.replace(fresh(), "Started a new design. Undo brings the last one back.");
  else return false;
  return true;
}

/** Ask a yes/no question in the page (a dialog, not the browser's own): resolves true for yes. */
export function ask(text        , yes = "Yes, add them", no = "No")                   {
  return new Promise(res => {
    const dlg = document.createElement("dialog"); dlg.className = "ask";
    const p = document.createElement("p"); p.textContent = text;
    const row = document.createElement("div"); row.className = "row askbtns";
    const b1 = document.createElement("button"); b1.type = "button"; b1.textContent = yes;
    const b2 = document.createElement("button"); b2.type = "button"; b2.className = "ghost"; b2.textContent = no;
    row.append(b1, b2); dlg.append(p, row); document.body.append(dlg);
    const done = (v         ) => { dlg.close(); dlg.remove(); res(v); };
    b1.addEventListener("click", () => done(true)); b2.addEventListener("click", () => done(false));
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); done(false); });
    dlg.showModal(); b1.focus();
  });
}
