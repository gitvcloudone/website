// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// NSX Federation (VCF 9.1): NSX Managers in different VCF instances joined under one Global Manager cluster, with a standby cluster in
// another instance. Pure functions of the design: the NSX Managers that can join, the Global Manager appliances each management
// cluster runs, and the checks. Sources: VCF 9.1 NSX Federation Requirements; Configure Edge Nodes for Stretched Networking; Features
// Supported in NSX Federation; VCF 9.1 design, High Availability with Standby NSX Global Manager Model (VCF-NSX-GM-RCMD-CFG-001 to 008).
                                                         
                                                                                   
import { find, instName, domName, siteAt, instDomName } from "./design.js";
import { nsxMgrOf, nsxPeers } from "./nsx.js";

export const GM_SIZES                                  = [["medium", "Medium"], ["large", "Large"], ["xlarge", "Extra large"]];
export const fedsOf = (d        )                => d.federations || [];

/** an NSX Manager (a Local Manager when federated): the domain that owns it, its instance and the domains on it */
                                                                                                                                            
export function nsxManagers(d        )           {
  const out           = [];
  d.fleets.forEach((f, fi) => f.instances.forEach((inst, ii) => inst.domains.forEach(dom => {
    if (nsxMgrOf(f, dom).root !== dom) return;
    const peers = nsxPeers(f, dom), i = instName(inst, ii), names = peers.map(x => domName(f, ii, x));
    out.push({ domId: dom.id, label: `${d.fleets.length > 1 ? `${(f.name || "").trim() || `Fleet ${fi + 1}`} · ` : ""}${f.instances.length > 1 ? instDomName(f, ii, dom) : `${i} · ${names[0]}`}'s NSX Manager${names.length > 1 ? ` (also ${names.slice(1).join(", ")})` : ""}`, f, fi, inst, ii, dom, peers });
  })));
  return out;
}
/** the instances a design can place Global Managers in: [id, label] */
export const gmInstances = (d        )                     => d.fleets.flatMap((f, fi) => f.instances.map((i, ii) => [i.id, `${d.fleets.length > 1 ? `${(f.name || "").trim() || `Fleet ${fi + 1}`} · ` : ""}${instName(i, ii)}`]                    ));

/** The Global Manager appliances each management cluster runs: by cluster id, the federation's name, its size and role. */
export function gmPlan(d        )                                                                            {
  const out = new Map                                                                      ();
  fedsOf(d).forEach((F, k) => {
    const nm = F.name?.trim() || `Federation ${k + 1}`;
    for (const [role, id] of [["active", F.active], ["standby", F.standby || ""]]         ) {
      const w = id ? find(d, id) : null; const cl = w?.inst?.domains[0]?.clusters[0]; if (!cl) continue;
      const l = out.get(cl.id) || []; l.push({ name: nm, size: F.size, role }); out.set(cl.id, l);
    }
  });
  return out;
}

/** The checks: locations in two or more instances, each NSX Manager in one federation, the Global Managers in the federation's
 *  instances (active and standby apart), an Edge cluster at each location for stretched networking, room for anti-affinity. */
export function federationChecks(d        )            {
  const w            = [], M = new Map(nsxManagers(d).map(m => [m.domId, m])), used = new Map                ();
  fedsOf(d).forEach((F, k) => {
    const nm = `NSX Federation${F.name?.trim() ? ` ${F.name.trim()}` : ` ${k + 1}`}`, mem = F.members.map(id => M.get(id)).filter((x)              => !!x);
    if (mem.length < F.members.length) w.push({ lvl: "crit", t: `${nm}: a member is no longer an NSX Manager of its own (a workload domain joined to another's NSX Manager). Pick the locations again.` });
    if (mem.length < 2 || new Set(mem.map(m => m.inst.id)).size < 2) w.push({ lvl: "crit", t: `${nm}: Federation joins NSX Managers in two or more VCF instances. Add a location in another instance.` });
    for (const m of mem) { const o = used.get(m.domId); if (o) w.push({ lvl: "crit", t: `${nm}: ${m.label} is already in ${o}. An NSX Manager joins one Global Manager.` }); else used.set(m.domId, nm); }
    const insts = new Set(mem.map(m => m.inst.id));
    if (!F.active || !find(d, F.active)?.inst) w.push({ lvl: "crit", t: `${nm}: pick the VCF instance whose management domain runs the Global Manager cluster.` });
    else if (!insts.has(F.active)) w.push({ lvl: "warn", t: `${nm}: its Global Manager cluster runs in an instance that isn't one of its locations. Run it in the management domain of a federated instance.` });
    if (!F.standby) w.push({ lvl: "warn", t: `${nm}: no standby Global Manager cluster. Broadcom recommends one in a second VCF instance, so global management survives the loss of the first (VCF-NSX-GM-RCMD-CFG-008).` });
    else if (F.standby === F.active) w.push({ lvl: "crit", t: `${nm}: the standby Global Manager cluster is in the same instance as the active one. Put it in another instance.` });
    else if (!insts.has(F.standby)) w.push({ lvl: "warn", t: `${nm}: its standby Global Manager cluster runs in an instance that isn't one of its locations.` });
    // stretched gateways and segments need an Edge cluster at every location (RTEPs on its Edge nodes)
    for (const m of mem) if (!m.peers.some(p => p.clusters.some(c => c.edge))) w.push({ lvl: "warn", t: `${nm}: ${m.label} has no Edge cluster. Stretched gateways and segments need an Edge cluster with remote tunnel endpoints (RTEPs) at each location.` });
    // three Global Manager nodes with anti-affinity need four hosts in the management cluster (VCF-NSX-GM-RCMD-CFG-006)
    for (const id of [F.active, F.standby || ""]) { const x = id ? find(d, id) : null, cl = x?.inst?.domains[0]?.clusters[0];
      if (cl && cl.hosts < 4) w.push({ lvl: "warn", t: `${nm}: the Global Manager nodes in ${instName(x .inst , x .ii )} need four hosts in its management cluster to keep anti-affinity through a host failure; it has ${cl.hosts}.` }); }
    const sites = new Set(mem.map(m => siteAt(d, m.f, m.inst, m.dom, m.dom.clusters[0])));
    if (mem.length >= 2) w.push({ lvl: "info", t: `${nm}: ${mem.length} locations at ${sites.size} site${sites.size === 1 ? "" : "s"}. Keep round trips under 500 ms between Global and Local Managers and between Edge RTEPs, with no NAT between them; TEP and RTEP use separate VLANs and subnets; set the RTEP MTU as high as the network allows. Stretched networks are Tier-0 and Tier-1 gateways and segments made on the Global Manager; VPCs stay local to each location.` });
  });
  return w;
}
