// NSX: each domain's workload connectivity (centralized through an NSX Edge cluster, or distributed without Edges), its transit
// gateway and VPC IP blocks, and each Edge cluster's nodes, size and Tier-0 mode. Pure functions; what isn't chosen follows Broadcom's
// VCF 9.1 design (engine/knowledge/nsx.json): a domain with an Edge cluster is centralized, Tier-0 active/active, two Edge nodes,
// large Edges where VCF Automation runs (VCF-WLDCON-CTGW-RCMD-CFG-022), medium otherwise.
import { NSX } from "../../engine/src/knowledge.ts";
import type { Warning } from "../../engine/src/types.ts";
import type { Design, FleetD, DomainD, ClusterD } from "./design.ts";
import { fleetName, domName, clName } from "./design.ts";
import { parseCidr } from "./ipv4.ts";

export type EdgeSize = "medium" | "large" | "xlarge";
export const EDGE_SIZES: [EdgeSize, string][] = [["medium", "Medium (4 vCPU, 8 GB)"], ["large", "Large (8 vCPU, 32 GB)"], ["xlarge", "Extra large (16 vCPU, 64 GB)"]];
export const CONN: [string, string][] = [["centralized", "Centralized (NSX Edge cluster)"], ["distributed", "Distributed (no Edges)"]];
export const connLabel = (c: string) => CONN.find(x => x[0] === c)?.[1] || "Not planned yet";
const CT = NSX.centralized, EN = NSX.edge;
const SRC = "VCF 9.1 Centralized Connectivity Model";

/** An Edge cluster's settings, with what Broadcom's design gives when the user hasn't chosen. */
export function edgeOf(f: FleetD, cl: ClusterD) {
  const c = cl.edgeCfg || {};
  const size: EdgeSize = c.size || (f.automation ? "large" : "medium");
  return { nodes: c.nodes || EN.minNodes, size, t0: c.t0 || "aa" as "aa" | "as", sizeAuto: !c.size,
    sizeWhy: f.automation ? "large: VCF Automation runs in this fleet (VCF-WLDCON-CTGW-RCMD-CFG-022)" : "medium" };
}
/** A domain's connectivity, transit gateway mode and VPC blocks. With an Edge cluster it's centralized unless chosen otherwise;
 *  without one it isn't planned until chosen (VPC connectivity is set up after the domain is deployed). */
export function connOf(f: FleetD, dm: DomainD) {
  const c = dm.nsxCfg || {}, hasEdge = dm.clusters.some(x => x.edge);
  const conn: "" | "centralized" | "distributed" = c.conn || (hasEdge ? "centralized" : "");
  return { conn, connAuto: !c.conn, hasEdge, tgwHa: c.tgwHa || (f.automation ? "as" : "aa") as "aa" | "as", tgwAuto: !c.tgwHa, ext: c.ext || "", priv: c.priv || "" };
}
export const haLabel = (x: string) => x === "as" ? "Active/standby" : "Active/active";

/** The NSX checks, with the design's checks. */
export function nsxChecks(d: Design): Warning[] {
  const w: Warning[] = [];
  d.fleets.forEach((f, fi) => f.instances.forEach((inst, ii) => inst.domains.forEach(dm => {
    const nm = `${d.fleets.length > 1 ? fleetName(f, fi) + " · " : ""}${domName(f, ii, dm)}`, C = connOf(f, dm);
    if (C.conn === "centralized" && !C.hasEdge) w.push({ lvl: "crit", t: `${nm}: centralized connectivity needs an NSX Edge cluster; mark one of its clusters as an Edge cluster, or choose distributed (VCF-WLDCON-CTGW-REQD-CFG-002).` });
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
    else w.push({ lvl: "info", t: `${nm}: the VPC external IP block (enterprise routable) is still needed.` });
    if (C.priv) { const p = parseCidr(C.priv); if (p && p.prefix > NSX.distributed.privatePrefix) w.push({ lvl: "warn", t: `${nm}: private transit gateway block ${C.priv} is smaller than the /${NSX.distributed.privatePrefix} Broadcom prefers.` }); }
  })));
  return w;
}
