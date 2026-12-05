// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Logical diagram, laid out like a VCF reference blueprint (our own drawing). Sites are columns. Each fleet's VCF Automation and VCF Operations run across the sites it covers;
// each VCF instance is a box over its sites, with its domains and clusters inside; every component deployed is drawn in the cluster that
// runs it, coloured by product family. A stretched cluster spans its two sites: the site it prefers, the failover capacity at the other,
// and its witness. Storage, virtual networking and the physical network run along the bottom. Zoom in for each component's size and
// nodes, then for its name and address (semantic zoom); the layout is the same at every zoom. Clicking a cluster or domain opens it.
                                                   
import { visible } from "./types.js";
                                        
import { esc, nf } from "../../ui.js";
import { fleetName, instName, domName, siteAt, site2At, arraySite, arrayName, effectiveTiB } from "../../design.js";
                                                                            
import { nsxDedicated } from "../../engine.js";
                                                  
import { connOf, edgeOf } from "../../nsx.js";
import { layout, PAGE, PRINT } from "../../network.js";
                                                
import { plan } from "../../ipplan.js";
                                                
import { witnessPlaces } from "../../witness.js";
import { fedsOf, nsxManagers } from "../../federation.js";
import { hcxOf, hcxDomains, pairName, sideOf } from "../../hcx.js";
import { PROFILES, VCENTER, NSXMGR, STORAGE_PROTOCOLS } from "../../../../engine/src/knowledge.js";

const PAD = 24, COLW = 480, WCOLW = 250, CG = 64, CHW = 122, CHH = 58, CHG = 6;
const FONT = `"Clarity City", "Segoe UI", Arial, sans-serif`;
const cut = (s        , n        ) => s.length > n ? s.slice(0, n - 1) + "…" : s;

/** product families: our own palette (the page reads theme tokens, a download fixed colours) */
                                                                                       
export const FAM_PRINT                      = { infra: "#0b6fa4", ops: "#3d7f24", auto: "#b05a00", sec: "#6a44bf", addon: "#a1286e", edge: "#c4520c", wld: "#0f8b8d", stor: "#8a6100" };
export const FAM_NAME                      = { infra: "vCenter, NSX and VCF management", ops: "VCF Operations", auto: "VCF Automation and Supervisor", sec: "Identity, security and recovery", addon: "Add-on services", edge: "NSX Edge", wld: "Workload VMs", stor: "Storage and vSAN witness" };
const famOf = (name        )      => /witness/i.test(name) ? "stor" : /Operations|Networks|Logs|collector|Cloud proxy/i.test(name) ? "ops" : /Automation|Supervisor|Kubernetes/i.test(name) ? "auto" : /vDefend|Security|Identity|SSP/i.test(name) ? "sec" : /Edge/.test(name) ? "edge" : "addon";

                                                                                       
/** a box over slots a..b (flex: it fits any one slot of that column); drawn at y over the slots it was placed on */
                                                                                                               

export const logical          = {
  id: "logical", title: "Logical",
  layers: [
    { id: "overview", name: "Components", minZoom: 0, hint: "sites, instances, domains, clusters and every component deployed" },
    { id: "sizes", name: "Sizes", minZoom: 1.1, hint: "each component's size and nodes" },
    { id: "addresses", name: "DNS names", minZoom: 1.7, hint: "each component's DNS names (every node) from the IP plan" },
    { id: "ips", name: "Addresses", minZoom: 2.5, hint: "each DNS name with its address" },
  ],
  draw: (v, c) => draw(v, c),
};

function draw({ d, r }      , c         )         {
  const C          = c.print ? PRINT : PAGE, L = layout(d, r), P = plan(d, r, L);
  const fam = (k     ) => c.print ? FAM_PRINT[k] : `var(--fam-${k}, ${FAM_PRINT[k]})`;
  const sizesOn = c.on("sizes"), adrOn = c.on("addresses"), ipOn = c.on("ips");
  const T = (x        , y        , s        , o                                                                = {}) =>
    `<text x="${x}" y="${y}" font-family='${FONT}' font-size="${o.size || 11}"${o.w ? ` font-weight="${o.w}"` : ""}${o.anchor ? ` text-anchor="${o.anchor}"` : ""} fill="${o.fill || C.ink}">${esc(s)}</text>`;
  const R = (x        , y        , w        , h        , o                                                                                           = {}) =>
    (o.fo !== undefined && o.fill !== "none" ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 4}" fill="${C.panel}"/>` : "") + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 4}" fill="${o.fill || C.panel}"${o.fo !== undefined ? ` fill-opacity="${o.fo}"` : ""} stroke="${o.stroke || C.line}" stroke-width="${o.sw || 1.2}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}/>`;
  const arrow = (x1        , x2        , y        , col        , dash = "") => {
    const a = (x        , dir        ) => `<path d="M ${x} ${y} l ${-6 * dir} -4 v 8 z" fill="${col}"/>`;
    return `<line x1="${x1 + 6}" y1="${y}" x2="${x2 - 6}" y2="${y}" stroke="${col}" stroke-width="1.3"${dash ? ` stroke-dasharray="${dash}"` : ""}/>${a(x1, -1)}${a(x2, 1)}`;
  };
  const byCl = new Map(r.clusters.map(x => [x.id, x]));
  const addrBy = new Map                    ();
  for (const a of P.addrs) if (a.owner && a.comp && a.comp !== "esx" && !a.pool) { const k = `${a.owner}|${a.comp}`; addrBy.set(k, [...(addrBy.get(k) || []), a]); }
  const A = (owner        , comp        ) => addrBy.get(`${owner}|${comp}`) || [];

  // ---------- columns: the sites with clusters, then witness sites that hold a witness ----------
  const places = witnessPlaces(d), used = new Set        ();
  const sitesOf = (f        , inst           , dm         , cl          ) => { const s1 = siteAt(d, f, inst, dm, cl); return cl.stretched && byCl.get(cl.id)?.stretched ? [s1, site2At(d, s1, cl) || s1] : [s1]; };
  const siteMap = new Map                  ();
  for (const f of d.fleets) for (const inst of f.instances) for (const dm of inst.domains) for (const cl of dm.clusters) { const ss = sitesOf(f, inst, dm, cl); siteMap.set(cl.id, ss); ss.forEach(s => used.add(s)); }
  const cols = [...d.sites.filter(s => !s.witness && used.has(s.id)), ...d.sites.filter(s => s.witness && r.witnesses.some(w => w.site === s.id))];
  const ci = new Map(cols.map((s, i) => [s.id, i]));
  const colOf = (s        ) => ci.get(s) ?? 0;
  // a site with several workload domains gets more width: slots side by side, one workload domain each (up to 4)
  const wldsAt = cols.map(() => 0);
  for (const f of d.fleets) for (const inst of f.instances) for (const dm of inst.domains) { if (dm.kind !== "wld") continue; const cs = new Set(dm.clusters.flatMap(cl => siteMap.get(cl.id) || [])); if (cs.size === 1) wldsAt[colOf([...cs][0])]++; }
  const kOf = cols.map((S, i) => S.witness ? 1 : wldsAt[i] <= 1 ? 1 : wldsAt[i] <= 4 ? 2 : wldsAt[i] <= 9 ? 3 : 4);
  const SG = 4, sx           = [], sw           = [], first           = [], last           = [];
  { let x = PAD; cols.forEach((S, i) => { first.push(sx.length); for (let k = 0; k < kOf[i]; k++) { sx.push(x); sw.push(S.witness ? WCOLW : COLW); x += (S.witness ? WCOLW : COLW) + (k + 1 < kOf[i] ? SG : CG); } last.push(sx.length - 1); }); }
  const cx = cols.map((_, i) => sx[first[i]]), cw = (i        ) => sx[last[i]] + sw[last[i]] - sx[first[i]];
  const W = Math.max(560, (cols.length ? cx[cols.length - 1] + cw(cols.length - 1) : PAD) + PAD);
  /** inner edges of slots a..b at a nesting depth (each level 10 in from the one above), and of columns a..b */
  const xs = (a        , b        , depth        ) => ({ x: sx[a] + 12 + depth * 10, r: sx[b] + sw[b] - 12 - depth * 10 });
  const xc = (a        , b        , depth        ) => xs(first[a], last[b], depth);

  // ---------- what each cluster runs ----------
  const profOf = (fi        , inst           ) => { const fp = (r.fleets[fi]?.profile || "HA Small").replace(/^Auto \((.*)\)$/, "$1"); return PROFILES[inst.profile || ""] || PROFILES[fp] || PROFILES["HA Small"]; };
  const spec = (s                      ) => s ? `${nf(s[0])} vCPU · ${nf(s[1])} GB` : "";
  const chipsOf = (f        , fi        , inst           , ii        , dm         , cl          , o            )         => {
    const out         = [], mgCl = dm.kind === "mgmt" && dm.clusters[0] === cl, pf = profOf(fi, inst);
    if (mgCl) {
      out.push({ name: "Management vCenter", fam: "infra", size: `${pf.vc} · ${spec(VCENTER[pf.vc])}`, addr: A(dm.id, "vcenter") });
      out.push({ name: "Management NSX Manager", fam: "infra", n: pf.nsx[0], size: `${pf.nsx[0]} × ${pf.nsx[1]} · ${spec(NSXMGR[pf.nsx[1]])}`, addr: [...A(dm.id, "nsxVip"), ...A(dm.id, "nsxNode")] });
      out.push({ name: "SDDC Manager", fam: "infra", addr: A(inst.id, "sddc") });
      out.push({ name: "VCF management services", fam: "infra", n: ii === 0 ? pf.workers[0] : undefined, size: ii === 0 ? `${pf.workers[0]} × ${spec([pf.workers[1], pf.workers[2]])}` : "instance components", addr: [...A(inst.id, "instSvc"), ...A(inst.id, "runtime")] });
      if (ii === 0) {
        const ops = A(inst.id, "ops");
        out.push({ name: "VCF Operations", fam: "ops", n: ops.length || (pf.ha ? 3 : 1), size: `${ops.length || (pf.ha ? 3 : 1)} node${(ops.length || (pf.ha ? 3 : 1)) > 1 ? "s" : ""}`, addr: ops });
        out.push({ name: "Fleet management services", fam: "ops", addr: A(inst.id, "fleetSvc") });
        if (f.automation) out.push({ name: "VCF Automation", fam: "auto", size: `${pf.auto[0]} · ${spec([pf.auto[1], pf.auto[2]])}`, addr: [...A(inst.id, "auto"), ...A(inst.id, "autoRuntime")] });
        if (d.identity?.mode !== "embedded") out.push({ name: "VCF Identity Broker", fam: "sec", addr: A(inst.id, "idb") });
        out.push({ name: "VCF License Server", fam: "infra", addr: A(inst.id, "license") });
      }
      out.push({ name: "VCF Operations collector", fam: "ops", size: "cloud proxy", addr: A(inst.id, "cloudProxy") });
      if (o.mgmt.items.some(i => /^Log Management/.test(i.name))) out.push({ name: "VCF Operations for logs", fam: "ops", size: "on the management services" });
      inst.domains.forEach(w => {
        if (w.kind !== "wld") return; const nm = domName(f, ii, w);
        const vc = o.mgmt.items.find(i => i.name.includes(`${nm}: vCenter`)), nx = o.mgmt.items.find(i => i.name.includes(`${nm}: NSX Manager`));
        out.push({ name: `${nm} vCenter`, fam: "infra", size: vc ? `${(vc.name.match(/\((\w+)\)/) || [])[1] || ""} · ${spec([vc.vcpu, vc.ram])}` : "", addr: A(w.id, "vcenter") });
        if (nsxDedicated(f, w)) out.push({ name: `${nm} NSX Manager`, fam: "infra", n: 3, size: nx ? `3 × ${(nx.name.match(/\((\w+)\)/) || [])[1] || ""} · ${spec([nx.vcpu / 3, nx.ram / 3])}` : "", addr: [...A(w.id, "nsxVip"), ...A(w.id, "nsxNode")] });
      });
    }
    // what else runs here: NSX Edges, add-ons, witness appliances
    for (const it of o.mgmt.items) {
      if (it.cat === "edge") { const m = it.name.match(/NSX Edge (\S+) \((\w+)\)(?: × (\d+))?/); const n = m && m[3] ? +m[3] : 1; out.push({ name: `NSX Edge ${m ? m[1] : ""}`, fam: "edge", n, size: `${n} × ${m ? m[2] : ""} · ${spec([it.vcpu / n, it.ram / n])}`, addr: A(cl.id, "edge") }); continue; }
      // HCX: the Manager (with its address) and each service mesh's appliances, named for their pair
      const hm = it.cat === "addon" && it.name.match(/^(.*): (HCX [A-Za-z ]+?)(?: × (\d+))?$/);
      if (hm) { const n = hm[3] ? +hm[3] : undefined, dom = hcxDomains(d).find(z => z[1] === hm[1])?.[0];
        out.push({ name: hm[2] === "HCX Manager" ? "HCX Manager" : `${hm[2]} · ${hm[1]}`, fam: "addon", n, size: spec([it.vcpu, it.ram]) + (n ? " in all" : ""), addr: hm[2] === "HCX Manager" && dom ? A(dom, "hcx") : [] }); continue; }
      // a federation's Global Manager cluster (active or standby): three nodes and the cluster address
      const gmm = it.name.match(/^(.*): NSX Global Manager, (active|standby) \((\w+)\)/);
      if (gmm) { const k = fedsOf(d).findIndex((F, i) => (F.name?.trim() || `Federation ${i + 1}`) === gmm[1]), F = fedsOf(d)[k];
        const ad = F ? [...A(F.id, "gmVip").filter(a => a.component.includes(`(${gmm[2]})`)), ...A(F.id, "gm").filter(a => gmm[2] === "active" ? (a.node || 0) < 3 : (a.node || 0) >= 3)] : [];
        out.push({ name: `NSX Global Manager (${gmm[2]})`, fam: "infra", n: 3, size: `3 × ${gmm[3]} · ${spec([it.vcpu / 3, it.ram / 3])} · ${gmm[1]}`, addr: ad }); continue; }
      // a vCenter's Protection and Recovery appliances (Disaster recovery): named for their domain, with their addresses
      const pm = it.cat === "addon" && it.name.match(/^(.*): Protection and Recovery (scale-out )?appliance(?: × (\d+))?$/);
      if (pm) { const v = r.dr.vcenters.find(x => x.domain === pm[1]), n = pm[3] ? +pm[3] : undefined, dn = pm[1].split(" · ").pop();
        const ad = v ? A(v.domId, "pnr").filter(a => pm[2] ? (a.node || 0) > 0 : !a.node) : [];
        out.push({ name: `${pm[2] ? "Protection and Recovery scale-out" : "Protection and Recovery"} for ${dn}`, fam: "sec", n, size: spec([it.vcpu, it.ram]) + (n ? " in all" : ""), addr: ad }); continue; }
      if (it.cat === "addon" || /^vSAN witness/.test(it.name)) { const m = it.name.match(/^(.*?)(?: × (\d+))?$/) ; const n = m[2] ? +m[2] : undefined; out.push({ name: m[1], fam: famOf(m[1]), n, size: spec([it.vcpu, it.ram]) + (n ? " in all" : ""), addr: /^vSAN witness/.test(it.name) ? P.addrs.filter(a => a.comp === "witness" && it.name.includes(byCl.get(a.owner || "")?.name || "\u0000")) : [] }); }
    }
    if (o.vms > 0 && !mgCl) out.push({ name: `${nf(o.vms)} VMs`, fam: "wld", size: `${nf(r.avgVm.vcpu)} vCPU · ${nf(r.avgVm.ram)} GiB each` });
    else if (o.vms > 0) out.push({ name: `Room for ${nf(o.vms)} VMs`, fam: "wld", size: `${nf(r.avgVm.vcpu)} vCPU · ${nf(r.avgVm.ram)} GiB each` });
    return out;
  };

  // a grid of chips from x, w wide
  const perRow = (w        ) => Math.max(1, Math.floor((w - 16 + CHG) / (CHW + CHG)));
  const gridH = (n        , w        ) => n ? Math.ceil(n / perRow(w)) * (CHH + CHG) : 0;
  const grid = (chips        , x        , y        , w        ) => {
    const k = perRow(w), x0 = x + (w - (k * CHW + (k - 1) * CHG)) / 2, s           = [];
    chips.forEach((ch, i) => {
      const cxx = x0 + (i % k) * (CHW + CHG), cy = y + Math.floor(i / k) * (CHH + CHG), col = fam(ch.fam);
      const nm = `${ch.name}${ch.n && ch.n > 1 ? ` ×${ch.n}` : ""}`;
      const words = nm.split(" "), lines           = [""]; for (const w0 of words) { const t = (lines[lines.length - 1] + " " + w0).trim(); if (t.length > 21 && lines[lines.length - 1]) lines.push(w0); else lines[lines.length - 1] = t; }
      // a component with addresses opens its rows in the IP and DNS plan; one without falls through to its cluster
      const keys = (ch.addr || []).map(z => z.key).filter((k)              => !!k);
      s.push(`<g${keys.length ? ` data-jump="ip" data-addr="${esc(JSON.stringify(keys))}" data-label="${esc(nm)}" class="hot"` : ""}><title>${esc(`${nm}${ch.size ? ` · ${ch.size}` : ""}${(ch.addr || []).filter(z => z.fqdn || z.ip).slice(0, 12).map(z => `\n${z.fqdn || z.component}${z.ip ? ` ${z.ip}` : ""}`).join("")}${keys.length ? "\nClick for its names and addresses" : ""}`)}</title>`, R(cxx, cy, CHW, CHH, { fill: col, fo: 0.08, stroke: col, sw: 1.1, rx: 3 }), `<rect x="${cxx}" y="${cy}" width="${CHW}" height="3" rx="1.5" fill="${col}"/>`);
      lines.slice(0, 2).forEach((l, j) => s.push(T(cxx + CHW / 2, cy + (lines.length > 1 ? 15 : 20) + j * 11, cut(l, 24), { size: 9.2, w: 600, anchor: "middle", fill: C.ink })));
      if (visible(c, cxx, cy, CHW, CHH, 60)) {
        // DNS names, every node's (up to four, then how many more); one name reads larger. Zoomed further, each with its address.
        const names = (ch.addr || []).filter(z => z.fqdn).map(z => ipOn && z.ip ? `${z.fqdn} · ${z.ip}` : z.fqdn);
        if (adrOn && names.length === 1) s.push(T(cxx + CHW / 2, cy + 42, cut(names[0], ipOn ? 44 : 30), { size: ipOn ? 5.6 : 7, anchor: "middle", fill: C.muted }));
        else if (adrOn && names.length) { const shown = names.length > 4 ? names.slice(0, 3) : names;
          shown.forEach((nm0, j) => s.push(T(cxx + CHW / 2, cy + 33 + j * 6.2, cut(nm0, ipOn ? 54 : 42), { size: ipOn ? 4.4 : 5.2, anchor: "middle", fill: C.muted })));
          if (names.length > 4) s.push(T(cxx + CHW / 2, cy + 33 + 3 * 6.2, `+${names.length - 3} more`, { size: 5.2, anchor: "middle", fill: C.muted })); }
        else if (sizesOn && ch.size) s.push(T(cxx + CHW / 2, cy + 42, cut(ch.size, 30), { size: 7, anchor: "middle", fill: C.muted }));
        else if (!sizesOn) s.push(`<rect x="${cxx + 24}" y="${cy + 40}" width="${CHW - 48}" height="3.5" rx="1.7" fill="${C.line}" fill-opacity=".7"/>`);
      }
      s.push("</g>");
    });
    return s.join("");
  };

  // ---------- clusters ----------
  const short = (o            ) => o.name.split("-").pop() || o.name;
  // a cluster's label in lists: its domain's short name and its own ("WLD-01 cl01")
  const label = (o            ) => `${o.kind === "mgmt" ? "Mgmt" : o.domain.split(" · ").pop()} ${short(o)}`;
  /** where each stretched cluster was drawn (right edge, top, height), for its witness */
  const drawnAt = new Map                                             ();
  /** one slot: the cluster sits in its domain's slot (a site with several workload domains); else across its site's whole column */
  const clusterBox = (f        , fi        , inst           , ii        , dm         , cl          , depth        , oneSlot         )             => {
    const o = byCl.get(cl.id); if (!o) return null;
    const ss = sitesOf(f, inst, dm, cl), ca = colOf(ss[0]), cb = colOf(ss[ss.length - 1]), stretched = ss.length > 1;
    const lo = first[Math.min(ca, cb)], hi = oneSlot ? first[ca] : last[Math.max(ca, cb)];
    const chips = chipsOf(f, fi, inst, ii, dm, cl, o), col = dm.kind === "mgmt" ? fam("infra") : C.wld;
    const inner = stretched ? xc(ca, ca, depth + 1) : xs(lo, hi, depth);
    const gw = inner.r - inner.x - (stretched ? 16 : 0);
    const h = stretched ? 48 + Math.max(22 + gridH(chips.length, gw) + 8, 80) : 48 + gridH(chips.length, gw);
    return { h, a: lo, b: hi, ...(oneSlot ? { flex: ca } : {}), draw: (y, pa, pb) => {
      const X = oneSlot ? xs(pa, pb, depth) : xs(lo, hi, depth); if (stretched) drawnAt.set(cl.id, { r: X.r, y, h });
      const s           = [`<g data-jump="fleet" data-el="cl:${esc(cl.id)}"><title>${esc(`${o.name} · ${o.hosts} hosts · ${o.hostType} · ${o.storage}`)}</title>`,
        R(X.x, y, X.r - X.x, h, { fill: C.panel, stroke: col, sw: 1.4 }),
        T(X.x + 10, y + 17, `${dm.kind === "mgmt" && dm.clusters[0] === cl ? "Management domain cluster" : `${dm.kind === "mgmt" ? "Management" : domName(f, ii, dm)} cluster`} · ${short(o)}`, { w: 600, size: 11.5, fill: col }),
        T(X.r - 10, y + 17, `${nf(o.hosts)} hosts${stretched ? ` (${nf(Math.floor(o.hosts / 2))} + ${nf(Math.ceil(o.hosts / 2))})` : ""}`, { anchor: "end", size: 10 }),
        `<g><title>${esc(`Sizing policy ${o.policy.pol.name}: ${o.policy.from === "cluster" ? "set on this cluster" : `from the ${o.policy.from === "global" ? "design (Sizing policy)" : o.policy.from}`}`)}</title>${T(X.x + 10, y + 31, cut(`${o.storage}${o.tier && o.tier.drives ? " · Memory tiering" : ""} · Sizing: ${o.policy.pol.name}${o.policy.from === "cluster" ? " (own policy)" : ""}${adrOn ? ` · ${o.name}` : ""}`, Math.floor((X.r - X.x) / 5.4)), { size: 9, fill: C.muted })}</g>`];
      let yy = y + 40;
      if (stretched) {
        // the site it prefers, the failover capacity at the other, and vSphere HA between them
        const a = ca, b = cb, A1 = xc(a, a, depth + 1), B1 = xc(b, b, depth + 1), fh = h - 48, F = o.failover, wp = places.find(p => p.w.cl.id === cl.id);
        s.push(R(A1.x, yy, A1.r - A1.x, fh, { fill: "none", stroke: col, dash: "4 3", sw: 1 }), T(A1.x + 8, yy + 13, `Site affinity · ${cols[a]?.name || ""}`, { size: 8.5, fill: C.muted }),
          R(B1.x, yy, B1.r - B1.x, fh, { fill: "none", stroke: col, dash: "4 3", sw: 1 }), T(B1.x + 8, yy + 13, `Failover capacity · ${cols[b]?.name || ""}`, { size: 8.5, fill: C.muted }));
        s.push(grid(chips, A1.x + 8, yy + 22, A1.r - A1.x - 16));
        const my = yy + fh / 2;
        s.push(`<path d="M ${A1.r - 40} ${my - 10} H ${B1.x + 30} V ${my - 18} L ${B1.x + 48} ${my} L ${B1.x + 30} ${my + 18} V ${my + 10} H ${A1.r - 40} Z" fill="${C.panel}" stroke="${col}" stroke-dasharray="4 3" stroke-width="1.1"/>`,
          T((A1.r + B1.x) / 2 - 4, my + 4, "vSphere HA", { size: 9.5, anchor: "middle", w: 600, fill: col }));
        const lines = [...(F ? (F.status === "short" ? [`${F.siteHosts} hosts here can't carry it:`, `it needs ${F.need}`] : [`If ${cols[a]?.name || "the other site"} is down, ${F.siteHosts} hosts here`, `carry the whole cluster${F.spare > 0 ? ` with ${F.spare} spare` : ", none spare"}`]) : []),
          ...(wp ? [wp.site ? `vSAN witness at ${d.sites.find(s0 => s0.id === wp.site)?.name || ""}${wp.host ? ` on ${byCl.get(wp.host.w.cl.id)?.name || ""}` : ""}` : "No witness site yet"] : [])];
        lines.forEach((l, j) => s.push(T(B1.x + 60, yy + 32 + j * 12, cut(l, 60), { size: 8.5, fill: F?.status === "short" && j < 2 ? "#c21d00" : C.muted })));
      } else s.push(grid(chips, X.x + 8, yy, X.r - X.x - 16));
      s.push("</g>"); return s.join("");
    } };
  };

  // pack boxes into rows: a box shares a row with others whose columns it doesn't overlap
  // (a flex box takes the first free slot of its column)
                                                   
  const pack = (bs       ) => {
    const rows             = [];
    for (const box of bs) {
      const cands                     = box.flex !== undefined ? Array.from({ length: last[box.flex] - first[box.flex] + 1 }, (_, k) => [first[box.flex ] + k, first[box.flex ] + k]) : [[box.a, box.b]];
      let put = false;
      for (const row of rows) { const c0 = cands.find(([a, b]) => row.every(p => p.b < a || p.a > b)); if (c0) { row.push({ box, a: c0[0], b: c0[1] }); put = true; break; } }
      if (!put) rows.push([{ box, a: cands[0][0], b: cands[0][1] }]);
    }
    return rows;
  };
  const drawRows = (rows            , y        , gap        , s          ) => { for (const rw of rows) { for (const p of rw) s.push(p.box.draw(y, p.a, p.b)); y += Math.max(...rw.map(p => p.box.h)) + gap; } return y; };
  const rowsH = (rows            , gap        ) => rows.reduce((q, rw) => q + Math.max(...rw.map(p => p.box.h)) + gap, 0);

  // ---------- domains and instances ----------
  const domainBox = (f        , fi        , inst           , ii        , dm         )             => {
    // a workload domain at one site with room for several: one slot, wherever it fits
    const cs = new Set(dm.clusters.flatMap(cl => siteMap.get(cl.id) || [])), c0 = colOf([...cs][0] || ""), one = dm.kind === "wld" && cs.size === 1 && kOf[c0] > 1;
    const cls = dm.clusters.map(cl => clusterBox(f, fi, inst, ii, dm, cl, 2, one)).filter(Boolean)         ; if (!cls.length) return null;
    const a = Math.min(...cls.map(x => x.a)), b = Math.max(...cls.map(x => x.b));
    const h = 30 + (one ? cls.reduce((q, x) => q + x.h + 8, 0) : rowsH(pack(cls), 8)) + 2;
    return { h, a, b, ...(one ? { flex: c0 } : {}), draw: (y, pa, pb) => {
      const sa = one ? pa : a, sb = one ? pb : b, X = xs(sa, sb, 1), col = dm.kind === "mgmt" ? fam("infra") : C.wld, s           = [];
      s.push(`<g data-jump="fleet" data-el="dom:${esc(dm.id)}">`, R(X.x, y, X.r - X.x, h, { fill: col, fo: 0.04, stroke: col, sw: 1.1 }),
        T(X.x + 10, y + 19, `${domName(f, ii, dm)}${dm.kind === "mgmt" ? (/domain/i.test(domName(f, ii, dm)) ? "" : " domain") : " · workload domain"}`, { w: 600, size: 12 }), "</g>");
      if (one) { let yy = y + 28; for (const x of cls) { s.push(x.draw(yy, sa, sb)); yy += x.h + 8; } } else drawRows(pack(cls), y + 28, 8, s);
      return s.join("");
    } };
  };
  // a full-width band (VCF Automation, VCF Operations): its title in the middle, a line under it
  const band = (a        , b        , h        , col        , title        , sub        , yy        , s          , depth = 0) => {
    const X = xs(a, b, depth); s.push(R(X.x, yy, X.r - X.x, h, { fill: col, fo: 0.06, stroke: col, sw: 1.4, rx: 3 }), T((X.x + X.r) / 2, yy + (sub ? 17 : h / 2 + 5), title, { anchor: "middle", size: 13, w: 600, fill: col }));
    if (sub) s.push(T((X.x + X.r) / 2, yy + 31, cut(sub, Math.floor((X.r - X.x - 16) / 4.6)), { anchor: "middle", size: 9, fill: C.muted }));
  };
  const ibCache = new Map                    ();
  const instanceBox = (f        , fi        , inst           , ii        )             => { if (!ibCache.has(inst.id)) ibCache.set(inst.id, instanceBox0(f, fi, inst, ii)); return ibCache.get(inst.id) ; };
  const instanceBox0 = (f        , fi        , inst           , ii        )             => {
    const doms = inst.domains.map(dm => domainBox(f, fi, inst, ii, dm)).filter(Boolean)         ; if (!doms.length) return null;
    const span = (x     ) => x.flex !== undefined ? [first[x.flex], last[x.flex]] : [x.a, x.b];
    const a = Math.min(...doms.map(x => span(x)[0])), b = Math.max(...doms.map(x => span(x)[1])), rows = pack(doms);
    const named = d.fleets.length > 1, fn = named ? `${fleetName(f, fi)} · ` : "";
    const h = 36 + rowsH(rows, 10);
    return { h, a, b, draw: (y) => {
      const X = xs(a, b, 0), s           = [R(X.x, y, X.r - X.x, h, { fill: C.panel, stroke: C.ink, sw: 1.6, rx: 3 }),
        T(X.x + 12, y + 22, `${fn}${`VCF ${instName(inst, ii)}`.replace(/^VCF VCF /, "VCF ")}`, { w: 600, size: 14 }),
        T(X.r - 12, y + 22, ii === 0 ? "runs the fleet's management components" : "", { anchor: "end", size: 9.5, fill: C.muted })];
      drawRows(rows, y + 32, 10, s);
      return s.join("");
    } };
  };

  // ---------- the drawing, top to bottom ----------
  const out           = [], top = 50;
  let y = top + 30;
  // the instances, each filling its site columns from the top (a skyline per slot): an instance at a site of its own starts at the
  // top of its column, not under instances elsewhere; in design order, so each fleet's first instance (with its bands) comes first
  // each fleet's VCF Automation and VCF Operations manage all its instances: their bands span the columns of every instance of the
  // fleet, above them, named for the fleet when there are several
  const sky = sx.map(() => y);
  const level = (a        , b        ) => { let yy = y; for (let k = a; k <= b; k++) yy = Math.max(yy, sky[k]); return yy; };
  d.fleets.forEach((f, fi) => {
    const boxes = f.instances.map((inst, ii) => ({ ii, bx: instanceBox(f, fi, inst, ii) })).filter((x)                               => !!x.bx); if (!boxes.length) return;
    const a = Math.min(...boxes.map(x => x.bx.a)), b = Math.max(...boxes.map(x => x.bx.b)), fn = d.fleets.length > 1 ? `${fleetName(f, fi)} · ` : "";
    const names = boxes.map(x => instName(f.instances[x.ii], x.ii)), over = names.length > 1 ? ` for ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : "";
    const where = `runs in ${names.length > 1 ? `${names[0]}'s` : "the fleet's"} management domain`;
    let yy = level(a, b);
    if (f.automation) { band(a, b, 38, fam("auto"), `${fn}VCF Automation`, `Self-service${over} · ${where}`, yy, out); yy += 46; }
    band(a, b, 38, fam("ops"), `${fn}VCF Operations`, `Fleet management, monitoring${f.logs ? ", logs" : ""} and licensing${over} · ${where}`, yy, out); yy += 50;
    for (let k = a; k <= b; k++) sky[k] = yy;
    for (const { bx } of boxes) { const y0 = level(bx.a, bx.b); out.push(bx.draw(y0, bx.a, bx.b)); for (let k = bx.a; k <= bx.b; k++) sky[k] = y0 + bx.h + 14; }
  });
  y = Math.max(y + 14, ...sky) - 14;
  // witness sites: each witness level with the cluster it serves, joined to it by a dashed line
  cols.forEach((S, i) => { if (!S.witness) return;
    const ws = r.witnesses.filter(w => w.site === S.id), X = xc(i, i, 0); let next = top + 40;
    ws.forEach((w) => { const at = drawnAt.get(w.id), wy = Math.max(next, at ? at.y + at.h / 2 - 26 : next); next = wy + 60;
      if (at) out.push(`<path d="M ${at.r} ${wy + 26} H ${X.x}" fill="none" stroke="${fam("stor")}" stroke-width="1.2" stroke-dasharray="4 3"/>`);
      out.push(R(X.x, wy, X.r - X.x, 52, { fill: fam("stor"), fo: 0.08, stroke: fam("stor"), dash: "4 3", rx: 3 }), T(X.x + 10, wy + 18, "vSAN witness", { w: 600, size: 10.5, fill: fam("stor") }), T(X.x + 10, wy + 32, cut(`for ${w.cluster}`, 34), { size: 9, fill: C.ink }), T(X.x + 10, wy + 45, `${w.size} · vSphere outside this design`, { size: 8.5, fill: C.muted })); });
  });

  // bottom: storage per site (synchronous between the sites of a stretched cluster), virtual networking per instance, the physical network
  const pairs = new Map                 ();
  for (const p of places) { const i = ci.get(p.s1), j = ci.get(p.s2); if (i !== undefined && j !== undefined) pairs.set(`${Math.min(i, j)}-${Math.max(i, j)}`, true); }
  y += 4;
  const hostCols = cols.map((S, i) => [S, i]         ).filter(([S]) => !S.witness);
  const storH = 52;
  for (const [S, i] of hostCols) {
    const X = xc(i, i, 0), vs = r.clusters.filter(o => o.vsan && (siteMap.get(o.id) || []).includes(S.id));
    const arrs = d.arrays.filter(x => arraySite(d, x) === S.id);
    out.push(R(X.x, y, X.r - X.x, storH, { fill: C.panel, stroke: C.ink, sw: 1.3, rx: 3 }), T((X.x + X.r) / 2, y + 18, `Storage · ${S.name}`, { anchor: "middle", size: 12.5, w: 600 }),
      T((X.x + X.r) / 2, y + 33, cut(vs.length ? `vSAN: ${vs.map(o => `${label(o)}${o.stretched ? " (stretched)" : ""}`).join(", ")}` : "No vSAN", 70), { anchor: "middle", size: 9, fill: C.muted }),
      T((X.x + X.r) / 2, y + 45, cut(arrs.map(x => `${arrayName(x)} (${STORAGE_PROTOCOLS[x.protocol].label}, ${effectiveTiB(x) > 0 ? `${nf(effectiveTiB(x))} TiB effective` : "capacity not entered"})`).join(" · ") || "", 76), { anchor: "middle", size: 9, fill: C.muted }));
  }
  for (let k = 0; k + 1 < hostCols.length; k++) { const i = hostCols[k][1], j = hostCols[k + 1][1];
    if (pairs.get(`${i}-${j}`)) { const x1 = xc(i, i, 0).r, x2 = xc(j, j, 0).x; out.push(arrow(x1, x2, y + storH / 2 + 4, C.ink), T((x1 + x2) / 2, y + storH / 2 - 10, "Synchronous", { anchor: "middle", size: 8.5 }), T((x1 + x2) / 2, y + storH / 2 + 18, "(stretched)", { anchor: "middle", size: 8, fill: C.muted })); } }
  y += storH + 10;
  // NSX Federation: each federation a line through the sites of its locations, the Global Managers named
  const fm = new Map(nsxManagers(d).map(m => [m.domId, m])), feds = fedsOf(d).map((F, k) => ({ F, k, cs: [...new Set(F.members.map(id => fm.get(id)).filter((m)                             => !!m).map(m => colOf(siteAt(d, m.f, m.inst, m.dom, m.dom.clusters[0]))))].sort((a, b) => a - b) })).filter(x => x.cs.length);
  if (feds.length && hostCols.length) {
    const lo = Math.min(...feds.flatMap(x => x.cs)), hi = Math.max(...feds.flatMap(x => x.cs)), X = xs(first[lo], last[hi], 0), h = 30 + feds.length * 30, col = fam("infra");
    const iname = (id         ) => { for (const f of d.fleets) { const i = f.instances.findIndex(z => z.id === id); if (i >= 0) return instName(f.instances[i], i); } return "none"; };
    out.push(R(X.x, y, X.r - X.x, h, { fill: col, fo: 0.04, stroke: col, sw: 1.2, rx: 3 }), T(X.x + 12, y + 18, "NSX Federation · Global Manager and Local Managers", { size: 12.5, w: 600, fill: col }));
    feds.forEach(({ F, k, cs }, j) => { const ay = y + 44 + j * 30, mid = (q        ) => (xc(q, q, 0).x + xc(q, q, 0).r) / 2, x1 = mid(cs[0]), x2 = cs.length > 1 ? mid(cs[cs.length - 1]) : x1 + 160;
      const txt = `${F.name?.trim() || `Federation ${k + 1}`}: ${F.members.length} locations · Global Manager in ${iname(F.active)}, standby in ${iname(F.standby)}`;
      out.push(`<g data-jump="federation" data-el="fed:${esc(F.id)}" class="hot"><title>${esc(txt)}</title><line x1="${x1}" y1="${ay}" x2="${x2}" y2="${ay}" stroke="${col}" stroke-width="1.6"/>`, ...cs.map(q => `<circle cx="${mid(q)}" cy="${ay}" r="4" fill="${col}"/>`), T(x1 + 4, ay - 6, cut(txt, Math.max(40, Math.floor(Math.max(x2 - x1, 300) / 5))), { size: 9, fill: C.ink }), "</g>"); });
    y += h + 10;
  }
  // HCX: each site pair an arrow from its source (a site here, or outside the design at the left) to its destination's site
  const pairs0 = hcxOf(d).map(x => { const T = sideOf(d, x.target, x.cluster), S = x.source ? sideOf(d, x.source) : null;
    const at = (dm          ) => { for (const f of d.fleets) for (const inst of f.instances) if (dm && inst.domains.includes(dm)) return colOf(siteAt(d, f, inst, dm, dm.clusters[0])); return -1; };
    return { x, t: T ? at(T.dom) : -1, s: S ? at(S.dom) : -1 }; }).filter(p => p.t >= 0);
  if (pairs0.length && hostCols.length) {
    const cs = pairs0.flatMap(p => [p.t, ...(p.s >= 0 ? [p.s] : [])]), lo = Math.min(...cs), hi = Math.max(...cs), X = xs(first[lo], last[hi], 0), h = 30 + pairs0.length * 30, col = fam("addon");
    out.push(R(X.x, y, X.r - X.x, h, { fill: col, fo: 0.04, stroke: col, sw: 1.2, rx: 3 }), T(X.x + 12, y + 18, "Migration · VCF Operations HCX", { size: 12.5, w: 600, fill: col }));
    pairs0.forEach(({ x, t, s: sc }, k) => { const ay = y + 44 + k * 30, mid = (q        ) => (xc(q, q, 0).x + xc(q, q, 0).r) / 2, x2 = mid(t), x1 = sc >= 0 ? mid(sc) : X.x + 12, dir = x2 >= x1 ? 1 : -1;
      const txt = `${pairName(d, x)}: ${x.source ? hcxDomains(d).find(z => z[0] === x.source)?.[1] || "" : x.sourceName?.trim() || "outside this design"} to ${hcxDomains(d).find(z => z[0] === x.target)?.[1] || ""}${x.ne ? ` · ${x.ne} network extension${x.ne === 1 ? "" : "s"}${x.neHa ? " (HA)" : ""}` : ""}`;
      out.push(`<g data-jump="hcx" data-el="sec:hcx" class="hot"><title>${esc(txt)}</title><line x1="${x1}" y1="${ay}" x2="${x2 - dir * 7}" y2="${ay}" stroke="${col}" stroke-width="1.6" stroke-dasharray="${sc >= 0 ? "" : "5 4"}"/><path d="M ${x2} ${ay} l ${-8 * dir} -4.5 v 9 z" fill="${col}"/>`,
        T(Math.min(x1, x2) + 4, ay - 6, cut(txt, Math.max(40, Math.floor(Math.max(Math.abs(x2 - x1), 300) / 5))), { size: 9, fill: C.ink }), "</g>"); });
    y += h + 10;
  }
  // disaster recovery: each protection an arrow from its site to its recovery cluster's site, one line each (the Disaster recovery card)
  const prs = r.dr.protections.filter(p => ci.has(p.fromSite) && ci.has(p.toSite));
  if (prs.length && hostCols.length) {
    // the band covers the sites the protections join (leftmost to rightmost), not every site in the design
    const cs = prs.flatMap(p => [colOf(p.fromSite), colOf(p.toSite)]), c0 = Math.min(...cs), c1 = Math.max(...cs);
    const X = xs(first[c0], last[c1], 0), h = 30 + prs.length * 30, col = fam("sec");
    out.push(R(X.x, y, X.r - X.x, h, { fill: col, fo: 0.04, stroke: col, sw: 1.2, rx: 3 }), T(X.x + 12, y + 18, "Disaster recovery · VCF Protection and Recovery", { size: 12.5, w: 600, fill: col }));
    prs.forEach((p, k) => {
      const i = colOf(p.fromSite), j = colOf(p.toSite), ay = y + 44 + k * 30, mid = (q        ) => (xc(q, q, 0).x + xc(q, q, 0).r) / 2;
      const x1 = mid(i), x2 = i === j ? mid(j) + 120 : mid(j), dir = x2 >= x1 ? 1 : -1, dash = p.standby === "Pilot light" ? "5 4" : "";
      const txt = `${p.from} to ${p.to.split(" · ").pop()} · ${p.method} · ${p.standby} · RPO ${p.rpo} min · ${nf(p.vms)} VMs`;
      out.push(`<g data-jump="dr" data-el="pr:${esc(p.id)}" class="hot"><title>${esc(`${txt}${i === j ? " · both at the same site" : ""}`)}</title>`,
        `<line x1="${x1}" y1="${ay}" x2="${x2 - dir * 7}" y2="${ay}" stroke="${col}" stroke-width="1.6"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`, `<path d="M ${x2} ${ay} l ${-8 * dir} -4.5 v 9 z" fill="${col}"/>`, `<circle cx="${x1}" cy="${ay}" r="3" fill="${col}"/>`,
        T(Math.min(x1, x2) + 4, ay - 6, cut(txt, Math.max(30, Math.floor(Math.max(Math.abs(x2 - x1), 300) / 5))), { size: 9, fill: C.ink }), "</g>");
    });
    y += h + 10;
  }
  // virtual networking: one band per instance, over its sites
  const vnet = d.fleets.flatMap((f, fi) => f.instances.map((inst, ii) => {
    const ib = instanceBox(f, fi, inst, ii); if (!ib) return null;
    const lines = inst.domains.map(dm => {
      const cn = connOf(f, dm), ecs = dm.clusters.filter(x => x.edge).map(x => { const E = edgeOf(f, x), o = byCl.get(x.id); return `${o ? short(o) : ""} (${E.nodes} × ${E.size}, Tier-0 ${E.t0 === "aa" ? "active/active" : "active/standby"})`; });
      return `${domName(f, ii, dm)}: ${cn.conn ? `${cn.conn} transit gateway` : "no transit gateway yet"}${ecs.length ? ` · Edge cluster ${ecs.join("; ")}` : ""}`;
    });
    return { a: ib.a, b: ib.b, lines };
  })).filter(Boolean)                                               ;
  const packSpans =                                     (bs     ) => { const rows        = []; for (const b of bs) { const row = rows.find(rw => rw.every(x => x.b < b.a || x.a > b.b)); if (row) row.push(b); else rows.push([b]); } return rows; };
  for (const rw of packSpans(vnet)) {
    // each line wrapped to its band's width
    const wrap = (x                                           ) => { const X = xs(x.a, x.b, 0), n = Math.floor((X.r - X.x - 20) / 5); return x.lines.flatMap(l => { const o           = [""]; for (const w0 of l.split(" ")) { const t = (o[o.length - 1] + " " + w0).trim(); if (t.length > n && o[o.length - 1]) o.push(w0); else o[o.length - 1] = t; } return o; }); };
    for (const x of rw) x.lines = wrap(x);
    const h = 28 + Math.max(...rw.map(x => x.lines.length)) * 12;
    for (const x of rw) { const X = xs(x.a, x.b, 0); out.push(R(X.x, y, X.r - X.x, h, { fill: fam("infra"), fo: 0.05, stroke: fam("infra"), sw: 1.3, rx: 3 }), T((X.x + X.r) / 2, y + 18, "Virtual networking (NSX)", { anchor: "middle", size: 12.5, w: 600, fill: fam("infra") }));
      x.lines.forEach((l, j) => out.push(T((X.x + X.r) / 2, y + 32 + j * 12, cut(l, Math.floor((X.r - X.x) / 5.2)), { anchor: "middle", size: 9, fill: C.muted }))); }
    y += h + 10;
  }
  // physical network per site; Layer 3 between sites, Layer 2 and 3 where a cluster is stretched across them
  for (const [S, i] of hostCols) {
    const X = xc(i, i, 0), LS = L.sites.find(z => z.id === S.id);
    out.push(R(X.x, y, X.r - X.x, 42, { fill: C.panel, stroke: C.ink, sw: 1.3, rx: 3 }), T((X.x + X.r) / 2, y + 18, `Physical network · ${S.name}`, { anchor: "middle", size: 12.5, w: 600 }),
      T((X.x + X.r) / 2, y + 33, LS ? `${LS.label} · ${nf(LS.racks.length)} rack${LS.racks.length === 1 ? "" : "s"}` : "", { anchor: "middle", size: 9, fill: C.muted }));
  }
  for (let k = 0; k + 1 < hostCols.length; k++) { const i = hostCols[k][1], j = hostCols[k + 1][1], x1 = xc(i, i, 0).r, x2 = xc(j, j, 0).x;
    out.push(arrow(x1, x2, y + 21, C.ink), T((x1 + x2) / 2, y + 12, pairs.get(`${i}-${j}`) ? "Layer 2 and 3" : "Layer 3", { anchor: "middle", size: 8.5 })); }
  cols.forEach((S, i) => { if (!S.witness) return; const X = xc(i, i, 0); out.push(R(X.x, y, X.r - X.x, 42, { fill: C.panel, stroke: C.muted, dash: "4 3", rx: 3 }), T((X.x + X.r) / 2, y + 18, "Routed to both sites", { anchor: "middle", size: 11, w: 600, fill: C.muted }), T((X.x + X.r) / 2, y + 33, "Layer 3, witness traffic", { anchor: "middle", size: 9, fill: C.muted })); });
  y += 56;

  // site columns behind everything, then the legend
  const cols0 = cols.map((S, i) => `${R(cx[i], top, cw(i), y - top, { fill: "none", stroke: C.muted, dash: "6 4", sw: 1.2, rx: 0 })}${T(cx[i] + 12, top + 20, `${S.name}${S.witness && !/witness/i.test(S.name) ? " · witness site" : ""}`, { size: 13, fill: C.ink })}`).join("");
  const fams = (["infra", "ops", "auto", "sec", "addon", "edge", "wld", "stor"]         );
  let lx = PAD; y += 4;
  const leg = fams.map(k => { const w = FAM_NAME[k].length * 6 + 30; if (lx + w > W - PAD) { lx = PAD; y += 18; } const s = `${R(lx, y, 11, 11, { fill: fam(k), fo: 0.25, stroke: fam(k), rx: 2 })}${T(lx + 17, y + 9, FAM_NAME[k], { size: 9.5, fill: C.muted })}`; lx += w; return s; }).join("");
  if (!cols.length) out.push(T(W / 2, top + 80, "No clusters yet: add a fleet in Fleet design.", { anchor: "middle", fill: C.muted }));
  const H = Math.max(y + 30, 300);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Logical design"><rect width="${W}" height="${H}" fill="${C.panel}"/>${T(PAD, 30, "Logical design", { size: 16, w: 600 })}${T(W - PAD, 30, `${nf(r.hosts)} hosts · ${nf(r.clusters.length)} clusters · VCF ${esc(d.project.version)}`, { anchor: "end", size: 11, fill: C.muted })}${cols0}${out.join("")}${leg}</svg>`;
}

