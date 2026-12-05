// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// VCF Design Studio engine: a design in, what it holds out. Pure functions, no DOM.
// Design from hardware: every cluster's host count is set, so the engine works out the management load each cluster carries (VCF fleet
// sizing models, vCenter and NSX per workload domain), what's left after HA, memory and vSAN policy, how many average VMs fit and what
// limits them, licensing, and every check. The VCF math is the tested engine in engine/src (cluster.ts, fleet.ts), unchanged.
import { DEFAULTS, VCENTER, PROFILES, VSAN_POL as POL, STORAGE_PROTOCOLS } from "../../engine/src/knowledge.js";
import designer from "../../engine/knowledge/designer.json" with { type: "json" };
import { size, groupDemand, zeroLoad, addLoad } from "../../engine/src/fleet.js";
import { sizeCluster, isVsan, maxFor } from "../../engine/src/cluster.js";
/** hosts RAID-6 4+2 needs (vSAN ESA) */
export const POLICY_MIN_R6 = POL.esa.r6[2];
                                                                                                                                         
                                                                                   
import { POLICY_DEFAULTS, MEMTIER, instDomName, VSAN_NET, fleetName, instName, domName, clName, hostTypeOf, diskless, storageOf, arrayName, find, siteAt, arraySite, extOf, extArrays, effectiveTiB as effectiveOf } from "./design.js";
const nf1 = (x        ) => (Math.round(x * 10) / 10).toLocaleString("en-US");
import { osaCapacity } from "../../engine/src/cluster.js";
import { identityChecks } from "./identity.js";
import { edgeOf, nsxChecks, nsxMgrOf } from "./nsx.js";
import { fdOf, fdSites } from "./racks.js";
import { witnessPlaces } from "./witness.js";
import { pnrPlan, scopeOf, whereName, METHODS, STANDBY } from "./dr.js";
import { gmPlan, federationChecks } from "./federation.js";
import { hcxPlan, hcxChecks } from "./hcx.js";
import { drOf, siteAt as siteOfCl } from "./design.js";
import { PNR } from "../../engine/src/knowledge.js";

const FD = designer.tables.faultDomains.data;

                                                                                                
/** The policy a cluster sizes with: its own, its domain's, its fleet's, else the global one. */
export function policyAt(d        , f        , dom         , cl                 )           {
  if (cl && cl.policy) return { pol: cl.policy, from: "cluster" };
  if (dom.policy) return { pol: dom.policy, from: "domain" };
  if (f.policy) return { pol: f.policy, from: "fleet" };
  return { pol: d.policy, from: "global" };
}
const vals = (p              ) => ({ ...POLICY_DEFAULTS, ...p.values })                                   ;
const n = (v         , dflt        ) => { const x = Number(v); return isFinite(x) ? x : dflt; };

/** The engine's settings for a policy: CPU and memory values; utilisation folds into the ratios, hyper-threading and headroom into uplift. */
export function settingsFor(d        , f        , p              , profile        )           {
  const v = vals(p), cpuU = Math.max(1, n(v.cpuUtil, 100)) / 100, memU = Math.max(1, n(v.memUtil, 100)) / 100;
  return {
    ...DEFAULTS, version: "9.1", profile, automation: f.automation, logs: f.logs,
    cpuRatio: Math.max(0.1, n(v.cpuRatio, 4)) / cpuU, ramRatio: Math.max(1, n(v.ramRatio, 1)) / memU,
    uplift: ((1 + n(v.htWeight, 0) / 100) * (1 - n(v.cpuHeadroom, 0) / 100) - 1) * 100,
    memReserve: n(v.memReserve, 8), memFill: n(v.memFill, 90), vmOverhead: n(v.vmOverhead, 3), growth: n(v.growth, 0),
    mgmtRatio: d.mgmtRatio, storageBasis: "used",
  };
}
const PROT                         = { auto: "auto", raid1: "r1", raid5: "r5", raid6: "r6" };

/** The fleet sizing model Auto picks (Broadcom VCF 9.1 fleet sizing models): by the hosts and VMs the fleet manages. */
export const autoProfile = (hosts        , vms        ) => hosts <= 100 && vms <= 1000 ? "HA Small" : hosts <= 128 && vms <= 4000 ? "HA Medium" : "HA Large";
/** vCenter size for a domain: the smallest that holds its hosts and VMs */
export const vcSizeFor = (hosts        , vms        ) => Object.entries(VCENTER).find(([, v]) => hosts <= v[3] && vms <= v[4])?.[0] || "xlarge";

                             
                                                                                                                              
                                                                                                                                   
                                                                                               
                                                                              
                                                           
                                                               
                                         
                                                                                                     
                                                                                                                                      
                                                                                          
                                                                                                                                                                                                
                                                                                                                                      
                                                                                                                                   
                                                                                                                             
                                                                                                  
 
                         
                                              
                                                                                                                                              
                                                                                                                                         
                                                                                 
                                                                   
                  
                                                                                                    
                                                                                                                                 
                                                                               
                                                                                                                                                                                                                                   
                                                                                                                                  
                                                                             
                                                                                                                                                     
                         
            
 
/** Disaster recovery, worked out (dr.ts and below): each protection with the VMs it covers (room: what its clusters hold) and its
 *  sites; each recovery cluster with the VMs landing on it (warm: to run now; pilot: replicas only), the hosts it needs to run the warm
 *  ones (need) and all of them (needAll), and the TiB of replicas on its storage system when it isn't vSAN; each vCenter's Protection
 *  and Recovery servers; each site's role. */
                        
                                                                                                                                                                                                                   
                                                                                                                                                                                        
                                                                                                                                                        
                                                                    
 

/** A domain's name with its instance's when the fleet has several, unless the domain's name already starts with it
 *  ("Instance 2 management", not "Instance 2 · Instance 2 management") */
export function instDom(f        , ii        , dom         ) { return instDomName(f, ii, dom); }
const BIG = 1e7;
/** The largest whole number of VMs (each `one`) that fits with the fixed load in exactly T hosts; Infinity when `one` asks nothing. */
// fit is a pure function of its inputs and the slowest step of sizing (a search over VM counts); a change usually leaves most clusters'
// inputs as they were, so answers are remembered across changes (cleared when it gets large)
const fitMemo = new Map                ();
function fit(c              , fixed      , one      , s          , mg             , T        ) {
  const key = JSON.stringify([c, fixed, one, s, mg, T]), hit = fitMemo.get(key); if (hit !== undefined) return hit;
  const v = fitOf(c, fixed, one, s, mg, T); if (fitMemo.size > 4000) fitMemo.clear(); fitMemo.set(key, v); return v;
}
function fitOf(c              , fixed      , one      , s          , mg             , T        ) {
  const need = (x        ) => sizeCluster({ ...c, fixedHosts: 0 }, addLoad(addLoad(zeroLoad(), fixed), one, x), s, mg).need;
  if (need(0) > T) return 0;
  if (!(one.wvcpu || one.wram || one.coresFixed || one.ramFixed || (isVsan(c) && one.stor))) return Infinity;
  let hi = 1; while (need(hi) <= T && hi < BIG) hi *= 2;
  if (hi >= BIG) return Infinity;
  let lo = 0; while (hi - lo > 1) { const m = Math.floor((lo + hi) / 2); if (need(m) <= T) lo = m; else hi = m; }
  return lo;
}

const ARCH = { esa: "vSAN ESA", osa: "vSAN OSA" }                          ;
function storLabel(d        , c         ) {
  if (isVsan(c)) return `${ARCH[c.storage]}${c.topo === "stretched" ? ", stretched" : c.fd ? `, ${c.fd} fault domains` : ""}`;
  const a = d.arrays.find(x => x.id === c.array);
  return a ? `${arrayName(a)} (${STORAGE_PROTOCOLS[a.protocol].label})` : "External storage (none chosen)";
}
/** Principal storage checks for one cluster: drives for vSAN, a storage system for hosts without drives, how VCF builds non-greenfield
 *  protocols (KB 416270), fault domains (vSAN fault domain guidance). */
function storageChecks(d        , c              , nm        , T        , cl          , w           ) {
  const hw = c.hw;
  if (isVsan(c)) {
    if (diskless(hw)) w.push({ lvl: "crit", t: `${nm}: ${ARCH[c.storage]} needs local drives, and host type ${hw.name} has none. Pick external storage for this cluster or another host type.` });
    else if (c.storage === "osa" && osaCapacity(hw.nvme) < 1) w.push({ lvl: "crit", t: `${nm}: vSAN OSA needs at least 2 drives per host (a cache and a capacity device); host type ${hw.name} has ${hw.nvme}.` });
    if (c.topo === "stretched" && T % 2) w.push({ lvl: "crit", t: `${nm}: ${T} hosts can't split evenly over two sites. A stretched cluster has the same number of hosts in each.` });
    const fd = c.fd || 0;
    if (fd) {
      const k = c.policy === "auto" ? (fd >= FD.min.r6 + FD.recommendedExtra ? "r6" : "r5") : c.policy, min = k === "r5" ? (c.storage === "osa" ? FD.min.r5osa : FD.min.r5esa) : FD.min[k        ] || 3;
      if (fd < min) w.push({ lvl: "crit", t: `${nm}: ${fd} fault domains can't hold ${POL[c.storage][k][1]}, which needs ${min}.` });
      else if (fd < min + FD.recommendedExtra) w.push({ lvl: "warn", t: `${nm}: ${fd} fault domains is the minimum for ${POL[c.storage][k][1]}. Use ${min + FD.recommendedExtra}, so vSAN can reprotect data after a fault domain fails.` });
      if (T % fd) w.push({ lvl: "warn", t: `${nm}: ${T} hosts don't split evenly over ${fd} fault domains. Keep the same number of hosts in each.` });
      // one host in each is the same as no fault domains (each host is its own): nothing to suggest
      else if (T / fd > 1 && T / fd < FD.hostsPerDomain) w.push({ lvl: "info", t: `${nm}: ${T / fd} host${T / fd === 1 ? "" : "s"} per fault domain. Broadcom suggests ${FD.hostsPerDomain} or more in each.` });
      if (c.storage === "esa" && c.policy === "auto") w.push({ lvl: "info", t: `${nm}: vSAN ESA's Auto policy isn't supported with fault domains; this design sizes it as ${POL.esa[k][1]} (set the policy to match).` });
      if (fd > T) w.push({ lvl: "crit", t: `${nm}: ${fd} fault domains need at least ${fd} hosts.` });
    }
  } else {
    const a = d.arrays.find(x => x.id === c.array);
    if (!a) w.push({ lvl: "crit", t: `${nm}: host type ${hw.name} has no local drives, so the cluster needs external principal storage. Add a storage system in the Storage card.` });
    else if (!STORAGE_PROTOCOLS[a.protocol].vcfCreates) w.push({ lvl: "info", t: `${nm}: ${STORAGE_PROTOCOLS[a.protocol].label} as principal storage isn't built by VCF directly: build the cluster in vSphere first, then converge it with the VCF Installer (management domain) or import it in VCF Operations (workload domain). Broadcom KB 416270.` });
  }
  if (!isVsan(c) && extArrays(cl).includes(c.array || "")) w.push({ lvl: "info", t: `${nm}: an external datastore is on the same storage system as its principal storage.` });
  for (const x of extOf(cl)) if (!(x.tib > 0)) w.push({ lvl: "warn", t: `${nm}: an external datastore has no size yet: type its TiB.` });
  // a storage system serves clusters at its own site; a stretched cluster's external datastore lives at one of its two sites
  const W = find(d, cl.id), here = W ? siteAt(d, W.fleet, W.inst , W.dom , cl) : "", sn = (id        ) => d.sites.find(s => s.id === id)?.name || id;
  for (const [id, what] of [[isVsan(c) ? "" : c.array || "", "principal storage"], ...extArrays(cl).map(x => [x, "external datastore"])]                      ) {
    const a = id && d.arrays.find(x => x.id === id); if (!a) continue;
    if (cl.stretched && what === "external datastore") { w.push({ lvl: "info", t: `${nm}: its external datastore on ${arrayName(a)} is at ${sn(arraySite(d, a))} only; if that site is down, VMs on it at the other site stop too.` }); continue; }
    if (arraySite(d, a) !== here) w.push({ lvl: "crit", t: `${nm}: its ${what}, ${arrayName(a)}, is at ${sn(arraySite(d, a))}, and the cluster is at ${sn(here)}. Pick a storage system at ${sn(here)} (Storage: Copy to another site), or move the system.` });
  }
}

/** A workload domain's own NSX Manager: one each, except when an instance has two or more workload domains under 16 hosts each,
 *  where the later ones share the first one's (an NSX Manager serves several workload domains). */
/** A workload domain with an NSX Manager of its own (the NSX card; Auto shares the management domain's, VCF 9.1). */
export function nsxDedicated(f        , dom         ) { return dom.kind === "wld" && nsxMgrOf(f, dom).mode === "own"; }

/** prev: the previous pass's Auto profiles (by fleet id) and VMs that fit (by domain id) */
                                                                                                                                                                  
                                                                                                                         
export function evaluate(d        , prev       )         {
  const warnings            = [], clusters               = [], fleets                   = [];
  const lic = { physCores: 0, licCores: 0, rawVsan: 0, entitled: 0, addOnTiB: 0 }, witnesses                      = [];
  const types             = d.hostTypes, places = witnessPlaces(d);
  // Protection and Recovery appliances: on the management cluster that runs each protected or recovery vCenter (dr.ts)
  const pnr = pnrPlan(d, prev?.pv), pnrOn = new Map                                              ();
  const gmOn = gmPlan(d), hcxOn = hcxPlan(d);
  for (const v of pnr) { const w = find(d, v.domId) ; const l = pnrOn.get(v.mgmtCl) || []; l.push({ name: instDom(w.fleet, w.ii , w.dom ), scaleOut: v.scaleOut }); pnrOn.set(v.mgmtCl, l); }
  // what DR needs from each cluster's sizing: its cluster, load, settings, the average VM and its hosts
  const sized = new Map                                                                                                                     ();
  const one = (s          ) => groupDemand({ values: { vms: 1, vcpu: d.avgVm.vcpu, vramGiB: d.avgVm.ram, usedTiB: d.avgVm.stor / 1024, allocTiB: d.avgVm.stor / 1024, templTiB: 0 } }, s);
  d.fleets.forEach((f, fi) => {
    const fname = fleetName(f, fi);
    // Auto: the previous pass's hosts and VMs pick the model (a second pass settles it)
    const prof = f.profile !== "Auto" && PROFILES[f.profile] ? f.profile : (prev && prev.profiles[f.id]) || "HA Small";
    const sG = settingsFor(d, f, d.policy, prof);
    const meta = new Map                                                                                                                ();
    const fdS = fdSites(d);
    // vSAN witness appliances that run on this fleet's clusters (a third site with hosts): sized from the previous pass's VMs
    const hosted = new Map                                          ();
    for (const P of places) if (P.host) { const x = P.w, l = hosted.get(P.host.w.cl.id) || []; l.push({ name: clName(x.fleet, x.fi, x.ii, x.dom, x.ci), size: prev?.wit?.[x.cl.id] || "medium" }); hosted.set(P.host.w.cl.id, l); }
    const topo           = { instances: f.instances.map((inst, ii) => {
      const mkDom = (dom         )         => {
        const hosts = dom.clusters.reduce((a, c) => a + c.hosts, 0), vms = (prev && prev.vms[dom.id]) || 0;
        // the fleet's name only when the design has several (as everywhere else)
        return { id: dom.id, name: `${d.fleets.length > 1 ? `${fname} · ` : ""}${instDom(f, ii, dom)}`, kind: dom.kind, vcSize: vcSizeFor(hosts, vms),
          // NSX Manager: its own (sized for it and the domains that join it), joined to another's, or the management domain's
          nsx: (() => { const M = nsxMgrOf(f, dom); return dom.kind === "mgmt" || M.mode === "mgmt" ? "shared" : M.mode === "own" ? "dedicated" : `join:${M.root.id}`; })(),
          nsxSize: (dom.kind === "wld" && nsxMgrOf(f, dom).mode === "own" ? inst.domains.filter(x => x === dom || (x.kind === "wld" && nsxMgrOf(f, x).root === dom)).reduce((a, x) => a + x.clusters.reduce((b, c) => b + c.hosts, 0), 0) : hosts) > 128 ? "large" : "medium", nsxNodes: 3,
          // each Edge cluster's Edge VMs run on it (the NSX card: nodes and size)
          edges: dom.clusters.filter(c => c.edge).map((c, k) => { const E = edgeOf(f, c); return { id: `${c.id}:ec`, name: `ec${String(k + 1).padStart(2, "0")}`, nodes: E.nodes, size: E.size, on: c.id, bmCores: 0 }; }),
          clusters: dom.clusters.map((cl, ci) => {
            const at = policyAt(d, f, dom, cl), v = vals(at.pol), h = hostTypeOf(d, cl), pr = storageOf(d, cl);
            const arr = d.arrays.find(a => a.id === pr), vs = pr === "esa" || pr === "osa", st = vs && !!cl.stretched, fd = vs && !st ? fdOf(d, f, inst, dom, cl, fdS) : 0;
            let prot = PROT[String(v.protection)] || "auto", below                    ;
            // a policy asking for more hosts (or fault domains) than the cluster has never forces more: the cluster uses Auto and says so
            const need = vs && prot !== "auto" ? (POL[pr][prot] || [0, "", 0])[2] : 0;
            if (vs && !st && need > (fd || cl.hosts)) { below = POL[pr][prot][1]; prot = "auto"; }
            // Auto over fault domains: RAID-6 only with a fault domain to spare (7 or more), else RAID-5, so the cluster can always
            // reprotect after losing a fault domain (the Recommended check). vSAN ESA's own Auto would pick RAID-6 from 6.
            const autoFd = !!(vs && !st && fd && prot === "auto" && pr === "esa");
            if (autoFd) prot = fd >= FD.min.r6 + FD.recommendedExtra ? "r6" : "r5";
            meta.set(cl.id, { cl, dom, at, below, ii, ci, autoFd });
            const c          = { ...({}           ), id: cl.id, name: clName(f, fi, ii, dom, ci), hostType: h.id,
              storage: vs ? pr : arr ? STORAGE_PROTOCOLS[arr.protocol].kind : "nfs", ...(arr ? { array: arr.id } : {}), topo: st ? "stretched" : "standard", ...(fd ? { fd } : {}),
              nPlus: Math.max(0, Math.round(n(v.haSpare, 1))), policy: prot, local: cl.local || "auto", comp: Math.max(1, n(v.compression, 1.25)), dedupe: 1,
              opsRes: n(v.vsanSlack, 10), rebuild: true, maxHosts: 96, fixedHosts: cl.hosts, auto: false, vdefend: false,
              tierOn: !!cl.tier, tierDrives: cl.tierDrives || 1, tierPct: cl.tierPct ?? MEMTIER.pctDefault, supOn: false, supSize: "small", ...(hosted.has(cl.id) ? { witnesses: hosted.get(cl.id) } : {}), ...(pnrOn.has(cl.id) ? { pnr: pnrOn.get(cl.id) } : {}), ...(gmOn.has(cl.id) ? { gm: gmOn.get(cl.id) } : {}), ...(hcxOn.has(cl.id) ? { hcx: hcxOn.get(cl.id) } : {}) };
            return c;
          }) };
      };
      const ds = inst.domains.map(mkDom);
      return { id: inst.id, name: `${fname} · ${instName(inst, ii)}`, profile: inst.profile || "", mgmt: ds[0], wlds: ds.slice(1) };
    }) };
    const r = size(sG, topo, [], types);
    warnings.push(...r.warnings.filter(w => !/witness appliance at a third site/.test(w.t)));
    let fh = 0, fv = 0;
    for (const c of r.clusters) {
      const m = meta.get(c.c.id) , at = m.at, sc = at.from === "global" ? sG : settingsFor(d, f, at.pol, prof);
      const T = c.total, one0 = one(sc), mg = c.mgmtDefault, vs = isVsan(c.c);
      // external datastores: their TiB hold VM storage that would otherwise be on vSAN. A design saved with the older form (a share of
      // each VM's storage) gets the TiB that share came to, rounded up, and is sized the same way from then on.
      let ext = extOf(m.cl).filter(x => d.arrays.some(a => a.id === x.array));
      const old = m.cl.supp && !m.cl.ext && d.arrays.some(a => a.id === m.cl.supp .array) ? m.cl.supp : null;
      if (old) { const share = old.pct / 100, oneO = { ...one0, stor: one0.stor * (vs ? 1 - share : 1) }, all0 = fit(c.c, c.load, oneO, sc, mg, T);
        ext = [{ array: old.array, tib: Math.ceil((isFinite(all0) ? all0 : 0) * one0.stor * share) }]; }
      const extTiB = ext.reduce((a, x) => a + x.tib, 0), loadX = vs && extTiB ? { ...c.load, stor: c.load.stor - extTiB } : c.load;
      const by = {
        cpu: fit(c.c, loadX, { ...zeroLoad(), wvcpu: one0.wvcpu, coresFixed: one0.coresFixed }, sc, mg, T),
        ram: fit(c.c, loadX, { ...zeroLoad(), wram: one0.wram, ramFixed: one0.ramFixed }, sc, mg, T),
        stor: fit(c.c, loadX, { ...zeroLoad(), stor: one0.stor }, sc, mg, T),
      };
      const all = fit(c.c, loadX, one0, sc, mg, T), vms = isFinite(all) ? all : 0;
      const fin = Object.entries(by).filter(([, x]) => isFinite(x)).sort((a, b) => a[1] - b[1]);
      const limiter                        = c.short ? "Not enough hosts" : vms === 0 ? "Management" : (fin.length ? ({ cpu: "CPU", ram: "RAM", stor: "Storage" }         )[fin[0][0]         ] : "CPU");
      const items = c.items.map(i => ({ name: i.name, vcpu: i.vcpu, ram: i.ram, disk: i.disk, cat: i.cat }));
      // a stretched cluster with a site down: the other site's hosts carry everything (VCF sizes each site for the full load)
      let failover                        ;
      if (c.c.topo === "stretched") {
        const per = Math.floor(T / 2), full = sizeCluster({ ...c.c, fixedHosts: 0 }, addLoad(addLoad(zeroLoad(), loadX), one0, vms), sc, mg), spare = per - full.base;
        failover = { siteHosts: per, need: full.base, spare, status: spare < 0 ? "short" : spare < Math.max(1, c.c.nPlus) ? "tight" : "ok" };
        const nm = `${c.d.name} / ${c.c.name}`;
        if (failover.status === "short") warnings.push({ lvl: "crit", t: `${nm}: with a site down, the ${per} hosts at the other site can't carry the cluster: it needs ${full.base}. A stretched cluster keeps the whole load in each site.` });
        else if (failover.status === "tight") warnings.push({ lvl: "warn", t: `${nm}: with a site down, the ${per} hosts at the other site carry the whole cluster with no host to spare for HA or maintenance.` });
      }
      const hw = c.c.hw;
      sized.set(c.c.id, { c: c.c, load: loadX, s: sc, mg, one: one0, T, ii: m.ii, fi });
      clusters.push({
        id: c.c.id, name: c.c.name, fleet: fi, inst: m.ii, domId: m.dom.id, domain: instDom(f, m.ii, m.dom), kind: m.dom.kind, mgmtCl: !!mg,
        hosts: T, need: c.need, floor: c.floor, short: c.short, hostType: hw.name, hostTypeId: hw.id,
        storage: storLabel(d, c.c), vsan: vs, principal: vs ? c.c.storage : c.c.array || "", stretched: c.c.topo === "stretched", fd: c.c.fd || 0, arch: vs ? c.c.storage          : "",
        protection: c.pol ? c.pol.label.replace(/ \(auto\)$/, "") + (c.c.policy === "auto" && !c.c.fd ? " (Auto)" : m.autoFd ? " (Auto, a fault domain spare)" : "") : "Array protection",
        ...(ext.length ? { ext } : {}),
        ...(m.below ? { protBelow: m.below } : {}), policy: at,
        ...(c.c.tierOn ? { tier: { drives: c.h.tierDrives, tierGiB: c.h.tierGiB, dramGB: c.h.dram, pct: c.c.tierPct, short: !!c.h.tierShort } } : {}),
        cores: T * c.h.cores, licCores: T * c.h.licCores, ramGiB: T * c.h.ramUsable, rawTiB: c.rawTiB, usableTiB: c.usable, extTiB: vs ? 0 : c.load.stor + vms * one0.stor,
        mgmt: { vcpu: items.reduce((a, i) => a + i.vcpu, 0), ram: items.reduce((a, i) => a + i.ram, 0), stor: c.load.stor, items },
        vms, by, limiter, ...(failover ? { failover } : {}),
      });
      if (m.below) warnings.push({ lvl: "warn", t: `${c.d.name} / ${c.c.name}: Below policy. ${at.pol.name} asks for ${m.below}, which needs more ${c.c.fd ? "fault domains" : "hosts"} than the cluster's ${c.c.fd || T}; it uses ${c.pol ? c.pol.label.replace(/ \(auto\)$/, "") : "Auto"}.` });
      storageChecks(d, c.c, `${c.d.name} / ${c.c.name}`, T, m.cl, warnings);
      tierChecks(c, `${c.d.name} / ${c.c.name}`, warnings);
      fh += T; if (m.dom.kind === "wld") fv += vms;
    }
    lic.physCores += r.lic.physCores; lic.licCores += r.lic.licCores; lic.rawVsan += r.lic.rawVsan;
    fleets.push({ id: f.id, name: fname, profile: f.profile === "Auto" ? `Auto (${prof})` : prof, hosts: fh, vms: fv, instances: f.instances.length, domains: f.instances.reduce((a, i) => a + i.domains.length, 0) });
  });
  lic.entitled = lic.licCores; lic.addOnTiB = Math.max(0, Math.ceil(lic.rawVsan - lic.licCores - 1e-9));
  // vSAN networking: Broadcom's minimum and recommendation, once per host type in a vSAN cluster
  const seen = new Set        ();
  for (const c of clusters) {
    const h = d.hostTypes.find(x => x.id === c.hostTypeId); if (!h || !c.vsan || seen.has(h.id)) continue; seen.add(h.id);
    if (h.nics * h.nicGbps < VSAN_NET.esaMinGbps) warnings.push({ lvl: "crit", t: `Host type ${h.name}: vSAN ESA needs at least ${VSAN_NET.esaMinGbps} Gbps of network links per host.` });
    else if (h.nicGbps < VSAN_NET.esaRecommendedGbps) warnings.push({ lvl: "warn", t: `Host type ${h.name}: ${h.nics} × ${h.nicGbps} GbE meets vSAN ESA's minimum, but Broadcom highly recommends ${VSAN_NET.esaRecommendedGbps} GbE or faster for vSAN ESA.` });
  }
  // distributed switches (VCF 9.1 design, Single Distributed Switch Model): shared switches need 9.1.1 and the same NICs; LAG is a
  // deviation from the recommended plain uplinks
  for (const f of d.fleets) for (const [ii, inst] of f.instances.entries()) for (const dom of inst.domains) {
    const sh = dom.clusters.filter(c => c.vds === "shared"), dn = instDom(f, ii, dom);
    if (sh.length) {
      warnings.push({ lvl: "info", t: `${dn}: ${sh.length > 1 ? `${sh.length} clusters share` : "a cluster is set to share"} a distributed switch. That's supported from VCF 9.1.1, for new (greenfield) deployments; Broadcom recommends one per cluster (VCF-VDS-COM-RCMD-CFG-001).` });
      const nic = new Set(sh.map(c => { const h = hostTypeOf(d, c); return `${h.nics} × ${h.nicGbps} GbE`; }));
      if (nic.size > 1) warnings.push({ lvl: "crit", t: `${dn}: the clusters sharing a distributed switch have different NICs (${[...nic].join(", ")}). A shared switch needs the same uplinks on every host.` });
    }
    const lag = dom.clusters.filter(c => c.lag);
    if (lag.length) warnings.push({ lvl: "warn", t: `${dn}: ${lag.length === 1 ? "a cluster uses" : `${lag.length} clusters use`} LAG (LACP) uplinks. Broadcom recommends plain uplinks (VCF-VDS-COM-RCMD-CFG-005); a LAG needs a multi-chassis LAG on the top-of-rack pair${lag.some(c => c.edge) ? ", and NSX Edge BGP peering over it needs care" : ""}.` });
  }
  // a stretched vSAN cluster's witness appliance at a third site: Medium up to 500 VMs, else Large (VCF 9.1 witness sizes)
  // where each one is (witness.ts), and the checks: a third site, not on a cluster stretched over one of its own sites
  const sn = (id        ) => d.sites.find(s => s.id === id)?.name || id;
  for (const P of places) {
    const c = clusters.find(x => x.id === P.w.cl.id); if (!c) continue;
    const on = P.host ? clusters.find(x => x.id === P.host .w.cl.id) : undefined, nm = `${c.domain} / ${c.name}`;
    witnesses.push({ id: c.id, cluster: c.name, size: c.vms > 500 ? "large" : "medium", site: P.site, how: P.how, ...(on ? { on: on.name, onId: on.id } : {}) });
    if (P.how === "none") warnings.push({ lvl: "crit", t: `${nm}: a stretched cluster needs a vSAN witness at a third site. Add a witness site, or a third site with a VCF instance, in Sites and network.` });
    else if (P.site === P.s1 || P.site === P.s2) warnings.push({ lvl: "crit", t: `${nm}: its witness is at ${sn(P.site)}, one of the cluster's own sites. The witness has to be at a third site, so the cluster keeps running when either site is down (vSAN Stretched Cluster Guide).` });
    else if (P.host && P.host.sites.length > 1 && P.host.sites.some(s => s === P.s1 || s === P.s2)) warnings.push({ lvl: "crit", t: `${nm}: its witness would run on ${on ? `${on.domain} / ${on.name}` : "a cluster"}, which is stretched to ${P.host.sites.filter(s => s === P.s1 || s === P.s2).map(sn).join(" and ")}, a site this cluster uses too. A witness can run on another stretched cluster only when that cluster is at other sites (vSAN Stretched Cluster Guide).` });
    else if (!P.host && !d.sites.find(s => s.id === P.site)?.witness) warnings.push({ lvl: "warn", t: `${nm}: no cluster at ${sn(P.site)} to run its witness. Add a VCF instance there, or pick a witness site.` });
  }
  const dr = drEval(d, clusters, sized, pnr, warnings);
  // a warm standby recovery cluster keeps room for the VMs it recovers: not counted as VMs that fit (the fleet sizing model still counts them)
  let keptWld = 0, keptMgmt = 0;
  for (const t of dr.targets) { const c = clusters.find(x => x.id === t.id); if (!c || !t.warm) continue; const k = Math.min(t.warm, c.vms);
    if (c.kind === "wld") keptWld += k; else keptMgmt += k; const fl = fleets[c.fleet]; if (fl && c.kind === "wld") fl.kept = (fl.kept || 0) + k; }
  // external storage systems: what lands on each, against what it presents (data reduction counted); DR replicas on a recovery
  // cluster that isn't on vSAN land on its principal storage system
  const arrays                   = d.arrays.map(a => {
    const pc = clusters.filter(c => c.principal === a.id), dc = clusters.filter(c => c.ext?.some(x => x.array === a.id));
    const principalTiB = pc.reduce((q, c) => q + c.extTiB + (dr.targets.find(t => t.id === c.id)?.replicaTiB || 0), 0), dsTiB = dc.reduce((q, c) => q + c.ext .filter(x => x.array === a.id).reduce((s, x) => s + x.tib, 0), 0);
    const usedTiB = principalTiB + dsTiB, effectiveTiB = effectiveOf(a), leftTiB = effectiveTiB - usedTiB, needTiB = usedTiB / Math.max(1, a.reduction);
    // a storage system in use with no usable capacity entered: what its clusters take can't be checked against it
    if (effectiveTiB <= 0 && (pc.length || dc.length)) warnings.push({ lvl: "warn", t: `${arrayName(a)}: its clusters take ${nf1(usedTiB)} TiB, but its usable capacity isn't entered, so it can't be checked. Enter its usable TiB in Storage.` });
    if (effectiveTiB > 0 && usedTiB > effectiveTiB + 1e-9) warnings.push({ lvl: "warn", t: `${arrayName(a)}: the clusters on it take ${nf1(usedTiB)} TiB, more than its ${nf1(effectiveTiB)} TiB effective capacity (${a.usableTiB} TiB usable at ${a.reduction}:1 data reduction).` });
    return { id: a.id, name: arrayName(a), protocol: STORAGE_PROTOCOLS[a.protocol].label, effectiveTiB, principalTiB, dsTiB, usedTiB, leftTiB, needTiB, usableTiB: a.usableTiB, reduction: a.reduction, clusters: [...new Set([...pc, ...dc].map(c => c.name))] };
  });
  const order = { crit: 0, warn: 1, info: 2 };
  warnings.push(...identityChecks(d), ...nsxChecks(d), ...federationChecks(d), ...hcxChecks(d));
  // memory tiering: the drives to order and when it's turned on, once for the design
  const tiered = clusters.filter(c => c.tier && c.tier.drives);
  if (tiered.length) warnings.push({ lvl: "info", t: `Memory tiering (${tiered.map(c => c.name).join(", ")}): order dedicated local NVMe drives for the tier, never shared with vSAN: Mixed Use, ${MEMTIER.dwpd} drive writes per day, endurance ${MEMTIER.endurance}, performance ${MEMTIER.performance}. It's turned on per cluster in vCenter after deployment, each host in maintenance mode, and suits workloads whose active memory stays under ${MEMTIER.activeMaxPct}% of DRAM. Included with VCF.` });
  if (!d.plan?.skip && !d.plan?.domain) warnings.push({ lvl: "info", t: "No DNS domain yet, so names are host names only. Set it in the IP and DNS plan's Settings to get full names (FQDNs)." });   // identity and access: no sizing effect (the instance broker runs on the VCF services runtime)
  warnings.sort((a, b) => order[a.lvl] - order[b.lvl]);
  const lim                         = {}; for (const c of clusters) if (c.kind === "wld") lim[c.limiter] = (lim[c.limiter] || 0) + c.hosts;
  const res         = { clusters, warnings, fleets, hosts: clusters.reduce((a, c) => a + c.hosts, 0), cores: lic.physCores,
    vmsWld: clusters.filter(c => c.kind === "wld").reduce((a, c) => a + c.vms, 0) - keptWld, vmsMgmt: clusters.filter(c => c.kind === "mgmt").reduce((a, c) => a + c.vms, 0) - keptMgmt, vmsKept: keptWld + keptMgmt,
    limiter: Object.entries(lim).sort((a, b) => b[1] - a[1])[0]?.[0] || "–", lic, arrays, witnesses, avgVm: { ...d.avgVm }, dr };
  SIZED.set(res, sized);
  return res;
}

/** Disaster recovery checks (VCF Protection and Recovery 9.1): each protection's method and placement rules, each recovery cluster's
 *  room for what lands on it (fan-in summed), and the Protection and Recovery servers per vCenter. */
function drEval(d        , clusters              , sized                                                                                                                          ,
  pnr                            , w           )        {
  const D = drOf(d), out        = { protections: [], targets: [], vcenters: [], sites: [] };
  if (!D.protections.length) return out;
  const byId = new Map(clusters.map(c => [c.id, c])), sn = (id        ) => d.sites.find(s => s.id === id)?.name || id;
  const land = new Map                                         (), covered = new Map                                                  ();
  D.protections.forEach((p, i) => {
    const S = scopeOf(d, p.from), Tw = find(d, p.to), T = Tw?.cl ? byId.get(Tw.cl.id) : undefined, nm = `Disaster recovery, protection ${i + 1}`;
    if (!S.length || !T || !Tw) { w.push({ lvl: "crit", t: `${nm}: what it protects or where it recovers is no longer in the design. Pick them again.` }); return; }
    const src = S.map(x => byId.get(x.cl.id)).filter((x)                  => !!x), room = src.reduce((a, c) => a + c.vms, 0), vms = p.vms ?? room;
    const fs = siteOfCl(d, S[0].fleet, S[0].inst, S[0].dom, S[0].cl), ts = siteOfCl(d, Tw.fleet, Tw.inst , Tw.dom , Tw.cl );
    const label = `${nm} (${whereName(d, p.from)} to ${T.domain} / ${T.name})`;
    out.protections.push({ id: p.id, from: whereName(d, p.from), to: `${T.domain} / ${T.name}`, toId: T.id, fromIds: src.map(c => c.id), method: METHODS[p.method].label, standby: STANDBY[p.standby], vms, room, rpo: p.rpo, rto: p.rto, fromSite: fs, toSite: ts });
    // where it recovers: another VCF instance (Broadcom's DR pattern: the recovery site runs its own vCenter and Protection and Recovery)
    if (src.some(c => c.id === T.id)) w.push({ lvl: "crit", t: `${label}: a cluster can't be its own recovery cluster.` });
    else if (src.some(c => c.fleet === T.fleet && c.inst === T.inst)) w.push({ lvl: "crit", t: `${label}: the recovery cluster is in the same VCF instance. Recover to a cluster in another instance, whose vCenter and Protection and Recovery keep running when this one is lost.` });
    if (fs && fs === ts) w.push({ lvl: "warn", t: `${label}: both are at ${sn(fs)}, so a site failure takes the VMs and their copies.` });
    // the method's rules (Protection and Recovery 9.1)
    if (p.method === "vr" && (p.rpo < PNR.vrRpo[0] || p.rpo > PNR.vrRpo[1])) w.push({ lvl: "crit", t: `${label}: vSphere Replication supports an RPO from ${PNR.vrRpo[0]} minutes to ${PNR.vrRpo[1] / 60} hours.` });
    if (p.method === "vsan" && T.principal !== "esa") w.push({ lvl: "crit", t: `${label}: vSAN snapshots and replication need a recovery cluster on vSAN ESA; ${T.name} is on ${T.storage}.` });
    if (p.method === "array") {
      const arrOf = (c            ) => [c.vsan ? "" : c.principal, ...(c.ext || []).map(x => x.array)].filter(Boolean).map(id => d.arrays.find(a => a.id === id)).filter((a)                             => !!a);
      if (src.some(c => !arrOf(c).length)) w.push({ lvl: "crit", t: `${label}: array replication needs the protected VMs on a storage system; ${src.filter(c => !arrOf(c).length).map(c => c.name).join(", ")} has none.` });
      if (!arrOf(T).length) w.push({ lvl: "crit", t: `${label}: array replication needs a storage system at the recovery cluster; ${T.name} has none.` });
      if ([...src, T].some(c => arrOf(c).some(a => a.protocol === "nfs41"))) w.push({ lvl: "crit", t: `${label}: array-based replication isn't supported on NFS 4.1 datastores.` });
    }
    if (p.vms !== undefined && p.vms > room) w.push({ lvl: "warn", t: `${label}: ${p.vms} VMs to protect, more than the ${room} the protected clusters hold.` });
    const L = land.get(T.id) || { warm: 0, pilot: 0 }; L[p.standby] += vms; land.set(T.id, L);
    for (const c of src) { const x = covered.get(c.id) || { all: false, vms: 0, n: 0 }; x.n++; x.vms += p.vms ?? c.vms; x.all ||= p.vms === undefined; covered.set(c.id, x); }
  });
  // each VM goes to one recovery cluster: a cluster protected more than once splits its VMs between them
  for (const [id, x] of covered) {
    const c = byId.get(id) ; if (x.n < 2) continue;
    if (x.all) w.push({ lvl: "warn", t: `Disaster recovery: ${c.domain} / ${c.name} is in ${x.n} protections, and one covers all its VMs. Each VM goes to one recovery cluster: type how many each protection covers.` });
    else if (x.vms > c.vms) w.push({ lvl: "warn", t: `Disaster recovery: ${c.domain} / ${c.name}'s protections cover ${x.vms} VMs, more than the ${c.vms} it holds.` });
  }
  // each recovery cluster: its own load plus what lands on it (fan-in), warm VMs in full and pilot-light ones as storage only
  for (const [id, L] of land) {
    const c = byId.get(id) , z = sized.get(id); if (!z) continue;
    const stor = { ...zeroLoad(), stor: z.one.stor }, load = (warm        , pilot        ) => addLoad(addLoad(addLoad(zeroLoad(), z.load), z.one, warm), stor, pilot);
    const need = sizeCluster({ ...z.c, fixedHosts: 0 }, load(L.warm, L.pilot), z.s, z.mg).need, needAll = sizeCluster({ ...z.c, fixedHosts: 0 }, load(L.warm + L.pilot, 0), z.s, z.mg).need;
    const replicaTiB = c.vsan ? 0 : (L.warm + L.pilot) * d.avgVm.stor / 1024;
    const status = need > z.T ? "short" : needAll > z.T ? "grow" : "ok", nm = `Disaster recovery: ${c.domain} / ${c.name}`;
    out.targets.push({ id, name: `${c.domain} / ${c.name}`, warm: L.warm, pilot: L.pilot, hosts: z.T, need, needAll, room: c.vms, replicaTiB, status });
    if (status === "short") w.push({ lvl: "crit", t: L.warm ? `${nm}: it needs ${need} hosts to run the ${L.warm} warm standby VMs${L.pilot ? ` and hold ${L.pilot} pilot light replicas` : ""} on top of its own load, and has ${z.T}.` : `${nm}: it can't hold the replicas of ${L.pilot} VMs: it needs ${need} hosts for that storage, and has ${z.T}.` });
    else if (status === "grow") w.push({ lvl: "info", t: `${nm}: to run all ${L.warm + L.pilot} recovered VMs after a failover it needs ${needAll} hosts; add ${needAll - z.T} host${needAll - z.T === 1 ? "" : "s"} then (pilot light).` });
  }
  for (const v of pnr) {
    const wd = find(d, v.domId); if (!wd || !wd.dom) continue;
    const cl = byId.get(v.mgmtCl), dn = instDom(wd.fleet, wd.ii , wd.dom);
    out.vcenters.push({ domId: v.domId, domain: dn, cluster: cl ? `${cl.domain} / ${cl.name}` : "", clusterId: v.mgmtCl, partners: v.partners.map(id => whereName(d, id)), vms: v.vms, servers: v.servers, scaleOut: v.scaleOut });
    if (v.servers > PNR.serversPerVcenter) w.push({ lvl: "crit", t: `Disaster recovery: ${dn}'s vCenter needs ${v.servers} Protection and Recovery servers, more than the ${PNR.serversPerVcenter} a vCenter can have (1 appliance and 9 scale-out). Split the VMs over more vCenters.` });
  }
  const roles = new Map                     ();
  for (const p of out.protections) { for (const [s, r] of [[p.fromSite, "p"], [p.toSite, "r"]]) if (s) roles.set(s, (roles.get(s) || new Set()).add(r)); }
  out.sites = [...roles].map(([id, r]) => ({ id, role: r.size > 1 ? "both" : r.has("r") ? "recovery" : "production" }));
  w.push({ lvl: "info", t: "Disaster recovery: VCF Protection and Recovery (replication and recovery plans) is licensed with the VCF Advanced Cyber Compliance add-on, which this licensing doesn't count." });
  return out;
}

/** Evaluate with Auto settled: Auto deployment profiles and vCenter sizes depend on the VMs that fit, so evaluate until they stop changing. */
/** each result's sizing context per cluster (its load, settings and management defaults), for hostsFor */
const SIZED = new WeakMap                                                                                                                                  ();
/** A workload to place on a cluster: totals for its VMs (as an RVTools export reports them). */
                                                                                                         
/** The hosts a cluster needs to also run `demand`, from the engine's own sizing (its policy, host type, storage and what it already
 *  runs), and what decides it. The AI assistant asks this; it never works out host counts itself. */
export function hostsFor(r        , clusterId        , demand        )                                                                                                      {
  const z = SIZED.get(r)?.get(clusterId); if (!z) return null;
  const v = { vms: demand.vms, vcpu: demand.vcpu, vramGiB: demand.ramGiB, usedTiB: demand.usedTiB, allocTiB: demand.allocTiB ?? demand.usedTiB, templTiB: 0 };
  const x = sizeCluster({ ...z.c, fixedHosts: 0 }, addLoad(addLoad(zeroLoad(), z.load), groupDemand({ values: v }, z.s), 1), z.s, z.mg);
  return { hosts: x.need, limiter: x.limiter, cpuH: x.cpuH, ramH: x.ramH, storH: x.storH, floor: x.floor };
}

/** NVMe memory tiering checks (engine/knowledge/designer.json memoryTiering, Broadcom's vSphere 9.1 memory tiering pages) */
function tierChecks(c                                                                                      , nm        , w           ) {
  if (!c.c.tierOn) return;
  const esa = c.c.storage === "esa" ? " (vSAN ESA keeps at least one drive)" : "";
  if (!c.h.tierDrives) { w.push({ lvl: "warn", t: `${nm}: memory tiering is on, but host type ${c.c.hw.name} has no NVMe drive to spare for it${esa}. Add drives to the host type or turn tiering off.` }); return; }
  if (c.h.tierDrives === 1) w.push({ lvl: "warn", t: `${nm}: one memory-tier drive per host, not mirrored, so a failed drive stops the VMs with memory on it. VCF 9.1 mirrors two drives in software; Broadcom recommends it${(c.c.tierDrives || 1) > 1 ? `. Host type ${c.c.hw.name} has room for only one${esa}` : ""}.` });
  if (c.h.tierShort) w.push({ lvl: "info", t: `${nm}: the memory tier is smaller than the ${c.c.tierPct}% of memory asked for: tier drives hold at most their size and 4 TB per host. Broadcom asks for NVMe at least as large as DRAM.` });
  if (c.c.tierPct !== MEMTIER.pctDefault) w.push({ lvl: "info", t: `${nm}: memory tier at ${c.c.tierPct}% of memory. Broadcom recommends the default 100% (1:1) for performance; workloads with active memory above ${MEMTIER.activeMaxPct}% of DRAM slow down.` });
}

export function design(d        )         {
  let r = evaluate(d), key = "";
  for (let i = 0; i < 4; i++) {
    const profs                         = {}, vms                         = {}, wit                         = {};
    d.fleets.forEach(f => { const fl = r.fleets.find(x => x.id === f.id) ; profs[f.id] = autoProfile(fl.hosts, fl.vms); });
    for (const c of r.clusters) vms[c.domId] = (vms[c.domId] || 0) + c.vms;
    for (const w of r.witnesses) wit[w.id] = w.size;
    const pv                         = {}; for (const p of r.dr.protections) pv[p.id] = p.vms;
    const k = JSON.stringify([profs, vms, wit, pv]); if (k === key) break; key = k;
    r = evaluate(d, { profiles: profs, vms, wit, pv });
  }
  return r;
}
export { maxFor };
