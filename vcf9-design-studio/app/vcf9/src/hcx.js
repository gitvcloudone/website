// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// HCX (VCF Operations HCX 9.x): site pairs into this design, each with a service mesh. Pure functions of the design: where each side's
// HCX Manager, Interconnect, Network Extension and WAN Optimization appliances run, and the checks. Sources: VCF 9.1 HCX System
// Requirements and Scaling Out Deployments; Network Profile Considerations (Configuration 1: management, uplink and replication shared,
// vMotion dedicated; Configuration 3: a dedicated uplink); About Licensing.
                                                         
                                                         
import { find, walk, instName, domName } from "./design.js";

export const hcxOf = (d        )         => d.hcx || [];
/** a pair's name: its own, else "HCX 1" */
export const pairName = (d        , x      ) => x.name?.trim() || `HCX ${hcxOf(d).indexOf(x) + 1}`;
/** domains to migrate into or out of: [id, label] */
export const hcxDomains = (d        )                     => walk(d).filter(w => w.ci === 0).map(w => [w.dom.id, `${d.fleets.length > 1 ? `${(w.fleet.name || "").trim() || `Fleet ${w.fi + 1}`} · ` : ""}${w.fleet.instances.length > 1 ? `${instName(w.inst, w.ii)} · ` : ""}${domName(w.fleet, w.ii, w.dom)}`]                    );

/** One side of a pair in the design: the domain, the management cluster that runs its HCX Manager, the cluster for its service mesh */
                                                                         
export function sideOf(d        , domId        , cluster         )                 {
  const w = find(d, domId); if (!w || !w.dom || !w.inst) return null;
  const mesh = (cluster && w.dom.clusters.find(c => c.id === cluster)) || w.dom.clusters[0], mg = w.inst.domains[0]?.clusters[0];
  return mesh && mg ? { dom: w.dom, mgmtCl: mg.id, meshCl: mesh.id } : null;
}
/** Network Extension appliances a pair deploys: HA groups are an active and a standby each */
export const neCount = (x      ) => Math.max(0, x.ne) * (x.neHa ? 2 : 1);

/** The HCX appliances each cluster runs, by cluster id: one HCX Manager per vCenter (domain) on its management cluster, and each
 *  pair's mesh (Interconnect, Network Extension, WAN Optimization) on its deployment cluster, at both sides when the source is here. */
export function hcxPlan(d        )                                                                                {
  const out = new Map                                                                          (), mgrDone = new Set        (), lab = new Map(hcxDomains(d));
  const put = (cl        , x                                                                ) => { const l = out.get(cl) || []; l.push(x); out.set(cl, l); };
  for (const x of hcxOf(d)) {
    const nm = pairName(d, x);
    for (const S of [sideOf(d, x.target, x.cluster), x.source ? sideOf(d, x.source) : null]) {
      if (!S) continue;
      if (!mgrDone.has(S.dom.id)) { mgrDone.add(S.dom.id); put(S.mgmtCl, { name: lab.get(S.dom.id) || "", kind: "mgr", n: 1 }); }
      put(S.meshCl, { name: nm, kind: "ix", n: 1 });
      if (neCount(x)) put(S.meshCl, { name: nm, kind: "ne", n: neCount(x) });
      if (x.wanOpt) put(S.meshCl, { name: nm, kind: "wan", n: 1 });
    }
  }
  return out;
}

export function hcxChecks(d        )            {
  const w            = [];
  for (const x of hcxOf(d)) {
    const nm = pairName(d, x), T = sideOf(d, x.target, x.cluster);
    if (!T) { w.push({ lvl: "crit", t: `${nm}: pick the domain HCX migrates into.` }); continue; }
    if (x.source && x.source === x.target) w.push({ lvl: "crit", t: `${nm}: the source and the destination are the same domain.` });
    if (x.source && !sideOf(d, x.source)) w.push({ lvl: "crit", t: `${nm}: its source domain is no longer in the design. Pick it again, or an environment outside the design.` });
    if (x.wanOpt) w.push({ lvl: "info", t: `${nm}: WAN Optimization runs with the Interconnect; give both a 100% CPU and memory reservation (HCX system requirements).` });
    if (x.ne > 0 && !x.neHa) w.push({ lvl: "info", t: `${nm}: Network Extension without HA: an extended network stops if its appliance fails. HA pairs each appliance with a standby.` });
    if (!x.source) w.push({ lvl: "info", t: `${nm}: the source side's HCX Manager and service mesh run in ${x.sourceName?.trim() || "the source environment"}, outside this design. Sources not on vCenter 9 take their HCX entitlement from an alternative license source (a VCF 9 vCenter or VCF Operations 9.1 or later).` });
  }
  if (hcxOf(d).length) w.push({ lvl: "info", t: "HCX: each appliance's storage doubles during upgrades and redeploys (a second appliance is built for the operation). HCX services come with the VCF license." });
  return w;
}
