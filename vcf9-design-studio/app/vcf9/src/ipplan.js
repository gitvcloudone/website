// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The IP, VLAN and DNS plan: every network the design needs, its subnet, VLAN and gateway, every address and DNS name, and BGP for
// each Edge cluster. Pure functions. What the user typed (plan.nets) and kept (plan.kept) stays; in "Plan it for me" mode the rest
// is carved from each site's block: each domain gets one aligned chunk of its site's block, its subnets inside, sized for twice today's
// addresses (VCF can't change an infrastructure subnet's mask later) and no smaller than a /29. VLAN IDs count up from the site's
// range in a fixed order per cluster. A skipped plan lists every row with blank values.
// Sources: engine/knowledge/ipplan.json (components with FQDNs and IPs, reserved ranges, sizing); VCF 9.1 stretched cluster model
// (ESX management, vMotion, vSAN and host TEP unique per site; VM management shared across sites).
import { IPPLAN, PROFILES } from "../../engine/src/knowledge.js";
                                                         
                                                                                          
import { walk, siteAt, site2At, domName, fleetName, instName, newPlan, storageOf } from "./design.js";
import { STORAGE_PROTOCOLS } from "../../engine/src/knowledge.js";
                                          
import { nsxDedicated } from "./engine.js";
                                              
import { parseCidr, ipNum, ipText, sizeOf, overlaps, cidrText, prefixFor } from "./ipv4.js";

                                                                                                                    
export const NET_LABEL                          = { vmmgmt: "VM management", esx: "ESX management", vmotion: "vMotion", vsan: "vSAN", tep: "Host TEP", ipstor: "IP storage",
  etep: "Edge TEP", up1: "Edge uplink 1 (ToR A)", up2: "Edge uplink 2 (ToR B)", witness: "Witness management" };
/** VLAN ID offsets within a cluster's block of ten */
const VOFF                          = { vmmgmt: 0, esx: 0, vmotion: 1, vsan: 2, tep: 3, ipstor: 4, etep: 5, up1: 6, up2: 7, witness: 0 };
/** addresses kept at the start of a subnet: .1 gateway (VRRP address), .2 and .3 the top-of-rack pair */
const RESERVED = 3;
/** NSX Edge nodes per Edge cluster (an active/standby or active/active pair) */
export const EDGE_NODES = 2;
/** short names for DNS, by component (IPPLAN.records keys, plus witness) */
export const NAME_DEFAULTS                         = { vcenter: "vcenter", nsxNode: "nsx", nsxVip: "nsxvip", sddc: "sddc", cloudProxy: "cproxy", ops: "ops", license: "lic",
  fleetSvc: "fleet", instSvc: "vcfsvc", runtime: "runtime", auto: "auto", autoRuntime: "autort", logs: "logs", edge: "edge", esx: "esx", witness: "witness" };

                          
                                                                                                                                           
                                                                                                                      
 
                                                                                      
                                                                                                                                                                    
                                                                                                                                                                           

                                                                                                               

/** A DNS label from the naming pattern: tokens filled in, the separator between adjacent tokens, lower case, DNS-safe. */
export function nameFrom(pattern        , sep        , vals                        )         {
  const parts = pattern.split(/(\{[a-z]+\})/).filter(x => x !== "");
  let out = "", lastTok = false, lastVal = "";
  for (const p of parts) {
    const m = /^\{([a-z]+)\}$/.exec(p);
    if (m) { const v = vals[m[1]] ?? ""; if (v && lastTok && lastVal && sep) out += sep; out += v; lastTok = true; if (v) lastVal = v; }
    else { out += p; lastTok = false; lastVal = ""; }
  }
  return out.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

export function plan(d        , r        , L           )          {
  const P = { ...newPlan(), ...d.plan }, skipped = P.skip, auto = !skipped && P.mode === "auto";
  const names = { ...NAME_DEFAULTS, ...P.names }, warnings            = [], missing           = [];
  const nets            = [], recs        = [];
  const siteById = new Map(d.sites.map(s => [s.id, s]));
  const sName = (id        ) => siteById.get(id)?.name || "Second site (not defined)";
  const code = (id        ) => siteById.get(id)?.code || "";
  const rOf = new Map(r.clusters.map(c => [c.id, c]));
  const l3 = L.topology === "l3";
  const growth = IPPLAN.growth, minP = IPPLAN.minPrefix;
  const sizeP = (need        ) => Math.min(minP, prefixFor(Math.ceil(need * growth) + RESERVED + 2));
  const add = (n                                                                                             ) =>
    nets.push({ ...n, prefix: n.prefix ?? sizeP(n.need), siteName: sName(n.site), cidr: "", vlan: null, gw: "", src: "" });
  // the racks each cluster's hosts are in, by site (from the network layout), for Layer 3 per-rack networks
  const racksOf = (clName        , siteId        ) => {
    const S = L.sites.find(s => s.id === siteId); if (!S) return []                                     ;
    return S.racks.filter(k => k.segs.some(g => g.cluster === clName)).map(k => ({ rack: k.name, hosts: k.segs.filter(g => g.cluster === clName).reduce((a, g) => a + g.hosts, 0) }));
  };
  const profOf = (f        , fi        , inst           ) => {
    const fp = (r.fleets[fi]?.profile || "HA Small").replace(/^Auto \((.*)\)$/, "$1");
    return PROFILES[inst.profile || ""] ? inst.profile  : PROFILES[fp] ? fp : "HA Small";
  };
  let witnessCount = 0;
  d.fleets.forEach((f, fi) => f.instances.forEach((inst, ii) => {
    const mg = inst.domains[0], mgCl = mg.clusters[0], mgSite = siteAt(d, f, inst, mg, mgCl), prof = PROFILES[profOf(f, fi, inst)], ha = prof.ha ? 1 : 0;
    const envOf = (dm         ) => dm.env || "", vmKey = `${inst.id}:vmmgmt`;
    const tag = `${d.fleets.length > 1 ? fleetName(f, fi) + " · " : ""}${f.instances.length > 1 ? instName(inst, ii) + " · " : ""}`;
    // appliances: the VCF 9.1 FQDN and IP list (first instance: the fleet's components too)
    const rec = (comp        , label        , n        , ips        , fq        , dm          = mg) => { for (let i = 0; i < n; i++) recs.push({ comp, label, ips, fqdn: fq, net: vmKey, env: envOf(dm), loc: code(mgSite) }); };
    const when = (w         ) => !w || (w === "automation" ? f.automation : w === "logs" ? f.logs : false);
    let vmIps = 0;
    for (const rule of IPPLAN.records) {
      if (!when(rule.when)) continue;
      const ips = rule.ips[ha], fq = rule.fqdn[ha];
      switch (rule.per) {
        case "domain": for (const dm of inst.domains) { rec(rule.key, `vCenter for ${domName(f, ii, dm)}`, 1, ips, fq, dm); vmIps += ips; } break;
        case "nsx": for (const dm of inst.domains) if (dm.kind === "mgmt" || nsxDedicated(inst, dm)) { rec(rule.key, `NSX Manager VIP for ${domName(f, ii, dm)}`, 1, ips, fq, dm); vmIps += ips; } break;
        case "nsxNode": for (const dm of inst.domains) if (dm.kind === "mgmt" || nsxDedicated(inst, dm)) { const k = dm.kind === "mgmt" ? prof.nsx[0] : 3; rec(rule.key, `NSX Manager node for ${domName(f, ii, dm)}`, k, ips, fq, dm); vmIps += ips * k; } break;
        case "instance": rec(rule.key, rule.label, 1, ips, fq); vmIps += ips; break;
        case "fleet": if (ii === 0) { rec(rule.key, rule.label, 1, ips, fq); vmIps += ips; } break;
        default: break;   // edges, hosts and VCF Operations for Networks are handled below (or not designed yet)
      }
    }
    // Edge nodes' management addresses are on the VM management network
    const edgeCls = inst.domains.flatMap(dm => dm.clusters.filter(c => c.edge).map(c => ({ c, dm })));
    for (const { dm } of edgeCls) { rec("edge", "NSX Edge node (management)", EDGE_NODES, 1, 1, dm); vmIps += EDGE_NODES; }
    add({ key: vmKey, kind: "vmmgmt", name: NET_LABEL.vmmgmt, scope: `${tag}${domName(f, ii, mg)}`, site: mgSite, rack: "", stretched: !!mgCl?.stretched, chunk: `${mg.id}@${mgSite}`, need: vmIps });
    // each cluster's host networks: one set per site (a stretched cluster's are unique per site), per rack with Layer 3 at the leaf
    inst.domains.forEach(dm => dm.clusters.forEach((cl, ci) => {
      const o = rOf.get(cl.id); if (!o) return;
      const s1 = siteAt(d, f, inst, dm, cl), sites = o.stretched ? [s1, site2At(d, s1, cl) || "_2"] : [s1];
      const pr = storageOf(d, cl), arr = d.arrays.find(a => a.id === pr), suppArr = cl.supp ? d.arrays.find(a => a.id === cl.supp .array) : undefined;
      const ipStor = (arr && STORAGE_PROTOCOLS[arr.protocol].ip) || (suppArr && STORAGE_PROTOCOLS[suppArr.protocol].ip);
      sites.forEach((sid, si) => {
        const hostsHere = o.stretched ? (si === 0 ? Math.ceil(o.hosts / 2) : Math.floor(o.hosts / 2)) : o.hosts;
        const parts = l3 ? racksOf(o.name, sid) : [{ rack: "", hosts: hostsHere }];
        for (const part of (parts.length ? parts : [{ rack: "", hosts: hostsHere }])) {
          const base = { scope: `${tag}${domName(f, ii, dm)} · ${o.name}`, site: sid, rack: part.rack, stretched: false, chunk: `${dm.id}@${sid}` }, rk = part.rack ? `:${part.rack}` : "";
          const n = part.hosts;
          add({ ...base, key: `${cl.id}:esx:${sid}${rk}`, kind: "esx", name: NET_LABEL.esx, need: n });
          add({ ...base, key: `${cl.id}:vmotion:${sid}${rk}`, kind: "vmotion", name: NET_LABEL.vmotion, need: n });
          if (o.vsan) add({ ...base, key: `${cl.id}:vsan:${sid}${rk}`, kind: "vsan", name: NET_LABEL.vsan, need: n });
          add({ ...base, key: `${cl.id}:tep:${sid}${rk}`, kind: "tep", name: NET_LABEL.tep, need: n * 2 });
          if (ipStor) add({ ...base, key: `${cl.id}:ipstor:${sid}${rk}`, kind: "ipstor", name: NET_LABEL.ipstor, need: n });
        }
      });
      // an Edge cluster's Edge TEP and two uplinks, shared across sites when the cluster is stretched (so Edges can run in either)
      if (cl.edge) {
        const base = { scope: `${tag}${domName(f, ii, dm)} · ${o.name}`, site: s1, rack: "", stretched: o.stretched, chunk: `${dm.id}@${s1}` };
        add({ ...base, key: `${cl.id}:etep`, kind: "etep", name: NET_LABEL.etep, need: EDGE_NODES * 2 });
        add({ ...base, key: `${cl.id}:up1`, kind: "up1", name: NET_LABEL.up1, need: EDGE_NODES + 1, prefix: 28 });
        add({ ...base, key: `${cl.id}:up2`, kind: "up2", name: NET_LABEL.up2, need: EDGE_NODES + 1, prefix: 28 });
      }
      if (o.stretched) witnessCount++;
      void ci;
    }));
  }));
  // vSAN witness appliances at a witness site (both sites' management networks route to it)
  const ws = d.sites.find(s => s.witness);
  if (witnessCount) {
    add({ key: "witness", kind: "witness", name: NET_LABEL.witness, scope: "vSAN witness appliances", site: ws ? ws.id : "_w", rack: "", stretched: false, chunk: "witness", need: witnessCount });
    for (const w of r.witnesses) recs.push({ comp: "witness", label: `vSAN witness for ${w.cluster}`, ips: 1, fqdn: 1, net: "witness", env: "", loc: ws ? ws.code : "" });
    if (!ws) missing.push("a witness site (add one in the Network card) for the vSAN witness appliances");
  }

  // ---------- subnets, VLANs, gateways ----------
  const planned                           = {};
  const taken = [...IPPLAN.reserved.map(x => parseCidr(x.cidr) )];
  for (const n of nets) { const e = P.nets[n.key] || P.kept[n.key]; if (e?.cidr) { const c = parseCidr(e.cidr); if (c) taken.push(c); } }
  if (!skipped) {
    // prerequisites
    if (!P.dns) missing.push("DNS servers"); if (!P.ntp) missing.push("NTP servers"); if (!P.domain) missing.push("the DNS domain");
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
        let at = -1;
        for (let a = block.net; a + sizeOf(cp) <= block.net + sizeOf(block.prefix); a += sizeOf(cp)) if (!taken.some(t => overlaps(t, { net: a, prefix: cp }))) { at = a; break; }
        if (at < 0) { warnings.push({ lvl: "crit", t: `${S .name}: ${S .block} has no room left for ${list[0].scope.split(" · ").slice(0, -1).join(" · ") || list[0].scope} (a /${cp} is needed). Use a larger block, or enter those subnets yourself.` }); continue; }
        taken.push({ net: at, prefix: cp, hostBits: false });
        let cur = at;
        for (const n of list) { planned[n.key] = { cidr: cidrText({ net: cur, prefix: n.prefix }), gw: ipText(cur + 1) }; cur += sizeOf(n.prefix); }
      }
    }
    // VLAN IDs: per site, counting up from its range: one for each instance's VM management, then a block of ten per cluster (per rack
    // too when racks get their own IDs); the order inside a block is fixed (ESX management, vMotion, vSAN, host TEP, IP storage, Edge)
    for (const S of d.sites) {
      const here = nets.filter(n => n.site === S.id); if (!here.length || !auto) continue;
      const used = new Set(here.map(n => P.nets[n.key]?.vlan ?? P.kept[n.key]?.vlan).filter((x)              => !!x));
      let next = S.vlanStart, out = false;
      const take = (want        ) => { let v = want; while (used.has(v)) v++; if (v > S.vlanEnd) { out = true; return null; } used.add(v); return v; };
      const blockOf = new Map                ();
      const bkOf = (n         ) => { const cl = n.key.split(":")[0]; return P.vlanPerRack === "unique" ? `${cl}:${n.site}:${n.rack}` : `${cl}:${n.site}`; };
      // VLANs already fixed (typed or kept) anchor their cluster's block, so a network planned later lands in the same block
      for (const n of here) { const v = P.nets[n.key]?.vlan ?? P.kept[n.key]?.vlan; if (!v) continue;
        if (n.kind === "vmmgmt" || n.kind === "witness") { next = Math.max(next, v + 1); continue; }
        const bk = bkOf(n); if (!blockOf.has(bk)) blockOf.set(bk, v - VOFF[n.kind]); next = Math.max(next, blockOf.get(bk)  + 10); }
      for (const n of here) {
        if (P.nets[n.key]?.vlan || P.kept[n.key]?.vlan) continue;
        if (n.kind === "vmmgmt" || n.kind === "witness") { const v = take(next); if (v) { (planned[n.key] = planned[n.key] || {}).vlan = v; next = v + 1; } continue; }
        const cl = n.key.split(":")[0], bk = bkOf(n);
        if (!blockOf.has(bk)) { const b = Math.ceil(next / 10) * 10; blockOf.set(bk, b); next = b + 10; }
        const want = blockOf.get(bk)  + VOFF[n.kind];
        if (P.vlanPerRack === "same" && n.rack && [...here].some(m => m !== n && m.key.split(":")[0] === cl && m.kind === n.kind && m.site === n.site && planned[m.key]?.vlan === want)) { (planned[n.key] = planned[n.key] || {}).vlan = want; continue; }
        const v = take(want); if (v) (planned[n.key] = planned[n.key] || {}).vlan = v;
      }
      if (out) warnings.push({ lvl: "warn", t: `${S.name}: the VLAN range ${S.vlanStart} to ${S.vlanEnd} ran out; some networks have no VLAN. Widen the range.` });
    }
    for (const n of nets) {
      const t = P.nets[n.key] || {}, k = P.kept[n.key] || {}, p = planned[n.key] || {};
      n.cidr = t.cidr || k.cidr || p.cidr || ""; n.vlan = t.vlan ?? k.vlan ?? p.vlan ?? null; n.gw = t.gw || k.gw || p.gw || (n.cidr && auto ? ipText(parseCidr(n.cidr) .net + 1) : "");
      n.src = t.cidr || t.vlan || t.gw ? "typed" : k.cidr ? "kept" : p.cidr || p.vlan ? "planned" : "";
    }
  }

  // ---------- addresses and names ----------
  const addrs             = [], netByKey = new Map(nets.map(n => [n.key, n]));
  const counters = new Map                ();
  const nameOf = (comp        , env        , loc        ) => {
    const ck = `${comp}|${env}|${loc}`, n = (counters.get(ck) || 0) + 1; counters.set(ck, n);
    const label = nameFrom(P.pattern, P.sep, { customer: P.customer, env, component: names[comp] || comp, location: loc, n: String(n).padStart(P.digits, "0") });
    return { label, fqdn: P.domain ? `${label}.${P.domain}` : label };
  };
  const nextIp = new Map                ();
  const ipFrom = (key        , first = RESERVED + 1) => {
    const n = netByKey.get(key); if (skipped || !n || !n.cidr) return "";
    const c = parseCidr(n.cidr) , i = nextIp.get(key) ?? first; nextIp.set(key, i + 1);
    return i < sizeOf(c.prefix) - 1 ? ipText(c.net + i) : "";
  };
  for (const x of recs) {
    for (let i = 0; i < Math.max(x.fqdn, x.ips); i++) {
      const nm = i < x.fqdn ? nameOf(x.comp, x.env, x.loc) : { fqdn: "", label: "" };
      addrs.push({ net: x.net, component: x.label, fqdn: skipped ? "" : nm.fqdn, ip: i < x.ips ? ipFrom(x.net) : x.ips === 0 ? "VCF services runtime" : "" });
    }
  }
  // ESX hosts: a name and a management address each, on their cluster's (site's, rack's) ESX management network
  d.fleets.forEach((f, fi) => f.instances.forEach((inst, ii) => inst.domains.forEach(dm => dm.clusters.forEach(cl => {
    const o = rOf.get(cl.id); if (!o) return;
    for (const n of nets.filter(z => z.kind === "esx" && z.key.startsWith(`${cl.id}:`))) {
      const hosts = n.rack ? (racksOf(o.name, n.site).find(z => z.rack === n.rack)?.hosts || 0) : o.stretched ? (n.site === siteAt(d, f, inst, dm, cl) ? Math.ceil(o.hosts / 2) : Math.floor(o.hosts / 2)) : o.hosts;
      for (let h = 0; h < hosts; h++) { const nm = nameOf("esx", dm.env || "", code(n.site)); addrs.push({ net: n.key, component: `ESX host (${o.name})`, fqdn: skipped ? "" : nm.fqdn, ip: ipFrom(n.key) }); }
    }
    void fi; void ii;
  }))));
  // address pools VCF fills itself: vMotion, vSAN, host and Edge TEPs, IP storage
  for (const n of nets.filter(z => ["vmotion", "vsan", "tep", "ipstor", "etep"].includes(z.kind))) {
    const c = n.cidr ? parseCidr(n.cidr) : null, first = c ? c.net + RESERVED + 1 : 0;
    addrs.push({ net: n.key, component: `${n.name} pool (${n.scope})`, fqdn: "", ip: c && !skipped ? `${ipText(first)} to ${ipText(Math.min(first + n.need - 1, c.net + sizeOf(c.prefix) - 2))}` : "" });
  }
  // BGP for each Edge cluster: its Tier-0, an ASN for NSX and one for the top-of-rack pair (per rack with Layer 3 at the leaf)
  const bgp           = [];
  const rackNo = new Map(L.sites.flatMap(s => s.racks).map((k, i) => [k.name, i]));
  let ei = 0;
  for (const w of walk(d)) if (w.cl.edge) {
    const o = rOf.get(w.cl.id); if (!o) continue;
    const u1 = netByKey.get(`${w.cl.id}:up1`), u2 = netByKey.get(`${w.cl.id}:up2`), c1 = u1?.cidr ? parseCidr(u1.cidr) : null, c2 = u2?.cidr ? parseCidr(u2.cidr) : null;
    const rk = L.sites.flatMap(s => s.racks).find(k => k.segs.some(g => g.cluster === o.name)), ov = P.bgp[w.cl.id] || {};
    const edges           = []; for (let i = 0; i < EDGE_NODES; i++) edges.push(c1 && c2 && !skipped ? `${ipText(c1.net + 2 + i)}, ${ipText(c2.net + 2 + i)}` : "");
    bgp.push({ cluster: o.name, clusterId: w.cl.id, t0: `t0-${o.name}`, asn: ov.asn ?? P.asn.nsx + ei, peerAsn: ov.peerAsn ?? (P.asn.perRack && l3 && rk ? P.asn.tor + (rackNo.get(rk.name) || 0) : P.asn.tor),
      torA: c1 && !skipped ? ipText(c1.net + 1) : "", torB: c2 && !skipped ? ipText(c2.net + 1) : "", edges, vlans: [u1?.vlan, u2?.vlan].filter(Boolean).join(", ") });
    ei++;
  }

  // ---------- checks ----------
  if (!skipped) {
    const label = (n         ) => `${n.name} (${n.scope}${n.rack ? `, ${n.rack}` : ""}${n.site !== nets[0]?.site || d.sites.length > 1 ? `, ${n.siteName}` : ""})`;
    const ok = nets.filter(n => n.cidr).map(n => ({ n, s: parseCidr(n.cidr)  }));
    for (const { n, s } of ok) {
      const usable = sizeOf(s.prefix) - 2 - RESERVED;
      if (usable < n.need) warnings.push({ lvl: "crit", t: `${label(n)}: ${n.cidr} is too small: ${n.need} addresses needed, ${Math.max(0, usable)} usable after the gateway and the switch pair.` });
      else if (n.src === "typed" && usable < n.need * growth) warnings.push({ lvl: "warn", t: `${label(n)}: ${n.cidr} has little room to grow (${n.need} of ${usable}). VCF can't change an infrastructure subnet's mask later.` });
      const g = n.gw ? ipNum(n.gw) : null;
      if (n.gw && (g === null || g <= s.net || g >= s.net + sizeOf(s.prefix) - 1)) warnings.push({ lvl: "crit", t: `${label(n)}: gateway ${n.gw} isn't a usable address in ${n.cidr}.` });
      for (const res of IPPLAN.reserved) if (overlaps(s, parseCidr(res.cidr) )) warnings.push({ lvl: "crit", t: `${label(n)}: ${n.cidr} overlaps ${res.cidr}, reserved for ${res.use}.` });
    }
    for (let i = 0; i < ok.length; i++) for (let j = i + 1; j < ok.length; j++) if (overlaps(ok[i].s, ok[j].s))
      warnings.push({ lvl: "crit", t: `${ok[i].n.cidr} (${label(ok[i].n)}) overlaps ${ok[j].n.cidr} (${label(ok[j].n)}).` });
    // one subnet per VLAN at a site (the same ID in every rack is fine with Layer 3 at the leaf: each rack's VLANs are its own)
    for (const S of d.sites) {
      const by = new Map                   ();
      for (const n of nets) if (n.site === S.id && n.vlan) by.set(n.vlan, [...(by.get(n.vlan) || []), n]);
      for (const [v, xs] of by) { const racks = new Set(xs.map(x => x.rack)); if (xs.length > 1 && !(l3 && racks.size === xs.length && new Set(xs.map(x => x.kind)).size === 1)) warnings.push({ lvl: "crit", t: `${S.name}: VLAN ${v} is used by ${xs.map(label).join(" and ")}.` }); }
    }
    // names: unique, DNS-safe lengths, no .local (VCF's containerized services don't support it)
    const seen = new Map                ();
    for (const a of addrs) if (a.fqdn) seen.set(a.fqdn, (seen.get(a.fqdn) || 0) + 1);
    const dup = [...seen].filter(([, k]) => k > 1).map(([n]) => n);
    if (dup.length) warnings.push({ lvl: "crit", t: `Duplicate DNS names: ${dup.slice(0, 5).join(", ")}${dup.length > 5 ? ` and ${dup.length - 5} more` : ""}. Add {n} or {env} to the naming pattern.` });
    const long = addrs.find(a => a.fqdn && (a.fqdn.split(".")[0].length > 63 || a.fqdn.length > 253));
    if (long) warnings.push({ lvl: "crit", t: `${long.fqdn}: a DNS label can be 63 characters at most (253 for the whole name). Shorten the naming pattern.` });
    if (/\.local$/.test(P.domain)) warnings.push({ lvl: "crit", t: `${P.domain}: VCF's containerized services don't support .local domains.` });
    if (missing.length) warnings.push({ lvl: "warn", t: `Before deployment, add ${missing.join(", ")}.` });
    const keys = new Set(nets.map(n => n.key)), stale = [...Object.keys(P.kept), ...Object.keys(P.nets)].filter(k => !keys.has(k));
    if (stale.length) warnings.push({ lvl: "warn", t: `${stale.length} kept values no longer match a network: the design's racks, sites or clusters changed. Check the new networks and keep the values again.` });
  }
  // what "Keep these values" fixes: every network's values as they stand (typed fields stay typed and win over kept ones)
  return { skipped, nets, addrs, bgp, warnings, missing, planned: Object.fromEntries(nets.filter(n => n.cidr || n.vlan).map(n => [n.key, { ...(n.cidr ? { cidr: n.cidr } : {}), ...(n.vlan ? { vlan: n.vlan } : {}), ...(n.gw ? { gw: n.gw } : {}) }])) };
}
