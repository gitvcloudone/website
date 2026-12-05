// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// NSX: each domain's workload connectivity (centralized through an NSX Edge cluster, or distributed without Edges), its transit
// gateway and VPC IP blocks, and each Edge cluster's nodes, size and Tier-0 mode. Pure functions; what isn't chosen follows Broadcom's
// VCF 9.1 design (engine/knowledge/nsx.json): a domain with an Edge cluster is centralized, Tier-0 active/active, two Edge nodes,
// large Edges where VCF Automation runs (VCF-WLDCON-CTGW-RCMD-CFG-022), medium otherwise.
import { NSX } from "../../engine/src/knowledge.js";
                                                         
                                                                     
import { domName, clName, domLabel } from "./design.js";
import { parseCidr } from "./ipv4.js";

                                                     
export const EDGE_SIZES                       = [["medium", "Medium (4 vCPU, 8 GB)"], ["large", "Large (8 vCPU, 32 GB)"], ["xlarge", "Extra large (16 vCPU, 64 GB)"]];
export const CONN                     = [["centralized", "Centralized (NSX Edge cluster)"], ["distributed", "Distributed (no Edges)"]];
export const connLabel = (c        ) => CONN.find(x => x[0] === c)?.[1] || "Not planned yet";
const SRC_SHARE = "VCF 9.1 domain models; Create a New Workload Domain";

const instOf = (f        , dm         ) => f.instances.find(i => i.domains.includes(dm)) ;
/** A domain's NSX Manager. The management domain has its own. A workload domain shares the management domain's (Auto, VCF 9.1), has
 *  its own, or joins another workload domain's own; a choice that no longer works falls back to the management domain's. */
export function nsxMgrOf(f        , dm         )                                                                                    {
  const inst = instOf(f, dm), mg = inst.domains[0];
  if (dm.kind === "mgmt") return { mode: "own", root: dm, auto: false };
  const c = dm.nsxCfg?.mgr;
  if (c === "own") return { mode: "own", root: dm, auto: false };
  if (c && c !== "mgmt") { const t = inst.domains.find(x => x.id === c && x.kind === "wld" && x !== dm && x.nsxCfg?.mgr === "own"); if (t) return { mode: "join", root: t, auto: false }; return { mode: "mgmt", root: mg, auto: false, broken: true }; }
  return { mode: "mgmt", root: mg, auto: !c };
}
/** The domains on one NSX Manager with this one: the NSX Manager's own domain first. */
export const nsxPeers = (f        , dm         ) => { const inst = instOf(f, dm), root = nsxMgrOf(f, dm).root; return [root, ...inst.domains.filter(x => x !== root && nsxMgrOf(f, x).root === root)]; };
const CT = NSX.centralized, EN = NSX.edge;
const SRC = "VCF 9.1 Centralized Connectivity Model";

/** An Edge cluster's settings, with what Broadcom's design gives when the user hasn't chosen. */
export function edgeOf(f        , cl          ) {
  const c = cl.edgeCfg || {};
  const size           = c.size || (f.automation ? "large" : "medium");
  return { nodes: c.nodes || EN.minNodes, size, t0: c.t0 || "aa"               , sizeAuto: !c.size,
    sizeWhy: f.automation ? "large: VCF Automation runs in this fleet (VCF-WLDCON-CTGW-RCMD-CFG-022)" : "medium" };
}
/** A domain's connectivity, transit gateway mode and VPC blocks. Centralized goes through its own Edge cluster or, VCF 9.1, the Edges
 *  of a domain on the same NSX Manager (via). Auto: its own Edges, else the Edges of a domain on its NSX Manager (the NSX Manager's own
 *  domain first), else nothing yet; a workload domain without a north/south path is flagged. */
export function connOf(f        , dm         ) {
  const c = dm.nsxCfg || {}, hasEdge = dm.clusters.some(x => x.edge), peers = nsxPeers(f, dm).filter(x => x !== dm && x.clusters.some(y => y.edge));
  let conn                                     = "", via                     , bad = false;
  if (c.conn === "distributed") conn = "distributed";
  else if (c.conn === "centralized") conn = "centralized";
  else if (c.conn && c.conn.startsWith("via:")) { via = peers.find(x => x.id === c.conn .slice(4)); conn = "centralized"; if (!via) bad = true; }
  else if (hasEdge) conn = "centralized";
  else if (peers.length) { conn = "centralized"; via = peers[0]; }
  return { conn, via, bad, connAuto: !c.conn, hasEdge, peers, tgwHa: c.tgwHa || (f.automation ? "as" : "aa")               , tgwAuto: !c.tgwHa, ext: c.ext || "", priv: c.priv || "" };
}
export const haLabel = (x        ) => x === "as" ? "Active/standby" : "Active/active";

/** The NSX checks, with the design's checks. */
export function nsxChecks(d        )            {
  const w            = [];
  // repeated notes become one line each: the domains still needing an external IP block, and the domains on each shared NSX Manager
  const noExt           = [], shared = new Map                  ();
  d.fleets.forEach((f, fi) => f.instances.forEach((inst, ii) => inst.domains.forEach(dm => {
    const nm = domLabel(d, f, ii, dm), C = connOf(f, dm); void fi;
    if (C.bad) w.push({ lvl: "crit", t: `${nm}: the Edges it was set to use are no longer on its NSX Manager. Choose its connectivity again.` });
    else if (C.conn === "centralized" && !C.hasEdge && !C.via) w.push({ lvl: "crit", t: `${nm}: centralized connectivity needs an NSX Edge cluster: mark one of its clusters as an Edge cluster, use the Edges of a domain on its NSX Manager, or choose distributed (VCF-WLDCON-CTGW-REQD-CFG-002).` });
    if (dm.kind === "wld" && !C.conn) w.push({ lvl: "warn", t: `${nm}: no north/south path: add an Edge cluster, share an NSX Manager with a domain that has one, or choose distributed connectivity in the NSX card.` });
    if (dm.kind === "wld") { const M = nsxMgrOf(f, dm);
      if (M.broken) w.push({ lvl: "warn", t: `${nm}: the NSX Manager it was set to join no longer has one of its own; it uses the management domain's.` });
      if (M.mode !== "own") { const k = domLabel(d, f, ii, M.root), l = shared.get(k) || []; l.push(nm); shared.set(k, l); } }
    if (C.conn === "centralized" && f.automation && C.tgwHa === "aa") w.push({ lvl: "crit", t: `${nm}: VCF Automation All Apps organizations need the transit gateway in active/standby (${SRC}).` });
    dm.clusters.forEach((cl, ci) => {
      if (!cl.edge) return;
      const E = edgeOf(f, cl), cn = clName(f, fi, ii, dm, ci);
      if (E.t0 === "as" && E.nodes > CT.asMaxNodes) w.push({ lvl: "crit", t: `${cn}: an active/standby Tier-0 runs on ${CT.asMaxNodes} Edge nodes, not ${E.nodes}.` });
      if (E.t0 === "as") w.push({ lvl: "info", t: `${cn}: Tier-0 active/standby: needed for stateful services; Broadcom recommends active/active otherwise (VCF-WLDCON-CTGW-RCMD-CFG-001).` });
      if (f.automation && E.size === "medium") w.push({ lvl: "warn", t: `${cn}: medium Edges where VCF Automation runs; Broadcom recommends large or extra large (VCF-WLDCON-CTGW-RCMD-CFG-022).` });
      if (C.conn === "distributed") w.push({ lvl: "info", t: `${cn}: an Edge cluster in a domain with distributed connectivity serves stateful north/south services such as NAT.` });
    });
    if (!C.conn) return;
    if (C.ext) { const p = parseCidr(C.ext); if (p && p.prefix > CT.externalPrefix) w.push({ lvl: "warn", t: `${nm}: external IP block ${C.ext} is smaller than the /${CT.externalPrefix} Broadcom prefers (VCF-WLDCON-CTGW-REQD-CFG-004).` }); }
    else noExt.push(nm);
    if (C.priv) { const p = parseCidr(C.priv); if (p && p.prefix > NSX.distributed.privatePrefix) w.push({ lvl: "warn", t: `${nm}: private transit gateway block ${C.priv} is smaller than the /${NSX.distributed.privatePrefix} Broadcom prefers.` }); }
  })));
  const list = (x          ) => x.join(", ").replace(/, ([^,]*)$/, " and $1");
  for (const [root, doms] of shared) w.push({ lvl: "info", t: `${list(doms)} share${doms.length === 1 ? "s" : ""} ${root}'s NSX Manager (and can share its Edge clusters): upgrades and patches of that NSX Manager affect every domain on it (${SRC_SHARE}).` });
  if (noExt.length) w.push({ lvl: "info", t: `The VPC external IP block (enterprise routable) is still needed for ${list(noExt)}. Set it in NSX.` });
  return w;
}
