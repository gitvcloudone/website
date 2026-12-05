// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Disaster recovery (VCF Protection and Recovery 9.1): what each protection covers, the methods and their rules, and the appliances
// each vCenter needs. Pure functions of the design; the engine (engine.ts) adds the appliances to the management clusters and checks
// each recovery cluster's room, and the Disaster recovery card, diagrams and report read the result.
import { PNR } from "../../engine/src/knowledge.js";
                                                                        
                                                   
import { drOf, find, walk, clName, siteAt, domName, instName, instDomName } from "./design.js";

// a domain with its instance when the fleet has several (as engine.ts instDom; kept here so this module needs nothing from the engine)
const instDom = (f        , ii        , dom         ) => instDomName(f, ii, dom);

export const METHODS                                                                  = {
  vr: { label: "vSphere Replication", short: "vSphere Replication", tip: "Host-based replication of each VM, on any storage, RPO from 5 minutes to 24 hours. Runs in the Protection and Recovery appliance." },
  vsan: { label: "vSAN snapshots and replication", short: "vSAN replication", tip: "vSAN data protection snapshots replicated to the recovery cluster. The recovery cluster has to be on vSAN ESA." },
  array: { label: "Storage array replication", short: "Array replication", tip: "The storage systems replicate the datastores (the array vendor's adapter). Both clusters need a storage system; NFS 4.1 isn't supported." },
};
export const STANDBY = { warm: "Warm standby", pilot: "Pilot light" }         ;
export const STANDBY_TIP = "Warm standby: the recovery cluster has the hosts to run the recovered VMs now. Pilot light: it holds the replicas, and hosts are added at failover.";

/** the clusters a protection covers: a workload domain's (all of them) or one cluster */
export function scopeOf(d        , from        )                    {
  const w = find(d, from); if (!w || !w.dom) return [];
  return walk(d).filter(x => x.dom === w.dom && (!w.cl || x.cl === w.cl));
}
/** a protection's source or target named for people: "WLD-01" (with its instance when the fleet has several) or "WLD-01 / fl1-i1-wld01-cl01" */
export function whereName(d        , id        )         {
  const w = find(d, id); if (!w || !w.dom) return "";
  const dn = instDom(w.fleet, w.ii , w.dom), fl = d.fleets.length > 1 ? `${(w.fleet.name || "").trim() || `Fleet ${w.fi + 1}`} · ` : "";
  return w.cl ? `${fl}${dn} / ${clName(w.fleet, w.fi, w.ii , w.dom, w.ci )}` : `${fl}${dn}`;
}
/** what a protection can protect (workload domains and their clusters) and where it can recover to (any cluster), as select options */
export function sources(d        )                     {
  const out                     = [];
  for (const f of d.fleets) for (const inst of f.instances) for (const dom of inst.domains) {
    if (dom.kind !== "wld") continue;
    out.push([dom.id, `${whereName(d, dom.id)} (every cluster)`]);
    if (dom.clusters.length > 1) for (const c of dom.clusters) out.push([c.id, `  ${whereName(d, c.id)}`]);
  }
  return out;
}
export const targets = (d        )                     => walk(d).map(w => [w.cl.id, whereName(d, w.cl.id)]);
/** where a protection's source is (its first cluster's site) and where it lands */
export function sitesOf(d        , p             ) {
  const S = scopeOf(d, p.from)[0], T = find(d, p.to);
  return { from: S ? siteAt(d, S.fleet, S.inst, S.dom, S.cl) : "", to: T && T.cl ? siteAt(d, T.fleet, T.inst , T.dom , T.cl) : "" };
}

/** One vCenter's Protection and Recovery servers: the domain, the management cluster that runs its vCenter (and the appliances), the
 *  vCenters on the other side (each a site pair), the VMs across them, servers needed (one per pair, more past 5,000 VMs a pair), and
 *  the scale-out appliances beyond the first. */
                                                                                                                            
/** pv: protected VMs per protection (the previous pass's, for "all"); the appliances follow the protections' vCenter pairs */
export function pnrPlan(d        , pv                         = {})          {
  const pairs = new Map                             ();
  const bump = (a        , b        , n        ) => { const m = pairs.get(a) || new Map                (); pairs.set(a, m); m.set(b, (m.get(b) || 0) + n); };
  for (const p of drOf(d).protections) {
    const S = scopeOf(d, p.from), T = find(d, p.to); if (!S.length || !T || !T.cl) continue;
    const src = S[0].dom.id, tgt = T.dom .id; if (src === tgt) continue;
    const n = Math.max(0, p.vms ?? pv[p.id] ?? 0);
    bump(src, tgt, n); bump(tgt, src, n);
  }
  const out          = [];
  for (const [domId, m] of pairs) {
    const w = find(d, domId); if (!w || !w.inst) continue;
    const mg = w.inst.domains[0]?.clusters[0]; if (!mg) continue;
    const servers = [...m.values()].reduce((a, v) => a + Math.max(1, Math.ceil(v / PNR.vmsPerServer)), 0);
    out.push({ domId, mgmtCl: mg.id, partners: [...m.keys()], vms: [...m.values()].reduce((a, v) => a + v, 0), servers, scaleOut: Math.max(0, servers - 1) });
  }
  return out;
}

/** Clusters whose hosts get a vSphere Replication network of their own (a VMkernel adapter for replication traffic): the protected
 *  and recovery clusters of vSphere Replication protections, when the design keeps that traffic on its own network. */
export function vrClusters(d        )              {
  const D = drOf(d), out = new Set        (); if (D.repNet !== "own") return out;
  for (const p of D.protections) if (p.method === "vr") { for (const w of scopeOf(d, p.from)) out.add(w.cl.id); if (find(d, p.to)?.cl) out.add(p.to); }
  return out;
}
