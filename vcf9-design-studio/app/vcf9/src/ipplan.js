// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The IP, VLAN and DNS plan: every network the design needs, its subnet, VLAN and gateway, every address and DNS name, and BGP for
// each Edge cluster. Pure functions. What the user typed (plan.nets) and kept (plan.kept) stays; in "Plan it for me" mode the rest
// is carved from each site's block: each domain gets one aligned chunk of its site's block, its subnets inside, sized for twice today's
// addresses (VCF can't change an infrastructure subnet's mask later) and no smaller than a /29. VLAN IDs count up from the site's
// range in a fixed order per cluster. A skipped plan lists every row with blank values.
// Sources: engine/knowledge/designer.json ipRecords, mtu and namingPresets (Broadcom VCF 9.1.1 Planning and Preparation Workbook);
// engine/knowledge/ipplan.json (reserved ranges, sizing); VCF 9.1 stretched cluster model (ESX management, vMotion, vSAN and host TEP
// unique per site; VM management shared across sites).
import { IPPLAN, PROFILES } from "../../engine/src/knowledge.js";
import designer from "../../engine/knowledge/designer.json" with { type: "json" };
                                                         
                                                                                                 
import { walk, siteAt, site2At, domName, fleetName, instName, newPlan, storageOf, wldNo, domToken, siteServers, siteTorAsn, arrayName, arrayPorts, extArrays } from "./design.js";
import { STORAGE_PROTOCOLS } from "../../engine/src/knowledge.js";
                                          
import { nsxDedicated } from "./engine.js";
import { witnessPlaces } from "./witness.js";
import { vrClusters } from "./dr.js";
import { fedsOf, nsxManagers } from "./federation.js";
import { hcxOf, sideOf, neCount, pairName } from "./hcx.js";
                                              
import { nameFrom, objectNames } from "./objects.js";
import { edgeOf, connOf } from "./nsx.js";
                                           
import { parseCidr, ipNum, ipText, sizeOf, overlaps, cidrText, prefixFor } from "./ipv4.js";

                                                                                                                                                                   
export const NET_LABEL                          = { vmmgmt: "VM management", vcfmgmt: "VCF management", esx: "ESX management", vmotion: "vMotion", vsan: "vSAN", tep: "Host TEP", ipstor: "IP storage",
  etep: "Edge TEP", up1: "Edge uplink 1 (ToR A)", up2: "Edge uplink 2 (ToR B)", witness: "Witness management", dtgw: "Transit gateway external", vr: "vSphere Replication", rtep: "Edge RTEP (Federation)", hcxup: "HCX uplink" };
/** VLAN ID offsets within a cluster's block of ten */
const VOFF                          = { vmmgmt: 0, vcfmgmt: 0, esx: 0, vmotion: 1, vsan: 2, tep: 3, ipstor: 4, etep: 5, up1: 6, up2: 7, witness: 0, dtgw: 0, vr: 8, rtep: 9, hcxup: 0 };
/** addresses kept at the start of a subnet: .1 gateway (VRRP address), .2 and .3 the top-of-rack pair */
const RESERVED = 3;
/** NSX Edge nodes per Edge cluster (an active/standby or active/active pair) */
/** an Edge uplink's top-of-rack BGP peer address (the workbook's sample: .10) */
const TOR_PEER = 10;
/** short names for DNS, by component */
export const NAME_DEFAULTS                         = { vcenter: "vcenter", nsxNode: "nsx", nsxVip: "nsxvip", sddc: "sddc", cloudProxy: "cproxy", ops: "ops", license: "lic",
  fleetSvc: "fleet", instSvc: "vcfsvc", runtime: "runtime", idb: "idb", auto: "auto", autoRuntime: "autort", edge: "edge", esx: "esx", witness: "witness", pnr: "pnr", gm: "gm", gmVip: "gmvip", hcx: "hcx" };
/** each component's name in words and what it is, for the short-name fields (label and hover text) */
export const NAME_INFO                                   = {
  vcenter: ["vCenter", "Each domain's vCenter, one per domain."],
  nsxNode: ["NSX Manager node", "Each NSX Manager appliance: three in a cluster, numbered."],
  nsxVip: ["NSX Manager cluster address", "The virtual address and name the NSX Manager cluster answers on."],
  sddc: ["SDDC Manager", "One per VCF instance: it builds and upgrades the instance's domains."],
  cloudProxy: ["VCF Operations collector", "The cloud proxy in each VCF instance that collects data for VCF Operations."],
  ops: ["VCF Operations", "The fleet's VCF Operations nodes: monitoring, fleet management and licensing."],
  license: ["VCF License Server", "The fleet's license server."],
  fleetSvc: ["VCF management services (fleet)", "The fleet-wide part of the VCF management services, such as fleet lifecycle."],
  instSvc: ["VCF management services (instance)", "Each VCF instance's part of the VCF management services."],
  runtime: ["VCF services runtime", "The runtime the VCF management services run on, one per VCF instance."],
  idb: ["VCF Identity Broker", "Single sign-on for vCenter, NSX Manager, VCF Operations and VCF Automation (Identity and access)."],
  auto: ["VCF Automation", "The fleet's self-service portal, when VCF Automation is on."],
  autoRuntime: ["VCF Automation runtime", "The services runtime VCF Automation runs on."],
  edge: ["NSX Edge node", "Each NSX Edge node's management name."],
  esx: ["ESX host", "Each host's name; {n} counts the hosts in its cluster."],
  witness: ["vSAN witness", "A stretched cluster's witness appliance."],
  hcx: ["HCX Manager", "Each HCX Manager, one per vCenter at a side of an HCX site pair (Migration)."],
  gm: ["NSX Global Manager node", "Each NSX Federation Global Manager node, three in a cluster, lettered (active and standby clusters)."],
  gmVip: ["NSX Global Manager cluster address", "The virtual address and name each Global Manager cluster answers on."],
  pnr: ["VCF Protection and Recovery", "Each protected or recovery vCenter's Protection and Recovery appliance (Disaster recovery), and its scale-out appliances, lettered."],
};
const IPR = designer.tables.ipRecords.data                                                                                                                                       
                                                                                                                      ;
export const MTU = designer.tables.mtu.data                          ;
                                                                                                                                                  
/** naming conventions to switch between: Simple (what a new design starts with) and Broadcom's (the Planning and Preparation Workbook) */
export const NAMING_PRESETS                               = {
  simple: (() => { const p = newPlan(); return { pattern: p.pattern, sep: p.sep, digits: p.digits, fleetCode: p.fleetCode, objPattern: p.objPattern, names: {} }; })(),
  ...(designer.tables.namingPresets.data                                ),
};
export const NAMING_LABEL                         = { simple: "Simple", broadcom: "Broadcom's (Planning and Preparation Workbook)" };
/** which convention a plan follows: a preset's id when every setting matches it, else "custom" */
export function namingOf(P                                                                                  )         {
  const same = (a                        , b                        ) => { const k = new Set([...Object.keys(a), ...Object.keys(b)]); return [...k].every(x => (a[x] || "") === (b[x] || "")); };
  for (const [id, B] of Object.entries(NAMING_PRESETS)) if (P.pattern === B.pattern && P.sep === B.sep && P.digits === B.digits && P.fleetCode === B.fleetCode && P.objPattern === B.objPattern && same(P.names || {}, B.names)) return id;
  return "custom";
}

                          
                                                                                                                                           
                                                                                                                                   
                                                                                                       
                                                             
 
/** The host networks a cluster's hosts are on (one per site; with Layer 3 racks, the rack group its racks are in). */
export const netsOfCluster = (nets           , clId        ) => nets.filter(n => n.parts?.some(p => p.cluster === clId));
/** One address row; `pool` marks a range VCF hands out itself (vMotion, vSAN, TEPs, the management services range): no DNS record.
 *  named: the DNS name was typed (plan.hosts), not made from the pattern */
                                                                                                                
                                                                                    
                             
                                                                                                                                                 
                                                
                                                                                                                                                                    
                                                                                                                                                                                             
                                                                                                 
                                  

/** an address to name and number: dom and rack are the {domain} and {rack} tokens; group and node give appliances of one cluster the
 *  same number and a letter each (nsx01a, nsx01b); range: an address range of that size instead of one address */
                                                                                                                                                                                                                         

export { nameFrom };

/** The IP / VLAN / DNS plan, worked out once per change and shared by the cards, panels and outputs (read-only). */
const planMemo = new WeakMap                                                 ();
export function plan(d        , r        , L           )          {
  const m = planMemo.get(L); if (m && m.d === d && m.r === r) return m.P;
  const P0 = planOf(d, r, L); planMemo.set(L, { d, r, P: P0 }); return P0;
}
function planOf(d        , r        , L           )          {
  const P = { ...newPlan(), ...d.plan }, skipped = P.skip, auto = !skipped && P.mode === "auto";
  const names = { ...NAME_DEFAULTS, ...P.names }, warnings            = [], missing           = [];
  const nets            = [], recs        = [];
  const siteById = new Map(d.sites.map(s => [s.id, s]));
  const sName = (id        ) => siteById.get(id)?.name || "Second site (not defined)";
  const code = (id        ) => siteById.get(id)?.code || "";
  const rOf = new Map(r.clusters.map(c => [c.id, c]));
  // room for twice today's addresses, kept between the smallest and largest sizes (never smaller than today's need)
  const growth = IPPLAN.growth, SZ = { ...newPlan().sizes, ...(P.sizes || {}) };
  const sizeP = (need        ) => { const today = prefixFor(need + RESERVED + 2), want = prefixFor(Math.ceil(need * growth) + RESERVED + 2);
    return Math.min(today, Math.min(SZ.smallest, Math.max(SZ.largest, want))); };
  const add = (n                                                                                                     ) =>
    nets.push({ ...n, prefix: n.prefix ?? sizeP(n.need), siteName: sName(n.site), cidr: "", vlan: null, gw: "", mtu: MTU[n.kind] || 1500, src: "" });
  // the IP storage systems a cluster uses (principal or external datastores)
  const byCl = new Map(walk(d).map(x => [x.cl.id, x]));
  const ipArrays = (clId        ) => { const w = byCl.get(clId); if (!w) return [];
    return [storageOf(d, w.cl), ...extArrays(w.cl)].map(id => d.arrays.find(a => a.id === id)).filter((a)                             => !!a && STORAGE_PROTOCOLS[a.protocol].ip); };
  const siteTopo = (sid        ) => L.sites.find(s => s.id === sid)?.topology || L.topology;
  // clusters chosen to keep one set of host networks across their racks (Fleet design), by name
  const shared = new Set(walk(d).filter(w => w.cl.netShare).map(w => rOf.get(w.cl.id)?.name || ""));
  const fdSpread = new Set(L.sites.flatMap(s => s.racks.flatMap(k => k.segs.filter(g => g.fd || k.fdSet !== undefined).map(g => g.cluster))));
  // the racks each cluster's hosts are in, by site (from the network layout), for Layer 3 per-rack networks
  const racksOf = (clName        , siteId        ) => {
    const S = L.sites.find(s => s.id === siteId); if (!S) return []                                     ;
    return S.racks.filter(k => k.segs.some(g => g.cluster === clName)).map(k => ({ rack: k.name, hosts: k.segs.filter(g => g.cluster === clName).reduce((a, g) => a + g.hosts, 0) }));
  };
  const profOf = (f        , fi        , inst           ) => {
    const fp = (r.fleets[fi]?.profile || "HA Small").replace(/^Auto \((.*)\)$/, "$1");
    return PROFILES[inst.profile || ""] ? inst.profile  : PROFILES[fp] ? fp : "HA Small";
  };
  // vSAN witnesses (witness.ts): one at a third site with hosts is on that VCF instance's VM management network
  const places = witnessPlaces(d), witName = (id        ) => rOf.get(id)?.name || "";
  // DR: Protection and Recovery appliances by vCenter's domain, and the clusters with a vSphere Replication network of their own
  const pnrBy = new Map(r.dr.vcenters.map(x => [x.domId, x])), vrCl = vrClusters(d);
  const edgeBlk = new Map                ();
  d.fleets.forEach((f, fi) => f.instances.forEach((inst, ii) => {
    const mg = inst.domains[0], mgCl = mg.clusters[0], mgSite = siteAt(d, f, inst, mg, mgCl), prof = PROFILES[profOf(f, fi, inst)], ha = prof.ha ? 1 : 0;
    const envOf = (dm         ) => dm.env || "", vmKey = `${inst.id}:vmmgmt`, vcfSep = P.vcfNet === "separate", vcfKey = vcfSep ? `${inst.id}:vcfmgmt` : vmKey;
    const tag = `${d.fleets.length > 1 ? fleetName(f, fi) + " · " : ""}${f.instances.length > 1 ? instName(inst, ii) + " · " : ""}`;
    const domTok = (dm         ) => domToken(f, ii, dm, fi), locOf = (dm         ) => code(siteAt(d, f, inst, dm, dm.clusters[0]));   // a domain's names carry its own site's code
    // the components with an FQDN and an address (Planning and Preparation Workbook): VM management or VCF management; the first
    // instance also holds the fleet's components, named with the fleet code for {location}
    const netOf = (k              ) => k === "vcf" ? vcfKey : vmKey;
    const when = (w         ) => !w || (w === "automation" ? f.automation : false);
    const push = (x                                                                                     ) => recs.push({ env: envOf(mg), loc: code(mgSite), owner: inst.id, ...x });
    let vmIps = 0, vcfIps = 0;
    const count = (net        , n        ) => { if (net === vmKey) vmIps += n; else vcfIps += n; };
    for (const rule of IPR.records) {
      if (!when(rule.when)) continue;
      if (rule.key === "idb" && d.identity?.mode === "embedded") continue;   // an embedded broker lives in the management vCenter
      const ips = rule.ips[ha], net = netOf(rule.net), fleetWide = rule.per === "fleet";
      if (fleetWide && ii > 0) continue;
      if (rule.per === "domain") for (const dm of inst.domains) { push({ owner: dm.id, comp: rule.key, label: `${rule.label} for ${domName(f, ii, dm)}`, ips, fqdn: 1, net, env: envOf(dm), loc: locOf(dm), dom: domTok(dm) }); count(net, ips); }
      else if (rule.per === "nsx" || rule.per === "nsxNode") for (const dm of inst.domains) {
        if (!(dm.kind === "mgmt" || nsxDedicated(f, dm))) continue;
        const k = dm.kind === "mgmt" ? prof.nsx[0] : 3, g = `nsx:${dm.id}`;
        if (rule.per === "nsx") { push({ owner: dm.id, comp: rule.key, label: `${rule.label} for ${domName(f, ii, dm)}`, ips, fqdn: 1, net, env: envOf(dm), loc: locOf(dm), dom: domTok(dm), group: g }); count(net, ips); }
        else for (let i = 0; i < k; i++) { push({ owner: dm.id, comp: rule.key, label: `${rule.label} ${String.fromCharCode(65 + i)} for ${domName(f, ii, dm)}`, ips: 1, fqdn: 1, net, env: envOf(dm), loc: locOf(dm), dom: domTok(dm), group: g, node: i, nodes: k }); count(net, 1); }
      }
      else if (rule.nodes) for (let i = 0; i < ips; i++) { push({ comp: rule.key, label: `${rule.label} ${["primary", "replica", "data"][i] || i + 1}`, ips: 1, fqdn: 1, net, dom: "", loc: fleetWide ? P.fleetCode : code(mgSite), group: `${rule.key}:${f.id}`, node: i, nodes: ips }); count(net, 1); }
      else { push({ comp: rule.key, label: rule.label, ips, fqdn: 1, net, dom: "", loc: fleetWide ? P.fleetCode : code(mgSite) }); count(net, ips); }
    }
    for (const rg of IPR.ranges) {
      if (!when(rg.when) || (rg.per === "fleet" && ii > 0)) continue;
      const net = netOf(rg.net); push({ comp: rg.key, label: `${rg.label} (${rg.size} addresses, at least ${rg.min})`, ips: rg.size, fqdn: 0, net, dom: "", range: rg.size }); count(net, rg.size);
    }
    // Edge nodes' management addresses are on the VM management network
    for (const dm of inst.domains) for (const c of dm.clusters.filter(x => x.edge)) for (let i = 0; i < edgeOf(f, c).nodes; i++) { push({ owner: c.id, comp: "edge", node: i, label: `NSX Edge node ${i + 1} (${rOf.get(c.id)?.name || ""})`, ips: 1, fqdn: 1, net: vmKey, env: envOf(dm), loc: code(siteAt(d, f, inst, dm, c)), dom: domTok(dm) }); count(vmKey, 1); }
    // NSX Federation Global Manager clusters in this instance's management domain: a VIP and three nodes on VM management
    // (VCF-NSX-GM-RCMD-CFG-001, 003, 005), active and standby each named for their federation
    fedsOf(d).forEach((F, k) => { for (const role of ["active", "standby"]         ) { if ((role === "active" ? F.active : F.standby) !== inst.id) continue;
      const g = `gm:${F.id}:${role}`, fn = F.name?.trim() || `Federation ${k + 1}`, mgD = inst.domains[0];
      push({ owner: F.id, comp: "gmVip", label: `NSX Global Manager cluster address (${role}) for ${fn}`, ips: 1, fqdn: 1, net: vmKey, env: envOf(mgD), loc: locOf(mgD), dom: domTok(mgD), group: g }); count(vmKey, 1);
      for (let i = 0; i < 3; i++) { push({ owner: F.id, comp: "gm", node: role === "active" ? i : 3 + i, nodes: 3, label: `NSX Global Manager ${role} node ${String.fromCharCode(65 + i)} for ${fn}`, ips: 1, fqdn: 1, net: vmKey, env: envOf(mgD), loc: locOf(mgD), dom: domTok(mgD), group: g }); count(vmKey, 1); } } });
    // HCX: each side here has an HCX Manager per vCenter (a name and an address on VM management) and its service mesh appliances' management
    // addresses there; a dedicated uplink adds one address each on the instance's HCX uplink network (Network Profile Configurations 1 and 3)
    let hcxUp = 0; const hcxMgr = new Set        (), hcxIx                                                         = [];
    for (const x of hcxOf(d)) for (const S of [sideOf(d, x.target, x.cluster), x.source ? sideOf(d, x.source) : null]) {
      if (!S || !inst.domains.includes(S.dom)) continue;
      if (!hcxMgr.has(S.dom.id)) { hcxMgr.add(S.dom.id); push({ owner: S.dom.id, comp: "hcx", label: `HCX Manager for ${domName(f, ii, S.dom)}`, ips: 1, fqdn: 1, net: vmKey, env: envOf(S.dom), loc: locOf(S.dom), dom: domTok(S.dom) }); count(vmKey, 1); }
      const nm = pairName(d, x), apps = 1 + neCount(x);
      push({ owner: x.id, comp: "hcxMesh", label: `HCX service mesh management for ${nm} (${apps} appliance${apps === 1 ? "" : "s"}${S.dom === sideOf(d, x.target, x.cluster)?.dom ? "" : ", source side"})`, ips: apps, fqdn: 0, net: vmKey, env: "", loc: "", dom: "" }); count(vmKey, apps);
      if (x.uplink === "own") hcxUp += apps;
      hcxIx.push({ x, mesh: S.meshCl });
    }
    // Protection and Recovery: on the VM management network with its vCenter, the appliance and its scale-out ones (lettered)
    for (const dm of inst.domains) { const x = pnrBy.get(dm.id); if (!x) continue; const k = 1 + x.scaleOut;
      for (let i = 0; i < k; i++) { push({ owner: dm.id, comp: "pnr", node: i, nodes: k, group: `pnr:${dm.id}`, label: `Protection and Recovery ${i ? `scale-out appliance ${i}` : "appliance"} for ${domName(f, ii, dm)}`, ips: 1, fqdn: 1, net: vmKey, env: envOf(dm), loc: locOf(dm), dom: domTok(dm) }); count(vmKey, 1); } }
    for (const W of places) if (W.host?.w.inst === inst && rOf.has(W.w.cl.id)) { push({ owner: W.w.cl.id, comp: "witness", label: `vSAN witness for ${witName(W.w.cl.id)}`, ips: 1, fqdn: 1, net: vmKey, env: "", loc: code(W.site), dom: "" }); count(vmKey, 1); }
    add({ key: vmKey, kind: "vmmgmt", name: NET_LABEL.vmmgmt, scope: `${tag}${domName(f, ii, mg)}`, site: mgSite, rack: "", stretched: !!mgCl?.stretched, chunk: `${mg.id}@${mgSite}`, need: vmIps });
    if (vcfSep) add({ key: vcfKey, kind: "vcfmgmt", name: NET_LABEL.vcfmgmt, scope: `${tag}${domName(f, ii, mg)}`, site: mgSite, rack: "", stretched: !!mgCl?.stretched, chunk: `${mg.id}@${mgSite}`, need: vcfIps });
    if (hcxUp) { const k = `${inst.id}:hcxup`; add({ key: k, kind: "hcxup", name: NET_LABEL.hcxup, scope: `${tag}HCX service mesh uplinks`, site: mgSite, rack: "", stretched: false, chunk: `${mg.id}@${mgSite}`, need: hcxUp });
      for (const x of hcxOf(d)) if (x.uplink === "own" && hcxIx.some(z => z.x === x)) { const apps = (1 + neCount(x)) * hcxIx.filter(z => z.x === x).length; recs.push({ owner: x.id, comp: "hcxUp", label: `HCX service mesh uplinks for ${pairName(d, x)}`, ips: apps, fqdn: 0, net: k, env: "", loc: "", dom: "" }); } }
    // host networks: one set per domain and site, shared by all its clusters (a cluster's hosts are always on one network; a stretched
    // cluster's are unique per site, VCF 9.1 stretched cluster model). With Layer 3 at the leaf, one set per rack, except that racks a
    // cluster spans share one set (its VLANs then have to reach each of those racks).
    inst.domains.forEach(dm => {
                                                                                                                              
      const bySite = new Map                ();
      dm.clusters.forEach(cl => {
        const o = rOf.get(cl.id); if (!o) return;
        const s1 = siteAt(d, f, inst, dm, cl), sites = o.stretched ? [s1, site2At(d, s1, cl) || "_2"] : [s1];
        const pr = storageOf(d, cl), arr = d.arrays.find(a => a.id === pr), extA = extArrays(cl).map(id => d.arrays.find(a => a.id === id));
        const ipStor = !!((arr && STORAGE_PROTOCOLS[arr.protocol].ip) || extA.some(a => a && STORAGE_PROTOCOLS[a.protocol].ip));
        sites.forEach((sid, si) => {
          const hostsHere = o.stretched ? (si === 0 ? Math.ceil(o.hosts / 2) : Math.floor(o.hosts / 2)) : o.hosts;
          const rk = siteTopo(sid) === "l3" ? racksOf(o.name, sid) : [];
          const list = bySite.get(sid) || []; bySite.set(sid, list);
          for (const z of (rk.length ? rk : [{ rack: "", hosts: hostsHere }])) list.push({ cluster: cl.id, name: o.name, rack: z.rack, hosts: z.hosts, vsan: !!o.vsan, ipStor, vr: vrCl.has(cl.id) });
        });
      });
      for (const [sid, parts] of bySite) {
        // rack groups: racks joined by a cluster that spans them (union-find), in the order the layout lists them
        const order = (L.sites.find(x => x.id === sid)?.racks || []).map(k => k.name), up = new Map                ();
        const root = (r        )         => { const p = up.get(r) ?? r; return p === r ? r : root(p); };
        const join = (a        , b        ) => { const x = root(a), y = root(b); if (x !== y) up.set(order.indexOf(x) > order.indexOf(y) ? x : y, order.indexOf(x) > order.indexOf(y) ? y : x); };
        // a cluster over fault-domain racks (its own fault domains or the site's) keeps a set of networks in each rack, as Broadcom's
        // workbook lays out Additional Racks; any other cluster over several racks joins them into one set
        for (const c of new Set(parts.map(p => p.cluster))) { if (fdSpread.has(parts.find(p => p.cluster === c) .name) && !shared.has(parts.find(p => p.cluster === c) .name)) continue;
          const rs = parts.filter(p => p.cluster === c && p.rack).map(p => p.rack); rs.forEach(r => join(rs[0], r)); }
        const groups = new Map                (); for (const p of parts) { const g = p.rack ? root(p.rack) : ""; groups.set(g, [...(groups.get(g) || []), p]); }
        for (const [g, gp] of [...groups].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))) {
          const racks = [...new Set(gp.map(p => p.rack).filter(Boolean))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
          const cls = [...new Set(gp.map(p => p.name))];
          const base = { scope: `${tag}${domName(f, ii, dm)} · ${cls.join(", ")}`, site: sid, rack: racks.join(" + "), stretched: false, chunk: `${dm.id}@${sid}`,
            parts: gp.map(p => ({ cluster: p.cluster, rack: p.rack, hosts: p.hosts })) }, rk = g ? `:${g}` : "";
          const sum = (pick                      ) => gp.filter(pick).reduce((a, p) => a + p.hosts, 0), n = sum(() => true), nv = sum(p => p.vsan), ns = sum(p => p.ipStor), nr = sum(p => p.vr);
          add({ ...base, key: `${dm.id}:esx:${sid}${rk}`, kind: "esx", name: NET_LABEL.esx, need: n });
          add({ ...base, key: `${dm.id}:vmotion:${sid}${rk}`, kind: "vmotion", name: NET_LABEL.vmotion, need: n });
          if (nv) add({ ...base, key: `${dm.id}:vsan:${sid}${rk}`, kind: "vsan", name: NET_LABEL.vsan, need: nv, parts: base.parts.filter(p => gp.find(q => q.cluster === p.cluster) .vsan) });
          add({ ...base, key: `${dm.id}:tep:${sid}${rk}`, kind: "tep", name: NET_LABEL.tep, need: n * 2 });
          // vSphere Replication on a network of its own (Disaster recovery): a VMkernel adapter on each host of a protected or recovery cluster
          if (nr) add({ ...base, key: `${dm.id}:vr:${sid}${rk}`, kind: "vr", name: NET_LABEL.vr, need: nr, parts: base.parts.filter(p => gp.find(q => q.cluster === p.cluster) .vr) });
          // IP storage: the hosts' VMkernel ports and each IP storage system's data interfaces in this network
          if (ns) { const arrs = [...new Set(gp.filter(p => p.ipStor).flatMap(p => ipArrays(p.cluster)))], k = `${dm.id}:ipstor:${sid}${rk}`;
            add({ ...base, key: k, kind: "ipstor", name: NET_LABEL.ipstor, need: ns + arrs.reduce((a, x) => a + arrayPorts(x), 0), parts: base.parts.filter(p => gp.find(q => q.cluster === p.cluster) .ipStor) });
            for (const a of arrs) recs.push({ owner: a.id, comp: "stordata", label: `${arrayName(a)} data interfaces (${STORAGE_PROTOCOLS[a.protocol].label})`, ips: arrayPorts(a), fqdn: 0, net: k, env: "", loc: code(sid), dom: "" }); }
          if (racks.length > 1) {
            const span = cls.filter(c => (!fdSpread.has(c) || shared.has(c)) && new Set(gp.filter(p => p.name === c).map(p => p.rack)).size > 1);
            if (span.length) warnings.push({ lvl: "warn", t: `${span.join(", ")} span${span.length === 1 ? "s" : ""} ${racks.join(", ")} with Layer 3 at the leaf. A cluster's hosts share one set of networks, so ${tag}${domName(f, ii, dm)}'s host network VLANs must reach each of those racks (VLANs across racks, or BGP-EVPN). Or keep each cluster in one rack: give racks more room in Sites and network, or pick its rack in Fleet design.` });
          }
        }
      }
      // an Edge cluster's Edge TEP and two uplinks, shared across sites when the cluster is stretched (so Edges can run in either);
      // the domain's first Edge cluster takes the rest of its domain's VLAN block, others a block of their own
      dm.clusters.forEach(cl => {
        const o = rOf.get(cl.id); if (!o || !cl.edge) return;
        edgeBlk.set(cl.id, [...edgeBlk.values()].includes(dm.id) ? cl.id : dm.id);
        const s1 = siteAt(d, f, inst, dm, cl);
        const base = { scope: `${tag}${domName(f, ii, dm)} · ${o.name}`, site: s1, rack: "", stretched: o.stretched, chunk: `${dm.id}@${s1}` };
        const en = edgeOf(f, cl).nodes;   // two TEPs per Edge node; uplinks: the Edges from .2, the ToR at .10 (a /28 holds 8 Edges)
        add({ ...base, key: `${cl.id}:etep`, kind: "etep", name: NET_LABEL.etep, need: en * 2 });
        add({ ...base, key: `${cl.id}:up1`, kind: "up1", name: NET_LABEL.up1, need: en + 1, prefix: 28 });
        add({ ...base, key: `${cl.id}:up2`, kind: "up2", name: NET_LABEL.up2, need: en + 1, prefix: 28 });
      });
    });
    // NSX Federation: each Edge cluster at a federated location gets an RTEP network for stretched gateways and segments, apart from
    // its TEPs (Configure Edge Nodes for Stretched Networking)
    const fedDoms = new Set(fedsOf(d).flatMap(F => nsxManagers(d).filter(m => F.members.includes(m.domId)).flatMap(m => m.peers.map(p => p.id))));
    for (const dm of inst.domains) if (fedDoms.has(dm.id)) for (const c of dm.clusters.filter(x => x.edge)) {
      const o = rOf.get(c.id); if (!o) continue; const s1 = siteAt(d, f, inst, dm, c);
      add({ key: `${c.id}:rtep`, kind: "rtep", name: NET_LABEL.rtep, scope: `${tag}${domName(f, ii, dm)} · ${o.name}`, site: s1, rack: "", stretched: o.stretched, chunk: `${dm.id}@${s1}`, need: edgeOf(f, c).nodes });
    }
    // HCX: each Interconnect takes an address on its service mesh cluster's vMotion network (the dedicated vMotion network profile)
    for (const z of hcxIx) { const vm = nets.find(n => n.kind === "vmotion" && n.parts?.some(p => p.cluster === z.mesh)); if (!vm) continue;
      recs.push({ owner: z.x.id, comp: "hcxVmo", label: `HCX Interconnect vMotion for ${pairName(d, z.x)}`, ips: 1, fqdn: 0, net: vm.key, env: "", loc: "", dom: "" }); vm.need += 1; }
    // distributed connectivity: the transit gateway's external VLAN, routable; the VPC external IP block comes from it (VCF 9.1
    // Distributed VLAN Connectivity Model, REQD-CFG-004). A /24, as the Planning and Preparation Workbook lays it out.
    for (const dm of inst.domains) if (connOf(f, dm).conn === "distributed") {
      const sd = siteAt(d, f, inst, dm, dm.clusters[0]);
      add({ key: `${dm.id}:dtgw`, kind: "dtgw", name: NET_LABEL.dtgw, scope: `${tag}${domName(f, ii, dm)}`, site: sd, rack: "", stretched: false, chunk: `${dm.id}@${sd}`, need: 1, prefix: 24 });
    }
  }));
  // other vSAN witness appliances: a witness network at each witness site (both data sites' management networks route to it); the
  // design's first witness site keeps the key "witness", so values typed before a witness could go elsewhere stay with it
  const firstWs = d.sites.find(s => s.witness)?.id || "", bySiteW = new Map                  ();
  for (const W of places) if (!W.host && rOf.has(W.w.cl.id)) { const k = W.site || "_w"; bySiteW.set(k, [...(bySiteW.get(k) || []), W.w.cl.id]); }
  for (const [sid, ids] of bySiteW) {
    const key = sid === firstWs || sid === "_w" ? "witness" : `witness:${sid}`;
    add({ key, kind: "witness", name: NET_LABEL.witness, scope: "vSAN witness appliances", site: sid, rack: "", stretched: false, chunk: key, need: ids.length });
    for (const id of ids) recs.push({ owner: id, comp: "witness", label: `vSAN witness for ${witName(id)}`, ips: 1, fqdn: 1, net: key, env: "", loc: code(sid), dom: "" });
    if (sid === "_w") missing.push("a witness site, or a third site with a VCF instance (Sites and network), for the vSAN witness appliances");
  }

  // ---------- subnets, VLANs, gateways ----------
  const planned                           = {};
  const taken = [...IPPLAN.reserved.map(x => parseCidr(x.cidr) )];
  for (const n of nets) { const e = P.nets[n.key] || P.kept[n.key]; if (e?.cidr) { const c = parseCidr(e.cidr); if (c) taken.push(c); } }
  if (!skipped) {
    // prerequisites
    // DNS and NTP: each site in use needs its own servers or the plan's
    const usedHost = [...new Set(nets.map(n => n.site))].map(id => siteById.get(id)).filter((x)                             => !!x);
    for (const k of ["dns", "ntp"]         ) { const lack = usedHost.filter(S => !siteServers(d, S.id)[k]), what = k === "dns" ? "DNS servers" : "NTP servers";
      if (lack.length) missing.push(usedHost.length > 1 ? `${what} for ${lack.map(S => S.name).join(", ").replace(/, ([^,]*)$/, " and $1")}` : what);
      // VCF takes at most two DNS servers; two of each are recommended (engine/knowledge/ipplan.json, servers)
      for (const S of usedHost) { const n = siteServers(d, S.id)[k].split(/[\s,;]+/).filter(Boolean).length, at = usedHost.length > 1 ? ` at ${S.name}` : "";
        if (k === "dns" && n > IPPLAN.servers.dnsMax) warnings.push({ lvl: "crit", t: `${n} DNS servers${at}: VCF takes at most ${IPPLAN.servers.dnsMax}, the first being the primary (VCF Installer, DnsSpec).` });
        else if (n === 1) warnings.push({ lvl: "warn", t: `One ${k === "dns" ? "DNS" : "NTP"} server${at}: two are recommended, so ${k === "dns" ? "name resolution" : "time"} keeps working when one is down.` }); } }
    if (!P.domain) missing.push("the DNS domain");
    const usedSites = [...new Set(nets.map(n => n.site))];
    for (const sid of usedSites) { const S = siteById.get(sid); if (S && !S.block && auto && nets.some(n => n.site === sid && !(P.nets[n.key]?.cidr || P.kept[n.key]?.cidr))) missing.push(`an address block for ${S.name}`); }
    for (const sid of usedSites) {
      const S = siteById.get(sid), block = S && S.block ? parseCidr(S.block) : null;
      const todo = nets.filter(n => n.site === sid && !(P.nets[n.key]?.cidr || P.kept[n.key]?.cidr));
      if (!auto || !block || !todo.length) continue;
      const chunks = [...new Set(todo.map(n => n.chunk))];
      for (const ch of chunks) {
        const list = todo.filter(n => n.chunk === ch).sort((a, b) => a.prefix - b.prefix);
        const total = list.reduce((a, n) => a + sizeOf(n.prefix), 0), cp = prefixFor(total);
        // the first free, aligned spot in the block: jump past each taken range rather than step through every slot
        let at = -1; const sz = sizeOf(cp), end = block.net + sizeOf(block.prefix);
        for (let a = block.net; a + sz <= end;) { const t = taken.find(x => overlaps(x, { net: a, prefix: cp })); if (!t) { at = a; break; } a = Math.ceil((t.net + sizeOf(t.prefix) - block.net) / sz) * sz + block.net; }
        if (at < 0) { warnings.push({ lvl: "crit", t: `${S .name}: ${S .block} has no room left for ${list[0].scope.split(" · ").slice(0, -1).join(" · ") || list[0].scope} (a /${cp} is needed). Use a larger block, or enter those subnets yourself.` }); continue; }
        taken.push({ net: at, prefix: cp, hostBits: false });
        let cur = at;
        for (const n of list) { planned[n.key] = { cidr: cidrText({ net: cur, prefix: n.prefix }), gw: ipText(cur + 1) }; cur += sizeOf(n.prefix); }
      }
    }
    // VLAN IDs: per site, counting up from its range: one for each instance's VM management, then a block of ten per domain (per rack
    // too when racks get their own IDs); the order inside a block is fixed (ESX management, vMotion, vSAN, host TEP, IP storage, Edge)
    for (const S of d.sites) {
      const here = nets.filter(n => n.site === S.id); if (!here.length || !auto) continue;
      const used = new Set(here.map(n => P.nets[n.key]?.vlan ?? P.kept[n.key]?.vlan).filter((x)              => !!x));
      let next = S.vlanStart, out = false;
      const take = (want        ) => { let v = want; while (used.has(v)) v++; if (v > S.vlanEnd) { out = true; return null; } used.add(v); return v; };
      const blockOf = new Map                ();
      // VLAN IDs already given to a network of this kind in this block's racks (same ID in every rack), looked up rather than scanned
      const sameIds = new Map                     (), sameKey = (cl        , n         ) => `${cl}|${n.kind}|${n.site}`;
      const note = (cl        , n         , v        ) => { if (!n.rack) return; const k = sameKey(cl, n); (sameIds.get(k) || sameIds.set(k, new Set()).get(k) ).add(v); };
      // a block per domain (its host networks and first Edge cluster), per site, and per rack when racks get their own IDs
      const bkOf = (n         ) => { const k = n.key.split(":")[0], cl = edgeBlk.get(k) ?? k; return P.vlanPerRack === "unique" ? `${cl}:${n.site}:${n.rack}` : `${cl}:${n.site}`; };
      // VLANs already fixed (typed or kept) anchor their cluster's block, so a network planned later lands in the same block
      for (const n of here) { const v = P.nets[n.key]?.vlan ?? P.kept[n.key]?.vlan; if (!v) continue;
        if (n.kind === "vmmgmt" || n.kind === "vcfmgmt" || n.kind === "witness" || n.kind === "dtgw" || n.kind === "hcxup") { next = Math.max(next, v + 1); continue; }
        const bk = bkOf(n); if (!blockOf.has(bk)) blockOf.set(bk, v - VOFF[n.kind]); next = Math.max(next, blockOf.get(bk)  + 10); }
      for (const n of here) {
        if (P.nets[n.key]?.vlan || P.kept[n.key]?.vlan) continue;
        if (n.kind === "vmmgmt" || n.kind === "vcfmgmt" || n.kind === "witness" || n.kind === "dtgw" || n.kind === "hcxup") { const v = take(next); if (v) { (planned[n.key] = planned[n.key] || {}).vlan = v; next = v + 1; } continue; }
        const cl = edgeBlk.get(n.key.split(":")[0]) ?? n.key.split(":")[0], bk = bkOf(n);
        if (!blockOf.has(bk)) { const b = Math.ceil(next / 10) * 10; blockOf.set(bk, b); next = b + 10; }
        const want = blockOf.get(bk)  + VOFF[n.kind];
        if (P.vlanPerRack === "same" && n.rack && sameIds.get(sameKey(cl, n))?.has(want)) { (planned[n.key] = planned[n.key] || {}).vlan = want; continue; }
        const v = take(want); if (v) { (planned[n.key] = planned[n.key] || {}).vlan = v; note(cl, n, v); }
      }
      if (out) warnings.push({ lvl: "warn", t: `${S.name}: the VLAN range ${S.vlanStart} to ${S.vlanEnd} ran out; some networks have no VLAN. Widen the range.` });
    }
    for (const n of nets) {
      const t = P.nets[n.key] || {}, k = P.kept[n.key] || {}, p = planned[n.key] || {};
      n.cidr = t.cidr || k.cidr || p.cidr || ""; n.vlan = t.vlan ?? k.vlan ?? p.vlan ?? null; n.gw = t.gw || k.gw || p.gw || (n.cidr ? ipText(parseCidr(n.cidr) .net + 1) : "");   // the first address, in either mode, unless typed
      n.mtu = t.mtu ?? k.mtu ?? n.mtu;
      n.src = t.cidr || t.vlan || t.gw || t.mtu ? "typed" : k.cidr ? "kept" : p.cidr || p.vlan ? "planned" : "";
    }
  }

  // ---------- addresses and names ----------
  const addrs             = [], netByKey = new Map(nets.map(n => [n.key, n]));
  // numbers count per short name, environment, location, domain and rack, so names repeat nothing; appliances of one cluster (an
  // NSX Manager's VIP and nodes, VCF Operations' nodes) share one number, and each node adds a letter when there's more than one
  const counters = new Map                (), groupNo = new Map                ();
  const nameOf = (x                                                                                 ) => {
    // only the tokens the pattern uses keep numbers apart; without {node}, every node gets a number of its own
    const short = names[x.comp] || x.comp, has = (t        ) => P.pattern.includes(`{${t}}`), useNode = has("node");
    const ck = [short, has("env") ? x.env : "", has("location") ? x.loc : "", has("domain") ? x.dom : "", has("rack") ? x.rack || "" : ""].join("|");
    const grp = useNode && x.group ? x.group : "";
    let n = grp ? groupNo.get(`${grp}|${short}`) : undefined;
    if (n === undefined) { const g = grp && [...groupNo.entries()].find(([k]) => k.startsWith(grp + "|")); n = g ? g[1] : (counters.get(ck) || 0) + 1; if (!g) counters.set(ck, n); if (grp) groupNo.set(`${grp}|${short}`, n); }
    const node = useNode && x.node !== undefined && (x.nodes || 0) > 1 ? String.fromCharCode(97 + x.node) : "";
    const label = nameFrom(P.pattern, P.sep, { customer: P.customer, env: x.env, component: short, location: x.loc, domain: x.dom, rack: x.rack || "", n: String(n).padStart(P.digits, "0"), node });
    return { label, fqdn: P.domain ? `${label}.${P.domain}` : label };
  };
  // addresses typed for single components: given as typed, and skipped when the rest are handed out
  const typedIp = P.ips || {}, typedNums = new Set(Object.values(typedIp).map(ipNum).filter((x)              => x !== null));
  const nextIp = new Map                ();
  const ipFrom = (key        , first = RESERVED + 1) => {
    const n = netByKey.get(key); if (skipped || !n || !n.cidr) return "";
    const c = parseCidr(n.cidr) ; let i = nextIp.get(key) ?? first; while (typedNums.has(c.net + i)) i++; nextIp.set(key, i + 1);
    return i < sizeOf(c.prefix) - 1 ? ipText(c.net + i) : "";
  };
  // names typed for single components: a host name gets the DNS domain, a full name stays as typed
  const typedHost = P.hosts || {}, hostOf = (key        , nm                  )                                 => {
    const t = typedHost[key]; if (!t || skipped) return { fqdn: nm.fqdn }; return { fqdn: t.includes(".") || !P.domain ? t : `${t}.${P.domain}`, named: true }; };
  const ipOf = (net        , key        )                               => typedIp[key] && !skipped ? { ip: typedIp[key], typed: true } : { ip: ipFrom(net) };
  for (const x of recs) {
    if (x.range) { const a = ipFrom(x.net); for (let i = 1; i < x.range; i++) ipFrom(x.net); const n = netByKey.get(x.net), c = n?.cidr ? parseCidr(n.cidr) : null;
      addrs.push({ net: x.net, component: x.label, fqdn: "", ip: a && c ? `${a} to ${ipText(ipNum(a)  + x.range - 1)}` : "", pool: true, comp: x.comp, owner: x.owner }); continue; }
    for (let i = 0; i < Math.max(x.fqdn, x.ips); i++) {
      const nm = i < x.fqdn ? nameOf(x) : { fqdn: "", label: "" }, key = `${x.owner}|${x.comp}|${x.node ?? ""}|${i}`, a = i < x.ips ? ipOf(x.net, key) : { ip: "" };
      const h = i < x.fqdn ? hostOf(key, nm) : { fqdn: "" };
      addrs.push({ net: x.net, component: x.label, fqdn: skipped ? "" : h.fqdn, ip: a.ip, key, ...(a.typed ? { typed: true          } : {}), ...(h.named ? { named: true          } : {}), comp: x.comp, owner: x.owner, ...(x.node !== undefined ? { node: x.node } : {}) });
    }
  }
  // ESX hosts: a name and a management address each, on their domain's ESX management network (by site, and rack group with Layer 3)
  const rkTok = (rk        ) => { const m = /(\d+)$/.exec(rk); return m ? `r${m[1].padStart(2, "0")}` : ""; };
  const hostNo = new Map                ();
  d.fleets.forEach((f, fi) => f.instances.forEach((inst, ii) => inst.domains.forEach(dm => {
    const dTok = domToken(f, ii, dm, fi);
    for (const n of nets.filter(z => z.kind === "esx" && z.key.startsWith(`${dm.id}:`))) for (const p of n.parts || []) {
      const o = rOf.get(p.cluster); if (!o) continue;
      // without Layer 3 racks one network spans the cluster's racks: host h sits in the rack its count reaches (the {rack} token)
      const spread = racksOf(o.name, n.site), rkOf = (h        ) => { if (p.rack) return p.rack; let k = h; for (const z of spread) { if (k < z.hosts) return z.rack; k -= z.hosts; } return spread[0]?.rack ?? ""; };
      for (let h = 0; h < p.hosts; h++) { const node = hostNo.get(p.cluster) || 0; hostNo.set(p.cluster, node + 1);
        const nm = nameOf({ comp: "esx", env: dm.env || "", loc: code(n.site), dom: dTok, rack: rkTok(rkOf(h)) });
        const key = `${p.cluster}|esx|${node}`, a = ipOf(n.key, key);
        const hn = hostOf(key, nm);
        addrs.push({ net: n.key, component: `ESX host (${o.name})`, fqdn: skipped ? "" : hn.fqdn, ...(hn.named ? { named: true          } : {}), ip: a.ip, key, ...(a.typed ? { typed: true          } : {}), comp: "esx", owner: p.cluster, node }); }
    }
  })));
  // address pools VCF fills itself: vMotion, vSAN, host and Edge TEPs, IP storage
  for (const n of nets.filter(z => ["vmotion", "vsan", "tep", "ipstor", "etep", "vr", "rtep"].includes(z.kind))) {
    // the pool starts after any addresses already given out here (an IP storage system's data interfaces)
    const taken = (nextIp.get(n.key) ?? RESERVED + 1) - (RESERVED + 1), c = n.cidr ? parseCidr(n.cidr) : null, first = c ? c.net + RESERVED + 1 + taken : 0;
    addrs.push({ net: n.key, component: `${n.name} pool (${n.scope})`, fqdn: "", ip: c && !skipped ? `${ipText(first)} to ${ipText(Math.min(first + n.need - taken - 1, c.net + sizeOf(c.prefix) - 2))}` : "", pool: true, comp: "pool" });
  }
  // BGP for each Edge cluster: its Tier-0, an ASN for NSX and one for the top-of-rack pair (per rack with Layer 3 at the leaf)
  const bgp           = [], OBJ = objectNames(d);
  // each site's ToR ASNs count up from its own first ASN, per rack with Layer 3 at the leaf
  const rackAt = new Map(L.sites.flatMap(s => s.racks.map((k, i) => [k.name, { site: s, i }]         )));
  let ei = 0;
  for (const w of walk(d)) if (w.cl.edge) {
    const o = rOf.get(w.cl.id); if (!o) continue;
    const u1 = netByKey.get(`${w.cl.id}:up1`), u2 = netByKey.get(`${w.cl.id}:up2`), c1 = u1?.cidr ? parseCidr(u1.cidr) : null, c2 = u2?.cidr ? parseCidr(u2.cidr) : null;
    const rk = L.sites.flatMap(s => s.racks).find(k => k.segs.some(g => g.cluster === o.name)), ov = P.bgp[w.cl.id] || {};
    const edges           = []; for (let i = 0; i < edgeOf(w.fleet, w.cl).nodes; i++) edges.push(c1 && c2 && !skipped ? `${ipText(c1.net + 2 + i)}, ${ipText(c2.net + 2 + i)}` : "");
    bgp.push({ cluster: o.name, clusterId: w.cl.id, t0: OBJ.byCluster.get(w.cl.id)?.t0 || `t0-${o.name}`, asn: ov.asn ?? P.asn.nsx + ei, peerAsn: ov.peerAsn ?? (() => { const ra = rk ? rackAt.get(rk.name) : undefined, base = siteTorAsn(d, ra?.site.id || siteAt(d, w.fleet, w.inst, w.dom, w.cl));
        return P.asn.perRack && ra && ra.site.topology === "l3" ? base + ra.i : base; })(),
      // as the Planning and Preparation Workbook lays an uplink out: .1 the VLAN's gateway, .2 and up the Edge nodes, .10 the ToR peer
      torA: c1 && !skipped ? ipText(c1.net + TOR_PEER) : "", torB: c2 && !skipped ? ipText(c2.net + TOR_PEER) : "", edges, vlans: [u1?.vlan, u2?.vlan].filter(Boolean).join(", ") });
    ei++;
  }

  // ---------- checks ----------
  const issues                         = {};
  const flag = (cell        , w         ) => { warnings.push(w); if (!issues[cell]) issues[cell] = w.t; };
  // DNS names: each once (a typed name can repeat another)
  if (!skipped) { const seen = new Map                  ();
    for (const a of addrs) { if (!a.fqdn || a.pool || !a.key) continue; const o = seen.get(a.fqdn);
      if (o) flag(`name:${a.key}`, { lvl: "crit", t: `${a.fqdn} is the name of both ${o.component} and ${a.component}. Each DNS name is used once.` }); else seen.set(a.fqdn, a); } }
  if (!skipped) {
    const label = (n         ) => `${n.name} (${n.scope}${n.rack ? `, ${n.rack}` : ""}${n.site !== nets[0]?.site || d.sites.length > 1 ? `, ${n.siteName}` : ""})`;
    const ok = nets.filter(n => n.cidr).map(n => ({ n, s: parseCidr(n.cidr)  }));
    for (const { n, s } of ok) {
      const usable = sizeOf(s.prefix) - 2 - RESERVED;
      if (usable < n.need) flag(`net:${n.key}:cidr`, { lvl: "crit", t: `${label(n)}: ${n.cidr} is too small: ${n.need} addresses needed, ${Math.max(0, usable)} usable after the gateway and the switch pair.` });
      else if (n.src === "typed" && usable < n.need * growth) flag(`net:${n.key}:cidr`, { lvl: "warn", t: `${label(n)}: ${n.cidr} has little room to grow (${n.need} of ${usable}). VCF can't change an infrastructure subnet's mask later.` });
      const g = n.gw ? ipNum(n.gw) : null;
      if (n.gw && (g === null || g <= s.net || g >= s.net + sizeOf(s.prefix) - 1)) flag(`net:${n.key}:gw`, { lvl: "crit", t: `${label(n)}: gateway ${n.gw} isn't a usable address in ${n.cidr} (${ipText(s.net + 1)} to ${ipText(s.net + sizeOf(s.prefix) - 2)}).` });
      for (const res of IPPLAN.reserved) if (overlaps(s, parseCidr(res.cidr) )) flag(`net:${n.key}:cidr`, { lvl: "crit", t: `${label(n)}: ${n.cidr} overlaps ${res.cidr}, reserved for ${res.use}.` });
    }
    // overlapping subnets: sorted by start, each compared with the ones it could reach (not every pair)
    const byStart = [...ok].sort((a, b) => a.s.net - b.s.net);
    for (let i = 0; i < byStart.length; i++) { const A = byStart[i], end = A.s.net + sizeOf(A.s.prefix);
      for (let j = i + 1; j < byStart.length && byStart[j].s.net < end; j++) { const B = byStart[j], t = `${A.n.cidr} (${label(A.n)}) overlaps ${B.n.cidr} (${label(B.n)}).`;
        flag(`net:${A.n.key}:cidr`, { lvl: "crit", t }); if (!issues[`net:${B.n.key}:cidr`]) issues[`net:${B.n.key}:cidr`] = t; } }
    // a subnet typed at one site inside another site's address block
    const blocks = d.sites.filter(S => S.block).map(S => ({ S, b: parseCidr(S.block )  })).filter(x => x.b);
    for (const { n, s } of ok) if (n.src === "typed") for (const { S, b } of blocks) if (S.id !== n.site && overlaps(s, b)) flag(`net:${n.key}:cidr`, { lvl: "warn", t: `${label(n)}: ${n.cidr} is inside ${S.name}'s address block ${S.block}.` });
    // public addresses: fine when meant, often a typo
    const PRIV = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10"].map(x => parseCidr(x) );
    const pub = ok.filter(({ s }) => !PRIV.some(p => s.net >= p.net && s.net + sizeOf(s.prefix) <= p.net + sizeOf(p.prefix)));
    if (pub.length) warnings.push({ lvl: "info", t: `${pub.length} network${pub.length === 1 ? " uses" : "s use"} public addresses (outside 10/8, 172.16/12, 192.168/16 and 100.64/10): ${pub.slice(0, 3).map(x => x.n.cidr).join(", ")}${pub.length > 3 ? "…" : ""}. Fine if meant; check for a typo.` });
    // typed addresses: inside their network's subnet, a usable address, not the gateway or the switch pair's, and used once
    const used = new Map                ();
    for (const n of nets) { const g = n.gw ? ipNum(n.gw) : null; if (g !== null) used.set(g, `the gateway of ${label(n)}`); }
    for (const a of addrs) {
      if (a.pool || !a.ip) continue;
      const x = ipNum(a.ip); if (x === null) continue;
      const who = `${a.component}${a.fqdn ? ` (${a.fqdn})` : ""}`, cell = `ip:${a.key}`;
      if (a.typed) {
        const n = netByKey.get(a.net), c = n?.cidr ? parseCidr(n.cidr) : null;
        if (!c) flag(cell, { lvl: "warn", t: `${who}: ${a.ip} is typed, but its network has no subnet yet.` });
        else if (x < c.net || x >= c.net + sizeOf(c.prefix)) flag(cell, { lvl: "crit", t: `${who}: ${a.ip} isn't in its network, ${n .cidr} (${ipText(c.net + 1)} to ${ipText(c.net + sizeOf(c.prefix) - 2)}).` });
        else if (x === c.net || x === c.net + sizeOf(c.prefix) - 1) flag(cell, { lvl: "crit", t: `${who}: ${a.ip} is ${n .cidr}'s ${x === c.net ? "network" : "broadcast"} address.` });
        else if (x === c.net + 2 || x === c.net + 3) flag(cell, { lvl: "crit", t: `${who}: ${a.ip} is kept for the top-of-rack pair (${ipText(c.net + 2)} and ${ipText(c.net + 3)}).` });
      }
      const prev = used.get(x);
      if (prev) flag(cell, { lvl: "crit", t: `${who}: ${a.ip} is also ${prev}.` }); else used.set(x, who);
    }
    // one subnet per VLAN at a site (the same ID in every rack is fine with Layer 3 at the leaf: each rack's VLANs are its own)
    for (const S of d.sites) {
      const by = new Map                   ();
      for (const n of nets) if (n.site === S.id && n.vlan) by.set(n.vlan, [...(by.get(n.vlan) || []), n]);
      for (const [v, xs] of by) { const racks = new Set(xs.map(x => x.rack)); if (xs.length > 1 && !(siteTopo(S.id) === "l3" && racks.size === xs.length && new Set(xs.map(x => x.kind)).size === 1)) { const t = `${S.name}: VLAN ${v} is used by ${xs.map(label).join(" and ")}.`; warnings.push({ lvl: "crit", t }); for (const x of xs) issues[`net:${x.key}:vlan`] ||= t; } }
    }
    // names: unique, DNS-safe lengths, no .local (VCF's containerized services don't support it)
    const seen = new Map                ();
    for (const a of addrs) if (a.fqdn) seen.set(a.fqdn, (seen.get(a.fqdn) || 0) + 1);
    const dup = [...seen].filter(([, k]) => k > 1).map(([n]) => n);
    if (dup.length) warnings.push({ lvl: "crit", t: `Duplicate DNS names: ${dup.slice(0, 5).join(", ")}${dup.length > 5 ? ` and ${dup.length - 5} more` : ""}. Add {n} or {env} to the naming pattern.` });
    const long = addrs.find(a => a.fqdn && (a.fqdn.split(".")[0].length > 63 || a.fqdn.length > 253));
    if (long) warnings.push({ lvl: "crit", t: `${long.fqdn}: a DNS label can be 63 characters at most (253 for the whole name). Shorten the naming pattern.` });
    for (const n of nets) if ((n.kind === "tep" || n.kind === "etep") && n.mtu < MTU.tepMin) warnings.push({ lvl: "crit", t: `${label(n)}: MTU ${n.mtu} is below the ${MTU.tepMin} TEP networks need (Geneve overlay; VCF 9.1 physical network design).` });
    if (/\.local$/.test(P.domain)) warnings.push({ lvl: "crit", t: `${P.domain}: VCF's containerized services don't support .local domains.` });
    if (missing.length) warnings.push({ lvl: "warn", t: `Before deployment, add ${missing.join(", ")}.` });
    const keys = new Set(nets.map(n => n.key)), stale = [...Object.keys(P.kept), ...Object.keys(P.nets)].filter(k => !keys.has(k));
    if (stale.length) warnings.push({ lvl: "warn", t: `${stale.length} typed or kept values no longer match a network: the design's racks, sites or clusters changed (host networks are one per domain at each site). Check the new networks and keep or type the values again.` });
    for (const n of nets) if (n.prefix < SZ.largest && n.kind !== "dtgw") warnings.push({ lvl: "warn", t: `${label(n)}: ${n.need} addresses need a /${n.prefix}, larger than the /${SZ.largest} the plan allows. Allow a larger subnet in the IP and DNS plan, or split the domain's hosts over more racks.` });
  }
  // what "Keep these values" fixes: every network's values as they stand (typed fields stay typed and win over kept ones)
  const objects = OBJ.rows.map(x => skipped ? { ...x, name: "" } : x);
  return { skipped, nets, addrs, bgp, objects, warnings, missing, issues, planned: Object.fromEntries(nets.filter(n => n.cidr || n.vlan).map(n => [n.key, { ...(n.cidr ? { cidr: n.cidr } : {}), ...(n.vlan ? { vlan: n.vlan } : {}), ...(n.gw ? { gw: n.gw } : {}), mtu: n.mtu }])) };
}
