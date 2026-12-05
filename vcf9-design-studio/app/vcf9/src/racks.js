// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Racks as vSAN fault domains, per site. With it on (new designs: Auto), every cluster at the site that isn't stretched, pinned to a
// rack or given fault domains of its own spreads its hosts over the same racks: rack 1 holds fault domain 1 of each cluster, rack 2
// fault domain 2, and so on. Auto takes at least the racks any vSAN cluster there needs to keep its protection with one fault domain to
// spare (Broadcom, vSAN fault domains: engine/knowledge/designer.json faultDomains), and of the counts just above that, the one that
// splits the most clusters evenly (evenRacks); a typed number sets more (or fewer). A cluster with fewer hosts than racks puts one
// host in each rack: each host is then its own fault domain, so vSAN needs no fault domains set.
import designer from "../../engine/knowledge/designer.json" with { type: "json" };
                                                                                
import { walk, siteAt, storageOf, POLICY_DEFAULTS } from "./design.js";

const FD = designer.tables.faultDomains.data;
const PROT                         = { auto: "auto", raid1: "r1", raid5: "r5", raid6: "r6" };

/** The fault domains a vSAN cluster's protection needs (minimum plus one to reprotect), from its hosts and storage policy. */
export function fdNeed(d        , f        , dom         , cl          )         {
  const arch = storageOf(d, cl); if (arch !== "esa" && arch !== "osa") return 0;
  const pol = cl.policy || dom.policy || f.policy || d.policy, v = { ...POLICY_DEFAULTS, ...pol.values }                           ;
  const T = cl.hosts, p = PROT[String(v.protection)] || "auto";
  const k = p !== "auto" ? p : arch === "osa" ? "r1" : T >= 6 ? "r6" : "r5";
  const min = k === "r1" ? FD.min.r1 : k === "r6" ? FD.min.r6 : arch === "osa" ? FD.min.r5osa : p === "r5" && T >= 6 ? FD.min.r6 : FD.min.r5esa;
  return min + FD.recommendedExtra;
}

/** Whether a cluster spreads over its site's fault-domain racks: not stretched, no rack pick, no fault domains of its own, and not an
 *  Edge cluster headed for a dedicated Edge rack. */
export const spreads = (d        , cl          ) => !cl.stretched && cl.rack === undefined && !((cl.fd || 0) >= 3) && !(cl.edge && d.network.edgeRacks);

                                                                                  
/** Each site's fault-domain racks: on or off, Auto or typed, how many, and why. */
export function fdSites(d        )                      {
  const need = new Map                                                     ();
  for (const w of walk(d)) {
    if (!spreads(d, w.cl)) continue;
    const s = siteAt(d, w.fleet, w.inst, w.dom, w.cl), n = Math.min(fdNeed(d, w.fleet, w.dom, w.cl), w.cl.hosts), cur = need.get(s) || { n: 0, who: "", hosts: [] };
    if (!n) continue;
    cur.hosts.push(w.cl.hosts); if (n > cur.n) { cur.n = n; cur.who = w.cl.id; } need.set(s, cur);
  }
  const out = new Map                ();
  for (const s of d.sites) {
    if (s.witness) continue;
    const v = s.fdRacks;
    if (v === 0) { out.set(s.id, { on: false, auto: false, racks: 0, why: "off" }); continue; }
    const auto = v === undefined || v === "auto", N = need.get(s.id), n = auto ? (N ? evenRacks(N.n, N.hosts) : 0) : v          ;
    out.set(s.id, { on: n >= 2, auto, racks: n >= 2 ? n : 0, why: auto ? (n >= 2 ? "what the site's vSAN clusters need" : "no vSAN cluster to spread") : "typed" });
  }
  return out;
}

/** Auto's rack count at a site: at least what its most demanding vSAN cluster needs, and among the next few counts the one that splits the
 *  most clusters evenly (equal hosts in each fault domain, as Broadcom asks), the fewest racks on a tie. A cluster with fewer hosts than
 *  racks puts one host in each rack and needs no fault domains set. */
export function evenRacks(need        , hosts          )         {
  let best = need, worst = Infinity;
  for (let n = need; n <= Math.min(16, need + 8); n++) {
    const uneven = hosts.filter(T => T > n && T % n !== 0).length;
    if (uneven < worst) { worst = uneven; best = n; if (!uneven) break; }
  }
  return best;
}

/** A cluster's vSAN fault domains: its own (Fleet design), else its site's fault-domain racks when it has at least as many hosts as there
 *  are racks; 0 when it has none (one host per rack is the same as no fault domains). */
export function fdOf(d        , f        , inst           , dom         , cl          , sites = fdSites(d))         {
  const arch = storageOf(d, cl); if (arch !== "esa" && arch !== "osa" || cl.stretched) return 0;
  if ((cl.fd || 0) >= 3) return cl.fd ;
  if (!spreads(d, cl)) return 0;
  const S = sites.get(siteAt(d, f, inst, dom, cl));
  return S && S.on && S.racks >= 3 && cl.hosts >= S.racks ? S.racks : 0;
}
