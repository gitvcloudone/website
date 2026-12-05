// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Architecture diagrams from the design: a layout model of boxes and links, laid out here once, then
// rendered as SVG (on the page, in the HLD, and as PNG) and as an editable draw.io file. Pure functions
// of the design → data / text (no DOM); tested.
import { NETWORK, NSX, isVsan } from "../../engine/src/index.js";
                                                                      
import { STORAGE } from "./fields.js";
import { effective, networksOf, nicsOf, sizedClusters } from "./hostnet.js";
import { storageLabel, datastoresOf, arrayLoad, protocolLabel } from "./storage.js";
import { allDomains, effectiveNsx, asns } from "./nsx.js";
import { xml } from "./export/zip.js";
import { productName } from "./flags.js";

                                                                                                                 
                                                                                                                                                               
                                                                                    
                                                                                                                          

const LINE = 16, HEAD = 22, PAD = 12, GAP = 16;
const boxH = (lines        ) => HEAD + lines * LINE + PAD;
const nf = (n        ) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });

/** Instances side by side; in each, its domains side by side; in each domain, its clusters stacked. */
export function topologyDiagram(d        , r              )          {
  const sized = sizedClusters(d, r), nodes         = [], links         = [];
  // wide enough for a host type name ("2 × 36-core Intel Xeon, 1,536 GB") after the host count
  const CW = 290;
  let x = 0, maxH = 0;
  for (const inst of d.topology.instances) {
    const doms = [inst.mgmt, ...inst.wlds], ix = x, iy = 0;
    let dx = ix + PAD, instH = 0;
    for (const dm of doms) {
      const nsx = dm.kind === "mgmt" ? "Management NSX" : dm.nsx === "dedicated" ? `Dedicated NSX (${dm.nsxSize})` : "NSX shared with management";
      const dLines = [`vCenter ${dm.vcSize || "per model"}`, nsx];
      let cy = iy + HEAD + PAD + boxH(dLines.length) - PAD;
      const children         = [];
      // every cluster the engine sized gets its own labelled box: the design's clusters and those sizing added
      // (dashed). A domain with many clusters lays them out in a grid so the diagram stays readable.
      const list = sized.filter(z => z.dm === dm), cols = list.length > 16 ? 3 : list.length > 6 ? 2 : 1;
      const boxes = list.map(({ c, hosts, added, from }) => {
        const ht = d.hostTypes.find(h => h.id === c.hostType) || d.hostTypes[0];
        const rc = r.clusters.find(z => z.c.id === c.id);
        const lines = [`${hosts} hosts${ht ? ` · ${ht.name}` : ""}`,
          `${storageLabel(d, c)}${isVsan(c) && rc?.pol ? ` · ${rc.pol.label.replace(/ \(auto\)$/, "")}` : ""}`,
          ...(z => z.length ? [`Datastores: ${z.map(x => x.a.name).join(", ")}`] : [])(datastoresOf(d, c)),
          ...(c.topo === "stretched" ? ["Stretched across two sites"] : []),
          ...(c.tierOn ? [`Memory tiering ${c.tierPct}%`] : []),
          ...(c.supOn ? ["vSphere Supervisor"] : []),
          ...(added ? [`Added by sizing (as ${from .name})`] : [])];
        return { id: `cl-${c.id}`, title: c.name, lines, dashed: added };
      });
      for (let i = 0; i < boxes.length; i += cols) {
        const row = boxes.slice(i, i + cols), rh = Math.max(...row.map(x => boxH(x.lines.length)));
        row.forEach((x, k) => children.push({ id: x.id, kind: "cluster", x: dx + PAD + k * (CW + GAP), y: cy, w: CW, h: rh, title: x.title, lines: x.lines, parent: `dm-${dm.id}`, ...(x.dashed ? { dashed: true } : {}) }));
        cy += rh + GAP;
      }
      const DWc = cols * CW + (cols - 1) * GAP + 2 * PAD;
      for (const e of dm.edges) {
        const n       = { id: `ed-${dm.id}-${e.id}`, kind: "edge", x: dx + PAD, y: cy, w: DWc - 2 * PAD, h: boxH(1), title: `Edge cluster ${e.name}`,
          lines: [e.on === "bm" ? `${e.nodes} bare-metal edges` : `${e.nodes} × ${e.size} edge VMs on ${dm.clusters.find(c => c.id === e.on)?.name || "a cluster"}`], parent: `dm-${dm.id}` };
        children.push(n); cy += n.h + GAP;
      }
      const dh = cy - iy - HEAD - PAD + PAD - GAP + PAD;
      nodes.push({ id: `dm-${dm.id}`, kind: "domain", x: dx, y: iy + HEAD + PAD, w: DWc, h: Math.max(dh, boxH(dLines.length)), title: `${dm.name} (${dm.kind === "mgmt" ? "management domain" : "workload domain"})`, lines: dLines, parent: `in-${inst.id}` }, ...children);
      instH = Math.max(instH, dh + HEAD + 2 * PAD);
      dx += DWc + GAP;
    }
    const iw = dx - ix - GAP + PAD;
    nodes.unshift({ id: `in-${inst.id}`, kind: "instance", x: ix, y: iy, w: iw, h: instH, title: `${inst.name} · ${inst.profile || d.fleet.profile}`, lines: [] });
    x += iw + 2 * GAP; maxH = Math.max(maxH, instH);
  }
  // storage systems: a row under the fleet, each with what uses it
  let sx = 0; const sy = maxH + 2 * GAP, SW = 290;
  for (const l of arrayLoad(d, r)) {
    const lines = [`${protocolLabel(l.a.protocol)}${l.a.model ? ` · ${l.a.model}` : ""}`,
      l.a.usableTiB ? `${nf(l.need)} of ${nf(l.effective)} TiB effective used${l.short ? " · SHORT" : ""}` : `${nf(l.need)} TiB needed`,
      `Principal for: ${l.principal.map(p => p.name).join(", ") || "none"}`, ...(l.ds.length ? [`Datastores for: ${[...new Set(l.ds.map(z => z.name))].join(", ")}`] : [])];
    nodes.push({ id: `st-${l.a.id}`, kind: "storage", x: sx, y: sy, w: SW, h: boxH(lines.length), title: l.a.name, lines }); sx += SW + GAP;
  }
  const sh = d.storage.arrays.length ? Math.max(...nodes.filter(n => n.kind === "storage").map(n => n.h)) + 2 * GAP : 0;
  return { id: "topology", title: "Fleet topology", w: Math.max(x - 2 * GAP, sx - GAP, 200), h: Math.max(maxH, 60) + sh, nodes: order(nodes), links };
}

/** One band per domain: its clusters (switches and VMkernel networks), the top-of-rack switches, NSX connectivity and the upstream routers. */
export function networkDiagram(d        , r              )          {
  const sized = sizedClusters(d, r), nodes         = [], links         = [];
  const multi = d.topology.instances.length > 1;
  const COL = { cl: 0, tor: 350, nsx: 600, rtr: 880 }, CW = 290, W = 220;
  let y = 0;
  for (const { inst, dm } of allDomains(d)) {
    const v = effectiveNsx(d, dm), a = asns(d, dm), cen = v.model === "centralized", nodesN = dm.edges.reduce((s, e) => s + (e.nodes || 0), 0);
    const band = `bd-${dm.id}`, top = y + HEAD + PAD;
    let cy = top;
    const cls         = [];
    for (const { c, hosts, added } of sized.filter(z => z.dm === dm)) {   // each cluster with its own networks, those sizing added too
      const ev = effective(d, c), m = NETWORK.vdsModels[ev.vds], row = (k        ) => d.plan.rows[`${c.id}:${k}`] || {};
      const keyOf                         = { "ESX management": "esx", vMotion: "vmotion", vSAN: "vsan", "Host TEP (NSX overlay)": "tep" }, keyFor = (net        ) => keyOf[net] || (net.startsWith("IP storage") ? "ipstor" : "");
      const lines = [`${nicsOf(d, c.hostType)} × ${ev.nicGbps} Gb/s · ${m.vds === 2 ? "2 switches" : "1 switch"} · MTU ${ev.mtu}`,
        ...networksOf(d, c, hosts).map(n => { const p = row(keyFor(n.net)); return `${n.net.replace(" (NSX overlay)", "")}: ${p.vlan ? `VLAN ${p.vlan}` : "VLAN to enter"}${p.cidr ? ` · ${p.cidr}` : ""}`; })];
      const n       = { id: `nc-${c.id}`, kind: "cluster", x: COL.cl, y: cy, w: CW, h: boxH(lines.length), title: `${c.name} (${hosts} hosts${added ? ", added by sizing" : ""})`, lines, parent: band, ...(added ? { dashed: true } : {}) };
      cls.push(n); cy += n.h + GAP;
    }
    const tor       = { id: `tor-${dm.id}`, kind: "switch", x: COL.tor, y: top, w: W - 20, h: boxH(2), title: "Top-of-rack switches", lines: ["VLAN trunks to hosts", "Gateways for host networks"], parent: band };
    const nsxLines = cen
      ? [`Tier-0 gateway, ${v.t0Ha === "aa" ? "active-active" : "active-standby"}`, nodesN ? `${nodesN} edge nodes` : "No edges yet", "Peering VLANs A and B", `VPC external block /${v.extPrefix}`]
      : [`Transit gateway, ${v.tgwHa === "aa" ? "active-active" : "active-standby"}`, "No edges needed", "On the external VLAN", `VPC external block /${v.extPrefix}`];
    const nsx       = { id: `nsx-${dm.id}`, kind: "nsx", x: COL.nsx, y: top, w: W, h: boxH(nsxLines.length), title: `NSX: ${NSX.models[v.model                           ]?.label.split(" (")[0] || v.model}`, lines: nsxLines, parent: band };
    const rtr       = { id: `rtr-${dm.id}`, kind: "router", x: COL.rtr, y: top, w: W, h: boxH(cen ? 2 : 1), title: "Upstream routers", lines: cen ? [a.peerAsn ? `ASN ${a.peerAsn}` : "ASN to enter", `BGP with Tier-0${a.localAsn ? ` (ASN ${a.localAsn})` : ""}${v.bfd ? ", BFD" : ""}`] : ["External VLAN gateway"], parent: band };
    const bh = Math.max(cy - GAP, top + Math.max(tor.h, nsx.h, rtr.h)) - y + PAD;
    nodes.push({ id: band, kind: "domain", x: -PAD, y, w: COL.rtr + W + 2 * PAD, h: bh, title: multi ? `${inst.name} / ${dm.name}` : dm.name, lines: [] }, ...cls, tor, nsx, rtr);
    for (const n of cls) links.push({ from: n.id, to: tor.id });
    links.push(cen ? { from: nsx.id, to: rtr.id } : { from: nsx.id, to: tor.id });
    if (cen) links.push({ from: nsx.id, to: tor.id, dashed: true });
    y += bh + 2 * GAP;
  }
  return { id: "network", title: "Network", w: COL.rtr + W + PAD, h: Math.max(y - 2 * GAP, 60), nodes: order(nodes), links };
}

// containers first, so they draw behind what they hold
const RANK                       = { instance: 0, domain: 1, cluster: 2, edge: 2, nsx: 2, switch: 2, router: 2, storage: 2, note: 3 };
const order = (ns        ) => [...ns].sort((a, b) => RANK[a.kind] - RANK[b.kind]);

// ---------- SVG ----------
const FILL                                               = {
  instance: ["#f4f7fb", "#9fb3c8"], domain: ["#ffffff", "#7a93ad"], cluster: ["#e8f1fb", "#3b78b5"], edge: ["#fff4e5", "#c77d1a"],
  nsx: ["#eef7ee", "#3f8f4a"], switch: ["#f1eefa", "#6b55b3"], router: ["#f1eefa", "#6b55b3"], storage: ["#fdf2f8", "#b0447e"], note: ["#ffffff", "#bbbbbb"],
};
const clamp = (v        , lo        , hi        ) => Math.max(lo, Math.min(hi, v));
/** Where a link leaves a box: the side facing the other box, level with it where the two overlap. */
const anchor = (n      , to      ) => {
  const tx = to.x + to.w / 2, ty = to.y + to.h / 2;
  if (to.x >= n.x + n.w || to.x + to.w <= n.x) return { x: tx > n.x + n.w / 2 ? n.x + n.w : n.x, y: clamp(ty, n.y + 14, n.y + n.h - 14) };
  return { x: clamp(tx, n.x + 14, n.x + n.w - 14), y: ty > n.y + n.h / 2 ? n.y + n.h : n.y };
};

/** The diagram as a standalone SVG document. */
export function toSvg(g         )         {
  const M = 24, W = g.w + 2 * M, H = g.h + 2 * M + 28, by = new Map(g.nodes.map(n => [n.id, n]));
  const box = (n      ) => { const [f, s] = FILL[n.kind], container = n.kind === "instance" || n.kind === "domain";
    return `<g><rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${container ? 10 : 6}" fill="${f}" stroke="${s}" stroke-width="${container ? 1.2 : 1.5}"${n.dashed ? ` stroke-dasharray="6 4"` : ""}/>` +
      `<text x="${n.x + 10}" y="${n.y + 16}" font-weight="600" font-size="${n.kind === "instance" ? 14 : 12.5}" fill="#1f2d3d">${xml(n.title)}</text>` +
      n.lines.map((l, i) => `<text x="${n.x + 10}" y="${n.y + HEAD + 12 + i * LINE}" font-size="11.5" fill="#3a4a5c">${xml(l)}</text>`).join("") + `</g>`; };
  const link = (l      ) => { const a = by.get(l.from), b = by.get(l.to); if (!a || !b) return "";
    const p = anchor(a, b), q = anchor(b, a), mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
    return `<line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" stroke="#5b6b7c" stroke-width="1.4"${l.dashed ? ` stroke-dasharray="5 4"` : ""}/>` +
      (l.label ? `<rect x="${mx - l.label.length * 3.3 - 4}" y="${my - 9}" width="${l.label.length * 6.6 + 8}" height="16" rx="3" fill="#ffffff" opacity="0.92"/><text x="${mx}" y="${my + 3}" font-size="10.5" text-anchor="middle" fill="#3a4a5c">${xml(l.label)}</text>` : ""); };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Helvetica, Arial, sans-serif">` +
    `<rect width="${W}" height="${H}" fill="#ffffff"/><text x="${M}" y="${M + 4}" font-size="16" font-weight="700" fill="#1f3a5f">${xml(g.title)}</text>` +
    `<g transform="translate(${M + (g.nodes.some(n => n.x < 0) ? 12 : 0)},${M + 28})">${g.nodes.map(box).join("")}${g.links.map(link).join("")}</g></svg>`;
}

// ---------- draw.io ----------
/** The diagram as a draw.io file (uncompressed mxGraph XML): every box and link is editable. */
export function toDrawio(g         )         {
  const id = (s        ) => xml(s.replace(/[^A-Za-z0-9_-]/g, "_")), byId = new Map(g.nodes.map(n => [n.id, n]));
  const cells = g.nodes.map(n => {
    const [f, s] = FILL[n.kind], container = n.kind === "instance" || n.kind === "domain", par = n.parent && byId.get(n.parent);
    const x = par ? n.x - par.x : n.x, y = par ? n.y - par.y : n.y;
    const value = `<b>${xml(n.title)}</b>${n.lines.map(l => `<br>${xml(l)}`).join("")}`;
    const style = `rounded=1;arcSize=${container ? 4 : 8};whiteSpace=wrap;html=1;align=left;verticalAlign=top;spacingLeft=8;spacingTop=2;fillColor=${f};strokeColor=${s};fontSize=11;${n.dashed ? "dashed=1;" : ""}${container ? "container=1;collapsible=0;" : ""}`;
    return `<mxCell id="${id(n.id)}" value="${xml(value)}" style="${style}" vertex="1" parent="${par ? id(par.id) : "1"}"><mxGeometry x="${x}" y="${y}" width="${n.w}" height="${n.h}" as="geometry"/></mxCell>`;
  });
  const edges = g.links.map((l, i) => `<mxCell id="lk${i}" value="${xml(l.label || "")}" style="endArrow=none;html=1;fontSize=10;strokeColor=#5b6b7c;${l.dashed ? "dashed=1;" : ""}labelBackgroundColor=#ffffff;" edge="1" parent="1" source="${id(l.from)}" target="${id(l.to)}"><mxGeometry relative="1" as="geometry"/></mxCell>`);
  return `<mxfile host="${xml(productName())}"><diagram id="${g.id}" name="${xml(g.title)}"><mxGraphModel dx="1200" dy="800" grid="1" gridSize="10" guides="1" page="0"><root>` +
    `<mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join("")}${edges.join("")}</root></mxGraphModel></diagram></mxfile>`;
}

export function diagrams(d        , r              )            {
  return d.topology.instances.length ? [topologyDiagram(d, r), networkDiagram(d, r)] : [];
}
