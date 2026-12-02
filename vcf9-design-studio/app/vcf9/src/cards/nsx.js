// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// NSX: each domain's workload connectivity (centralized through an NSX Edge cluster, or distributed without Edges), its transit
// gateway and VPC IP blocks; each Edge cluster's nodes, size and Tier-0 mode. What isn't chosen follows Broadcom's VCF 9.1 design
// (vcf9/src/nsx.ts). Edge clusters are marked in the Fleet design card.
                                     
import { frame, textIn, selectIn, numIn, esc, tip } from "../ui.js";
import { domName, clName, fleetName } from "../design.js";
import { edgeOf, connOf, CONN, EDGE_SIZES } from "../nsx.js";

export const nsx       = {
  id: "nsx", title: "NSX",
  render: (v) => {
    const d = v.d, many = d.fleets.length > 1, doms           = [], edges           = [];
    d.fleets.forEach((f, fi) => f.instances.forEach((inst, ii) => inst.domains.forEach(dm => {
      const C = connOf(f, dm), nm = `${many ? fleetName(f, fi) + " · " : ""}${domName(f, ii, dm)}`;
      const auto = C.hasEdge ? "Auto: centralized (Edge cluster)" : "Not planned yet";
      doms.push(`<div class="nsxrow"><b>${esc(nm)}</b><div class="grid">
        ${selectIn("Connectivity", dm.id, "nsxCfg.conn", C.connAuto ? "" : C.conn, [["", auto], ...CONN], { aria: `${nm} connectivity`, cls: C.connAuto ? "" : "ovr" })}
        ${C.conn === "centralized" ? selectIn("Transit gateway", dm.id, "nsxCfg.tgwHa", C.tgwAuto ? "" : C.tgwHa, [["", `Auto: ${f.automation ? "active/standby" : "active/active"}`], ["aa", "Active/active"], ["as", "Active/standby"]], { aria: `${nm} transit gateway`, cls: C.tgwAuto ? "" : "ovr", tip: "Active/standby is required for VCF Automation All Apps organizations and vSphere Supervisor." }) : ""}
        ${C.conn ? textIn("External IP block", dm.id, "nsxCfg.ext", C.ext, { placeholder: C.conn === "distributed" ? "from the external VLAN" : "a.b.c.d/24", max: 20, aria: `${nm} external IP block`, tip: "Enterprise routable, a /24 or larger preferred: VPC public subnets, NAT and load balancer addresses." }) : ""}
        ${C.conn ? textIn("Private transit gateway block", dm.id, "nsxCfg.priv", C.priv, { placeholder: "172.16.0.0/16", max: 20, aria: `${nm} private transit gateway block`, tip: "Non-routable, a /23 or larger preferred, for traffic between VPCs." }) : ""}
      </div></div>`);
      dm.clusters.forEach((cl, ci) => {
        if (!cl.edge) return;
        const E = edgeOf(f, cl), cn = clName(f, fi, ii, dm, ci);
        edges.push(`<div class="nsxrow"><b>${esc(cn)}</b> <span class="hint">${esc(nm)}</span><div class="grid">
          ${numIn("Edge nodes", cl.id, "edgeCfg.nodes", E.nodes, { min: 2, max: E.t0 === "as" ? 2 : 8, step: 1, t: "int", aria: `${cn} Edge nodes` })}
          ${selectIn("Size", cl.id, "edgeCfg.size", E.sizeAuto ? "" : E.size, [["", `Auto (${E.sizeWhy.split(":")[0]})`], ...EDGE_SIZES], { aria: `${cn} Edge size`, cls: E.sizeAuto ? "" : "ovr" })}
          ${selectIn("Tier-0", cl.id, "edgeCfg.t0", E.t0, [["aa", "Active/active"], ["as", "Active/standby"]], { aria: `${cn} Tier-0` })}
        </div></div>`);
      });
    })));
    return frame("nsx", "NSX", "", `
      <h3 class="sub" style="margin:0">Workload connectivity${tip("Centralized: VPCs reach the physical network through an NSX Edge cluster's Tier-0 gateway (needed for every stateful service). Distributed: the transit gateway runs on the hosts over a routable VLAN, no Edges; Edges are still needed for stateful north/south services such as NAT. VCF 9.1 workload connectivity design.")}</h3>
      ${doms.join("")}
      <h3 class="sub" style="margin:0">Edge clusters${tip("Two or more Edge nodes per Edge cluster, each on its own host. An active/active Tier-0 (Broadcom's recommendation) scales to eight; active/standby, needed for stateful services, runs on two. Edge VMs count against their cluster's capacity.")}</h3>
      ${edges.length ? edges.join("")
        : `<p class="hint" style="margin:0">No Edge clusters. Mark a cluster as an Edge cluster in Fleet design to give a domain centralized connectivity.</p>`}`);
  },
};
