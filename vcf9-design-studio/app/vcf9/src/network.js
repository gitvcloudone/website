// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The physical network: racks, top-of-rack switches and the fabric above them, from the design's clusters and the Network card's
// choices. Pure functions: layout() places hosts in racks and lists the checks; svg() draws it for the page, the report and downloads.
// VCF 9.1 physical data center network design (engine/knowledge/designer.json, physicalNetwork): Layer 2 campus (core, aggregation,
// access), Layer 3 leaf/spine with VLANs unique per rack, or a fabric presenting VLANs across racks; two or more ToR switches per host.
import designer from "../../engine/knowledge/designer.json" with { type: "json" };
                                                         
                                                    
                                          

export const PHYS = designer.tables.physicalNetwork.data;
                                           
                                                                                                            
                                                                                                
                                                     
                            
                                                                                                     
                                                                                                            
                                                            
                                                
                                                                        
                                              
                      
 

/** Place every cluster's hosts in racks. Fault domains take a rack each (or more), dedicated Edge racks hold Edge clusters, a stretched
 *  cluster puts half its hosts in each site; the rest fill racks in order, so a cluster can span racks. */
export function layout(d        , r        )            {
  const N = d.network, per = Math.max(2, N.hostsPerRack), cs = r.clusters;
  const two = N.twoSites === "on" || (N.twoSites === "auto" && cs.some(c => c.stretched));
  const sites         = two ? [{ name: "Site A", racks: [] }, { name: "Site B", racks: [] }] : [{ name: "", racks: [] }];
  const nicOf = (id        ) => { const h = d.hostTypes.find(x => x.id === id); return h ? { nics: h.nics, gbps: h.nicGbps } : { nics: 2, gbps: 25 }; };
  const edgeOf = (id        ) => { for (const f of d.fleets) for (const i of f.instances) for (const dm of i.domains) for (const c of dm.clusters) if (c.id === id) return !!c.edge; return false; };
  const newRack = (s      , edge = false) => { const k       = { name: `${s.name ? s.name.slice(-1) + "-" : ""}Rack ${s.racks.length + 1}`, segs: [], edge, hosts: 0 }; s.racks.push(k); return k; };
  const open = (s      ) => { const k = s.racks.filter(x => !x.edge).pop(); return k && !k.own && k.hosts < per ? k : null; };
  // fill: hosts of one cluster into a site, continuing the last open rack
  const fill = (s      , seg                    , n        , fresh = false) => {
    let left = n, k = fresh ? null : open(s);
    while (left > 0) { if (!k || k.hosts >= per) k = newRack(s, seg.kind === "edge"); const m = Math.min(left, per - k.hosts); k.segs.push({ ...seg, hosts: m }); k.hosts += m; left -= m; k = k.hosts < per ? k : null; }
  };
  const order = [...cs.filter(c => c.kind === "mgmt"), ...cs.filter(c => c.kind !== "mgmt")];
  const edges            = [];
  for (const c of order) {
    const nic = nicOf(c.hostTypeId), kind       = edgeOf(c.id) ? "edge" : c.kind, base = { cluster: c.name, kind, ...nic };
    if (kind === "edge" && N.edgeRacks) { edges.push(c); continue; }
    if (c.stretched && two) { fill(sites[0], base, Math.ceil(c.hosts / 2)); fill(sites[1], base, Math.floor(c.hosts / 2)); continue; }
    // a fault domain is a rack (or more) of its own
    if (c.fd >= 3) { const each = Math.floor(c.hosts / c.fd); for (let i = 0; i < c.fd; i++) { const n0 = sites[0].racks.length; fill(sites[0], { ...base, fd: i + 1 }, each + (i < c.hosts % c.fd ? 1 : 0), true); sites[0].racks.slice(n0).forEach(k => { k.own = true; }); } continue; }
    fill(sites[0], base, c.hosts);
  }
  // dedicated NSX Edge racks, after the others
  const edgeRack = (st      ) => { const k = newRack(st, true); k.name = `${st.name ? st.name.slice(-1) + "-" : ""}Edge rack ${st.racks.filter(x => x.edge).length}`; return k; };
  for (const c of edges) {
    let left = c.hosts, k = edgeRack(sites[0]);
    while (left > 0) { if (k.hosts >= per) k = edgeRack(sites[0]); const m = Math.min(left, per - k.hosts); k.segs.push({ cluster: c.name, hosts: m, kind: "edge", ...nicOf(c.hostTypeId) }); k.hosts += m; left -= m; }
  }
  const racks = sites.reduce((a, s) => a + s.racks.length, 0);
  const auto = N.topology === "auto", topology = (auto ? (racks <= 1 ? "single" : "l3") : N.topology)                         ;
  const T = (PHYS.topologies                                                                      )[topology];
  const spans = cs.map(c => ({ cluster: c.name, racks: sites.flatMap(s => s.racks.filter(k => k.segs.some(g => g.cluster === c.name)).map(k => k.name)) }));
  // racks one cluster spans within a site (a stretched cluster's two sites are by design)
  const within = (name        ) => Math.max(0, ...sites.map(s => s.racks.filter(k => k.segs.some(g => g.cluster === name)).length));
  // ToR ports: hosts in a rack × NICs per host ÷ two ToR switches (each host connects to both)
  const busiest = new Map                ();
  for (const s of sites) for (const k of s.racks) { const m = new Map                (); for (const g of k.segs) m.set(g.gbps, (m.get(g.gbps) || 0) + g.hosts * Math.ceil(g.nics / 2)); for (const [g, p] of m) busiest.set(g, Math.max(busiest.get(g) || 0, p)); }
  const w            = [], src = "VCF 9.1 physical network design";
  if (topology === "single" && racks > 1) w.push({ lvl: "crit", t: `Single rack: ${r.hosts} hosts don't fit one rack of ${per}. Raise the hosts per rack, or pick a leaf/spine or three-tier topology.` });
  if (topology === "l3") for (const x of spans) if (within(x.cluster) > 1) w.push({ lvl: "info", t: `${x.cluster} spans ${x.racks.length} racks (${x.racks.join(", ")}): with Layer 3 at the leaf, each rack needs its own VLANs and routable subnets for the cluster's networks, and the spine links carry its vSAN and vMotion traffic (${src}).` });
  if ((topology === "l2" || topology === "threetier") && racks > 1) w.push({ lvl: "info", t: `${T.label}: the same VLANs reach every rack, so each network's broadcast domain spans racks. Keep the uplinks sized for vSAN and vMotion between racks (${src}).` });
  if (N.edgeRacks && !edges.length) w.push({ lvl: "warn", t: "Dedicated NSX Edge racks are on, but no cluster runs NSX Edges. Tick \"Runs NSX Edges\" on the Edge cluster in VCF fleet design." });
  if (edges.length || cs.some(c => edgeOf(c.id))) w.push({ lvl: "info", t: `NSX Edge cluster hosts must be within ${PHYS.latencyMs.edgeCluster} ms of each other, and Edge TEP switch ports need an MTU of at least ${PHYS.mtu.hostTep} (${src}).` });
  if (two) w.push({ lvl: "info", t: `Two sites: hosts of one cluster within ${PHYS.latencyMs.cluster} ms round trip, the witness within ${PHYS.latencyMs.witness} ms (MTU ${PHYS.mtu.witness} is enough for witness traffic). Stretched VLANs need a highly available gateway (VRRP or similar) and the same MTU end to end (${src}).` });
  if (N.twoSites === "on" && !cs.some(c => c.stretched)) w.push({ lvl: "info", t: "Two sites is on, but no cluster is stretched: Site B has no hosts. Stretch a vSAN cluster in VCF fleet design, or turn two sites off." });
  w.push({ lvl: "info", t: `Switch ports: each host connects to two top-of-rack switches at its NIC speed, with independent uplinks (no LACP by default). Host and Edge TEP ports need an MTU of at least ${PHYS.mtu.hostTep}; ${PHYS.mtu.recommended} is recommended (${src}).` });
  return { topology, auto, label: T.label, short: T.short, tradeoff: T.tradeoff, sites, witness: r.witnesses.map(x => x.cluster), spines: topology === "single" ? 0 : 2, racks, hostsPerRack: per, edgeRacks: N.edgeRacks, spans,
    torPorts: [...busiest].sort((a, b) => a[0] - b[0]).map(([gbps, ports]) => ({ gbps, ports })), warnings: w };
}

// ---------- drawing ----------
/** Colours: the page passes its CSS variables (light and dark follow the theme); downloads and the report pass fixed light colours. */
                                                                                                                                                      
export const PRINT          = { ink: "#1a1a2e", muted: "#5b6472", line: "#c9d1db", panel: "#ffffff", bg: "#f4f7fa", mgmt: "#0073bb", wld: "#0f8b8d", edge: "#cc6a00", net: "#7c3aed" };
export const PAGE          = { ink: "var(--ink)", muted: "var(--muted)", line: "var(--line)", panel: "var(--panel)", bg: "var(--bg)", mgmt: "var(--accent)", wld: "var(--wld)", edge: "var(--seg-mg)", net: "var(--tier)" };
const esc = (s         ) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] );
const MAXR = 24;   // racks drawn per site; the rest are summed in one tile

/** The drawing at a target width: racks wrap into rows (each row hangs off one uplink bus), sites stack, the fabric sits on top.
 *  The page draws it at the panel's width; the report and downloads at 1000. */
export function svg(L           , C         , title = "Physical network", width = 1000)         {
  const F = "IBM Plex Sans, Segoe UI, Arial, sans-serif";
  const t = (x        , y        , s        , o                                                                = {}) =>
    `<text x="${x}" y="${y}" font-family="${F}" font-size="${o.size || 11}"${o.w ? ` font-weight="${o.w}"` : ""} text-anchor="${o.anchor || "start"}" fill="${o.fill || C.ink}">${esc(s)}</text>`;
  const rect = (x        , y        , w        , h        , o                                                                                           = {}) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 6}" fill="${o.fill || C.panel}"${o.fo !== undefined ? ` fill-opacity="${o.fo}"` : ""} stroke="${o.stroke || C.line}" stroke-width="${o.sw || 1.2}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}/>`;
  const ln = (x1        , y1        , x2        , y2        , col = C.muted, dash = "", sw = 1.2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
  const kcol = (k      ) => k === "mgmt" ? C.mgmt : k === "edge" ? C.edge : C.wld;
  const W = Math.max(420, width), PAD = 14, TRUNK = PAD + 8, X0 = TRUNK + 16, RW = 150, GAP = 12, SEGH = 30;
  const per = Math.max(1, Math.floor((W - X0 - PAD + GAP) / (RW + GAP)));
  const three = L.topology === "threetier", single = L.topology === "single", cx = (X0 + W - PAD) / 2;
  const out           = [];
  let y = 34;
  out.push(rect(cx - 120, y, 240, 26, { fill: C.bg, rx: 13 }), t(cx, y + 17, "Data center network / WAN", { anchor: "middle", fill: C.muted, size: 10.5 }));
  if (L.witness.length) out.push(rect(W - PAD - 132, y, 132, 26, { fill: C.bg, dash: "4 3" }), t(W - PAD - 66, y + 17, `Witness site (${L.witness.length})`, { anchor: "middle", size: 10, fill: C.muted }));
  y += 26;
  // the fabric above the racks: spines, or core and aggregation; the trunk on the left carries every rack's uplinks to it
  let top = y;
  const tier = (label        , prev          ) => { y += 22; const xs = [cx - 85, cx + 85]; xs.forEach((x, i) => { out.push(rect(x - 64, y, 128, 26, { stroke: C.net }), t(x, y + 17, `${label} ${i + 1}`, { anchor: "middle", w: 600, fill: C.net, size: 10.5 })); for (const p of prev) out.push(ln(x, y, p, top, C.muted)); }); top = y + 26; y += 26; return xs; };
  let lastXs = [cx];
  if (!single) { lastXs = tier(three ? "Core" : "Spine", [cx]); if (three) lastXs = tier("Aggregation", lastXs); }
  else top = y;
  const trunkTop = top; y += 22;
  const busYs           = [];
  const tiles                                                         = L.sites.map(s => ({ site: s.name, racks: s.racks.length > MAXR ? [...s.racks.slice(0, MAXR - 1), { more: s.racks.slice(MAXR - 1) }] : s.racks }));
  for (const [si, s] of tiles.entries()) {
    const rows                     = []; for (let i = 0; i < s.racks.length; i += per) rows.push(s.racks.slice(i, i + per));
    const segMax = (row                ) => Math.max(1, ...row.map(k => "more" in k ? 2 : k.segs.length));
    const siteH = (s.site ? 22 : 0) + rows.reduce((a, row) => a + 18 + 62 + segMax(row) * (SEGH + 6) + 14, 0);
    if (s.site) { out.push(rect(X0 - 6, y - 4, W - PAD - X0 + 6, siteH + 4, { fill: "none", dash: "5 4", rx: 10 }), t(X0 + 4, y + 13, s.site, { w: 600, fill: C.muted })); y += 22; }
    for (const row of rows) {
      const busY = y + 8; busYs.push(busY);
      const xs = row.map((_, i) => X0 + i * (RW + GAP));
      out.push(ln(TRUNK, busY, xs[xs.length - 1] + RW / 2, busY, C.net, "", 1.6));
      const ry = y + 18, h = 62 + segMax(row) * (SEGH + 6);
      row.forEach((k, i) => {
        const x = xs[i];
        out.push(ln(x + RW / 2, busY, x + RW / 2, ry, C.net));
        if ("more" in k) {
          const hosts = k.more.reduce((a, q) => a + q.hosts, 0);
          out.push(rect(x, ry, RW, h, { fill: C.bg }), t(x + RW / 2, ry + 22, `+ ${k.more.length} more racks`, { anchor: "middle", w: 600 }), t(x + RW / 2, ry + 40, `${hosts} hosts`, { anchor: "middle", fill: C.muted }));
          return;
        }
        out.push(rect(x, ry, RW, h, { fill: C.bg, stroke: k.edge ? C.edge : C.line }), t(x + 8, ry + 16, k.name, { w: 600, fill: k.edge ? C.edge : C.ink, size: 10.5 }), t(x + RW - 8, ry + 16, `${k.hosts} host${k.hosts === 1 ? "" : "s"}`, { anchor: "end", fill: C.muted, size: 10 }));
        const ty = ry + 24;
        out.push(rect(x + 8, ty, 62, 20, { stroke: C.net, rx: 4 }), t(x + 39, ty + 14, "ToR A", { anchor: "middle", size: 9.5, fill: C.net }), rect(x + RW - 70, ty, 62, 20, { stroke: C.net, rx: 4 }), t(x + RW - 39, ty + 14, "ToR B", { anchor: "middle", size: 9.5, fill: C.net }));
        k.segs.forEach((g, j) => {
          const gy = ty + 32 + j * (SEGH + 6), c = kcol(g.kind);
          out.push(ln(x + 39, ty + 20, x + 39, gy, c), ln(x + RW - 39, ty + 20, x + RW - 39, gy, c));
          out.push(rect(x + 8, gy, RW - 16, SEGH, { fill: c, fo: 0.12, stroke: c, rx: 4 }), t(x + 13, gy + 13, g.cluster + (g.fd ? ` · FD ${g.fd}` : ""), { size: 9.5, w: 600, fill: c }), t(x + 13, gy + 25, `${g.hosts} × ${g.nics} × ${g.gbps} GbE`, { size: 9, fill: C.muted }));
        });
      });
      y = ry + h + 14;
    }
    if (si < tiles.length - 1) y += 10;
  }
  // the trunk: from the fabric (or the network, for one rack) down the left side to every row's bus
  out.push(ln(TRUNK, trunkTop + 12, TRUNK, Math.max(...busYs), C.net, "", 1.6), ln(TRUNK, trunkTop + 12, Math.max(...lastXs), trunkTop + 12, C.net, "", 1.6), ...lastXs.map(x => ln(x, trunkTop, x, trunkTop + 12, C.net, "", 1.6)));
  if (L.sites.length > 1) out.push(t(TRUNK + 4, busYs[busYs.length - 1] - 4, "inter-site", { size: 9, fill: C.net }));
  // legend and the fabric's rule
  y += 6;
  const leg                     = [["Management domain", C.mgmt], ["Workload domain", C.wld], ["NSX Edge cluster", C.edge], ["Switches and uplinks", C.net]];
  let lx = PAD; for (const [n, c] of leg) { if (lx + 150 > W) { lx = PAD; y += 18; } out.push(rect(lx, y, 12, 12, { fill: c, fo: 0.25, stroke: c, rx: 2 }), t(lx + 18, y + 10, n, { size: 10, fill: C.muted })); lx += 150; }
  y += 30;
  const rule = L.topology === "l3" ? "Layer 3 at each rack's ToR pair, eBGP to the spine; VLANs and subnets unique per rack." : L.topology === "l2" ? "The same VLANs in every rack (Layer 2 to the spine, or a BGP-EVPN fabric)." : three ? "Access switches per rack; VLANs reach every rack through aggregation; routing at aggregation or core." : "One rack: every host on the same pair of switches.";
  out.push(t(PAD, y, rule, { size: 10, fill: C.muted }));
  const H = y + 14;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(`${title}: ${L.label}, ${L.racks} racks`)}" style="max-width:100%;height:auto;display:block"><rect width="${W}" height="${H}" fill="${C.panel}"/>${t(PAD, 22, title, { size: 14, w: 600 })}${t(W - PAD, 22, L.label, { size: 11, fill: C.muted, anchor: "end" })}${out.join("")}</svg>`;
}
