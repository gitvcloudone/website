// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Patch the page instead of rebuilding it. Each card and panel keeps the HTML it was last drawn from; on a change only the ones whose
// HTML differs are touched, and those are patched in place: elements that are still there are kept (so focus, the cursor, scroll
// position and what's folded stay as they are) and only changed attributes, text and children are written. Children are matched by
// a key when they have one (id, or the data-* attribute that names what they hold), else by position.

const KEYS = ["id", "data-row", "data-net", "data-fold", "data-cl", "data-dom", "data-inst", "data-fleet", "data-host", "data-site", "data-clrow", "data-arr"];
const keyOf = (n      )         => {
  if (n.nodeType !== 1) return "";
  const e = n           ;
  for (const k of KEYS) { const v = e.getAttribute(k); if (v) return `${e.tagName}|${k}=${v}`; }
  const id = e.getAttribute("data-id"), key = e.getAttribute("data-key");
  return id && key ? `${e.tagName}|${id}|${key}|${e.getAttribute("data-f") || ""}|${e.getAttribute("data-cl") || ""}` : "";
};

/** Make element `a` (on the page) look like element `b` (freshly parsed), keeping `a` and every child that can be kept. */
function morphEl(a         , b         ) {
  // nothing to do when it's already the same (the browser compares natively; most of a changed card is unchanged)
  if (a.isEqualNode(b)) return;
  // a dropdown whose list is open is left alone (changing it closes the list); it catches up once the list closes
  if (a instanceof HTMLSelectElement) { if (listOpen(a)) { hold(a, b); return; } held.delete(a); }
  // attributes: a folded section keeps the open state the person gave it; a field being typed in keeps its value
  const det = a.tagName === "DETAILS", aa = a.attributes, ba = b.attributes;
  for (let k = aa.length - 1; k >= 0; k--) { const n = aa[k].name; if (!b.hasAttribute(n) && !(det && n === "open")) a.removeAttribute(n); }
  for (let k = 0; k < ba.length; k++) { const { name, value } = ba[k]; if (a.getAttribute(name) !== value && !(det && name === "open")) a.setAttribute(name, value); }
  if (a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement) {
    const nb = b                    ;
    if (a instanceof HTMLInputElement && (a.type === "checkbox" || a.type === "radio")) { if (a.checked !== nb.hasAttribute("checked")) a.checked = nb.hasAttribute("checked"); }
    else { const want = a instanceof HTMLTextAreaElement ? nb.textContent ?? "" : nb.getAttribute("value") ?? ""; if (a !== document.activeElement && a.value !== want) a.value = want; }
    return;
  }
  if (a instanceof HTMLSelectElement) {
    morphChildren(a, b);
    const sel = (b                     ).querySelector("option[selected]")                            , want = sel ? sel.value : (b.querySelector("option")                            )?.value ?? "";
    if (a.value !== want) a.value = want;
    return;
  }
  morphChildren(a, b);
}

function morphChildren(a         , b         ) {
  const bk = Array.from(b.childNodes);
  let byKey                                = null;   // the page's keyed children, looked up when one has moved
  for (let i = 0; i < bk.length; i++) {
    const nb = bk[i], cur = a.childNodes[i]                         , k = keyOf(nb);
    let match                        = cur;
    if (k && (!cur || keyOf(cur) !== k)) {
      if (!byKey) { byKey = new Map(); for (let j = 0; j < a.childNodes.length; j++) { const c = a.childNodes[j], ck = keyOf(c); if (ck && !byKey.has(ck)) byKey.set(ck, c); } }
      match = byKey.get(k); if (match) { byKey.delete(k); if (match !== cur) a.insertBefore(match, cur || null); }
    }
    if (match && same(match, nb)) {
      if (match.nodeType === 1) morphEl(match           , nb           );
      else if (match.nodeValue !== nb.nodeValue) match.nodeValue = nb.nodeValue;
    } else a.insertBefore(nb, a.childNodes[i] || null);
  }
  while (a.childNodes.length > bk.length) a.removeChild(a.lastChild );
}
/** Is this dropdown's list open? (Browsers without :open: while it has focus.) */
export function listOpen(s                   )          {
  try { return s.matches(":open"); } catch { return s === document.activeElement; }
}
const held = new WeakMap                            ();   // a dropdown's newest markup, waiting for its list to close
function hold(a                   , b         ) {
  const waiting = held.has(a); held.set(a, b); if (waiting) return;
  const check = () => { const nb = held.get(a); if (!nb || !a.isConnected) { held.delete(a); return; }
    if (listOpen(a)) { setTimeout(check, 150); return; }
    held.delete(a); morphEl(a, nb); };
  setTimeout(check, 150);
}
const same = (x      , y      ) => x.nodeType === y.nodeType && (x.nodeType !== 1 || ((x           ).tagName === (y           ).tagName && keyOf(x) === keyOf(y)));

/** After a change was refused: fields show the design's values again (a patch leaves fields whose markup didn't change alone). */
export function resetFields(host             ) {
  for (const x of host.querySelectorAll                  ("input:not([type=checkbox]):not([type=radio]):not([type=file])")) if (x.value !== x.defaultValue) x.value = x.defaultValue;
  for (const x of host.querySelectorAll                  ("input[type=checkbox]")) if (x.checked !== x.defaultChecked) x.checked = x.defaultChecked;
  for (const x of host.querySelectorAll                   ("select")) { const o = x.querySelector                   ("option[selected]") || x.options[0]; if (o && x.value !== o.value) x.value = o.value; }
}

const drawn = new Map                ();   // each section's HTML as last drawn
/** Draw a list of sections (cards or panels) into a container: unchanged ones are left alone, changed ones patched, new ones added. */
export function drawSections(host             , list                                       ) {
  const ids = new Set(list.map(x => x.id));
  for (const el of [...host.children]) if (!ids.has(el.id)) { el.remove(); drawn.delete(el.id); }
  let prev                 = null;
  for (const { id, html } of list) {
    let el = host.querySelector             (`:scope > #${CSS.escape(id)}`);
    if (html === null && !el) continue;   // not drawn yet and not asked for now
    if (html !== null && (!el || drawn.get(id) !== html)) {
      const t = document.createElement("template"); t.innerHTML = html;
      const nb = t.content.firstElementChild                      ;
      if (!nb) continue;
      if (el && el.tagName === nb.tagName) morphEl(el, nb); else { if (el) el.replaceWith(nb); else host.insertBefore(nb, prev ? prev.nextSibling : host.firstChild); el = nb; }
      drawn.set(id, html);
    }
    if (!el) continue;
    if (el.previousElementSibling !== prev) host.insertBefore(el, prev ? prev.nextSibling : host.firstChild);
    prev = el;
  }
}
/** Patch an element's contents to this HTML (for the page's fixed parts: menu, header buttons, tabs, toolbars). Elements that are
 *  still there are kept, so a click that has started on one isn't lost when it redraws, and an open dropdown stays open. */
export function patchInner(el         , html        ) {
  const t = document.createElement("template"); t.innerHTML = html;
  morphChildren(el, t.content                      );
}
/** Forget what was drawn (after the page's content was replaced some other way). */
export const forgetDrawn = () => drawn.clear();
