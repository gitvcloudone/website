// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Logical diagram: fleets, VCF instances, domains and clusters, with what manages what. Zoom in for each management cluster's
// appliances, then for every name and address the IP plan gives (semantic zoom). The layout is the same at every zoom: space for the
// detail is kept from the start, so nothing moves as layers appear. Clicking a domain or cluster opens it in the Fleet design section.
                                                   
import { visible } from "./types.js";
                                        
import { esc, nf } from "../../ui.js";
import { fleetName, instName, domName, fleetColor } from "../../design.js";
                                                       
import { nsxMgrOf } from "../../nsx.js";
import { layout, PAGE, PRINT } from "../../network.js";
                                                
import { plan, netsOfCluster, NET_LABEL } from "../../ipplan.js";
                                                         
                                                  

const W = 1400, PAD = 18, DW = 330, DG = 16, LH = 11;
const FONT = `"Clarity City", "Segoe UI", Arial, sans-serif`;
const cut = (s        , n        ) => s.length > n ? s.slice(0, n - 1) + "…" : s;
/** where a detail layer will show its lines: faint bars, one per line, until you zoom in */
const skel = (x        , y        , w        , n        , col        ) => {
  let s = ""; for (let i = 0; i < n; i++) s += `<rect x="${x}" y="${y + i * LH + 3}" width="${Math.round(w * (0.45 + ((i * 37) % 40) / 100))}" height="4" rx="2" fill="${col}" fill-opacity=".5"/>`;
  return s;
};

export const logical          = {
  id: "logical", title: "Logical",
  layers: [
    { id: "overview", name: "Overview", minZoom: 0, hint: "fleets, instances, domains, clusters and NSX" },
    { id: "appliances", name: "Appliances", minZoom: 1.1, hint: "each management cluster's appliances and their size" },
    { id: "addresses", name: "Addresses", minZoom: 1.7, hint: "names, IP addresses, VLANs and subnets from the IP plan" },
  ],
  draw: (v, c) => draw(v, c),
};

                                                                  

function draw({ d, r }      , c         )         {
  const C          = c.print ? PRINT : PAGE, P = plan(d, r, layout(d, r));
  const T = (x        , y        , s        , o                                                                = {}) =>
    `<text x="${x}" y="${y}" font-family='${FONT}' font-size="${o.size || 11}"${o.w ? ` font-weight="${o.w}"` : ""}${o.anchor ? ` text-anchor="${o.anchor}"` : ""} fill="${o.fill || C.ink}">${esc(s)}</text>`;
  const R = (x        , y        , w        , h        , o                                                                                           = {}) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 6}" fill="${o.fill || C.panel}"${o.fo !== undefined ? ` fill-opacity="${o.fo}"` : ""} stroke="${o.stroke || C.line}" stroke-width="${o.sw || 1.2}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}/>`;
  const app = c.on("appliances"), adr = c.on("addresses");
  const byCl = new Map(r.clusters.map(x => [x.id, x]));
  // addresses by what they belong to (a domain, an instance or a cluster), without host and pool rows
  const addrBy = new Map                    ();
  for (const a of P.addrs) if (a.owner && a.comp !== "esx" && !a.pool) { const l = addrBy.get(a.owner) || []; l.push(a); addrBy.set(a.owner, l); }
  const out           = [];
  let y = 44;

  // a cluster: name, hosts and host type, storage, VMs; with appliances and addresses kept room for
  const cluster = (cl            , kind                , nets           )      => {
    const items = cl.mgmt.items, col = kind === "mgmt" ? C.mgmt : C.wld, wcl = DW - 24;
    const appH = items.length ? 14 + items.length * LH : 0, netH = nets.length ? 14 + nets.length * LH : 0, h = 44 + appH + netH;
    return { h, out: (x, y0) => {
      if (!visible(c, x, y0, wcl, h, 0) && c.view) return "";
      const s           = [`<g data-jump="fleet" data-el="cl:${esc(cl.id)}">`, R(x, y0, wcl, h, { fill: col, fo: 0.07, stroke: col, rx: 4 }),
        T(x + 8, y0 + 15, cut(cl.name, 34), { w: 600, size: 11, fill: col }),
        T(x + wcl - 8, y0 + 15, `${nf(cl.hosts)} host${cl.hosts === 1 ? "" : "s"}`, { anchor: "end", size: 10.5 }),
        T(x + 8, y0 + 31, cut(`${cl.hostType} · ${cl.storage}${cl.stretched ? " · stretched" : ""}`, 52), { size: 9.5, fill: C.muted }),
        T(x + wcl - 8, y0 + 31, kind === "wld" || cl.vms ? `${nf(cl.vms)} VMs` : "", { anchor: "end", size: 9.5, fill: C.muted })];
      if (cl.short) s.push(T(x + wcl - 8, y0 + 42, `needs ${nf(cl.need)} hosts`, { anchor: "end", size: 8.5, w: 600, fill: "#c21d00" }));
      let yy = y0 + 44;
      if (items.length) {
        s.push(T(x + 8, yy + 9, `${items.length} appliance${items.length === 1 ? "" : "s"} · ${nf(cl.mgmt.vcpu)} vCPU · ${nf(cl.mgmt.ram)} GB RAM`, { size: 8.5, w: 600, fill: C.muted }));
        yy += 14;
        if (app && visible(c, x, yy, wcl, items.length * LH)) for (const [i, it] of items.entries()) {
          const ly = yy + i * LH + 8;
          s.push(T(x + 14, ly, cut(it.name, adr ? 40 : 52), { size: 7.5 }), T(x + wcl - 8, ly, `${nf(it.vcpu)} vCPU · ${nf(it.ram)} GB`, { size: 7, fill: C.muted, anchor: "end" }));
        } else s.push(skel(x + 14, yy, wcl - 28, items.length, C.line));
        yy += items.length * LH;
      }
      if (nets.length) {
        s.push(T(x + 8, yy + 9, "Host networks", { size: 8.5, w: 600, fill: C.muted })); yy += 14;
        if (adr && visible(c, x, yy, wcl, nets.length * LH)) for (const [i, n] of nets.entries()) s.push(T(x + 14, yy + i * LH + 8, cut(`${NET_LABEL[n.kind]}${n.rack ? ` (${n.rack})` : ""}`, 30), { size: 7.5 }), T(x + wcl - 8, yy + i * LH + 8, `${n.vlan ? `VLAN ${n.vlan} · ` : ""}${n.cidr || "to plan"}`, { size: 7, fill: C.muted, anchor: "end" }));
        else s.push(skel(x + 14, yy, wcl - 28, nets.length, C.line));
      }
      s.push("</g>"); return s.join("");
    } };
  };

  // a domain: name and kind, who manages its vCenter and NSX, its clusters, and its addresses
  const domain = (f        , ii        , dm         , mgName        )      => {
    const kind = dm.kind, col = kind === "mgmt" ? C.mgmt : C.wld, ns = nsxMgrOf(f, dm);
    const nsxLine = kind === "mgmt" ? "Its own vCenter and NSX Manager" : ns.mode === "own" ? `vCenter and its own NSX Manager, running in ${mgName}` : ns.mode === "join" ? `vCenter in ${mgName} · shares ${domName(f, ii, ns.root)}'s NSX Manager` : `vCenter in ${mgName} · shares ${mgName}'s NSX Manager`;
    const cls = dm.clusters.map(x => byCl.get(x.id)).filter(Boolean).map(x => cluster(x , kind, netsOfCluster(P.nets, x .id)));
    const adrs = [...(kind === "mgmt" ? addrBy.get(f.instances[ii].id) || [] : []), ...(addrBy.get(dm.id) || []), ...dm.clusters.flatMap(x => addrBy.get(x.id) || [])];
    const adrH = adrs.length ? 14 + adrs.length * LH : 0;
    const hosts = cls.length ? dm.clusters.reduce((a, x) => a + (byCl.get(x.id)?.hosts || 0), 0) : 0;
    const h = 52 + cls.reduce((a, b) => a + b.h + 8, 0) + adrH + 6;
    return { h, out: (x, y0) => {
      const s           = [`<g data-jump="fleet" data-el="dom:${esc(dm.id)}">`, R(x, y0, DW, h, { fill: C.panel, stroke: col, sw: 1.6 }), `<rect x="${x}" y="${y0}" width="${DW}" height="5" rx="2" fill="${col}"/>`,
        T(x + 12, y0 + 22, cut(domName(f, ii, dm), 30), { w: 600, size: 13 }), T(x + DW - 12, y0 + 22, `${kind === "mgmt" ? "Management domain" : "Workload domain"} · ${nf(hosts)} hosts`, { anchor: "end", size: 9.5, fill: col, w: 600 }),
        T(x + 12, y0 + 38, cut(nsxLine, 62), { size: 9.5, fill: C.muted }), "</g>"];
      let yy = y0 + 48;
      for (const b of cls) { s.push(b.out(x + 12, yy)); yy += b.h + 8; }
      if (adrs.length) {
        s.push(T(x + 12, yy + 9, `Names and addresses (${adrs.length})`, { size: 8.5, w: 600, fill: C.muted })); yy += 14;
        if (adr && visible(c, x, yy, DW, adrs.length * LH)) for (const [i, a] of adrs.entries()) s.push(T(x + 18, yy + i * LH + 8, cut(a.fqdn || a.component, 40), { size: 7.5 }), T(x + DW - 12, yy + i * LH + 8, a.ip || "to plan", { size: 7, fill: C.muted, anchor: "end" }));
        else s.push(skel(x + 18, yy, DW - 30, adrs.length, C.line));
      }
      return s.join("");
    } };
  };

  const per = Math.max(1, Math.floor((W - 2 * PAD - 24 + DG) / (DW + DG)));
  d.fleets.forEach((f, fi) => {
    const fr = r.fleets[fi], fc = d.fleets.length > 1 ? fleetColor(fi) : C.mgmt;
    out.push(`<rect x="${PAD}" y="${y}" width="6" height="22" rx="2" fill="${fc}"/>`, T(PAD + 14, y + 16, fleetName(f, fi), { w: 600, size: 15 }),
      T(W - PAD, y + 16, fr ? `${fr.profile} · ${nf(fr.hosts)} hosts · ${fr.instances} instance${fr.instances === 1 ? "" : "s"} · ${fr.domains} domains` : "", { anchor: "end", size: 10.5, fill: C.muted }));
    y += 32;
    f.instances.forEach((inst, ii) => {
      const mg = inst.domains[0], mgName = mg ? domName(f, ii, mg) : "the management domain";
      const blks = inst.domains.map(dm => domain(f, ii, dm, mgName));
      const rows          = []; for (let i = 0; i < blks.length; i += per) rows.push(blks.slice(i, i + per));
      const ih = 34 + rows.reduce((a, row) => a + Math.max(...row.map(b => b.h)) + DG, 0);
      out.push(R(PAD, y, W - 2 * PAD, ih, { fill: C.bg, dash: "5 4", rx: 10 }),
        T(PAD + 12, y + 20, `${instName(inst, ii)}${ii === 0 ? " · runs the fleet's management components" : ""}`, { w: 600, size: 11.5, fill: C.muted }));
      let yy = y + 32;
      for (const row of rows) {
        row.forEach((b, i) => out.push(b.out(PAD + 12 + i * (DW + DG), yy)));
        yy += Math.max(...row.map(b => b.h)) + DG;
      }
      y += ih + 14;
    });
    y += 10;
  });
  if (!d.fleets.length) { out.push(T(W / 2, y + 30, "No fleets yet: add one in Fleet design.", { anchor: "middle", fill: C.muted })); y += 60; }
  const H = Math.max(y + 10, 300);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Logical design"><rect width="${W}" height="${H}" fill="${C.panel}"/>${T(PAD, 26, "Logical design", { size: 15, w: 600 })}${T(W - PAD, 26, `${nf(r.hosts)} hosts · ${nf(r.clusters.length)} clusters · VCF ${esc(d.project.version)}`, { anchor: "end", size: 11, fill: C.muted })}${out.join("")}</svg>`;
}
