// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Disaster recovery diagram: the sites in the design's protections as columns. Each column holds the Protection and Recovery appliances
// of the vCenters there, then its protected and recovery clusters; each protection is an arrow from a protected cluster to its recovery
// cluster (solid: warm standby; dashed: pilot light), numbered, with its method and RPO in the protected cluster's box. A recovery cluster
// shows everything landing on it (fan-in) and whether it has the hosts. Zoom in for RPO, RTO and sizes, then names, addresses and the
// replication networks. Clicking a protection opens it in Disaster recovery; an appliance opens its addresses.
                                                   
import { visible } from "./types.js";
                                        
import { esc, nf } from "../../ui.js";
import { drOf, find } from "../../design.js";
import { PAGE, PRINT, layout } from "../../network.js";
                                                
import { plan } from "../../ipplan.js";
import { PNR } from "../../../../engine/src/knowledge.js";
import { FAM_PRINT } from "./logical.js";
                                        

const PAD = 24, COLW = 380, CG = 180, LH = 13;
const FONT = `"Clarity City", "Segoe UI", Arial, sans-serif`;
const cut = (s        , n        ) => s.length > n ? s.slice(0, n - 1) + "…" : s;

export const drmap          = {
  id: "dr", title: "Disaster recovery",
  layers: [
    { id: "overview", name: "Protections", minZoom: 0, hint: "what is protected, where it recovers, and the Protection and Recovery appliances" },
    { id: "detail", name: "Recovery detail", minZoom: 1.1, hint: "RPO and RTO, VMs, hosts each recovery cluster needs, appliance sizes" },
    { id: "addresses", name: "Names and addresses", minZoom: 1.7, hint: "appliance names and addresses, and the vSphere Replication networks" },
  ],
  draw: (v, c) => draw(v, c),
};

function draw({ d, r }      , c         )         {
  const C          = c.print ? PRINT : PAGE, R0 = r.dr, D = drOf(d);
  const fam = (k     ) => c.print ? FAM_PRINT[k] : `var(--fam-${k}, ${FAM_PRINT[k]})`;
  const det = c.on("detail"), adr = c.on("addresses"), col = fam("sec"), wl = C.wld;
  const T = (x        , y        , s        , o                                                                = {}) =>
    `<text x="${x}" y="${y}" font-family='${FONT}' font-size="${o.size || 11}"${o.w ? ` font-weight="${o.w}"` : ""}${o.anchor ? ` text-anchor="${o.anchor}"` : ""} fill="${o.fill || C.ink}">${esc(s)}</text>`;
  const R = (x        , y        , w        , h        , o                                                                              = {}) =>
    (o.fo !== undefined ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${C.panel}"/>` : "") + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${o.fill || C.panel}"${o.fo !== undefined ? ` fill-opacity="${o.fo}"` : ""} stroke="${o.stroke || C.line}" stroke-width="${o.sw || 1.2}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}/>`;
  const head = (W        , sub        ) => `${T(PAD, 30, "Disaster recovery", { size: 16, w: 600 })}${T(W - PAD, 30, sub, { anchor: "end", size: 11, fill: C.muted })}`;
  if (!R0.protections.length) {
    const W = 760, H = 220;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Disaster recovery"><rect width="${W}" height="${H}" fill="${C.panel}"/>${head(W, "VCF Protection and Recovery")}${T(W / 2, 110, "No protections yet: add one in Disaster recovery.", { anchor: "middle", fill: C.muted })}</svg>`;
  }
  // every layer's lines count in each box's height, so the drawing keeps its size at every zoom; a deeper layer's lines show when it's on
  const P = plan(d, r, layout(d, r));
  const byCl = new Map(r.clusters.map(x => [x.id, x])), sn = (id        ) => d.sites.find(s => s.id === id)?.name || "Site not set";
  // columns: the sites in the protections, in the design's order
  const used = new Set(R0.protections.flatMap(p => [p.fromSite, p.toSite]));
  const cols = d.sites.filter(s => used.has(s.id)).map(s => s.id), ci = new Map(cols.map((s, i) => [s, i]));
  const cx = (i        ) => PAD + i * (COLW + CG);
  const W = PAD * 2 + cols.length * COLW + (cols.length - 1) * CG + (cols.length === 1 ? CG : 0);
  // each column's boxes: appliances by vCenter, then clusters (protected and recovery) at that site
  const siteOfCl = (id        ) => { const w = find(d, id); if (!w || !w.cl) return ""; const p = R0.protections.find(x => x.toId === id); return p ? p.toSite : R0.protections.find(x => x.fromIds.includes(id))?.fromSite || ""; };
  const vcSite = (domId        ) => { const p = R0.protections.find(x => byCl.get(x.toId)?.domId === domId); if (p) return p.toSite; const q = R0.protections.find(x => x.fromIds.some(id => byCl.get(id)?.domId === domId)); return q?.fromSite || ""; };
                                                                               
                                                                                                
  const boxes         = cols.map(() => []);
  const num = new Map(D.protections.map((p, i) => [p.id, i + 1]));
  for (const v of R0.vcenters) {
    const i = ci.get(vcSite(v.domId)); if (i === undefined) continue;
    const keys = P.addrs.filter(a => a.comp === "pnr" && a.owner === v.domId);
    const lines = [{ t: `Protection and Recovery · ${v.domain}`, w: 600, fill: col }, { t: `1 appliance${v.scaleOut ? ` + ${v.scaleOut} scale-out` : ""} with its vCenter, on ${v.cluster.split(" / ").pop()}`, size: 9.5 },
      { t: `${PNR.appliance[0]} vCPU · ${PNR.appliance[1]} GB · ~${PNR.appliance[2]} GB${v.scaleOut ? `; scale-out ${PNR.scaleOut[0]} vCPU · ${PNR.scaleOut[1]} GB each` : ""}`, size: 9, fill: C.muted, L: 1 },
      { t: `Paired with ${v.partners.join(", ")} · ${nf(v.vms)} VMs`, size: 9, fill: C.muted, L: 1 },
      ...keys.map(a => ({ t: `${(a.fqdn || "").split(".")[0] || a.component}${a.ip ? ` · ${a.ip}` : ""}`, size: 9, fill: C.muted, L: 2          }))]        ;
    boxes[i].push({ id: `vc:${v.domId}`, kind: "vc", lines, jump: keys.length ? `data-jump="ip" data-addr="${esc(JSON.stringify(keys.map(a => a.key).filter(Boolean)))}" data-label="${esc(`Protection and Recovery for ${v.domain}`)}"` : `data-jump="dr" data-el="sec:dr"`, h: 0 });
  }
  const clIds = [...new Set(R0.protections.flatMap(p => [...p.fromIds, p.toId]))];
  for (const id of clIds) {
    const o = byCl.get(id), i = ci.get(siteOfCl(id)); if (!o || i === undefined) continue;
    const out = R0.protections.filter(p => p.fromIds.includes(id)), tg = R0.targets.find(t => t.id === id);
    const lines       = [{ t: `${o.domain} / ${o.name.split("-").pop()}`, w: 600, fill: wl }, { t: `${nf(o.hosts)} hosts · ${o.storage}${adr ? ` · ${o.name}` : ""}`, size: 9, fill: C.muted }];
    for (const p of out) lines.push({ t: `${num.get(p.id)} → ${p.to.split(" · ").pop()}: ${p.method}, ${p.standby.toLowerCase()}`, size: 9.5 },
      { t: `   RPO ${p.rpo} min${p.rto ? ` · RTO ${p.rto} min` : ""} · ${nf(p.vms)} of ${nf(p.room)} VMs`, size: 9, fill: C.muted, L: 1 });
    if (tg) {
      lines.push({ t: `Recovers ${nf(tg.warm + tg.pilot)} VMs${tg.warm && tg.pilot ? ` (${nf(tg.warm)} warm, ${nf(tg.pilot)} pilot light)` : tg.pilot ? " (pilot light)" : " (warm standby)"}`, size: 9.5, w: 600 });
      lines.push(tg.status === "short" ? { t: `Not enough hosts: needs ${tg.need}, has ${tg.hosts}`, size: 9.5, fill: "#c21d00", w: 600 }
        : tg.status === "grow" ? { t: `Add ${tg.needAll - tg.hosts} host${tg.needAll - tg.hosts === 1 ? "" : "s"} at failover to run them all`, size: 9.5, fill: C.muted } : { t: "Has the hosts to run them", size: 9.5, fill: C.muted });
      lines.push({ L: 1, t: `Needs ${tg.need} hosts now, ${tg.needAll} to run all · room for ${nf(tg.room)} VMs${tg.replicaTiB ? ` · ${nf(Math.round(tg.replicaTiB))} TiB replicas on its storage system` : ""}`, size: 9, fill: C.muted });
    }
    boxes[i].push({ id: `cl:${id}`, kind: "cl", lines, jump: `data-jump="fleet" data-el="cl:${esc(id)}"`, h: 0 });
  }
  // stack each column (protected clusters before recovery ones keeps arrows short), then the arrows between them
  const top = 70; let H = top + 40;
  const at = new Map                                                        ();
  boxes.forEach((bs, i) => {
    let y = top + 34;
    bs.sort((a, b) => (a.kind === "vc" ? 0 : 1) - (b.kind === "vc" ? 0 : 1));
    for (const b of bs) { b.h = 16 + b.lines.length * LH + 6; b.y = y; at.set(b.id, { x: cx(i), y, w: COLW, h: b.h }); y += b.h + 16; }
    H = Math.max(H, y + 10);
  });
  const s           = [];
  cols.forEach((sid, i) => s.push(R(cx(i) - 10, top, COLW + 20, H - top, { fill: "none", stroke: C.muted, dash: "6 4" }), T(cx(i), top + 20, `${sn(sid)} · ${({ production: "production", recovery: "recovery", both: "production and recovery" }                          )[R0.sites.find(z => z.id === sid)?.role || ""] || ""}`, { size: 13 })));
  boxes.forEach(bs => bs.forEach(b => {
    const p = at.get(b.id) , stroke = b.kind === "vc" ? col : wl;
    s.push(`<g ${b.jump} class="hot"><title>${esc(b.lines.map(l => l.t.trim()).join(" · "))}</title>`, R(p.x, p.y, p.w, p.h, { fill: stroke, fo: 0.06, stroke, sw: 1.3 }));
    if (visible(c, p.x, p.y, p.w, p.h)) b.lines.forEach((l, k) => { const yy = p.y + 18 + k * LH;
      if (!l.L || (l.L === 1 ? det : adr)) s.push(T(p.x + 10, yy, cut(l.t, Math.floor(p.w / ((l.size || 11) * 0.56))), { size: l.size || 11, w: l.w, fill: l.fill }));
      else s.push(`<rect x="${p.x + 10}" y="${yy - 6}" width="${Math.min(p.w - 20, l.t.length * 4)}" height="3.5" rx="1.7" fill="${C.line}" fill-opacity=".6"/>`); });
    s.push("</g>");
  }));
  // arrows: from the protected cluster's side facing the recovery cluster to the recovery cluster, through the gap between columns
  const lane = new Map                ();
  // where each arrow ends: one arrow into a cluster lands level with where it leaves, so it's straight when the boxes allow; several
  // into one cluster spread down its side
  const arrows = R0.protections.flatMap(p => p.fromIds.map(id => ({ p, id }))).filter(a => at.has(`cl:${a.id}`) && at.has(`cl:${a.p.toId}`));
  const into = new Map                (); for (const a of arrows) into.set(a.p.toId, (into.get(a.p.toId) || 0) + 1);
  const seen = new Map                ();
  for (const { p, id } of arrows) {
    const f = at.get(`cl:${id}`) , t = at.get(`cl:${p.toId}`) ;
    const k = num.get(p.id) || 0, same = Math.abs(f.x - t.x) < 1, right = same || t.x > f.x, dash = p.standby === "Pilot light" ? "6 4" : "";
    const n = into.get(p.toId) || 1, j = seen.get(p.toId) || 0; seen.set(p.toId, j + 1);
    const x1 = right ? f.x + f.w : f.x, x2 = same ? t.x + t.w : right ? t.x : t.x + t.w, y1 = f.y + Math.min(f.h / 2, 24);
    const y2 = n > 1 ? t.y + 14 + (t.h - 28) * (j + 0.5) / n : y1 >= t.y + 10 && y1 <= t.y + t.h - 10 && !same ? y1 : t.y + Math.min(t.h / 2, 24);
    const dir = same ? -1 : right ? 1 : -1, straight = Math.abs(y1 - y2) < 0.5;
    const gi = Math.round((Math.min(f.x, t.x) - PAD) / (COLW + CG)), used0 = lane.get(gi) || 0; lane.set(gi, used0 + 1);
    const lx = same ? x1 + 40 + used0 * 12 : straight ? (x1 + x2) / 2 : (right ? x1 + CG / 2 : x1 - CG / 2) + ((used0 % 5) - 2) * 12;
    s.push(`<g data-jump="dr" data-el="pr:${esc(p.id)}" class="hot"><title>${esc(`${k}: ${p.from} to ${p.to} · ${p.method} · ${p.standby} · RPO ${p.rpo} min`)}</title>`,
      `<path d="${straight ? `M ${x1} ${y1} H ${x2 + dir * 8}` : `M ${x1} ${y1} H ${lx} V ${y2} H ${x2 + dir * 8}`}" fill="none" stroke="${col}" stroke-width="1.6"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`,
      `<path d="M ${x2} ${y2} l ${-8 * dir} -4.5 v 9 z" fill="${col}"/>`,
      `<circle cx="${lx}" cy="${(y1 + y2) / 2}" r="8" fill="${C.panel}" stroke="${col}"/>`, T(lx, (y1 + y2) / 2 + 3.5, String(k), { size: 9, w: 600, anchor: "middle", fill: col }), "</g>");
  }
  // vSphere Replication networks (its own network on the hosts) and the legend
  let y = H + 10;
  { const nets = P.nets.filter(n => n.kind === "vr");
    if (nets.length) { s.push(T(PAD, y + 12, "vSphere Replication networks", { size: 11.5, w: 600 }), T(PAD + 200, y + 12, adr ? "" : "zoom in for VLANs and subnets", { size: 9, fill: C.muted })); y += 20;
      nets.forEach(n => { s.push(`<g data-jump="ip" data-gt="nets" data-label="${esc(n.name)}"><title>${esc(n.scope)}</title>${T(PAD, y + 12, cut(`${n.scope}${n.rack ? ` · ${n.rack}` : ""} · ${n.siteName}${adr && n.vlan ? ` · VLAN ${n.vlan}` : ""}${adr && n.cidr ? ` · ${n.cidr}` : ""}`, 140), { size: 9.5, fill: C.muted })}</g>`); y += 15; }); y += 6; } }
  s.push(`<line x1="${PAD}" y1="${y + 10}" x2="${PAD + 34}" y2="${y + 10}" stroke="${col}" stroke-width="1.6"/>`, T(PAD + 42, y + 14, "Warm standby: the recovery cluster runs them now", { size: 9.5, fill: C.muted }),
    `<line x1="${PAD + 330}" y1="${y + 10}" x2="${PAD + 364}" y2="${y + 10}" stroke="${col}" stroke-width="1.6" stroke-dasharray="6 4"/>`, T(PAD + 372, y + 14, "Pilot light: replicas only, hosts added at failover", { size: 9.5, fill: C.muted }));
  H = y + 34;
  const Wf = Math.max(W, 760), Hf = H;
  const total = R0.protections.reduce((a, p) => a + p.vms, 0);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Wf} ${Hf}" width="${Wf}" height="${Hf}" role="img" aria-label="Disaster recovery"><rect width="${Wf}" height="${Hf}" fill="${C.panel}"/>${head(Wf, `${nf(R0.protections.length)} protection${R0.protections.length === 1 ? "" : "s"} · ${nf(total)} VMs · VCF Protection and Recovery`)}${s.join("")}</svg>`;
}
