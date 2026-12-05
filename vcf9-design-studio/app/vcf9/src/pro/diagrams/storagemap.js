// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Storage diagram: what each cluster stores on, per site. Each cluster's principal storage (vSAN ESA or OSA with its policy, or a storage
// system) and its external datastores, joined to the storage systems at the site, which show their effective capacity (usable × data
// reduction), what the clusters take and what's left, and how they connect (the Ethernet fabric, or Fibre Channel SAN A and B). A
// stretched cluster spans its two sites with site mirroring and its witness. Zoom in for capacities, then datastore names and the
// storage networks.
                                                   
import { visible } from "./types.js";
                                        
import { esc, nf } from "../../ui.js";
import { siteAt, site2At, arraySite, arrayName, arrayPorts, walk, CONTROLLERS } from "../../design.js";
                                                  
import { PAGE, PRINT, layout } from "../../network.js";
                                                
import { plan, netsOfCluster } from "../../ipplan.js";
import { objectNames } from "../../objects.js";
import { STORAGE_PROTOCOLS } from "../../../../engine/src/knowledge.js";
import { FAM_PRINT } from "./logical.js";
                                        

const PAD = 24, COLW = 600, CG = 48, AW = 270, AH = 92;
const FONT = `"Clarity City", "Segoe UI", Arial, sans-serif`;
const cut = (s        , n        ) => s.length > n ? s.slice(0, n - 1) + "…" : s;
const n1 = (x        ) => nf(Math.round(x * 10) / 10);

export const storagemap          = {
  id: "storage", title: "Storage",
  layers: [
    { id: "overview", name: "Storage", minZoom: 0, hint: "each cluster's principal storage and external datastores, and the storage systems at each site" },
    { id: "capacity", name: "Capacity", minZoom: 1.1, hint: "raw, usable and effective capacity, what's taken and what's left" },
    { id: "names", name: "Names and networks", minZoom: 1.7, hint: "datastore names and the storage networks' VLANs and subnets" },
  ],
  draw: (v, c) => draw(v, c),
};

function draw({ d, r }      , c         )         {
  const C          = c.print ? PRINT : PAGE, L = layout(d, r), P = plan(d, r, L), OBJ = objectNames(d);
  const fam = (k     ) => c.print ? FAM_PRINT[k] : `var(--fam-${k}, ${FAM_PRINT[k]})`;
  const cap = c.on("capacity"), nm = c.on("names"), st = fam("stor");
  const T = (x        , y        , s        , o                                                                = {}) =>
    `<text x="${x}" y="${y}" font-family='${FONT}' font-size="${o.size || 11}"${o.w ? ` font-weight="${o.w}"` : ""}${o.anchor ? ` text-anchor="${o.anchor}"` : ""} fill="${o.fill || C.ink}">${esc(s)}</text>`;
  const R = (x        , y        , w        , h        , o                                                                                           = {}) =>
    (o.fo !== undefined && o.fill !== "none" ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 4}" fill="${C.panel}"/>` : "") + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 4}" fill="${o.fill || C.panel}"${o.fo !== undefined ? ` fill-opacity="${o.fo}"` : ""} stroke="${o.stroke || C.line}" stroke-width="${o.sw || 1.2}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}/>`;
  const byCl = new Map(r.clusters.map(x => [x.id, x])), arrOut = new Map(r.arrays.map(a => [a.id, a]));
  const label = (o            ) => `${o.kind === "mgmt" ? "Management" : o.domain.split(" · ").pop()} · ${o.name.split("-").pop()}`;
  const dsNames = new Map                  (); for (const row of OBJ.rows) if (row.clusterId && row.kind.startsWith("Datastore")) dsNames.set(row.clusterId, [...(dsNames.get(row.clusterId) || []), row.name]);

  // ---------- columns: sites with clusters or storage systems, then witness sites with a witness ----------
  const sitesOf = new Map                  ();
  for (const w of walk(d)) { const o = byCl.get(w.cl.id); if (!o) continue; const s1 = siteAt(d, w.fleet, w.inst, w.dom, w.cl); sitesOf.set(o.id, o.stretched ? [s1, site2At(d, s1, w.cl) || s1] : [s1]); }
  const used = new Set([...[...sitesOf.values()].flat(), ...d.arrays.map(a => arraySite(d, a))]);
  const cols = [...d.sites.filter(s => !s.witness && used.has(s.id)), ...d.sites.filter(s => s.witness && r.witnesses.some(w => w.site === s.id))];
  const ci = new Map(cols.map((s, i) => [s.id, i])), cx = (i        ) => PAD + i * (COLW + CG);
  const W = Math.max(900, PAD * 2 + cols.length * COLW + Math.max(0, cols.length - 1) * CG);
  const out           = [], top = 50;
  let y = top + 34;

  // a cluster box: its principal storage and policy, its external datastores; capacity and names as you zoom in
  const clusterLines = (o            ) => {
    const a = o.vsan ? undefined : d.arrays.find(x => x.id === o.principal);
    const lines                                                                          = [
      { t: o.vsan ? `${o.arch === "osa" ? "vSAN OSA" : "vSAN ESA"} · ${o.protection}${o.fd ? ` · ${o.fd} fault domains` : ""}` : `Principal: ${a ? `${arrayName(a)} (${STORAGE_PROTOCOLS[a.protocol].label})` : "no storage system yet"}`, col: st, w: 600 },
    ];
    if (o.vsan) lines.push({ t: `${n1(o.rawTiB)} TiB raw · ${n1(o.usableTiB)} TiB usable after the policy and reserves`, layer: "capacity" });
    else lines.push({ t: `takes ${n1(o.extTiB)} TiB of ${a ? arrayName(a) : "the storage system"}`, layer: "capacity" });
    for (const x of o.ext || []) { const ea = d.arrays.find(z => z.id === x.array); lines.push({ t: `External datastore on ${ea ? arrayName(ea) : "a storage system"} · ${nf(x.tib)} TiB`, col: st }); }
    const ns = netsOfCluster(P.nets, o.id).filter(n => n.kind === "vsan" || n.kind === "ipstor");
    // one line per kind and site (a network per rack with Layer 3 at the leaf shows as a count)
    const grp = new Map                   (); for (const n of ns) { const k = `${n.kind}|${n.site}`; grp.set(k, [...(grp.get(k) || []), n]); }
    for (const g of grp.values()) { const n = g[0], vl = [...new Set(g.map(x => x.vlan ? `VLAN ${x.vlan}` : "VLAN to plan"))].join(", ");
      lines.push({ t: `${n.kind === "vsan" ? "vSAN" : "IP storage"} network${o.stretched ? ` (${n.siteName})` : ""} · ${vl} · ${g.length > 1 ? `${g.length} subnets, one per rack group` : n.cidr || "to plan"}`, layer: "names" }); }
    for (const s of dsNames.get(o.id) || []) lines.push({ t: s, layer: "names" });
    return lines;
  };
  const drawCluster = (o            , x        , y0        , w        , lines                                 , extra = "") => {
    const h = 30 + lines.length * 13 + 8, col = o.kind === "mgmt" ? fam("infra") : C.wld;
    const s = [`<g data-jump="fleet" data-el="cl:${esc(o.id)}"><title>${esc(`${o.name} · ${o.storage}`)}</title>`, R(x, y0, w, h, { fill: col, fo: 0.04, stroke: col, sw: 1.3, rx: 3 }),
      T(x + 10, y0 + 18, label(o), { size: 11, w: 600, fill: col }), T(x + w - 10, y0 + 18, `${nf(o.hosts)} hosts${extra}`, { size: 9.5, anchor: "end" })];
    const deep = visible(c, x, y0, w, h);
    lines.forEach((l, i) => { const ly = y0 + 34 + i * 13;
      if (!l.layer || (l.layer === "capacity" ? cap : nm) && deep) s.push(T(x + 10, ly, cut(l.t, Math.floor((w - 20) / 5.1)), { size: 9, w: l.w, fill: l.col || C.muted }));
      else s.push(`<rect x="${x + 10}" y="${ly - 7}" width="${Math.round((w - 20) * (0.4 + ((i * 37) % 40) / 100))}" height="4" rx="2" fill="${C.line}" fill-opacity=".7"/>`); });
    s.push("</g>"); return { s: s.join(""), h };
  };

  // where each cluster's box ends up, for the lines to its storage systems
  const at = new Map                                                          ();
  // stretched clusters first, each over its two sites
  // each column fills from the top: a stretched cluster takes its two columns from the lower of them; a site with neither starts at the top
  const ys = cols.map(() => y);
  for (const o of r.clusters.filter(x => x.stretched)) {
    const ss = sitesOf.get(o.id) || [], a = ci.get(ss[0]) ?? 0, b = ci.get(ss[1]) ?? a, lo = Math.min(a, b), hi = Math.max(a, b);
    const wp = r.witnesses.find(w => w.id === o.id), ws = d.sites.find(s => s.id === wp?.site);
    const lines = [...clusterLines(o), { t: `Site mirroring between ${cols[lo]?.name || ""} and ${cols[hi]?.name || ""} · vSAN witness ${ws ? `at ${ws.name}${wp?.on ? ` on ${wp.on}` : ""}` : "not placed yet"}`, col: st }];
    const by = Math.max(...ys.slice(lo, hi + 1)), x = cx(lo) + 12, w = cx(hi) + COLW - 12 - x, b0 = drawCluster(o, x, by, w, lines, ` (${nf(Math.floor(o.hosts / 2))} + ${nf(Math.ceil(o.hosts / 2))})`);
    out.push(b0.s); at.set(o.id, [{ x, y: by, w, h: b0.h }]);
    // its witness, level with it in the witness site's column
    const wi = ws ? ci.get(ws.id) : undefined;
    if (wi !== undefined && cols[wi].witness) { const wx = cx(wi) + 12, ww = COLW - 24; out.push(`<line x1="${x + w}" y1="${by + 20}" x2="${wx}" y2="${by + 20}" stroke="${st}" stroke-width="1.2" stroke-dasharray="4 3"/>`, R(wx, by + 4, ww, 34, { fill: st, fo: 0.08, stroke: st, dash: "4 3", rx: 3 }), T(wx + 10, by + 25, `vSAN witness for ${o.name} · ${wp?.size || ""}`, { size: 9.5, w: 600, fill: st })); }
    for (let k = lo; k <= hi; k++) ys[k] = by + b0.h + 12;
    if (wi !== undefined && cols[wi].witness) ys[wi] = Math.max(ys[wi], by + 46);
  }
  // then each site's own clusters, stacked
  for (const o of r.clusters.filter(x => !x.stretched)) {
    const i = ci.get((sitesOf.get(o.id) || [""])[0]); if (i === undefined) continue;
    const x = cx(i) + 12, w = COLW - 24 - Math.min(6, d.arrays.length) * 8, b0 = drawCluster(o, x, ys[i], w, clusterLines(o));
    out.push(b0.s); at.set(o.id, [{ x, y: ys[i], w, h: b0.h }]); ys[i] += b0.h + 10;
  }
  y = Math.max(y, ...ys) + 16;
  // the storage systems at each site, and a line from each cluster that uses one (solid: principal; dashed: an external datastore)
  const arrY = y; let maxY = y;
  cols.forEach((S, i) => {
    if (S.witness) return;
    const here = d.arrays.filter(a => arraySite(d, a) === S.id);
    if (!here.length) { out.push(T(cx(i) + 12, arrY + 18, "No external storage at this site", { size: 9.5, fill: C.muted })); return; }
    here.forEach((a, j) => {
      const ax = cx(i) + 12 + (j % 2) * (AW + 36), ay = arrY + Math.floor(j / 2) * (AH + 16), ro = arrOut.get(a.id), ip = !!STORAGE_PROTOCOLS[a.protocol].ip, fc = !ip;
      out.push(`<g data-jump="storage" data-el="arr:${esc(a.id)}">`, R(ax, ay, AW, AH, { fill: st, fo: 0.08, stroke: st, sw: 1.5, rx: 3 }),
        T(ax + 10, ay + 18, cut(arrayName(a), 30), { size: 11, w: 600, fill: st }), T(ax + AW - 10, ay + 18, STORAGE_PROTOCOLS[a.protocol].label, { size: 9, anchor: "end", fill: C.muted }),
        T(ax + 10, ay + 34, `${fc ? "Fibre Channel SAN A and B" : ip ? "IP storage over the fabric (ToR A and B)" : ""} · ${arrayPorts(a)} ports${a.controllers ? ` · ${a.controllers === "aa" ? "active/active" : "ALUA"}` : ""}`, { size: 8.5, fill: C.muted }));
      if (cap && ro && !(a.usableTiB > 0)) out.push(T(ax + 10, ay + 52, "Capacity not entered: type its usable TiB in Storage", { size: 9, fill: C.muted }), T(ax + 10, ay + 67, `${n1(ro.usedTiB)} TiB taken`, { size: 9, w: 600 }));
      else if (cap && ro) out.push(T(ax + 10, ay + 52, `${n1(a.usableTiB)} TiB usable × ${a.reduction}:1 = ${n1(ro.effectiveTiB)} TiB effective`, { size: 9 }), T(ax + 10, ay + 67, `${n1(ro.usedTiB)} TiB taken · ${n1(ro.leftTiB)} TiB left`, { size: 9, w: 600, fill: ro.leftTiB < 0 ? "#c21d00" : C.ink }));
      // a bar of what's taken
      if (ro && ro.effectiveTiB > 0) { const f = Math.max(0, Math.min(1, ro.usedTiB / ro.effectiveTiB)); out.push(`<rect x="${ax + 10}" y="${ay + 76}" width="${AW - 20}" height="6" rx="3" fill="${C.line}"/><rect x="${ax + 10}" y="${ay + 76}" width="${(AW - 20) * f}" height="6" rx="3" fill="${ro.usedTiB > ro.effectiveTiB ? "#c21d00" : st}"/>`); }
      out.push("</g>");
      // lines in from the clusters, each on its own lane down the column's right edge
      const lane = cx(i) + COLW - 10 - (d.arrays.indexOf(a) % 6) * 8;
      for (const o of r.clusters) {
        const principal = o.principal === a.id, ext = o.ext?.some(x => x.array === a.id); if (!principal && !ext) continue;
        const bx = at.get(o.id)?.[0]; if (!bx) continue;
        const sy = bx.y + 20 + (principal ? 0 : 8), ex = ax + AW / 2 + (principal ? -10 : 10);
        // a box wider than the lane (a stretched cluster) is left from its bottom edge instead
        const path = bx.x + bx.w > lane ? `M ${lane} ${bx.y + bx.h} V ${ay - 8} H ${ex} V ${ay}` : `M ${bx.x + bx.w} ${sy} H ${lane} V ${ay - 8} H ${ex} V ${ay}`;
        out.push(`<path d="${path}" fill="none" stroke="${st}" stroke-width="1.3"${principal ? "" : ` stroke-dasharray="5 3"`}/><circle cx="${ex}" cy="${ay}" r="2" fill="${st}"/>`);
      }
      maxY = Math.max(maxY, ay + AH);
    });
  });
  y = maxY + 30;
  // site columns behind everything, the legend under
  const bg = cols.map((S, i) => `${R(cx(i), top, COLW, y - top, { fill: "none", stroke: C.muted, dash: "6 4", rx: 0 })}${T(cx(i) + 12, top + 20, `${S.name}${S.witness && !/witness/i.test(S.name) ? " · witness site" : ""}`, { size: 13 })}`).join("");
  const leg = `<line x1="${PAD}" y1="${y + 6}" x2="${PAD + 30}" y2="${y + 6}" stroke="${st}" stroke-width="1.3"/>${T(PAD + 36, y + 10, "principal storage", { size: 9.5, fill: C.muted })}<line x1="${PAD + 160}" y1="${y + 6}" x2="${PAD + 190}" y2="${y + 6}" stroke="${st}" stroke-width="1.3" stroke-dasharray="5 3"/>${T(PAD + 196, y + 10, "external datastore", { size: 9.5, fill: C.muted })}`;
  if (!cols.length) out.push(T(W / 2, top + 80, "No clusters yet: add a fleet in Fleet design.", { anchor: "middle", fill: C.muted }));
  const H = y + 26;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Storage design"><rect width="${W}" height="${H}" fill="${C.panel}"/>${T(PAD, 30, "Storage design", { size: 16, w: 600 })}${T(W - PAD, 30, `${nf(r.clusters.filter(x => x.vsan).length)} vSAN clusters · ${nf(d.arrays.length)} storage systems`, { anchor: "end", size: 11, fill: C.muted })}${bg}${out.join("")}${leg}</svg>`;
}
