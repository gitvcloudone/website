// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Small HTML helpers the cards share. Every control names what it changes, and main.ts turns that into an operation (ops.ts):
//   data-id + data-key (+ data-t: int, num, str, bool, policy, nic) on inputs and selects: { op: "update", id, values: { key: value } }
//   data-add="<kind>" (+ data-to, data-template) on buttons: { op: "add", ... }; data-remove="<id>": { op: "remove", id }
//   data-act="<card id>:<action>" on buttons: the card's own action (open a file, start again)
                                                        
                                          

export const esc = (s         ) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] );
export const nf = (x        , dp = 0) => isFinite(x) ? x.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp }) : "∞";

                                                                   
const at = (a       ) => Object.entries(a).filter(([, v]) => v !== undefined && v !== false).map(([k, v]) => v === true ? ` ${k}` : ` ${k}="${esc(v)}"`).join("");
const bind = (id        , key        , t        ) => ({ "data-id": id, "data-key": key, "data-t": t });

export function numIn(label        , id        , key        , value        , o                                                                                                              = {}) {
  const input = `<input type="number"${at({ ...bind(id, key, o.t || "num"), min: o.min, max: o.max, step: o.step, value, "aria-label": o.aria, class: o.cls })}>`;
  return label ? `<label class="f"><span>${esc(label)}${o.tip ? tip(o.tip) : ""}</span>${input}</label>` : input;
}
export function textIn(label        , id        , key        , value        , o                                                                                    = {}) {
  const input = `<input type="text"${at({ ...bind(id, key, "str"), value, placeholder: o.placeholder, maxlength: o.max || 60, class: o.cls, "aria-label": o.aria || (o.tip ? label : undefined) })}>`;
  return label ? `<label class="f">${o.tip ? `<span>${esc(label)}${tip(o.tip)}</span>` : esc(label)}${input}</label>` : input;
}
export function selectIn(label        , id        , key        , value                 , opts                             , o                                                            = {}) {
  const sel = `<select${at({ ...bind(id, key, o.t || "str"), "aria-label": o.aria || label, class: o.cls })}>${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(value) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  return label ? `<label class="f"><span>${esc(label)}${o.tip ? tip(o.tip) : ""}</span>${sel}</label>` : sel;
}
export const checkIn = (label        , id        , key        , on         , o                                         = {}) =>
  `<label class="toggle"${at({ title: o.title })}><input type="checkbox"${at({ ...bind(id, key, "bool"), checked: on, disabled: o.disabled })}> ${esc(label)}</label>`;
export const tip = (t        ) => `<span class="tip" tabindex="0" role="note" aria-label="${esc(t)}" data-tip="${esc(t)}">i</span>`;
export const button = (label        , a       , cls = "ghost") => `<button type="button" class="${cls}"${at(a)}>${esc(label)}</button>`;

/** A card's frame: one section with a header; its body is the card's own. */
export const frame = (id        , title        , head        , body        ) =>
  `<section class="card" id="card-${esc(id)}" data-card="${esc(id)}"><header><h2>${esc(title)}</h2>${head}</header>${body}</section>`;

/** The sizing policies a design can assign: built-ins (assets/policies.js) and the user's own from this browser. */
                                                                                                                                                                                 
                                                                                              

/** What every card and panel gets: the design, its result and the policy library. */
                                                              
                                                                                                                                  
                                                              

/** A Sizing policy select: Inherit (what it inherits) plus every policy; the value is the policy id. */
export function policySelect(v      , id        , current                                 , inherits        , aria        ) {
  const list = v.lib.list(), cur = current ? current.id : "";
  const known = !current || list.some(p => p.id === current.id);
  return `<select${at({ ...bind(id, "policy", "policy"), "aria-label": aria, class: current ? "polsel ovr" : "polsel" })}><option value=""${cur ? "" : " selected"}>Inherit (${esc(inherits)})</option>`
    + (known ? "" : `<option value="${esc(cur)}" selected>${esc(current .name)} (as saved)</option>`)
    + list.map(p => `<option value="${esc(p.id)}"${p.id === cur ? " selected" : ""}>${esc(p.name)}</option>`).join("") + `</select>`;
}
