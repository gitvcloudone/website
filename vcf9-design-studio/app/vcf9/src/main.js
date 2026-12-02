// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// VCF Design Studio page: keeps the design, turns every control into an operation (ops.ts), recalculates (engine.ts) and redraws the
// cards and panels (cards/index.ts). The design is saved in this browser as you work; nothing leaves it.
import { newDesign, POLICY_DEFAULTS, POLICY_KEYS } from "./design.js";
                                                        
import { apply, load } from "./ops.js";
                                   
import { design as evaluate } from "./engine.js";
                                          
import { CARDS, PANELS } from "./cards/index.js";
                                                             

                                                                                                                                                                       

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
  if (a.errors.length) { status(a.errors.join(" "), true); if (o.form !== false) renderForm(); return a; }
  if (!o.keep) { history.push(d); if (history.length > 60) history.shift(); }
  d = a.design; r = evaluate(d); store(); status("");
  if (o.form !== false) renderForm(); renderResults(); ($("undo")                     ).disabled = !history.length;
  return a;
}

function renderForm() {
  const ae = document.activeElement                      , focusKey = ae && ae.dataset && ae.dataset.id ? `[data-id="${ae.dataset.id}"][data-key="${ae.dataset.key}"]` : "";
  // details keep their open or closed state across redraws (by fleet, host type or class)
  const dkey = (x                    ) => `${x.className}|${x.dataset.fleet || x.dataset.host || ""}`;
  const was = new Map([...document.querySelectorAll                    ("#form details")].map(x => [dkey(x), x.open]));
  $("form").innerHTML = CARDS.map(c => c.render(view())).join("");
  for (const x of document.querySelectorAll                    ("#form details")) { const o = was.get(dkey(x)); if (o !== undefined) x.open = o; }
  if (focusKey) { const el = document.querySelector             (`#form ${focusKey}`); if (el) el.focus({ preventScroll: true }); }
}
function renderResults() { $("results").innerHTML = PANELS.map(p => p.render(view())).join(""); }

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
  if (el.dataset.t === "bool" && key === "supp") return { op: "update", id, values: { supp: v ? {} : null } };
  if (el.dataset.t === "policy" && id === "policy") return v ? { op: "update", id, values: { policy: v } } : null;
  // "set.cpuRatio" -> { set: { cpuRatio: v } }
  const values                          = {}; let o = values; const parts = key.split(".");
  parts.slice(0, -1).forEach(p => { o = (o[p] = {})                           ; }); o[parts[parts.length - 1]] = v;
  return { op: "update", id, values };
}

function download(name        , text        ) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const fileName = () => `VCF_Design_${(d.project.customer || "design").replace(/[^\w-]+/g, "_").slice(0, 40)}.json`;

function bind() {
  const form = $("form");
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
      if (kind === "hostType"          ) { const sel = b.dataset.templateFrom ? ($(b.dataset.templateFrom)                     ).value : undefined; run([{ op: "add", kind: "hostType", template: sel, from: b.dataset.from }]); return; }
      const a = run([{ op: "add", kind, to: b.dataset.to }      ]);
      const id = a.added[0], el = id && document.querySelector(`[data-clrow="${id}"],[data-dom="${id}"],[data-inst="${id}"],[data-fleet="${id}"]`);
      if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      return;
    }
    const act = b.dataset.act;
    if (act === "project:save") { download(fileName(), JSON.stringify(d, null, 2)); status("Saved the design file."); }
    if (act === "project:open") ($("openfile")                    ).click();
    if (act === "project:new") { history.push(d); d = newDesign(); r = evaluate(d); store(); renderForm(); renderResults(); status("Started a new design. Undo brings the last one back."); }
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
renderForm(); renderResults(); bind();
(window                                ).vcf9 = { run, get design() { return d; }, get result() { return r; } };
