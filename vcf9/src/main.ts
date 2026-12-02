// VCF Design Studio page: keeps the design, turns every control into an operation (ops.ts), recalculates (engine.ts) and redraws the
// cards and panels (cards/index.ts). The design is saved in this browser as you work; nothing leaves it.
import { newDesign, POLICY_DEFAULTS, POLICY_KEYS } from "./design.ts";
import type { Design, PolicyAssign } from "./design.ts";
import { apply, load } from "./ops.ts";
import type { Op } from "./ops.ts";
import { design as evaluate } from "./engine.ts";
import type { Result } from "./engine.ts";
import { CARDS, PANELS } from "./cards/index.ts";
import type { View, PolicyLib, PolicyOption } from "./ui.ts";

declare global { interface Window { VC_POLICIES?: { builtins(tool: string, base: Record<string, unknown>, keys: string[]): PolicyOption[]; load(): PolicyOption[] } } }

const KEY = "vcloudone.vcf9.design";
const $ = (id: string) => document.getElementById(id)!;

const lib: PolicyLib = {
  list() {
    const P = window.VC_POLICIES; if (!P) return [{ id: "general", name: "General purpose", builtin: true, version: 1, tierMode: "allowed", values: { ...POLICY_DEFAULTS } }];
    return [...P.builtins("vcf", POLICY_DEFAULTS, POLICY_KEYS).map(p => ({ ...p, builtin: true })), ...P.load().map(p => ({ ...p, builtin: false, version: 0 }))];
  },
  assign(id) {
    const p = lib.list().find(x => x.id === id); if (!p) return null;
    const values: PolicyAssign["values"] = {}; for (const k of POLICY_KEYS) values[k] = k in p.values ? p.values[k] : POLICY_DEFAULTS[k];
    return { id: p.id, name: p.name, ver: p.version || 0, tier: (p.tierMode as PolicyAssign["tier"]) || "allowed", values };
  },
};

let d: Design, r: Result;
const history: Design[] = [];
function store() { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* storage blocked: the design lives in this page */ } }
function start(): Design {
  try { const t = localStorage.getItem(KEY); if (t) { const x = load(JSON.parse(t), newDesign); if (!x.note) return x.design; } } catch { /* ignore */ }
  return newDesign();
}
const view = (): View => ({ d, r, lib });
function status(t: string, bad = false) { const s = $("status"); s.textContent = t; s.classList.toggle("bad", bad); }

/** Run operations: on success the design changes, is saved, and everything redraws. */
export function run(ops: Op[], o: { form?: boolean; keep?: boolean } = {}) {
  const a = apply(d, ops);
  if (a.errors.length) { status(a.errors.join(" "), true); if (o.form !== false) renderForm(); return a; }
  if (!o.keep) { history.push(d); if (history.length > 60) history.shift(); }
  d = a.design; r = evaluate(d); store(); status("");
  if (o.form !== false) renderForm(); renderResults(); ($("undo") as HTMLButtonElement).disabled = !history.length;
  return a;
}

function renderForm() {
  const ae = document.activeElement as HTMLElement | null, focusKey = ae && ae.dataset && ae.dataset.id ? `[data-id="${ae.dataset.id}"][data-key="${ae.dataset.key}"]` : "";
  // details keep their open or closed state across redraws (by fleet, host type or class)
  const dkey = (x: HTMLDetailsElement) => `${x.className}|${x.dataset.fleet || x.dataset.host || ""}`;
  const was = new Map([...document.querySelectorAll<HTMLDetailsElement>("#form details")].map(x => [dkey(x), x.open]));
  $("form").innerHTML = CARDS.map(c => c.render(view())).join("");
  for (const x of document.querySelectorAll<HTMLDetailsElement>("#form details")) { const o = was.get(dkey(x)); if (o !== undefined) x.open = o; }
  if (focusKey) { const el = document.querySelector<HTMLElement>(`#form ${focusKey}`); if (el) el.focus({ preventScroll: true }); }
}
function renderResults() { $("results").innerHTML = PANELS.map(p => p.render(view())).join(""); }

function valueOf(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): unknown {
  const t = el.dataset.t;
  if (t === "bool") return (el as HTMLInputElement).checked;
  if (t === "int" || t === "num") return el.value === "" ? undefined : Number(el.value);
  if (t === "policy") return el.value ? lib.assign(el.value) : null;
  return el.value;
}
function opFor(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): Op | null {
  const id = el.dataset.id, key = el.dataset.key; if (!id || !key) return null;
  const v = valueOf(el); if (v === undefined) return null;
  if (el.dataset.t === "nic") { const [n, g] = String(v).split("x").map(Number); return { op: "update", id, values: { nics: n, nicGbps: g } }; }
  if (el.dataset.t === "bool" && key === "supp") return { op: "update", id, values: { supp: v ? {} : null } };
  if (el.dataset.t === "policy" && id === "policy") return v ? { op: "update", id, values: { policy: v } } : null;
  // "set.cpuRatio" -> { set: { cpuRatio: v } }
  const values: Record<string, unknown> = {}; let o = values; const parts = key.split(".");
  parts.slice(0, -1).forEach(p => { o = (o[p] = {}) as Record<string, unknown>; }); o[parts[parts.length - 1]] = v;
  return { op: "update", id, values };
}

function download(name: string, text: string) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const fileName = () => `VCF_Design_${(d.project.customer || "design").replace(/[^\w-]+/g, "_").slice(0, 40)}.json`;

function bind() {
  const form = $("form");
  // typing in a number updates the results; leaving the field (change) redraws the cards too
  form.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement; if (el.type !== "number" || !el.dataset.id) return;
    const op = opFor(el); if (op) run([op], { form: false, keep: true });
  });
  // a number field's edits are one undo step: the design as it was when the field got focus
  let snap: Design | null = null;
  form.addEventListener("focusin", (e) => { const el = e.target as HTMLInputElement; snap = el.type === "number" && el.dataset.id ? d : null; });
  form.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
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
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-add],[data-remove],[data-act]"); if (!b) return;
    if (b.dataset.remove) { run([{ op: "remove", id: b.dataset.remove }]); return; }
    if (b.dataset.add) {
      const kind = b.dataset.add as "fleet";
      if (kind === "hostType" as string) { const sel = b.dataset.templateFrom ? ($(b.dataset.templateFrom) as HTMLSelectElement).value : undefined; run([{ op: "add", kind: "hostType", template: sel, from: b.dataset.from }]); return; }
      const a = run([{ op: "add", kind, to: b.dataset.to } as Op]);
      const id = a.added[0], el = id && document.querySelector(`[data-clrow="${id}"],[data-dom="${id}"],[data-inst="${id}"],[data-fleet="${id}"]`);
      if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      return;
    }
    const act = b.dataset.act;
    if (act === "project:save") { download(fileName(), JSON.stringify(d, null, 2)); status("Saved the design file."); }
    if (act === "project:open") ($("openfile") as HTMLInputElement).click();
    if (act === "project:new") { history.push(d); d = newDesign(); r = evaluate(d); store(); renderForm(); renderResults(); status("Started a new design. Undo brings the last one back."); }
  });
  $("undo").addEventListener("click", () => { const p = history.pop(); if (!p) return; d = p; r = evaluate(d); store(); renderForm(); renderResults(); ($("undo") as HTMLButtonElement).disabled = !history.length; status("Undone."); });
  // tooltips: the i buttons
  let box: HTMLElement | null = null;
  const show = (t: HTMLElement) => { hide(); box = document.createElement("div"); box.className = "tipbox"; box.textContent = t.dataset.tip || ""; document.body.appendChild(box);
    const q = t.getBoundingClientRect(), w = box.offsetWidth; box.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, q.left - w / 2))}px`; box.style.top = `${q.bottom + 6}px`; };
  const hide = () => { if (box) box.remove(); box = null; };
  document.addEventListener("mouseover", (e) => { const t = (e.target as HTMLElement).closest<HTMLElement>(".tip"); if (t) show(t); else hide(); });
  document.addEventListener("focusin", (e) => { const t = (e.target as HTMLElement).closest<HTMLElement>(".tip"); if (t) show(t); });
  window.addEventListener("scroll", hide, { passive: true });
}

d = start(); r = evaluate(d);
renderForm(); renderResults(); bind();
(window as unknown as { vcf9: unknown }).vcf9 = { run, get design() { return d; }, get result() { return r; } };
