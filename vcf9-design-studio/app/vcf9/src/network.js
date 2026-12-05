// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The physical network: racks, top-of-rack switches and the fabric above them, from the design's clusters and the Network card's
// choices. Pure functions: layout() places hosts in racks and lists the checks; svg() draws it for the page, the report and downloads.
// VCF 9.1 physical data center network design (engine/knowledge/designer.json, physicalNetwork): Layer 2 campus (core, aggregation,
// access), Layer 3 leaf/spine with VLANs unique per rack, or a fabric presenting VLANs across racks; two or more ToR switches per host.
import designer from "../../engine/knowledge/designer.json" with { type: "json" };
                                                         
                                                    
import { walk, siteAt, site2At, hostSites, domName, fleetName, instName, fleetColor, rackOf, hostU, domLabel, storageOf, arrayName, arraySite, arrayPorts, extArrays, kitAt, usesFc, FC_PAIR } from "./design.js";
import { STORAGE_PROTOCOLS } from "../../engine/src/knowledge.js";
import { fdSites, spreads } from "./racks.js";
                                                       
import { kitTotals } from "./components/catalog.js";
                                          

export const PHYS = designer.tables.physicalNetwork.data;
                                  
/** a cluster's hosts in one rack; edge: it runs NSX Edges */
/** a cluster's hosts in one rack; edge: it runs NSX Edges; fd: the fault domain (1, 2, …) when its racks are fault domains; u: rack
 *  units per host */
                                                                                                                                      
                                                                                                                        
                 
/** an external storage system at a site: where any cluster using it is; fc: on a Fibre Channel SAN rather than the Ethernet fabric */
                                                                                                                                                                                                
/** group: the fleet and instance the rack belongs to ("" when the design has one of each); edge: a dedicated NSX Edge rack */
/** group: the fleet and instance it was opened for (its label); pool: who may share it ("" the whole site, else a fleet or instance
 *  that keeps racks of its own) */
                                                                                                                             
                                                                                                                      
                                
                                                                                                                                    
                                                                  
                                                                                                                                     
                           
                                                           
                   
/** a site's racks and its own fabric: with Auto, one rack is its top-of-rack pair, more racks get leaf/spine; a topology picked in the
 *  Network card applies to every site */
                                                                                                                                   
                                                                                                                                         
                                                                                        
                                                                                                                                    
                                           
                                                                                                                               
                                            
                            
                                                                                                     
                                                                                      
                                                            
                                                
                                                                                              
                       
                                                                        
                                              
                      
 

/** Place every cluster's hosts in racks, in the design's order (fleet, instance, domain, cluster). Each VCF instance starts on racks of
 *  its own, so fleets and instances never share a rack. A cluster stays in one rack whenever it fits one; only a cluster bigger than a
 *  rack spans racks. Fault domains take a rack each (or more), dedicated Edge racks (when chosen) hold Edge clusters, a stretched
 *  cluster puts half its hosts in each site. */
/** The rack layout for a design and its results, worked out once per change: every card, panel and output shares it (read-only). */
const layoutMemo = new WeakMap                                     ();
export function layout(d        , r        )            {
  const m = layoutMemo.get(r); if (m && m.d === d) return m.L;
  const L = layoutOf(d, r); layoutMemo.set(r, { d, L }); return L;
}
function layoutOf(d        , r        )            {
  const N = d.network, cs = r.clusters, FS = fdSites(d), FCT = kitTotals([FC_PAIR]);
  // where each cluster is: its site (inherited from domain, instance, fleet) and a stretched cluster's second site
  const at = new Map(walk(d).map(w => { const s1 = siteAt(d, w.fleet, w.inst, w.dom, w.cl); return [w.cl.id, { s1, s2: w.cl.stretched ? site2At(d, s1, w.cl) || "_2" : "" }]; }));
  const used = new Set([...at.values()].flatMap(x => [x.s1, x.s2]).filter(Boolean));
  const defs = [...hostSites(d).filter(x => used.has(x.id)), ...(used.has("_2") ? [{ id: "_2", name: "Second site (not defined)" }] : [])];
  const multi = defs.length > 1, letter = (i        ) => String.fromCharCode(65 + i);
  const sites         = defs.map(x => { const S = d.sites.find(y => y.id === x.id);
    return { id: x.id, name: multi ? x.name : "", racks: [], topology: "single", label: "", auto: !S?.topology || S.topology === "auto", rack: rackOf(S, d), kit: kitAt(d, S), fdRacks: FS.get(x.id)?.racks || 0, arrays: [], fcU: FCT.u, fcW: FCT.w, kitFc: kitAt(d, S).some(k => k.kind === "fcsw") }; });
  const siteOf = (id        ) => sites.find(x => x.id === id) || sites[0];
  const two = cs.some(c => c.stretched);
  const htOf = (id        ) => d.hostTypes.find(x => x.id === id);
  const nicOf = (id        ) => { const h = htOf(id); return h ? { nics: h.nics, gbps: h.nicGbps } : { nics: 2, gbps: 25 }; };
  const pre = (s      ) => multi ? `${letter(sites.indexOf(s))}-` : "";
  // the fleet and instance each cluster belongs to, for grouping racks (no label when the design has one fleet with one instance), and
  // whether it's at another site than its instance's management domain (a remote workload domain: "managed from Site A")
  const one = d.fleets.length === 1 && d.fleets[0].instances.length === 1;
  const W = new Map(walk(d).map(w => [w.cl.id, w]));
  const baseOf = (id        ) => { const w = W.get(id) ; return one ? "" : `${fleetName(w.fleet, w.fi)}${w.fleet.instances.length > 1 ? ` · ${instName(w.inst, w.ii)}` : ""}`; };
  const mgmtSite = (id        ) => { const w = W.get(id) ; return siteAt(d, w.fleet, w.inst, w.inst.domains[0], w.inst.domains[0].clusters[0]); };
  const sname = (id        ) => d.sites.find(x => x.id === id)?.name || "";
  // who a cluster shares racks with: the whole site (Auto), or only its own fleet or instance when that keeps racks of its own
  const poolOf = (id        ) => { const w = W.get(id) ; return w.fleet.ownRacks ? `f:${w.fleet.id}` : w.inst.ownRacks ? `i:${w.inst.id}` : ""; };
  const groupAt = (id        , site        , stretchedPart         ) => { const b = baseOf(id), m = mgmtSite(id);
    return !stretchedPart && site !== m ? `${b ? b + " · " : ""}managed from ${sname(m)}` : b; };
  const newRack = (s      , group        , fi        , edge = false) => { const k       = { name: `${pre(s)}Rack ${s.racks.length + 1}`, segs: [], edge, hosts: 0, group, fi, u: 0, w: 0, free: s.rack.free, pw: s.rack.powerW }; s.racks.push(k); return k; };
  const w            = [], src = "VCF 9.1 physical network design";
  // what to place: one part per site (two for a stretched cluster), one per fault domain; each with its rack pick
  // fc: its hosts' racks get an FC switch pair (it uses Fibre Channel storage, the pair isn't declined, the site's kit has none)
                                                                                                                                                                                                                                                       
  const parts         = [], edges         = [];
  let noWatts = false;
  // external storage: each system at its own site (Storage card), listing every cluster that uses it
  const short = (pr        ) => ({ nfs3: "NFS", nfs41: "NFS", fc: "FC", iscsi: "iSCSI", nvmetcp: "NVMe/TCP", nvmefc: "NVMe/FC" }                          )[pr] || pr;
  const arrAt = (_      , id        , cluster        , role                           ) => {
    const a = d.arrays.find(z => z.id === id); if (!a) return;
    const site = sites.find(x => x.id === arraySite(d, a)); if (!site) return;
    let e = site.arrays.find(z => z.id === id);
    if (!e) { e = { id, name: arrayName(a), protocol: STORAGE_PROTOCOLS[a.protocol].label, short: short(a.protocol), fc: !STORAGE_PROTOCOLS[a.protocol].ip, tib: a.usableTiB, ports: arrayPorts(a), users: [] }; site.arrays.push(e); }
    if (!e.users.some(u => u.cluster === cluster && u.role === role)) e.users.push({ cluster, role });
  };
  for (const c of cs) {
    const x = W.get(c.id) , cl = x.cl, edge = !!cl.edge, ht = htOf(c.hostTypeId), hu = ht ? hostU(ht) : 2, hw = ht?.watts || 0, p = at.get(c.id) ;
    const pr = storageOf(d, cl), prA = d.arrays.find(z => z.id === pr), exA = extArrays(cl).flatMap(id => d.arrays.filter(z => z.id === id));
    for (const sid of [p.s1, p.s2].filter(Boolean)) { if (prA) arrAt(siteOf(sid), prA.id, c.name, "principal"); for (const z of exA) arrAt(siteOf(sid), z.id, c.name, "datastore"); }
    // Fibre Channel: each host's HBA ports (2 unless set) go half to each fabric at its site
    if ([prA, ...exA].some(z => z && !STORAGE_PROTOCOLS[z.protocol].ip)) for (const [sid, n] of (c.stretched ? [[p.s1, Math.ceil(c.hosts / 2)], [p.s2, Math.floor(c.hosts / 2)]] : [[p.s1, c.hosts]])                      ) {
      const S = siteOf(sid); S.san = S.san || { hosts: 0, storage: 0 }; S.san.hosts += n * Math.max(1, Math.ceil((ht?.hba ?? 2) / 2)); }
    const stor = [...new Set([prA, ...exA].filter(Boolean).map(z => z .protocol))].map(pr => short(pr)).join(" + ");
    const seg = { cluster: c.name, kind: c.kind        , ...(edge ? { edge: true } : {}), ...nicOf(c.hostTypeId), u: hu, ...(stor ? { stor } : {}) };
    if (siteOf(p.s1).rack.powerW && !hw) noWatts = true;
    const fcOn = usesFc(d, cl) && cl.fcSw !== false;
    const mk = (site        , hosts        , pin                            , sp = false, extra                = {})       => ({ c, site: siteOf(site), hosts, group: groupAt(c.id, site, sp), pool: poolOf(c.id), fi: x.fi, seg, hu, hw, ...(pin !== undefined ? { pin } : {}), ...(fcOn && !siteOf(site).kitFc ? { fc: true } : {}), ...extra });
    if (edge && N.edgeRacks && cl.rack === undefined) { edges.push(mk(p.s1, c.hosts, undefined)); continue; }
    if (c.stretched) { parts.push(mk(p.s1, Math.ceil(c.hosts / 2), cl.rack, true), mk(p.s2, Math.floor(c.hosts / 2), cl.rack2, true)); continue; }
    // fault domains of its own: a set of that many fault-domain racks, shared with every cluster at the site that has as many
    if ((cl.fd || 0) >= 3) { parts.push(mk(p.s1, c.hosts, undefined, false, { spread: cl.fd , ownFd: true })); continue; }
    const S = siteOf(p.s1);
    if (S.fdRacks >= 2 && spreads(d, cl)) { parts.push(mk(p.s1, c.hosts, undefined, false, { spread: S.fdRacks })); continue; }
    parts.push(mk(p.s1, c.hosts, cl.rack));
  }
  // how many more hosts of a part's type a rack takes: its free units, its power budget, its hosts per rack (each when set)
  // (a Fibre Channel part counts the FC switch pair it would add to a rack that has none yet)
  const room = (k      , x      ) => { const R = x.site.rack, add = x.fc && !k.fc, free = k.free - (add ? x.site.fcU : 0), pw = k.pw - (add && R.powerW ? x.site.fcW : 0);
    return Math.max(0, Math.min(Math.floor((free - k.u) / x.hu), R.powerW && x.hw ? Math.floor((pw - k.w) / x.hw) : Infinity, R.hosts ? R.hosts - k.hosts : Infinity)); };
  const fits = (x      ) => room({ u: 0, w: 0, hosts: 0, free: x.site.rack.free, pw: x.site.rack.powerW }        , x);
  const put = (k      , x      , m        , seg = x.seg) => { take(k, x);
    if (x.fc && !k.fc && m > 0) { k.fc = true; k.free -= x.site.fcU; if (x.site.rack.powerW) k.pw -= x.site.fcW; }
    k.segs.push({ ...seg, hosts: m }); k.hosts += m; k.u += m * x.hu; k.w += m * x.hw; };
  // put a part's hosts in a rack and on into the next ones (creating racks as needed); returns how many went into the first
  const ordinary = (s      ) => s.racks.filter(k => !k.edge);
  // a rack's first part names it (its group and pool); others in it are listed (shared), and a part from another pool is there by a pin
  const take = (k      , x      ) => { if (!k.segs.length) { k.group = x.group; k.fi = x.fi; k.pool = x.pool; } else { if (k.group !== x.group && !(k.shared || []).includes(x.group)) k.shared = [...(k.shared || []), x.group]; if ((k.pool ?? "") !== x.pool) k.mixed = true; } };
  const placeFrom = (x      , idx        ) => {
    let left = x.hosts, i = idx, first = 0, guard = 0;
    if (fits(x) < 1) { w.push({ lvl: "crit", t: `${x.c.name}: one host doesn't fit a rack at ${x.site.name || "the site"} (${x.site.rack.free}U for servers${x.site.rack.powerW ? `, ${x.site.rack.powerW / 1000} kW` : ""}).` }); return 0; }
    while (left > 0 && guard++ < 10000) {
      while (ordinary(x.site).length <= i) newRack(x.site, "", -1);
      const k = ordinary(x.site)[i], m = Math.min(left, room(k, x));
      if (m > 0) { put(k, x, m); left -= m; if (i === idx) first = m; }
      i++;
    }
    return first;
  };
  // fault-domain racks: each group (fleet and instance) gets sets of the site's fault-domain racks; a cluster's hosts split evenly over
  // them (one host per rack when it has fewer hosts than racks), each share into its fault domain's rack in the first set with room
  const fdSets = new Map                  ();
  let setNo = 0;
  // a cluster over a set of n fault-domain racks: its hosts split as evenly as they can (a host more in the columns with the most room
  // left; one host per rack, in the roomiest racks, when it has fewer hosts than racks), each column's share into that fault domain's
  // rack in the first set with room, a new set only when the ones open are full. Sets are kept per site, pool and size, so clusters with
  // as many fault domains (the site's, or their own) share them.
  const spreadPart = (x      ) => {
    const n = x.spread , key = `${x.site.id}|${x.pool}|${n}`, sets = fdSets.get(key) || []; fdSets.set(key, sets);
    const fdOn = x.c.vsan && n >= 3 && (x.ownFd || x.hosts >= n);   // vSAN fault domains only for vSAN clusters
    if (fits(x) < 1) { w.push({ lvl: "crit", t: `${x.c.name}: one host doesn't fit a rack at ${x.site.name || "the site"} (${x.site.rack.free}U for servers${x.site.rack.powerW ? `, ${x.site.rack.powerW / 1000} kW` : ""}).` }); return; }
    const colRoom = (i        ) => sets.reduce((a, set) => a + room(set[i], x), 0);
    const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => colRoom(b) - colRoom(a) || a - b);
    const cols = Math.min(n, x.hosts), base = Math.floor(x.hosts / cols), extra = x.hosts % cols;
    order.slice(0, cols).forEach((i, j) => {
      let left = base + (j < extra ? 1 : 0), si = 0;
      while (left > 0) {
        if (!sets[si]) { setNo++; sets[si] = Array.from({ length: n }, (_, k) => { const r = newRack(x.site, x.group, x.fi); r.fdSet = setNo; r.fd = k + 1; return r; }); }
        const k = sets[si][i], m = Math.min(left, room(k, x));
        if (m > 0) { put(k, x, m, { ...x.seg, ...(fdOn ? { fd: i + 1 } : {}) }); left -= m; }
        si++;
      }
    });
  };
  // 1. clusters given a rack number go there first
  for (const x of parts) if (typeof x.pin === "number") {
    const first = placeFrom(x, x.pin - 1);
    if (first < x.hosts) w.push({ lvl: "info", t: `${x.c.name}: ${x.hosts} hosts don't fit ${pre(x.site)}Rack ${x.pin} (room for ${first}); the rest go in the next rack${x.hosts - first > fits(x) ? "s" : ""}.` });
  }
  // 2. the rest: first those spread over fault-domain racks (the site's, or their own), in the design's order; then the others, each
  //    instance's management clusters first (at the top left of their racks), then the biggest first, so racks fill with fewer gaps:
  //    a rack of its own when chosen; else the first rack of its pool with room for it whole, else a new one; a cluster bigger than a
  //    rack fills whole racks of its own and its remainder goes in like a cluster of that size (the fewest racks it can span)
  const rest = parts.filter(x => typeof x.pin !== "number");
  for (const x of rest) if (x.spread && !x.ownFd) spreadPart(x);
  const fill = rest.filter(x => !x.spread).map((x, i) => ({ x, i })).sort((a, b) => (a.x.c.kind === "mgmt" ? 0 : 1) - (b.x.c.kind === "mgmt" ? 0 : 1) || (a.x.c.kind === "mgmt" ? a.i - b.i : b.x.hosts - a.x.hosts || a.i - b.i)).map(z => z.x);
  const into = (x      , hosts        ) => ordinary(x.site).find(r => !r.own && r.fdSet === undefined && (r.segs.length ? (r.pool ?? "") === x.pool && !r.mixed : true) && room(r, x) >= hosts);
  for (const x of fill) {
    const own = x.pin === "own" || x.fresh, cap = fits(x);
    if (own || cap < 1) { const n0 = ordinary(x.site).length; placeFrom(x, n0); if (own) ordinary(x.site).slice(n0).forEach(r => { r.own = true; }); continue; }
    const whole = Math.floor(x.hosts / cap), left = x.hosts - whole * cap;
    if (whole && !left) { placeFrom(x, ordinary(x.site).length); continue; }
    for (let j = 0; j < whole; j++) put(newRack(x.site, "", -1), x, cap);
    const k = into(x, left); if (k) put(k, x, left); else put(newRack(x.site, "", -1), x, left);
  }
  // clusters with fault domains of their own, after the others (management stays at the top left)
  for (const x of rest) if (x.ownFd) spreadPart(x);
  // 3. dedicated NSX Edge racks, after the others
  const edgeRack = (st      , g        , fi        ) => { const k = newRack(st, g, fi, true); k.name = `${pre(st)}Edge rack ${st.racks.filter(x => x.edge).length}`; return k; };
  for (const x of edges) {
    if (fits(x) < 1) continue;
    let left = x.hosts, k = edgeRack(x.site, x.group, x.fi);
    while (left > 0) { if (room(k, x) < 1) k = edgeRack(x.site, x.group, x.fi); const m = Math.min(left, room(k, x)); put(k, x, m); left -= m; }
  }
  // clusters with fault domains of their own (the note on traffic across racks still applies to them)
  const ownFdNames = new Set(parts.filter(x => x.ownFd).map(x => x.c.name));
  // fault-domain racks a set opened that nothing landed in: dropped, and the racks numbered again
  for (const S of sites) { const before = S.racks.length; S.racks = S.racks.filter(k => k.fdSet === undefined || k.segs.length);
    if (S.racks.length !== before) { let n = 0; for (const k of S.racks) if (!k.edge) k.name = `${pre(S)}Rack ${++n}`; } }
  // a cluster on Fibre Channel storage whose racks have no FC switches (the pair was declined): its hosts can't reach the storage
  for (const c of cs) { const cl = W.get(c.id) .cl; if (!usesFc(d, cl) || cl.fcSw !== false) continue;
    const bare = sites.flatMap(S => S.kitFc ? [] : S.racks.filter(k => !k.fc && k.segs.some(g => g.cluster === c.name)).map(k => k.name));
    if (bare.length) w.push({ lvl: "crit", t: `${c.name} uses Fibre Channel storage, but ${bare.join(", ")} ${bare.length > 1 ? "have" : "has"} no FC switches, so its hosts can't reach it. Tick "FC switches in its racks" for the cluster in Fleet design, or add FC switches to the site's rack kit.` }); }
  for (const S of sites) if (S.arrays.some(a => a.fc)) { S.san = S.san || { hosts: 0, storage: 0 }; S.san.storage = S.arrays.filter(a => a.fc).reduce((x, a) => x + Math.ceil(a.ports / 2), 0); }
  // the management domain's clusters at the top of every rack they're in
  for (const s of sites) for (const k of s.racks) k.segs.sort((a, b) => (a.kind === "mgmt" ? 0 : 1) - (b.kind === "mgmt" ? 0 : 1));
  if (noWatts) w.push({ lvl: "info", t: "A rack power budget is set, but some host types have no power figure (Hardware, Power per host): those hosts count only against the rack's units." });
  for (const s of sites) for (const k of s.racks) {
    if (!k.segs.length) w.push({ lvl: "info", t: `${k.name} is empty: a cluster was given a later rack number.` });
    if (k.mixed) w.push({ lvl: "info", t: `${k.name} holds ${[k.group, ...(k.shared || [])].map(g => g || "the design's one instance").join(" and ")}, as chosen in Fleet design.` });
  }
  const edgeOf = new Map(walk(d).map(x => [x.cl.id, !!x.cl.edge]));
  const racks = sites.reduce((a, s) => a + s.racks.length, 0);
  // each site's topology: its own pick, or Auto (one rack is just its ToR pair, more racks get leaf/spine with Layer 3 at the leaf)
  const TT = PHYS.topologies                                                                      ;
  for (const s of sites) { const S = d.sites.find(y => y.id === s.id); s.topology = (s.auto ? (s.racks.length <= 1 ? "single" : "l3") : S .topology)                    ; s.label = TT[s.topology].label; }
  const auto = sites.every(s => s.auto), kinds = [...new Set(sites.map(s => s.topology))];
  const topology = (kinds.length === 1 ? kinds[0] : kinds.includes("l3") ? "l3" : kinds[0] || "single")                         , T = TT[topology];   // no sites with hosts (a blank design): single
  const spans = cs.map(c => ({ cluster: c.name, racks: sites.flatMap(s => s.racks.filter(k => k.segs.some(g => g.cluster === c.name)).map(k => k.name)) }));
  // racks one cluster spans within a site (a stretched cluster's two sites are by design)
  // ToR ports: hosts in a rack × NICs per host ÷ two ToR switches (each host connects to both)
  const busiest = new Map                ();
  for (const s of sites) for (const k of s.racks) { const m = new Map                (); for (const g of k.segs) m.set(g.gbps, (m.get(g.gbps) || 0) + g.hosts * Math.ceil(g.nics / 2)); for (const [g, p] of m) busiest.set(g, Math.max(busiest.get(g) || 0, p)); }
  for (const s of sites) if (s.topology === "single" && s.racks.length > 1) w.push({ lvl: "crit", t: `Single rack${s.name ? ` at ${s.name}` : ""}: the hosts need ${s.racks.length} racks${s.fdRacks ? ` (${s.fdRacks} fault-domain racks)` : ""}. Pick a leaf/spine or three-tier topology for the site${s.fdRacks ? ", or turn racks as fault domains off" : ", or give racks more room"}.` });
  for (const s of sites) if (s.topology === "l3") for (const x of spans) { const n = s.racks.filter(k => k.segs.some(g => g.cluster === x.cluster)); if (n.length > 1 && (ownFdNames.has(x.cluster) || !n.some(k => k.fdSet !== undefined))) w.push({ lvl: "info", t: `${x.cluster} spans ${n.length} racks (${n.map(k => k.name).join(", ")}): with Layer 3 at the leaf, the spine links carry its vSAN and vMotion traffic (${src}).` }); }
  for (const s of sites) if ((s.topology === "l2" || s.topology === "threetier") && s.racks.length > 1) w.push({ lvl: "info", t: `${s.name ? s.name + ": " : ""}${s.label}: the same VLANs reach every rack, so each network's broadcast domain spans racks. Keep the uplinks sized for vSAN and vMotion between racks (${src}).` });
  for (const s of sites) if (s.fdRacks) w.push({ lvl: "info", t: `${s.name ? s.name + ": racks" : "Racks"} as vSAN fault domains: ${s.fdRacks} racks${FS.get(s.id)?.auto ? " (Auto: what its vSAN clusters need, with one fault domain to spare)" : ""}. Each cluster spreads its hosts over them; vSAN keeps one fault domain's capacity free to rebuild after losing a rack.` });
  if (N.edgeRacks && !edges.length) w.push({ lvl: "warn", t: "Dedicated NSX Edge racks are on, but no cluster runs NSX Edges. Tick \"Runs NSX Edges\" on the Edge cluster in VCF fleet design." });
  if (edges.length || cs.some(c => edgeOf.get(c.id))) w.push({ lvl: "info", t: `NSX Edge cluster hosts must be within ${PHYS.latencyMs.edgeCluster} ms of each other, and Edge TEP switch ports need an MTU of at least ${PHYS.mtu.hostTep} (${src}).` });
  if (two) w.push({ lvl: "info", t: `Two sites: hosts of one cluster within ${PHYS.latencyMs.cluster} ms round trip, the witness within ${PHYS.latencyMs.witness} ms (MTU ${PHYS.mtu.witness} is enough for witness traffic). Stretched VLANs need a highly available gateway (VRRP or similar) and the same MTU end to end (${src}).` });
  if (used.has("_2")) w.push({ lvl: "crit", t: "A stretched cluster needs a second site: add one in the Sites card." });
  // a workload domain (or a cluster) at another site than its instance's management domain: VCF 9.1 latency limits
  for (const f of d.fleets) f.instances.forEach((inst, ii) => {
    const m = siteAt(d, f, inst, inst.domains[0]);
    for (const dm of inst.domains) {
      const ss = new Set(dm.clusters.map(c => at.get(c.id) .s1));
      if (dm.kind === "wld" && [...ss].some(x => x !== m)) w.push({ lvl: "info", t: `${d.fleets.length > 1 || f.instances.length > 1 ? domLabel(d, f, ii, dm) : `${fleetName(f, d.fleets.indexOf(f))} · ${domName(f, ii, dm)}`} is at another site than its management domain: keep them within ${PHYS.latencyMs.workloadDomain} ms round trip (its vCenter and NSX Manager run in the management domain at ${sname(m)}) (${src}). If ${sname(m)} is down, its workloads keep running but can't be managed; where that matters, put a VCF instance at ${[...ss].filter(x => x !== m).map(sname).join(" and ")} or stretch the management cluster.` });
      else if (ss.size > 1) w.push({ lvl: "info", t: `${domLabel(d, f, ii, dm)} has clusters at more than one site: keep them within ${PHYS.latencyMs.workloadDomain} ms round trip (${src}).` });
    }
  });
  w.push({ lvl: "info", t: `Switch ports: each host connects to two top-of-rack switches at its NIC speed, with independent uplinks (no LACP by default). Host and Edge TEP ports need an MTU of at least ${PHYS.mtu.hostTep}; ${PHYS.mtu.recommended} is recommended (${src}).` });
  return { topology, auto, label: T.label, short: T.short, tradeoff: T.tradeoff, sites, witness: r.witnesses.map(x => x.cluster), spines: sites.filter(x => x.topology !== "single").length * 2, racks, edgeRacks: N.edgeRacks, spans, fleetNames: d.fleets.map((f, i) => fleetName(f, i)),
    torPorts: [...busiest].sort((a, b) => a[0] - b[0]).map(([gbps, ports]) => ({ gbps, ports })), warnings: w };
}

// ---------- drawing ----------
/** Colours: the page passes its CSS variables (light and dark follow the theme); downloads and the report pass fixed light colours. */
                                                                                                                                                                    
export const PRINT          = { ink: "#1a1a2e", muted: "#5b6472", line: "#c9d1db", panel: "#ffffff", bg: "#f4f7fa", mgmt: "#0073bb", wld: "#0f8b8d", edge: "#cc6a00", net: "#7c3aed", stor: "#8a6100" };
export const PAGE          = { ink: "var(--ink)", muted: "var(--muted)", line: "var(--line)", panel: "var(--panel)", bg: "var(--bg)", mgmt: "var(--accent)", wld: "var(--wld)", edge: "var(--seg-mg)", net: "var(--tier)", stor: "var(--stor)" };
const esc = (s         ) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] );
const MAXR = 24;   // racks drawn per site; the rest are summed in one tile

/** The drawing at a target width: racks wrap into rows (each row hangs off one uplink bus), sites stack, the fabric sits on top.
 *  The page draws it at the panel's width; the report and downloads at 1000. */
/** maxRacks: racks drawn per site before the rest fold into "+ N more racks" (the desktop app draws them all) */
export function svg(L           , C         , title = "Physical network", width = 1000, maxRacks = MAXR)         {
  const F = "IBM Plex Sans, Segoe UI, Arial, sans-serif";
  const t = (x        , y        , s        , o                                                                = {}) =>
    `<text x="${x}" y="${y}" font-family="${F}" font-size="${o.size || 11}"${o.w ? ` font-weight="${o.w}"` : ""} text-anchor="${o.anchor || "start"}" fill="${o.fill || C.ink}">${esc(s)}</text>`;
  const rect = (x        , y        , w        , h        , o                                                                                           = {}) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 6}" fill="${o.fill || C.panel}"${o.fo !== undefined ? ` fill-opacity="${o.fo}"` : ""} stroke="${o.stroke || C.line}" stroke-width="${o.sw || 1.2}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}/>`;
  const ln = (x1        , y1        , x2        , y2        , col = C.muted, dash = "", sw = 1.2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
  const kcol = (k      ) => k === "mgmt" ? C.mgmt : C.wld;
  const fleets = L.fleetNames.length > 1, fcol = (fi        ) => fi < 0 ? C.line : fleetColor(fi);
  const W = Math.max(420, width), PAD = 14, multi = L.sites.length > 1, RW = 150, GAP = 12, SEGH = 30;
  // multi-site: an inter-site line on the far left links each site's fabric to the data center network / WAN; each site is a box
  const ISX = PAD + 2, SX = multi ? PAD + 14 : PAD - 6, TRUNK = SX + 14, X0 = TRUNK + 16, RIGHT = W - PAD;
  const per = Math.max(1, Math.floor((RIGHT - (multi ? 8 : 0) - X0 + GAP) / (RW + GAP)));
  const cx = (X0 + RIGHT) / 2;
  const out           = [];
  let y = 34;
  const wanY = y + 13;
  out.push(rect(cx - 120, y, 240, 26, { fill: C.bg, rx: 13 }), t(cx, y + 17, multi ? "Data center network / WAN · inter-site links" : "Data center network / WAN", { anchor: "middle", fill: C.muted, size: 10.5 }));
  if (L.witness.length) out.push(rect(RIGHT - 132, y, 132, 26, { fill: C.bg, dash: "4 3" }), t(RIGHT - 66, y + 17, `Witness site (${L.witness.length})`, { anchor: "middle", size: 10, fill: C.muted }));
  if (multi) out.push(ln(ISX, wanY, cx - 120, wanY, C.net, "", 1.6));
  y += 26;
  const stubs           = [];
  for (const [si, S] of L.sites.entries()) {
    const racksAll = S.racks.length > maxRacks ? [...S.racks.slice(0, maxRacks - 1), { more: S.racks.slice(maxRacks - 1) }                    ] : S.racks                               ;
    const gOf = (k                         ) => "more" in k ? k.more[0].group : k.group;
    const fiOf = (k                         ) => "more" in k ? k.more[0].fi : k.fi;
    // rows: each fleet and instance's racks start a row of their own, under its name
    const rows                                                          = [];
    // a set of fault-domain racks starts a new row when it would otherwise break across two (and fits one row)
    const setLen = (k                         ) => "more" in k || k.fdSet === undefined || k.fd !== 1 ? 0 : S.racks.filter(x => x.fdSet === k.fdSet).length;
    for (const k of racksAll) { const g = gOf(k), last = rows[rows.length - 1], n = setLen(k);
      if (last && gOf(last.racks[0]) === g && last.racks.length < per && !(n && n <= per && last.racks.length + n > per)) last.racks.push(k); else rows.push({ racks: [k], label: !last || gOf(last.racks[0]) !== g ? g : "" }); }
    const segMax = (row                 ) => Math.max(1, ...row.map(k => "more" in k ? 2 : k.segs.length));
    const top0 = y + (multi ? 10 : 0);
    const fab = S.topology === "single" ? 0 : S.topology === "threetier" ? 96 : 48;
    // fault-domain racks: a set of the site's (fdSet) or one cluster's own fault-domain racks, boxed together with a label under them
    const fdKey = (k                         ) => "more" in k ? "" : k.fdSet !== undefined ? `s${k.fdSet}` : k.segs.length === 1 && k.segs[0].fd ? `c${k.segs[0].cluster}` : "";
    const rowFd = (row                 ) => row.some(k => fdKey(k) !== "");
    const bodyH = rows.reduce((a, row) => a + (row.label ? 18 : 0) + 18 + 76 + segMax(row.racks) * (SEGH + 6) + 14 + (rowFd(row.racks) ? 16 : 0), 0);
    // external storage under the racks: a Fibre Channel SAN pair first when a system needs one, then the systems
    const SW = 220, SH = 62, sItems                                = [...(S.arrays.some(a => a.fc) ? [{ san: true }         ] : []), ...S.arrays.filter(a => a.fc), ...S.arrays.filter(a => !a.fc)];
    const sPer = Math.max(1, Math.floor((RIGHT - (multi ? 8 : 0) - X0 + GAP) / (SW + GAP))), sRows                    = [];
    for (let i = 0; i < sItems.length; i += sPer) sRows.push(sItems.slice(i, i + sPer));
    const storH = sRows.length ? 18 + sRows.length * (SH + 30) : 0;
    const boxH = (multi ? 26 : 0) + fab + 22 + bodyH + storH;
    if (multi) out.push(rect(SX, top0 - 4, RIGHT - SX, boxH + 8, { fill: "none", dash: "5 4", rx: 10 }), t(SX + 10, top0 + 13, S.name, { w: 600, fill: C.ink }), t(RIGHT - 10, top0 + 13, S.label, { anchor: "end", size: 10, fill: C.muted }));
    y = top0 + (multi ? 26 : 0);
    // this site's fabric: spines, or core and aggregation; none for one rack (its ToR pair connects up directly)
    const fy0 = y; let top = y, lastXs = [cx];
    const tier = (label        , prev          ) => { y += 22; const xs = [cx - 85, cx + 85]; xs.forEach((x, i) => { out.push(rect(x - 64, y, 128, 26, { stroke: C.net }), t(x, y + 17, `${label} ${i + 1}`, { anchor: "middle", w: 600, fill: C.net, size: 10.5 })); for (const p of prev) out.push(ln(x, y, p, top, C.muted)); }); top = y + 26; y += 26; return xs; };
    if (S.topology !== "single") { lastXs = tier(S.topology === "threetier" ? "Core" : "Spine", multi ? [] : [cx]); if (S.topology === "threetier") lastXs = tier("Aggregation", lastXs); }
    const trunkTop = top;
    // several sites: a stub from the inter-site line to this site's fabric (or, for one rack, its trunk)
    if (multi) { const sy = S.topology === "single" ? fy0 + 12 : fy0 + 22 + 13; stubs.push(sy); out.push(ln(ISX, sy, S.topology === "single" ? TRUNK : cx - 149, sy, C.net, "", 1.6)); }
    y += 22;
    const busYs           = [];
    for (const { racks: row, label } of rows) {
      if (label) { const fc = fleets ? fcol(fiOf(row[0])) : ""; if (fc) out.push(rect(X0, y + 2, 4, 12, { fill: fc, stroke: fc, rx: 1 })); out.push(t(X0 + (fc ? 10 : 0), y + 12, label, { w: 600, size: 10.5, fill: C.muted })); y += 18; }
      const busY = y + 8; busYs.push(busY);
      const xs = row.map((_, i) => X0 + i * (RW + GAP));
      out.push(ln(TRUNK, busY, xs[xs.length - 1] + RW / 2, busY, C.net, "", 1.6));
      const ry = y + 18, h = 76 + segMax(row) * (SEGH + 6);
      // a dashed box around each run of fault-domain racks in this row, named for what's in it
      for (let i = 0; i < row.length;) {
        const key = fdKey(row[i]); let j = i; while (j + 1 < row.length && key && fdKey(row[j + 1]) === key) j++;
        if (key) {
          const rs = row.slice(i, j + 1)          , cls = [...new Set(rs.flatMap(k => k.segs.filter(g => g.fd).map(g => g.cluster)))], fds = rs.map(k => k.fd ?? k.segs[0]?.fd ?? 0).filter(Boolean);
          const lab = key.startsWith("c") ? `${cls[0]} · ${rs.length} fault domains` : `${fds.length > 1 ? `vSAN fault domains ${Math.min(...fds)}–${Math.max(...fds)}` : `vSAN fault domain ${fds[0]}`}${cls.length ? `: ${cls.join(", ")}` : ""}`;
          out.push(rect(xs[i] - 5, ry - 5, xs[j] - xs[i] + RW + 10, h + 26, { fill: "none", stroke: C.mgmt, dash: "5 3", rx: 8 }), t(xs[i] + 3, ry + h + 15, lab, { size: 9.5, w: 600, fill: C.mgmt }));
        }
        i = j + 1;
      }
      row.forEach((k, i) => {
        const x = xs[i];
        out.push(ln(x + RW / 2, busY, x + RW / 2, ry, C.net));
        if ("more" in k) {
          const hosts = k.more.reduce((a, q) => a + q.hosts, 0);
          out.push(rect(x, ry, RW, h, { fill: C.bg }), t(x + RW / 2, ry + 22, `+ ${k.more.length} more racks`, { anchor: "middle", w: 600 }), t(x + RW / 2, ry + 40, `${hosts} hosts`, { anchor: "middle", fill: C.muted }));
          return;
        }
        out.push(rect(x, ry, RW, h, { fill: C.bg, stroke: k.edge ? C.edge : C.line }), t(x + 8, ry + 16, k.name, { w: 600, fill: k.edge ? C.edge : C.ink, size: 10.5 }), t(x + RW - 8, ry + 16, `${k.hosts} host${k.hosts === 1 ? "" : "s"}`, { anchor: "end", fill: C.muted, size: 10 }));
        // rack units in use, and the rack's fault domain
        out.push(t(x + 8, ry + h - 7, `${k.u} of ${k.free}U${k.fd ? ` · FD ${k.fd}` : ""}`, { size: 9, fill: C.muted }));
        // the fleet's colour along the rack's top edge (two colours for a rack shared by choice)
        if (fleets && k.fi >= 0) out.push(`<rect x="${x + 1}" y="${ry + 1}" width="${RW - 2}" height="4" rx="2" fill="${fcol(k.fi)}"/>`);
        if (k.shared) out.push(t(x + RW - 8, ry + h - 6, "shared", { anchor: "end", size: 8.5, fill: C.muted }));
        const ty = ry + 24;
        out.push(rect(x + 8, ty, 62, 20, { stroke: C.net, rx: 4 }), t(x + 39, ty + 14, "ToR A", { anchor: "middle", size: 9.5, fill: C.net }), rect(x + RW - 70, ty, 62, 20, { stroke: C.net, rx: 4 }), t(x + RW - 39, ty + 14, "ToR B", { anchor: "middle", size: 9.5, fill: C.net }));
        if (!k.segs.length) out.push(t(x + RW / 2, ty + 46, "empty", { anchor: "middle", size: 10, fill: C.muted }));
        k.segs.forEach((g, j) => {
          const gy = ty + 32 + j * (SEGH + 6), c = kcol(g.kind);
          // two short lines from the ToR pair to the rack's first cluster; the clusters below are connected the same way, undrawn
          if (j === 0) out.push(ln(x + 39, ty + 20, x + 39, gy, C.net), ln(x + RW - 39, ty + 20, x + RW - 39, gy, C.net));
          // an Edge cluster keeps its domain's colour, with an Edge tag and outline
          out.push(rect(x + 8, gy, RW - 16, SEGH, { fill: c, fo: 0.12, stroke: g.edge ? C.edge : c, rx: 4, ...(g.edge ? { sw: 1.8 } : {}) }), t(x + 13, gy + 13, g.cluster + (g.fd && !k.fd ? ` · FD ${g.fd}` : ""), { size: 9.5, w: 600, fill: c }), t(x + 13, gy + 25, `${g.hosts} × ${g.nics} × ${g.gbps} GbE`, { size: 9, fill: C.muted }));
          if (g.edge) out.push(rect(x + RW - 46, gy + 4, 32, 14, { fill: C.edge, fo: 0.15, stroke: C.edge, rx: 3 }), t(x + RW - 30, gy + 14, "Edge", { size: 8.5, w: 600, fill: C.edge, anchor: "middle" }));
          if (g.stor) out.push(t(x + RW - 13, gy + 25, g.stor, { size: 8.5, w: 600, fill: C.stor, anchor: "end" }));
        });
      });
      y = ry + h + 14 + (rowFd(row) ? 16 : 0);
    }
    // storage: each system with its protocol, usable capacity and the clusters using it; Ethernet systems (NFS, iSCSI, NVMe/TCP) on
    // the site's fabric, Fibre Channel systems on a SAN pair (hosts' HBAs to both fabrics, not through the top-of-rack switches)
    if (sRows.length) {
      out.push(t(X0, y + 12, "External storage", { w: 600, size: 10.5, fill: C.muted })); y += 18;
      for (const row of sRows) {
        const busY = y + 8, by = y + 22, xs = row.map((_, i) => X0 + i * (SW + GAP)), ipXs = row.map((z, i) => "san" in z || z.fc ? -1 : xs[i]).filter(x => x >= 0);
        if (ipXs.length) { busYs.push(busY); out.push(ln(TRUNK, busY, ipXs[ipXs.length - 1] + SW / 2, busY, C.net, "", 1.6), ...ipXs.map(x => ln(x + SW / 2, busY, x + SW / 2, by, C.net))); }
        const fcIdx = row.map((z, i) => !("san" in z) && z.fc ? i : -1).filter(i => i >= 0), sanI = row.findIndex(z => "san" in z);
        if (fcIdx.length && sanI >= 0) out.push(ln(xs[sanI] + SW, by + SH / 2, xs[fcIdx[fcIdx.length - 1]], by + SH / 2, C.stor, "5 3", 1.6));
        row.forEach((z, i) => {
          const x = xs[i];
          if ("san" in z) { out.push(rect(x, by, SW, SH, { fill: C.bg, stroke: C.stor, dash: "5 3" }), t(x + SW / 2, by + 22, "FC SAN A · FC SAN B", { anchor: "middle", w: 600, fill: C.stor, size: 10.5 }), t(x + SW / 2, by + 38, "each host's HBAs to both fabrics", { anchor: "middle", fill: C.muted, size: 9.5 }), ...(S.san ? [t(x + SW / 2, by + 53, `${S.san.hosts + S.san.storage} ports per fabric (hosts ${S.san.hosts}, storage ${S.san.storage})`, { anchor: "middle", fill: C.muted, size: 9 })] : [])); return; }
          const who = z.users.filter(u => u.role === "principal").map(u => u.cluster), sup = z.users.filter(u => u.role === "datastore").map(u => u.cluster);
          const line = [who.length ? `principal: ${who.join(", ")}` : "", sup.length ? `external datastores: ${sup.join(", ")}` : ""].filter(Boolean).join(" · ");
          out.push(rect(x, by, SW, SH, { fill: C.stor, fo: 0.08, stroke: C.stor, sw: 1.6 }), t(x + 10, by + 16, z.name, { w: 600, fill: C.stor, size: 10.5 }), t(x + SW - 10, by + 16, z.short, { anchor: "end", w: 600, fill: C.stor, size: 10 }),
            t(x + 10, by + 33, `${z.protocol}${z.tib ? ` · ${z.tib.toLocaleString("en-US")} TiB usable` : ""}`, { size: 9.5, fill: C.muted }), t(x + 10, by + 50, line.length > 44 ? line.slice(0, 43) + "…" : line, { size: 9, fill: C.muted }));
        });
        y = by + SH + 8;
      }
    }
    // this site's trunk: from its fabric (or its top, for one rack) down the left to every row's bus
    out.push(ln(TRUNK, trunkTop + 12, TRUNK, Math.max(...busYs), C.net, "", 1.6));
    if (S.topology !== "single") out.push(ln(TRUNK, trunkTop + 12, Math.max(...lastXs), trunkTop + 12, C.net, "", 1.6), ...lastXs.map(x => ln(x, trunkTop, x, trunkTop + 12, C.net, "", 1.6)));
    else if (!multi) out.push(ln(TRUNK, trunkTop + 12, TRUNK, wanY, C.net, "", 1.6), ln(TRUNK, wanY, cx - 120, wanY, C.net, "", 1.6));
    y = top0 + boxH + (multi ? 16 : 0);
  }
  if (multi) out.push(ln(ISX, wanY, ISX, Math.max(...stubs), C.net, "", 1.6));
  // legend: roles, then each fleet's colour; the fabric's rule
  y += 6;
  const leg                              = [["Management domain", C.mgmt, false], ["Workload domain", C.wld, false], ["NSX Edge cluster", C.edge, false], ["Switches and uplinks", C.net, false], ...(L.sites.some(s => s.arrays.length) ? [["External storage", C.stor, false]                             ] : []),
    ...(fleets ? L.fleetNames.map((n, i) => [n, fleetColor(i), true]                             ) : [])];
  let lx = PAD; for (const [n, c, solid] of leg) { if (lx + 150 > W) { lx = PAD; y += 18; } out.push(solid ? `<rect x="${lx}" y="${y + 4}" width="12" height="4" rx="2" fill="${c}"/>` : rect(lx, y, 12, 12, { fill: c, fo: 0.25, stroke: c, rx: 2 }), t(lx + 18, y + 10, n, { size: 10, fill: C.muted })); lx += 150; }
  y += 30;
  const rules = [...new Set(L.sites.map(s => s.topology))].map(tp => tp === "l3" ? "Leaf/spine: Layer 3 at each rack's ToR pair, eBGP to the spine; VLANs and subnets unique per rack." : tp === "l2" ? "The same VLANs in every rack (Layer 2 to the spine, or a BGP-EVPN fabric)." : tp === "threetier" ? "Access switches per rack; VLANs reach every rack through aggregation; routing at aggregation or core." : "One rack: every host on the same pair of switches.");
  for (const rule of rules) { out.push(t(PAD, y, rule, { size: 10, fill: C.muted })); y += 14; }
  const H = y;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(`${title}: ${L.label}, ${L.racks} racks`)}" style="max-width:100%;height:auto;display:block"><rect width="${W}" height="${H}" fill="${C.panel}"/>${t(PAD, 22, title, { size: 14, w: 600 })}${t(W - PAD, 22, multi ? `${L.sites.length} sites` : L.label, { size: 11, fill: C.muted, anchor: "end" })}${out.join("")}</svg>`;
}
