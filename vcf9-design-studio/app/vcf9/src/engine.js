// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// VCF Design Studio engine: a design in, what it holds out. Pure functions, no DOM.
// Design from hardware: every cluster's host count is set, so the engine works out the management load each cluster carries (VCF fleet
// sizing models, vCenter and NSX per workload domain), what's left after HA, memory and vSAN policy, how many average VMs fit and what
// limits them, licensing, and every check. The VCF math is the tested engine in engine/src (cluster.ts, fleet.ts), unchanged.
import { DEFAULTS, VCENTER, PROFILES, POL } from "../../engine/src/knowledge.js";
import { size, groupDemand, zeroLoad, addLoad } from "../../engine/src/fleet.js";
import { sizeCluster, isVsan, maxFor } from "../../engine/src/cluster.js";
/** hosts RAID-6 4+2 needs (vSAN ESA) */
export const POLICY_MIN_R6 = POL.esa.r6[2];
                                                                                                                                         
                                                                                   
import { POLICY_DEFAULTS, VSAN_NET, fleetName, instName, domName, clName, hostTypeOf, diskless } from "./design.js";

                                                                                                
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

                             
                                                                                                                              
                                                                                                                                   
                                                           
                                                                                                     
                                                                                                                        
                                                                                                                                      
 
                         
                                              
                                                                                                                          
                                                                                 
                                                                                                    
                         
 

const BIG = 1e7;
/** The largest whole number of VMs (each `one`) that fits with the fixed load in exactly T hosts; Infinity when `one` asks nothing. */
function fit(c              , fixed      , one      , s          , mg             , T        ) {
  const need = (x        ) => sizeCluster({ ...c, fixedHosts: 0 }, addLoad(addLoad(zeroLoad(), fixed), one, x), s, mg).need;
  if (need(0) > T) return 0;
  if (!(one.wvcpu || one.wram || one.coresFixed || one.ramFixed || (isVsan(c) && one.stor))) return Infinity;
  let hi = 1; while (need(hi) <= T && hi < BIG) hi *= 2;
  if (hi >= BIG) return Infinity;
  let lo = 0; while (hi - lo > 1) { const m = Math.floor((lo + hi) / 2); if (need(m) <= T) lo = m; else hi = m; }
  return lo;
}

/** prev: the previous pass's Auto profiles (by fleet id) and VMs that fit (by domain id) */
                                                                                       
export function evaluate(d        , prev       )         {
  const warnings            = [], clusters               = [], fleets                   = [];
  const lic = { physCores: 0, licCores: 0, rawVsan: 0, entitled: 0, addOnTiB: 0 };
  const types             = d.hostTypes;
  const one = (s          ) => groupDemand({ values: { vms: 1, vcpu: d.avgVm.vcpu, vramGiB: d.avgVm.ram, usedTiB: d.avgVm.stor / 1024, allocTiB: d.avgVm.stor / 1024, templTiB: 0 } }, s);
  d.fleets.forEach((f, fi) => {
    const fname = fleetName(f, fi);
    // Auto: the previous pass's hosts and VMs pick the model (a second pass settles it)
    const prof = f.profile !== "Auto" && PROFILES[f.profile] ? f.profile : (prev && prev.profiles[f.id]) || "HA Small";
    const sG = settingsFor(d, f, d.policy, prof);
    const meta = new Map                                                                                              ();
    const topo           = { instances: f.instances.map((inst, ii) => {
      const mkDom = (dom         )         => {
        const hosts = dom.clusters.reduce((a, c) => a + c.hosts, 0), vms = (prev && prev.vms[dom.id]) || 0;
        const wlds = inst.domains.filter(x => x.kind === "wld"), small = wlds.length >= 2 && wlds.every(x => x.clusters.reduce((a, c) => a + c.hosts, 0) < 16);
        return { id: dom.id, name: `${fname} · ${domName(f, ii, dom)}`, kind: dom.kind, vcSize: vcSizeFor(hosts, vms),
          nsx: dom.kind === "wld" && !(small && wlds.indexOf(dom) > 0) ? "dedicated" : "shared", nsxSize: hosts > 128 ? "large" : "medium", nsxNodes: 3, edges: [],
          clusters: dom.clusters.map((cl, ci) => {
            const at = policyAt(d, f, dom, cl), v = vals(at.pol), h = hostTypeOf(d, cl);
            let prot = PROT[String(v.protection)] || "auto", below                    ;
            // an assigned RAID-6 never forces 6 hosts: a smaller cluster uses the Auto policy and says so
            if (prot === "r6" && cl.hosts < POLICY_MIN_R6) { prot = "auto"; below = "RAID-6 4+2 (FTT=2)"; }
            meta.set(cl.id, { cl, dom, at, below, ii, ci });
            const c          = { ...({}           ), id: cl.id, name: clName(f, fi, ii, dom, ci), hostType: h.id, storage: diskless(h) ? "nfs" : "esa", topo: "standard",
              nPlus: Math.max(0, Math.round(n(v.haSpare, 1))), policy: prot, local: "auto", comp: Math.max(1, n(v.compression, 1.25)), dedupe: 1,
              opsRes: n(v.vsanSlack, 10), rebuild: true, maxHosts: 96, fixedHosts: cl.hosts, auto: false, vdefend: false,
              tierOn: !!cl.tier, tierDrives: 1, tierPct: 100, supOn: false, supSize: "small" };
            return c;
          }) };
      };
      const ds = inst.domains.map(mkDom);
      return { id: inst.id, name: `${fname} · ${instName(inst, ii)}`, profile: inst.profile || "", mgmt: ds[0], wlds: ds.slice(1) };
    }) };
    const r = size(sG, topo, [], types);
    warnings.push(...r.warnings);
    let fh = 0, fv = 0;
    for (const c of r.clusters) {
      const m = meta.get(c.c.id) , at = m.at, sc = at.from === "global" ? sG : settingsFor(d, f, at.pol, prof);
      const T = c.total, oneL = one(sc), mg = c.mgmtDefault;
      const by = {
        cpu: fit(c.c, c.load, { ...zeroLoad(), wvcpu: oneL.wvcpu, coresFixed: oneL.coresFixed }, sc, mg, T),
        ram: fit(c.c, c.load, { ...zeroLoad(), wram: oneL.wram, ramFixed: oneL.ramFixed }, sc, mg, T),
        stor: fit(c.c, c.load, { ...zeroLoad(), stor: oneL.stor }, sc, mg, T),
      };
      const all = fit(c.c, c.load, oneL, sc, mg, T), vms = isFinite(all) ? all : 0;
      const fin = Object.entries(by).filter(([, x]) => isFinite(x)).sort((a, b) => a[1] - b[1]);
      const limiter                        = c.short ? "Not enough hosts" : vms === 0 ? "Management" : (fin.length ? ({ cpu: "CPU", ram: "RAM", stor: "Storage" }         )[fin[0][0]         ] : "CPU");
      const items = c.items.map(i => ({ name: i.name, vcpu: i.vcpu, ram: i.ram, disk: i.disk }));
      const hw = c.c.hw;
      clusters.push({
        id: c.c.id, name: c.c.name, fleet: fi, inst: m.ii, domId: m.dom.id, domain: domName(f, m.ii, m.dom), kind: m.dom.kind, mgmtCl: !!mg,
        hosts: T, need: c.need, floor: c.floor, short: c.short, hostType: hw.name, hostTypeId: hw.id,
        storage: isVsan(c.c) ? "vSAN ESA" : "External storage", vsan: isVsan(c.c), protection: c.pol ? c.pol.label : "External storage",
        ...(m.below ? { protBelow: m.below } : {}), policy: at,
        cores: T * c.h.cores, licCores: T * c.h.licCores, ramGiB: T * c.h.ramUsable, rawTiB: c.rawTiB, usableTiB: c.usable, extTiB: c.extTiB,
        mgmt: { vcpu: items.reduce((a, i) => a + i.vcpu, 0), ram: items.reduce((a, i) => a + i.ram, 0), stor: c.load.stor, items },
        vms, by, limiter,
      });
      if (m.below) warnings.push({ lvl: "warn", t: `${c.d.name} / ${c.c.name}: Below policy. ${at.pol.name} asks for RAID-6 4+2, which needs ${POLICY_MIN_R6} or more hosts; with ${T} it uses ${c.pol ? c.pol.label : "RAID-5"}.` });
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
  for (const c of clusters) if (!c.vsan) warnings.push({ lvl: "info", t: `${c.name}: host type ${c.hostType} has no local drives, so the cluster's principal storage is external storage (set it in the Storage card when it's added).` });
  const order = { crit: 0, warn: 1, info: 2 };
  warnings.sort((a, b) => order[a.lvl] - order[b.lvl]);
  const lim                         = {}; for (const c of clusters) if (c.kind === "wld") lim[c.limiter] = (lim[c.limiter] || 0) + c.hosts;
  const res         = { clusters, warnings, fleets, hosts: clusters.reduce((a, c) => a + c.hosts, 0), cores: lic.physCores,
    vmsWld: clusters.filter(c => c.kind === "wld").reduce((a, c) => a + c.vms, 0), vmsMgmt: clusters.filter(c => c.kind === "mgmt").reduce((a, c) => a + c.vms, 0),
    limiter: Object.entries(lim).sort((a, b) => b[1] - a[1])[0]?.[0] || "–", lic, avgVm: { ...d.avgVm } };
  return res;
}

/** Evaluate with Auto settled: Auto deployment profiles and vCenter sizes depend on the VMs that fit, so evaluate until they stop changing. */
export function design(d        )         {
  let r = evaluate(d), key = "";
  for (let i = 0; i < 4; i++) {
    const profs                         = {}, vms                         = {};
    d.fleets.forEach(f => { const fl = r.fleets.find(x => x.id === f.id) ; profs[f.id] = autoProfile(fl.hosts, fl.vms); });
    for (const c of r.clusters) vms[c.domId] = (vms[c.domId] || 0) + c.vms;
    const k = JSON.stringify([profs, vms]); if (k === key) break; key = k;
    r = evaluate(d, { profiles: profs, vms });
  }
  return r;
}
export { maxFor };
