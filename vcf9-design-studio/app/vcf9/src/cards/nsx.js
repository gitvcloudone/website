// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// NSX: each domain's workload connectivity (centralized through an NSX Edge cluster, or distributed without Edges), its transit
// gateway and VPC IP blocks; each Edge cluster's nodes, size and Tier-0 mode. What isn't chosen follows Broadcom's VCF 9.1 design
// (vcf9/src/nsx.ts). Edge clusters are marked in the Fleet design card.
                                     
import { frame, textIn, selectIn, numIn, esc, tip, button } from "../ui.js";
import { domName, clName, newPlan, domLabel } from "../design.js";
import { edgeOf, connOf, nsxMgrOf, EDGE_SIZES } from "../nsx.js";
import { layout } from "../network.js";
import { plan } from "../ipplan.js";
import { fedsOf, nsxManagers, gmInstances, GM_SIZES } from "../federation.js";

export const nsx       = {
  id: "nsx", title: "NSX",
  render: (v) => {
    const d = v.d, P = { ...newPlan(), ...d.plan }, many = d.fleets.length > 1, doms           = [], edges           = [];
    const bgp = new Map(P.skip ? [] : plan(d, v.r, layout(d, v.r)).bgp.map(b => [b.clusterId, b]));
    d.fleets.forEach((f, fi) => f.instances.forEach((inst, ii) => inst.domains.forEach(dm => {
      const C = connOf(f, dm), M = nsxMgrOf(f, dm), nm = domLabel(d, f, ii, dm), dn = (x           ) => domName(f, ii, x);
      const auto = C.hasEdge ? "Auto: its own Edges" : C.via ? `Auto: ${dn(C.via)}'s Edges` : "Auto: none yet";
      const cur = C.connAuto ? "" : dm.nsxCfg .conn ;
      const connOpts                     = [["", auto], ["centralized", "Its own Edge cluster"], ...C.peers.map(p => [`via:${p.id}`, `${dn(p)}'s Edges`]                    ),
        ...(cur.startsWith("via:") && C.bad ? [[cur, "Edges no longer on its NSX Manager"]                    ] : []), ["distributed", "Distributed (no Edges)"]];
      const owners = inst.domains.filter(x => x.kind === "wld" && x !== dm && x.nsxCfg?.mgr === "own");
      const mgrSel = dm.kind === "wld" ? selectIn("NSX Manager", dm.id, "nsxCfg.mgr", dm.nsxCfg?.mgr || "", [["", `Auto: ${dn(inst.domains[0])}'s`], ["mgmt", `${dn(inst.domains[0])}'s`], ["own", "Its own"], ...owners.map(o => [o.id, `${dn(o)}'s`]                    ),
        ...(M.broken ? [[dm.nsxCfg .mgr , "No longer available"]                    ] : [])], { aria: `${nm} NSX Manager`, cls: dm.nsxCfg?.mgr ? "ovr" : "",
        tip: "VCF 9.1: a workload domain can join the management domain's NSX Manager, or another workload domain's, and share its Edge clusters. Its own NSX Manager adds three appliances. Upgrades and patches of a shared NSX Manager affect every domain on it." }) : "";
      doms.push(`<div class="nsxrow"><b>${esc(nm)}</b><div class="grid">
        ${mgrSel}
        ${selectIn("Connectivity", dm.id, "nsxCfg.conn", cur, connOpts, { aria: `${nm} connectivity`, cls: C.connAuto ? "" : "ovr", tip: "North/south through its own Edge cluster, or the Edges of a domain on the same NSX Manager; distributed runs the transit gateway on the hosts. Auto: its own Edges, else the Edges of a domain on its NSX Manager." })}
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
          ${(() => { const b = bgp.get(cl.id), o = P.bgp[cl.id] || {}; if (!b) return "";
            const asnIn = (f                   , lbl        , ph        , t        ) => `<label class="f"><span>${lbl}${tip(t)}</span><input type="number" data-id="plan" data-key="bgp" data-t="bgp" data-cl="${esc(cl.id)}" data-f="${f}" value="${o[f] ?? ""}" placeholder="${ph}"${o[f] !== undefined ? ` class="ovr"` : ""} aria-label="${esc(`${cn} ${lbl}`)}"></label>`;
            return asnIn("asn", "NSX ASN", b.asn, "Empty: the first NSX ASN plus one for each Edge cluster before this one.") + asnIn("peerAsn", "Top-of-rack ASN", b.peerAsn, "Empty: from the site's first ToR ASN in Sites and network (and the rack, with one ToR ASN per rack)."); })()}
        </div>${(() => { const users = inst.domains.filter(x => x !== dm && connOf(f, x).via === dm); return users.length ? `<p class="hint" style="margin:4px 0 0">Also used by ${esc(users.map(dn).join(", "))}.</p>` : ""; })()}</div>`);
      });
    })));
    return frame("nsx", "NSX", "", `
      ${bgp.size ? `<div class="grid">${numIn("First NSX ASN", "plan", "asn.nsx", P.asn.nsx, { min: 1, step: 1, t: "int", tip: "Each Edge cluster's Tier-0 takes the next number unless set below. Private ASNs: 64512 to 65534 or 4200000000 to 4294967294." })}</div>` : ""}
      <h3 class="sub" style="margin:0">NSX Manager and connectivity${tip("Centralized: VPCs reach the physical network through an NSX Edge cluster's Tier-0 gateway (needed for every stateful service). Distributed: the transit gateway runs on the hosts over a routable VLAN, no Edges; Edges are still needed for stateful north/south services such as NAT. VCF 9.1 workload connectivity design.")}</h3>
      ${doms.join("")}
      <h3 class="sub" style="margin:0">Edge clusters${tip("Two or more Edge nodes per Edge cluster, each on its own host. An active/active Tier-0 (Broadcom's recommendation) scales to eight; active/standby, needed for stateful services, runs on two. Edge VMs count against their cluster's capacity.")}</h3>
      ${edges.length ? edges.join("")
        : `<p class="hint" style="margin:0">No Edge clusters. Mark a cluster as an Edge cluster in Fleet design to give a domain centralized connectivity.</p>`}
      ${bgp.size ? `<p class="hint" style="margin:0">Each Tier-0 peers with both top-of-rack switches over its two uplink VLANs, with BFD. The IP and DNS plan panel lists the peer addresses.</p>` : ""}
      ${federationHtml(v)}`);
  },
};

/** NSX Federation: each federation's locations (NSX Managers in different VCF instances), its Global Manager clusters and their size */
function federationHtml(v                                  ) {
  const d = v.d, M = nsxManagers(d), I = gmInstances(d), F = fedsOf(d), insts = new Set(M.map(m => m.inst.id));
  const blocks = F.map((x, k) => {
    const nm = x.name?.trim() || `Federation ${k + 1}`;
    const locs = M.map(m => `<label class="toggle"><input type="checkbox" data-id="${esc(x.id)}" data-key="member.${esc(m.domId)}" data-t="bool"${x.members.includes(m.domId) ? " checked" : ""}> ${esc(m.label)}</label>`).join("");
    return `<div class="hostcard drprot" data-row="${esc(x.id)}"><div class="row" style="justify-content:space-between;gap:8px"><b>${esc(nm)}</b><span class="hint">${x.members.length} location${x.members.length === 1 ? "" : "s"}</span><button type="button" class="link" data-remove="${esc(x.id)}" aria-label="Remove ${esc(nm)}">Remove</button></div>
      <div class="grid">
        ${textIn("Name", x.id, "name", x.name || "", { placeholder: nm, max: 40 })}
        ${selectIn("Global Manager size", x.id, "size", x.size, GM_SIZES, { tip: "The Global Manager nodes are NSX Manager appliances in the Global Manager role. Pick the form factor for the federation's scale (Broadcom: check the configuration maximums; VCF-NSX-GM-RCMD-CFG-002)." })}
        ${selectIn("Global Manager (active)", x.id, "active", x.active, [...(x.active ? [] : [["", "Choose an instance"]                    ]), ...I], { tip: "Three Global Manager nodes and a cluster address on the VM management network of this instance's management domain (VCF-NSX-GM-RCMD-CFG-001, 003, 005)." })}
        ${selectIn("Standby Global Manager", x.id, "standby", x.standby || "", [["", "None"], ...I], { tip: "A second cluster of three in another VCF instance, so global management survives losing the first (VCF-NSX-GM-RCMD-CFG-008)." })}
      </div>
      <div><span class="hint">Locations (NSX Managers; workload domains sharing one are one location)</span><div class="row" style="gap:4px 14px;flex-wrap:wrap">${locs}</div></div></div>`;
  }).join("");
  const can = insts.size >= 2;
  return `<h3 class="sub" style="margin:0">NSX Federation${tip("Joins NSX Managers in different VCF instances under one Global Manager, for gateways, segments and security that span locations. Each location needs an Edge cluster with remote tunnel endpoints (RTEPs) for stretched networks. VCF 9.1: NSX Federation.")}</h3>
    ${blocks ? `<div class="hosts drprots">${blocks}</div>` : `<p class="hint" style="margin:0">${can ? "None. Add one to stretch networks and security across VCF instances." : "Needs two or more VCF instances (Fleet design)."}</p>`}
    ${can ? `<div class="row">${button("+ Federation", { "data-op": JSON.stringify({ op: "add", kind: "federation" }) })}</div>` : ""}`;
}
