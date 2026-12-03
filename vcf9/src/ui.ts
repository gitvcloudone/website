// Small HTML helpers the cards share. Every control names what it changes, and main.ts turns that into an operation (ops.ts):
//   data-id + data-key (+ data-t: int, num, str, bool, policy, nic) on inputs and selects: { op: "update", id, values: { key: value } }
//   data-add="<kind>" (+ data-to, data-template) on buttons: { op: "add", ... }; data-remove="<id>": { op: "remove", id }
//   data-act="<card id>:<action>" on buttons: the card's own action (open a file, start again)
import type { Design, PolicyAssign } from "./design.ts";
import type { Result } from "./engine.ts";

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
// number formatting: one formatter per number of decimals, made once (toLocaleString builds a new one on every call)
const NF: Intl.NumberFormat[] = [];
export const fmt = (x: number, dp = 0) => (NF[dp] ||= new Intl.NumberFormat("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })).format(x);
export const nf = (x: number, dp = 0) => isFinite(x) ? fmt(x, dp) : "∞";

type Attrs = Record<string, string | number | boolean | undefined>;
const at = (a: Attrs) => Object.entries(a).filter(([, v]) => v !== undefined && v !== false).map(([k, v]) => v === true ? ` ${k}` : ` ${k}="${esc(v)}"`).join("");
const bind = (id: string, key: string, t: string) => ({ "data-id": id, "data-key": key, "data-t": t });

export function numIn(label: string, id: string, key: string, value: number, o: { min?: number; max?: number; step?: number; t?: "int" | "num"; tip?: string; cls?: string; aria?: string } = {}) {
  const input = `<input type="number"${at({ ...bind(id, key, o.t || "num"), min: o.min, max: o.max, step: o.step, value, "aria-label": o.aria, class: o.cls })}>`;
  return label ? `<label class="f"><span>${esc(label)}${o.tip ? tip(o.tip) : ""}</span>${input}</label>` : input;
}
export function textIn(label: string, id: string, key: string, value: string, o: { placeholder?: string; max?: number; cls?: string; aria?: string; tip?: string } = {}) {
  const input = `<input type="text"${at({ ...bind(id, key, "str"), value, placeholder: o.placeholder, maxlength: o.max || 60, class: o.cls, "aria-label": o.aria || (o.tip ? label : undefined) })}>`;
  return label ? `<label class="f">${o.tip ? `<span>${esc(label)}${tip(o.tip)}</span>` : esc(label)}${input}</label>` : input;
}
export function selectIn(label: string, id: string, key: string, value: string | number, opts: [string | number, string][], o: { t?: string; aria?: string; cls?: string; tip?: string } = {}) {
  const sel = `<select${at({ ...bind(id, key, o.t || "str"), "aria-label": o.aria || label, class: o.cls })}>${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(value) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  return label ? `<label class="f"><span>${esc(label)}${o.tip ? tip(o.tip) : ""}</span>${sel}</label>` : sel;
}
export const checkIn = (label: string, id: string, key: string, on: boolean, o: { disabled?: boolean; title?: string } = {}) =>
  `<label class="toggle"${at({ title: o.title })}><input type="checkbox"${at({ ...bind(id, key, "bool"), checked: on, disabled: o.disabled })}> ${esc(label)}</label>`;
export const tip = (t: string) => `<span class="tip" tabindex="0" role="note" aria-label="${esc(t)}" data-tip="${esc(t)}">i</span>`;
export const button = (label: string, a: Attrs, cls = "ghost") => `<button type="button" class="${cls}"${at(a)}>${esc(label)}</button>`;

/** A card's frame: one section with a header; its body is the card's own. */
/** Folded sections: each remembers whether it's open (by key) for the page's life, and a folded one's content isn't built at all until
 *  it's opened (the page draws it then). `def` is the state before anyone touches it. */
const folds = new Map<string, boolean>();
export const foldOpen = (key: string, def = false) => folds.get(key) ?? def;
export const setFold = (key: string, open: boolean) => { folds.set(key, open); };
export function fold(key: string, summary: string, body: () => string, o: { cls?: string; def?: boolean; attrs?: string; sumCls?: string } = {}) {
  const open = foldOpen(key, o.def);
  return `<details data-fold="${esc(key)}"${o.cls ? ` class="${o.cls}"` : ""}${o.attrs || ""}${open ? " open" : ""}><summary${o.sumCls ? ` class="${o.sumCls}"` : ""}>${summary}</summary>${open ? body() : ""}</details>`;
}
/** Long tables draw only the rows near the screen (and a margin): `rows` are the rows' HTML (each `<tr data-row>`), the rest are two
 *  spacer rows of the estimated height. The page (main.ts) moves each table's window as you scroll and redraws its card or panel. */
export const VBUF = 30;
const vwin = new Map<string, { start: number; end: number; h: number }>();
export const vwinOf = (key: string) => vwin.get(key);
export const setVwin = (key: string, w: { start: number; end: number; h: number }) => { vwin.set(key, w); };
export function vbody(key: string, rows: string[], cols: number, h0 = 44) {
  const w = vwin.get(key) || { start: 0, end: 2 * VBUF, h: h0 }, n = rows.length, s = Math.max(0, Math.min(w.start, n)), e = Math.min(n, Math.max(w.end, s));
  const sp = (px: number, at: string) => px > 0 ? `<tr class="vsp" data-row="${at}" aria-hidden="true"><td colspan="${cols}" style="height:${Math.round(px)}px;padding:0;border:0"></td></tr>` : "";
  return `<tbody data-vt="${esc(key)}" data-n="${n}" data-s="${s}" data-e="${e}">${sp(s * w.h, "_top")}${rows.slice(s, e).join("")}${sp((n - e) * w.h, "_end")}</tbody>`;
}
export const frame = (id: string, title: string, head: string, body: string) =>
  `<section class="card" id="card-${esc(id)}" data-card="${esc(id)}"><header><h2>${esc(title)}</h2>${head}</header>${body}</section>`;

/** The sizing policies a design can assign: built-ins (assets/policies.js) and the user's own from this browser. */
export interface PolicyOption { id: string; name: string; builtin: boolean; version: number; tierMode: string; values: Record<string, number | string | boolean>; note?: string }
export interface PolicyLib { list(): PolicyOption[]; assign(id: string): PolicyAssign | null }

/** What every card and panel gets: the design, its result and the policy library. */
export interface View { d: Design; r: Result; lib: PolicyLib }
export interface Card { id: string; title: string; render(v: View): string; act?(v: View, action: string, el: HTMLElement): void }
export interface Panel { id: string; render(v: View): string }

/** A Sizing policy select: Inherit (what it inherits) plus every policy; the value is the policy id. */
export function policySelect(v: View, id: string, current: PolicyAssign | null | undefined, inherits: string, aria: string) {
  const list = v.lib.list(), cur = current ? current.id : "";
  const known = !current || list.some(p => p.id === current.id);
  return `<select${at({ ...bind(id, "policy", "policy"), "aria-label": aria, class: current ? "polsel ovr" : "polsel" })}><option value=""${cur ? "" : " selected"}>Inherit (${esc(inherits)})</option>`
    + (known ? "" : `<option value="${esc(cur)}" selected>${esc(current!.name)} (as saved)</option>`)
    + list.map(p => `<option value="${esc(p.id)}"${p.id === cur ? " selected" : ""}>${esc(p.name)}</option>`).join("") + `</select>`;
}
