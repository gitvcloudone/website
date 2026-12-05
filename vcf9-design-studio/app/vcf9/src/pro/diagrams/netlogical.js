// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Network diagram: the design's networks in three views, each like a page of a VCF network design. Management networks per VCF instance
// (which components sit on the VM management and the VCF management port groups); north/south connectivity per domain (centralized:
// Edge cluster, Tier-0 and BGP to the top-of-rack pair, then the transit gateway; distributed: the transit gateway on its external
// VLAN); host networking per cluster (its distributed switches, port groups and uplinks). Zoom in for VLANs and subnets, then for
// gateways, ASNs, peer addresses, distributed port group names and MTUs. Everything comes from the design and its IP plan; VPCs themselves are
// created later in VCF Automation, so only the blocks they draw from are shown.
                                                   
import { visible } from "./types.js";
                                        
import { esc, nf } from "../../ui.js";
import { instName, hostTypeOf, siteAt, site2At, newPlan } from "../../design.js";
                                                                            
import { instDom } from "../../engine.js";
                                                  
import { connOf, edgeOf, haLabel } from "../../nsx.js";
import { layout, PAGE, PRINT } from "../../network.js";
                                                
import { plan, netsOfCluster } from "../../ipplan.js";
                                                                 
import { objectNames } from "../../objects.js";
import { FAM_PRINT } from "./logical.js";
                                        

const W = 1400, PAD = 24, GAP = 18, CHW = 128, CHH = 58;
const FONT = `"Clarity City", "Segoe UI", Arial, sans-serif`;
const cut = (s        , n        ) => s.length > n ? s.slice(0, n - 1) + "…" : s;

/** what each address record is, in a box's words */
const COMP                                = {
  vcenter: ["vCenter", "infra"], nsxNode: ["NSX Manager", "infra"], nsxVip: ["", "infra"], sddc: ["SDDC Manager", "infra"], cloudProxy: ["VCF Operations collector", "ops"],
  ops: ["VCF Operations", "ops"], fleetSvc: ["Fleet management services", "ops"], idb: ["VCF Identity Broker", "sec"], license: ["VCF License Server", "infra"],
  auto: ["VCF Automation", "auto"], autoRuntime: ["VCF Automation runtime", "auto"], instSvc: ["VCF management services", "infra"], runtime: ["VCF services runtime", "infra"],
  edge: ["NSX Edge nodes", "edge"], witness: ["vSAN witness", "stor"], pnr: ["Protection and Recovery", "sec"], gm: ["NSX Global Manager", "infra"], gmVip: ["", "infra"], mgmtSvcRange: ["Management services range", "infra"], autoRange: ["VCF Automation range", "auto"],
};

export const netlogical          = {
  id: "network", title: "Network",
  layers: [
    { id: "overview", name: "Networks", minZoom: 0, hint: "management networks, north/south connectivity and host networking" },
    { id: "vlans", name: "VLANs and subnets", minZoom: 1.1, hint: "each network's VLAN and subnet" },
    { id: "details", name: "Gateways, BGP and addresses", minZoom: 1.7, hint: "DNS names and addresses of every component, gateways, ASNs, BGP peers, distributed port group names and MTUs" },
  ],
  draw: (v, c) => draw(v, c),
};

function draw({ d, r }      , c         )         {
  const C          = c.print ? PRINT : PAGE, L = layout(d, r), P = plan(d, r, L), OBJ = objectNames(d), Pl = { ...newPlan(), ...d.plan };
  const fam = (k     ) => c.print ? FAM_PRINT[k] : `var(--fam-${k}, ${FAM_PRINT[k]})`;
  const vl = c.on("vlans"), dt = c.on("details");
  const T = (x        , y        , s        , o                                                                = {}) =>
    `<text x="${x}" y="${y}" font-family='${FONT}' font-size="${o.size || 11}"${o.w ? ` font-weight="${o.w}"` : ""}${o.anchor ? ` text-anchor="${o.anchor}"` : ""} fill="${o.fill || C.ink}">${esc(s)}</text>`;
  const R = (x        , y        , w        , h        , o                                                                                           = {}) =>
    (o.fo !== undefined && o.fill !== "none" ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 4}" fill="${C.panel}"/>` : "") + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 4}" fill="${o.fill || C.panel}"${o.fo !== undefined ? ` fill-opacity="${o.fo}"` : ""} stroke="${o.stroke || C.line}" stroke-width="${o.sw || 1.2}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}/>`;
  const ln = (x1        , y1        , x2        , y2        , col        , sw = 1.3, dash = "") => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
  /** a router: a circle with its arrows (our own mark) */
  const router = (x        , y        , col        ) => `<circle cx="${x}" cy="${y}" r="13" fill="${C.panel}" stroke="${col}" stroke-width="1.6"/><path d="M ${x - 7} ${y} H ${x + 7} M ${x} ${y - 7} V ${y + 7} M ${x + 4} ${y - 3} L ${x + 7} ${y} L ${x + 4} ${y + 3} M ${x - 3} ${y - 4} L ${x} ${y - 7} L ${x + 3} ${y - 4}" fill="none" stroke="${col}" stroke-width="1.4"/>`;
  const net = new Map(P.nets.map(n => [n.key, n]));
  /** a part of the drawing that opens rows of the IP and DNS plan: networks ("nets"), addresses ("addrs") or the BGP list */
  const link = (gt                          , keys          , label        , inner        ) => `<g data-jump="ip" data-gt="${gt}" data-addr="${esc(JSON.stringify(keys))}" data-label="${esc(label)}"><title>${esc(`${label} · Click for it in the IP and DNS plan`)}</title>${inner}</g>`;
  const nk = (...ns                         ) => ns.filter((n)               => !!n).map(n => n.key);
  const vlanOf = (n          ) => n ? `${n.vlan ? `VLAN ${n.vlan}` : "VLAN to plan"} · ${n.cidr || "subnet to plan"}` : "";
  const gwOf = (n          ) => n ? `gateway ${n.gw || "to plan"} · MTU ${nf(n.mtu)}` : "";
  const byCl = new Map(r.clusters.map(x => [x.id, x]));
  const short = (o             ) => o ? o.name.split("-").pop() || o.name : "";
  const out           = [];
  let y = 60;
  const section = (title        , sub        ) => { out.push(T(PAD, y + 18, title, { size: 15, w: 600 }), T(PAD, y + 34, sub, { size: 10, fill: C.muted }), ln(PAD, y + 42, W - PAD, y + 42, C.line, 1)); y += 56; };

  // ---------- 1. management networks, per VCF instance ----------
  section("Management networks", Pl.vcfNet === "separate" ? "VCF management on its own VLAN: management VMs on the VM management distributed port group, VCF management components on the VCF management distributed port group" : "VCF management shares the VM management VLAN: every management component on one distributed port group");
  const addrByNet = new Map                    (); for (const a of P.addrs) if (!a.pool || a.comp !== "pool") { const l = addrByNet.get(a.net) || []; l.push(a); addrByNet.set(a.net, l); }
  /** the boxes on a network: one per kind of component, with how many */
  const boxesOn = (key        ) => {
    const m = new Map                                                                                                                          ();
    // a cluster's own address: the NSX Manager VIP (by domain), the Global Manager cluster address (by federation and role)
    const roleOf = (a          ) => /standby/.test(a.component) ? "standby" : "active";
    const vips = new Map((addrByNet.get(key) || []).filter(a => a.comp === "nsxVip" || a.comp === "gmVip").map(a => [a.comp === "gmVip" ? `${a.owner}|${roleOf(a)}` : a.owner || "", a]));
    for (const a of addrByNet.get(key) || []) {
      if (a.comp === "pool" || a.comp === "esx") continue;
      const k = a.comp || "", [nm0, fm] = COMP[k] || [a.component.replace(/ for .*$/, ""), "infra"       ]; if (!nm0) continue;
      const fr = (k === "vcenter" || k === "nsxNode" || k === "pnr" || k === "gm") && /for (.+)$/.test(a.component) ? a.component.match(/for (.+)$/) [1] : "";
      const sub = k === "gm" ? `${roleOf(a)} · ${fr}` : fr, key = `${nm0}|${sub}`;
      const g = m.get(key); if (g) { g.n++; g.all.push(a); if (a.key) g.keys.push(a.key); }
      else { const vip = k === "nsxNode" ? vips.get(a.owner || "") : k === "gm" ? vips.get(`${a.owner}|${roleOf(a)}`) : undefined; m.set(key, { name: nm0, sub, fam: fm, n: 1, a, all: [a], keys: [...(vip?.key ? [vip.key] : []), ...(a.key ? [a.key] : [])], ...(vip ? { vip } : {}) }); }
    }
    return [...m.values()];
  };
  const chips = (bs                            , x        , yy        , w        , lineY        , col        ) => {
    const k = Math.max(1, Math.floor((w + 8) / (CHW + 8))), s           = [];
    bs.forEach((b, i) => { const cx = x + (i % k) * (CHW + 8), cy = yy + Math.floor(i / k) * (CHH + 18), f = fam(b.fam);
      if (i < k) s.push(ln(cx + CHW / 2, lineY, cx + CHW / 2, cy, col, 1.1));
      else s.push(ln(cx + CHW / 2, cy - 18, cx + CHW / 2, cy, col, 1.1));
      // every DNS name and address on hover
      const list = [...(b.vip ? [b.vip] : []), ...b.all].map(a => `${a.fqdn || a.component}${a.ip ? ` ${a.ip}` : ""}`);
      s.push(`<g${b.keys.length ? ` data-jump="ip" data-gt="addrs" data-addr="${esc(JSON.stringify(b.keys))}" data-label="${esc(`${b.name}${b.sub ? ` (${b.sub})` : ""}`)}"` : ""}><title>${esc(`${b.name}${b.n > 1 ? ` ×${b.n}` : ""}${b.sub ? ` · ${b.sub}` : ""}\n${list.slice(0, 12).join("\n")}${list.length > 12 ? `\n+${list.length - 12} more` : ""}${b.keys.length ? "\nClick for its names and addresses" : ""}`)}</title>`, R(cx, cy, CHW, CHH, { fill: f, fo: 0.08, stroke: f, rx: 3 }), T(cx + CHW / 2, cy + 14, cut(b.name + (b.n > 1 ? ` ×${b.n}` : ""), 25), { anchor: "middle", size: 8.8, w: 600 }));
      if (b.sub) s.push(T(cx + CHW / 2, cy + 25, cut(b.sub, 28), { anchor: "middle", size: 8, fill: C.muted }));
      // DNS names and addresses, every node's (the cluster's own name first), up to four
      const names = [...(b.vip ? [b.vip] : []), ...b.all].filter(a => a.fqdn).map(a => `${a.fqdn}${a.ip ? ` · ${a.ip}` : ""}`);
      if (dt && visible(c, cx, cy, CHW, CHH)) {
        if (names.length <= 1) s.push(T(cx + CHW / 2, cy + 42, cut(names[0] || "name to plan", 44), { anchor: "middle", size: 5.6, fill: C.muted }));
        else { const shown = names.length > 4 ? names.slice(0, 3) : names;
          shown.forEach((nm0, j) => s.push(T(cx + CHW / 2, cy + 33 + j * 6.2, cut(nm0, 54), { anchor: "middle", size: 4.4, fill: C.muted })));
          if (names.length > 4) s.push(T(cx + CHW / 2, cy + 33 + 3 * 6.2, `+${names.length - 3} more`, { anchor: "middle", size: 5.2, fill: C.muted })); }
      }
      s.push("</g>"); });
    return { s: s.join(""), h: bs.length ? Math.ceil(bs.length / k) * (CHH + 18) : 0 };
  };
  d.fleets.forEach((f, fi) => f.instances.forEach((inst, ii) => {
    const vmK = `${inst.id}:vmmgmt`, vcfK = Pl.vcfNet === "separate" ? `${inst.id}:vcfmgmt` : vmK, vm = net.get(vmK), vcf = net.get(vcfK);
    if (!vm) return;
    const sep = vcfK !== vmK, bw = sep ? (W - 2 * PAD - 40 - GAP) / 2 : W - 2 * PAD - 40;
    const left = chips(boxesOn(vmK), PAD + 24, y + 96, bw - 8, y + 70, fam("infra")), right = sep ? chips(boxesOn(vcfK), PAD + 24 + bw + GAP, y + 96, bw - 8, y + 70, fam("ops")) : { s: "", h: 0 };
    const h = 116 + Math.max(left.h, right.h);
    out.push(R(PAD, y, W - 2 * PAD, h, { fill: "none", stroke: C.muted, dash: "5 4", rx: 3 }),
      T(PAD + 12, y + 20, `${d.fleets.length > 1 ? `${f.name || `Fleet ${fi + 1}`} · ` : ""}VCF ${instName(inst, ii)}`.replace("VCF VCF", "VCF"), { size: 12.5, w: 600 }),
      T(PAD + 12, y + 35, `Management domain at ${d.sites.find(s => s.id === vm.site)?.name || ""}`, { size: 9, fill: C.muted }));
    // the external connection, and each port group as a rail with its components dropping from it
    const ex = W / 2;
    out.push(R(ex - 70, y + 8, 140, 30, { stroke: C.ink, rx: 3 }), T(ex, y + 27, "External connectivity", { anchor: "middle", size: 10, w: 600 }));
    const rail = (x        , w        , n                     , title        , col        ) => {
      out.push(`<path d="M ${ex} ${y + 38} V ${y + 44} H ${x + w / 2} V ${y + 70}" fill="none" stroke="${col}" stroke-width="1.3"/>`,
        link("nets", nk(n), title, `${ln(x, y + 70, x + w, y + 70, col, 2)}<rect x="${x}" y="${y + 46}" width="${w / 2 - 8}" height="26" fill="transparent"/>${T(x, y + 57, title, { size: 9.5, w: 600, fill: col })}`));
      if (vl && n) out.push(T(x + w, y + 57, vlanOf(n), { size: 8.5, fill: C.muted, anchor: "end" }));
      // the distributed port group's name and the gateway, above the rail on the left, where no line runs
      if (dt && n) out.push(T(x, y + 67, cut(`${OBJ.byCluster.get(inst.domains[0]?.clusters[0]?.id || "")?.pg[n.kind === "vcfmgmt" ? "vcf-mgmt" : "vm-mgmt"] || ""} · ${gwOf(n)}`, Math.floor((w / 2 - 16) / 4.2)), { size: 7.5, fill: C.muted }));
    };
    rail(PAD + 20, bw, vm, sep ? "VM management distributed port group" : "VM and VCF management distributed port group", fam("infra"));
    if (sep) rail(PAD + 20 + bw + GAP, bw, vcf, "VCF management distributed port group", fam("ops"));
    out.push(left.s, right.s);
    y += h + 14;
  }));

  // the witness network at each witness site: the vSAN witness appliances on it (both data sites' management networks route to it)
  for (const wn of P.nets.filter(n => n.kind === "witness")) {
    const bw = W - 2 * PAD - 40, ch = chips(boxesOn(wn.key), PAD + 24, y + 70, bw - 8, y + 50, fam("stor")), h = 90 + ch.h, col = fam("stor");
    out.push(R(PAD, y, W - 2 * PAD, h, { fill: "none", stroke: C.muted, dash: "5 4", rx: 3 }), T(PAD + 12, y + 20, `${wn.siteName || "Witness site"} · vSAN witness appliances`, { size: 12.5, w: 600 }),
      link("nets", [wn.key], "Witness network", `${ln(PAD + 20, y + 50, PAD + 20 + bw, y + 50, col, 2)}${T(PAD + 20, y + 44, "Witness network (routed to both data sites)", { size: 9.5, w: 600, fill: col })}`));
    if (vl) out.push(T(PAD + 20 + bw, y + 44, vlanOf(wn), { size: 8.5, fill: C.muted, anchor: "end" }));
    out.push(ch.s); y += h + 14;
  }

  // ---------- 2. north/south connectivity, per domain ----------
  y += 10;
  section("North/south connectivity", "Each domain's path out: centralized through an NSX Edge cluster and its Tier-0 gateway, or distributed through the transit gateway on an external VLAN");
  const bgpOf = new Map                (P.bgp.map(b => [b.clusterId, b]));
                                                                           
  const cards         = [];
  d.fleets.forEach(f => f.instances.forEach((inst, ii) => inst.domains.forEach(dm => {
    const cn = connOf(f, dm), name = instDom(f, ii, dm), ecs = dm.clusters.filter(x => x.edge);
    const ownEdge = ecs[0], viaEdge = !ownEdge && cn.via ? cn.via.clusters.find(x => x.edge) : undefined, edgeCl = ownEdge || viaEdge;
    const blocks = `VPCs (created in VCF Automation) · external block ${cn.ext || "to plan"} · private transit gateway block ${cn.priv || "to plan"}`;
    if (cn.conn === "centralized" && edgeCl) {
      const E = edgeOf(f, edgeCl), b = bgpOf.get(edgeCl.id), o = byCl.get(edgeCl.id), up1 = net.get(`${edgeCl.id}:up1`), up2 = net.get(`${edgeCl.id}:up2`), etep = net.get(`${edgeCl.id}:etep`);
      cards.push({ h: 300, draw: (x, y0, w) => {
        const s           = [`<g data-jump="nsx" data-el="dom:${esc(dm.id)}">`, R(x, y0, w, 300, { fill: "none", stroke: C.wld, rx: 3 }), T(x + 12, y0 + 20, name, { size: 12.5, w: 600 }), T(x + w - 12, y0 + 20, "Centralized", { size: 9.5, w: 600, fill: fam("edge"), anchor: "end" }), "</g>"];
        const mx = x + w / 2, ta = x + w * 0.28, tb = x + w * 0.72, col = fam("edge"), ic = fam("infra");
        // the top-of-rack pair, and a BGP session on each uplink VLAN to the Tier-0
        for (const [tx, lab, peer, n] of [[ta, "ToR A", b?.torA, up1], [tb, "ToR B", b?.torB, up2]]         ) {
          const left = tx < mx, lx = left ? tx - 8 : tx + 8, an = left ? "end" : "start";
          s.push(R(tx - 55, y0 + 34, 110, 30, { stroke: C.net, fill: C.net, fo: 0.08, rx: 3 }), T(tx, y0 + 53, `${lab}${b ? ` · ASN ${b.peerAsn}` : ""}`, { anchor: "middle", size: 9, w: 600, fill: C.net }));
          s.push(ln(tx, y0 + 64, mx + (left ? -10 : 10), y0 + 118, col, 1.4));
          s.push(link("nets", nk(n), `Edge uplink ${left ? 1 : 2}`, T(lx, y0 + 80, `BGP · ${left ? "uplink 1" : "uplink 2"}`, { anchor: an, size: 8.5, fill: col })));
          if (vl) s.push(T(lx, y0 + 91, vlanOf(n), { anchor: an, size: 7.5, fill: C.muted }));
          if (dt) s.push(T(lx, y0 + 101, `ToR peer ${peer || "to plan"}`, { anchor: an, size: 7.5, fill: C.muted }));
        }
        // the Edge cluster, running the Tier-0, and its Edge nodes
        s.push(R(x + 16, y0 + 108, w - 32, 86, { fill: col, fo: 0.04, stroke: col, dash: "4 3", rx: 3 }),
          // kept left of the Tier-0 in the middle (a shared Edge cluster's label names its domain, and is longer)
          T(x + 24, y0 + 122, cut(`${viaEdge ? `${instDom(f, ii, cn.via )}'s ` : ""}Edge cluster ${short(o)} · ${E.nodes} × ${E.size}`, Math.floor((w / 2 - 50) / 5)), { size: 8.5, w: 600, fill: col }));
        if (dt && b) s.push(T(x + w - 24, y0 + 122, `NSX ASN ${b.asn}`, { size: 8, fill: C.muted, anchor: "end" }));
        s.push(ln(mx, y0 + 145, mx, y0 + 205, ic, 1.4), link("bgp", [], "Tier-0 BGP", `${router(mx, y0 + 132, col)}${T(mx + 20, y0 + 136, `Tier-0 · ${E.t0 === "aa" ? "active/active" : "active/standby"}`, { size: 9.5, w: 600 })}`));
        const nn = Math.min(E.nodes, 8), nw = Math.min(70, (w - 48) / nn - 6), n0 = mx - (nn * (nw + 6) - 6) / 2;
        for (let i = 0; i < nn; i++) { const ex = n0 + i * (nw + 6); s.push(R(ex, y0 + 154, nw, 18, { fill: col, fo: 0.12, stroke: col, rx: 2, sw: 0.9 }), T(ex + nw / 2, y0 + 166, nw > 50 ? `Edge node ${i + 1}` : `${i + 1}`, { anchor: "middle", size: 7.5, fill: C.ink }));
          if (dt && b?.edges[i]) s.push(T(ex + nw / 2, y0 + 182, cut(b.edges[i].replace(", ", " / "), Math.floor(nw / 3.4)), { anchor: "middle", size: 6, fill: C.muted })); }
        if (vl && etep) s.push(T(x + 24, y0 + 190, `Edge TEP · ${vlanOf(etep)}`, { size: 7.5, fill: C.muted }));
        // NSX Federation: the Edge cluster's remote tunnel endpoints, for gateways and segments stretched to other locations
        { const rt = net.get(`${edgeCl.id}:rtep`); if (rt) s.push(link("nets", [rt.key], "Edge RTEP", T(x + w - 24, y0 + 190, `Edge RTEP (Federation)${vl ? ` · ${vlanOf(rt)}` : ""}`, { size: 7.5, fill: C.muted, anchor: "end" }))); }
        // the transit gateway and the VPC blocks
        s.push(router(mx, y0 + 218, ic), T(mx + 20, y0 + 214, `Transit gateway · ${haLabel(cn.tgwHa).toLowerCase()}`, { size: 9.5, w: 600 }), T(mx + 20, y0 + 227, "centralized (on the Edges)", { size: 8.5, fill: C.muted }));
        s.push(ln(mx, y0 + 231, mx, y0 + 248, ic, 1.2), R(x + 16, y0 + 248, w - 32, 38, { fill: ic, fo: 0.05, stroke: ic, dash: "4 3", rx: 3 }), T(mx, y0 + 264, "VPCs: created in VCF Automation", { anchor: "middle", size: 9.5, w: 600, fill: ic }));
        if (vl) s.push(T(mx, y0 + 278, cut(blocks.replace(/^VPCs \(created in VCF Automation\) · /, ""), 90), { anchor: "middle", size: 8, fill: C.muted }));
        return s.join("");
      } });
    } else if (cn.conn === "distributed") {
      const n = net.get(`${dm.id}:dtgw`), ic = fam("infra");
      cards.push({ h: 300, draw: (x, y0, w) => {
        const mx = x + w / 2, s           = [`<g data-jump="nsx" data-el="dom:${esc(dm.id)}">`, R(x, y0, w, 300, { fill: "none", stroke: C.wld, rx: 3 }), T(x + 12, y0 + 20, name, { size: 12.5, w: 600 }), T(x + w - 12, y0 + 20, "Distributed", { size: 9.5, w: 600, fill: ic, anchor: "end" }), "</g>"];
        s.push(router(mx, y0 + 56, C.net), T(mx + 20, y0 + 54, "Physical gateway", { size: 9.5, w: 600 }), T(mx + 20, y0 + 67, "on the top-of-rack switches", { size: 8.5, fill: C.muted }));
        s.push(ln(x + 30, y0 + 96, x + w - 30, y0 + 96, C.net, 2), ln(mx, y0 + 69, mx, y0 + 96, C.net), link("nets", nk(n), "External VLAN", T(x + 30, y0 + 90, "External VLAN", { size: 9.5, w: 600, fill: C.net })));
        if (vl) s.push(T(x + w - 30, y0 + 90, vlanOf(n), { size: 8.5, fill: C.muted, anchor: "end" }));
        if (dt) s.push(T(x + w - 30, y0 + 110, gwOf(n), { size: 7.5, fill: C.muted, anchor: "end" }));
        s.push(ln(mx, y0 + 96, mx, y0 + 140, ic, 1.4), router(mx, y0 + 153, ic), T(mx + 20, y0 + 150, `Transit gateway · ${haLabel(cn.tgwHa).toLowerCase()}`, { size: 9.5, w: 600 }), T(mx + 20, y0 + 163, "distributed (in the hosts, no Edges)", { size: 8.5, fill: C.muted }));
        if (ecs.length) { const E = edgeOf(f, ecs[0]); s.push(T(x + 16, y0 + 200, `Edge cluster ${short(byCl.get(ecs[0].id))} (${E.nodes} × ${E.size}) for stateful services such as NAT`, { size: 8.5, fill: fam("edge") })); }
        s.push(ln(mx, y0 + 166, mx, y0 + 248, ic, 1.2), R(x + 16, y0 + 248, w - 32, 38, { fill: ic, fo: 0.05, stroke: ic, dash: "4 3", rx: 3 }), T(mx, y0 + 264, "VPCs: created in VCF Automation", { anchor: "middle", size: 9.5, w: 600, fill: ic }));
        if (vl) s.push(T(mx, y0 + 278, cut(blocks.replace(/^VPCs \(created in VCF Automation\) · /, ""), 90), { anchor: "middle", size: 8, fill: C.muted }));
        return s.join("");
      } });
    } else cards.push({ h: 70, draw: (x, y0, w) => `<g data-jump="nsx" data-el="dom:${esc(dm.id)}">${R(x, y0, w, 70, { fill: "none", stroke: C.muted, dash: "4 3", rx: 3 })}${T(x + 12, y0 + 20, name, { size: 12.5, w: 600 })}${T(x + 12, y0 + 44, "No north/south path yet: add an Edge cluster, share one on its NSX Manager, or choose distributed in NSX", { size: 9, fill: C.muted })}</g>` });
  })));
  { const k = 3, cw = (W - 2 * PAD - (k - 1) * GAP) / k;
    for (let i = 0; i < cards.length; i += k) { const row = cards.slice(i, i + k), h = Math.max(...row.map(x => x.h)); row.forEach((cd, j) => out.push(cd.draw(PAD + j * (cw + GAP), y, cw))); y += h + GAP; } }

  // ---------- 3. host networking, per cluster ----------
  y += 10;
  section("Host networking", "Each cluster's distributed switches and distributed port groups: one switch with two NICs (or without vSAN or IP storage), storage on a second switch with four NICs");
  const hostCard = (f        , inst           , ii        , dm         , cl          )              => {
    const o = byCl.get(cl.id), ob = OBJ.byCluster.get(cl.id); if (!o || !ob) return null;
    const nets = netsOfCluster(P.nets, cl.id), ht = hostTypeOf(d, cl), nics = ht?.nics || 2, two = ob.vds.length > 1;
    const s1 = siteAt(d, f, inst, dm, cl), s2 = o.stretched ? site2At(d, s1, cl) : "";
    const kindNets = (k        ) => nets.filter(n => n.kind === k);
    // port group key → the networks it carries and its colour
    const PG                                           = [
      ["esx-mgmt", "ESX management", "infra", () => kindNets("esx")], ["vm-mgmt", "VM management", "infra", () => [net.get(`${inst.id}:vmmgmt`) ].filter(Boolean)],
      ["vcf-mgmt", "VCF management", "ops", () => [net.get(`${inst.id}:vcfmgmt`) ].filter(Boolean)], ["vmotion", "vMotion", "infra", () => kindNets("vmotion")], ["replication", "vSphere Replication", "infra", () => kindNets("vr")],
      ["vsan", "vSAN", "stor", () => kindNets("vsan")], ["nfs", "NFS", "stor", () => kindNets("ipstor")], ["ip-storage", "IP storage", "stor", () => kindNets("ipstor")],
      ["uplink01", "Edge uplink 1", "edge", () => [net.get(`${cl.id}:up1`) ].filter(Boolean)], ["uplink02", "Edge uplink 2", "edge", () => [net.get(`${cl.id}:up2`) ].filter(Boolean)],
    ];
    const storKeys = new Set(["vsan", "nfs", "ip-storage"]);
    const on = (sw        ) => PG.filter(([k]) => ob.pg[k] && (two ? (sw === 1) === storKeys.has(k) : sw === 0));
    const tep = kindNets("tep"), etep = net.get(`${cl.id}:etep`);
    const sw0 = [...on(0), ...(two ? [] : on(1))], sw1 = two ? on(1) : [];
    // two cards across: the first switch holds three port groups a row, a storage switch one
    const rows = Math.max(Math.ceil((sw0.length + 1 + (etep ? 1 : 0)) / 3), sw1.length);
    const h = 76 + 30 + rows * 46 + 26;
    return { h, draw: (x, y0, w) => {
      const s           = [`<g data-jump="fleet" data-el="cl:${esc(cl.id)}"><title>${esc(`${o.name} · ${nics} × ${ht?.nicGbps || ""} GbE`)}</title>`, R(x, y0, w, h, { fill: "none", stroke: dm.kind === "mgmt" ? fam("infra") : C.wld, rx: 3 }),
        T(x + 12, y0 + 20, `${instDom(f, ii, dm)} · ${short(o)}`, { size: 12, w: 600, fill: dm.kind === "mgmt" ? fam("infra") : C.wld }),
        T(x + w - 12, y0 + 20, `${nics} × ${ht?.nicGbps || ""} GbE${o.stretched ? ` · stretched ${d.sites.find(z => z.id === s1)?.name || ""} and ${d.sites.find(z => z.id === s2)?.name || ""}` : ""}`, { size: 9, fill: C.muted, anchor: "end" }), "</g>"];
      // the top-of-rack pair and the uplinks
      const tx = [x + w * 0.35, x + w * 0.65];
      tx.forEach((t, i) => s.push(R(t - 40, y0 + 30, 80, 22, { stroke: C.net, fill: C.net, fo: 0.08, rx: 3 }), T(t, y0 + 45, `ToR ${"AB"[i]}`, { anchor: "middle", size: 9, w: 600, fill: C.net })));
      const swW = two ? (w - 36) * 0.68 : w - 24, sw2W = w - 36 - swW, hy = y0 + 76;
      s.push(R(x + 8, hy - 8, w - 16, h - (hy - y0) - 2, { fill: "none", stroke: C.muted, dash: "4 3", rx: 3 }), T(x + w / 2, y0 + h - 14, "ESX host", { anchor: "middle", size: 8.5, fill: C.muted }));
      const vds = (vx        , vw        , name        , pgs           , extra          ) => {
        s.push(R(vx, hy, vw, 24 + rows * 46, { fill: "none", stroke: fam("infra"), rx: 3 }), T(vx + 8, hy + 14, `${dt ? name : name.replace(/^.*-(vds\d+)$/, "$1")}${cl.vds === "shared" ? " · shared in the domain" : ""}${cl.lag ? " · LAG (LACP)" : ""}`, { size: 9, w: 600, fill: fam("infra") }));
        const k = vw > 300 ? 3 : 1, pw = (vw - 16 - (k - 1) * 6) / k;
        [...pgs.map(([key, lab, fm, ns]) => ({ key, lab, fm, ns: ns() })), ...extra.map(e => ({ key: "", lab: e, fm: "infra"       , ns: e.startsWith("Host overlay") ? tep : etep ? [etep] : [] }))].forEach((p, i) => {
          const px = vx + 8 + (i % k) * (pw + 6), py = hy + 22 + Math.floor(i / k) * 46, col = fam(p.fm);
          s.push(link("nets", p.ns.map(n => n.key), `${p.lab} (${o.name})`, `${R(px, py, pw, 40, { fill: col, fo: 0.07, stroke: col, rx: 3 })}${T(px + pw / 2, py + 15, p.lab, { anchor: "middle", size: 9, w: 600 })}`));
          if (vl) s.push(T(px + pw / 2, py + 27, cut(p.ns.length ? p.ns.map(n => n.vlan ? `VLAN ${n.vlan}` : "VLAN to plan").filter((z, j, a) => a.indexOf(z) === j).join(", ") + (p.ns.length === 1 ? ` · ${p.ns[0].cidr || "to plan"}` : "") : "", Math.floor(pw / 4.2)), { anchor: "middle", size: 7.5, fill: C.muted }));
          if (dt) s.push(T(px + pw / 2, py + 37, cut(p.key ? `${ob.pg[p.key]} · MTU ${p.ns[0]?.mtu ?? ""}` : `MTU ${p.ns[0]?.mtu ?? ""}`, Math.floor(pw / 3.8)), { anchor: "middle", size: 6.5, fill: C.muted }));
        });
        // the switch's uplinks to both ToRs
        tx.forEach(t => s.push(ln(t, y0 + 52, vx + vw / 2, hy, C.net, 1.1)));
      };
      vds(x + 16, swW, ob.vds[0], sw0             , ["Host overlay (TEP)", ...(etep ? ["Edge TEP"] : [])]);
      if (two) vds(x + 20 + swW, sw2W, ob.vds[1], sw1             , []);
      return s.join("");
    } };
  };
  const hc         = [];
  d.fleets.forEach(f => f.instances.forEach((inst, ii) => inst.domains.forEach(dm => dm.clusters.forEach(cl => { const k = hostCard(f, inst, ii, dm, cl); if (k) hc.push(k); }))));
  { const k = 2, cw = (W - 2 * PAD - (k - 1) * GAP) / k;
    for (let i = 0; i < hc.length; i += k) { const row = hc.slice(i, i + k), h = Math.max(...row.map(x => x.h)); row.forEach((cd, j) => out.push(cd.draw(PAD + j * (cw + GAP), y, cw))); y += h + GAP; } }
  if (!r.clusters.length) out.push(T(W / 2, y + 30, "No clusters yet: add a fleet in Fleet design.", { anchor: "middle", fill: C.muted }));
  const H = y + 20;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Network design"><rect width="${W}" height="${H}" fill="${C.panel}"/>${T(PAD, 30, "Network design", { size: 16, w: 600 })}${T(W - PAD, 30, `${nf(P.nets.length)} networks · ${nf(P.bgp.length)} Tier-0 gateways`, { anchor: "end", size: 11, fill: C.muted })}${out.join("")}</svg>`;
}
