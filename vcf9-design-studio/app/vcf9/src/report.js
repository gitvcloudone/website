// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The design document: one content model (the shape the guided app's HLD uses), rendered as Word, PDF (print) and on screen by the
// shared exporters in studio/src/export, and the same figures as an Excel workbook. Pure functions; the page adds the diagram pictures.
import { witnessText } from "./witness.js";
import { kitLines } from "./components/catalog.js";
                                                       
import { SOURCES, STORAGE_PROTOCOLS } from "../../engine/src/knowledge.js";
import { hwText } from "../../engine/src/hardware.js";
import designer from "../../engine/knowledge/designer.json" with { type: "json" };
                                                                   
                                                             
import { fmt } from "./ui.js";
                                          
import { fleetName, instName, domName, arrayName, clName, siteTorAsn, domLabel, arraySite, arrayPorts, storageOf, MEMTIER, walk } from "./design.js";
import { connOf, edgeOf, connLabel, haLabel, EDGE_SIZES, nsxMgrOf } from "./nsx.js";
import { INSTALLER_SOURCE } from "./installer.js";
                                          
                                              
import { PHYS } from "./network.js";
import { plan } from "./ipplan.js";
                                           
import { newPlan, drOf, CONTROLLERS } from "./design.js";
import { POLICY_FIELDS } from "./cards/policy.js";
import { fedsOf, nsxManagers, gmInstances, GM_SIZES } from "./federation.js";
import { hcxOf, hcxDomains, pairName, neCount } from "./hcx.js";
import { HCX9 } from "../../engine/src/knowledge.js";
import { idOf, kindOf, IDENTITY, scopeLabel, accessLabel } from "./identity.js";

export const TOOL = "VCF Design Studio";
export const DISCLAIMER = "VCF Design Studio is an independent tool by vCloudOne. It is not an official Broadcom tool and is not affiliated with, endorsed by or supported by Broadcom. Results are estimates from public Broadcom documentation and the inputs given. Validate every design against current Broadcom documentation and confirm licensing with your Broadcom account team. VMware, VCF and vSAN are trademarks of Broadcom.";
export const BRAND = {
  mark: [{ text: "vCloud", color: "#0f1923" }, { text: "One", color: "#ff9900" }],
  credit: "Created with VCF Design Studio on",
  link: { text: "vCloudOne.com", url: "https://vcloudone.com/" },
  cover: `Created with VCF Design Studio on vCloudOne.com. ${DISCLAIMER}`,
};

const nf = (x        , dp = 0) => isFinite(x) ? fmt(x, dp) : "no limit";
const p = (text        )        => ({ t: "p", text });
const list = (items          )        => ({ t: "list", items });
const table = (head          , rows                       , num           = [])        => ({ t: "table", head, rows: rows.map(r => r.map(c => typeof c === "number" ? nf(c) : String(c))), num });
const sec = (id        , title        , blocks         )          => ({ id, title, blocks });
const PROT                         = { auto: "Auto", raid1: "RAID-1", raid5: "RAID-5", raid6: "RAID-6" };

/** Every source the design rests on: the knowledge tables with their check dates, plus the policy library. */
export function sources()           {
  const des = Object.entries(designer.tables                                                                        ).filter(([, t]) => t.source).map(([, t]) => `${t.source}${t.url ? ` (${t.url})` : ""}, checked ${t.verified}`);
  return [...SOURCES.map(s => `${s.source}${s.url ? ` (${s.url})` : ""}, checked ${s.verified}`), ...des, "Sizing policies: assets/policies.js (built-ins with their sources), checked 2026-12-01", INSTALLER_SOURCE];
}

export function buildReport(d        , r        , L           , today        )      {
  const cl = r.clusters, a = r.avgVm, wl = cl.filter(c => c.kind === "wld");
  const summary = `${nf(r.hosts)} hosts in ${r.fleets.length} fleet${r.fleets.length === 1 ? "" : "s"} and ${cl.length} clusters hold ${nf(r.vmsWld)} VMs of ${a.vcpu} vCPU, ${nf(a.ram)} GiB RAM and ${nf(a.stor)} GiB storage in workload domains, after VCF management, HA spares and the storage policy. ${r.limiter !== "–" ? `Most workload hosts are limited by ${r.limiter === "Storage" ? "storage" : r.limiter}.` : ""} ${r.vmsKept ? `Recovery clusters keep room for ${nf(r.vmsKept)} more VMs for disaster recovery. ` : ""}The design needs ${nf(r.lic.licCores)} VCF cores.`;
  const crit = r.warnings.filter(w => w.lvl === "crit"), warn = r.warnings.filter(w => w.lvl === "warn");
  const P = d.policy;
  const pol = POLICY_FIELDS.map(f => [f.label, String(P.values[f.k])]).concat([["vSAN storage policy", PROT[String(P.values.protection)] || String(P.values.protection)]]);
  const pol2             = []; for (let i = 0; i < pol.length; i += 2) pol2.push([...pol[i], ...(pol[i + 1] || ["", ""])]);
  const fleets = d.fleets.flatMap((f, fi) => f.instances.flatMap((inst, ii) => inst.domains.map((dm, di) => {
    const cs = cl.filter(c => c.domId === dm.id);
    return [di === 0 && ii === 0 ? `${fleetName(f, fi)} (${r.fleets[fi].profile})` : "", di === 0 ? instName(inst, ii) : "", domName(f, ii, dm), dm.kind === "mgmt" ? "Management" : "Workload",
      cs.length, cs.reduce((q, c) => q + c.hosts, 0), dm.policy ? dm.policy.name : f.policy ? `${f.policy.name} (fleet)` : `${P.name} (global)`];
  })));
  const clRows = cl.map(c => [c.name, c.domain, c.hostType, c.hosts, c.storage, c.protection + (c.protBelow ? ` (below policy: ${c.protBelow})` : ""), c.vsan ? nf(c.usableTiB, 1) : "–", c.policy.pol.name]);
  const capRows = cl.map(c => [c.name, c.hosts, c.cores, nf(c.ramGiB), nf(c.mgmt.vcpu), nf(c.mgmt.ram), c.vms, nf(c.by.cpu), nf(c.by.ram), c.vsan ? nf(c.by.stor) : "–", c.limiter]);
  const hw = d.hostTypes.filter(h => cl.some(c => c.hostTypeId === h.id)).map(h => [h.name, hwText(h), `${h.nics} × ${h.nicGbps} GbE`, cl.filter(c => c.hostTypeId === h.id).reduce((q, c) => q + c.hosts, 0)]);
  const arrs = r.arrays.map(x => { const a = d.arrays.find(y => y.id === x.id) , P = STORAGE_PROTOCOLS[a.protocol];
    return [x.name, d.sites.find(s => s.id === arraySite(d, a))?.name || "", x.protocol, P.ip ? `Ethernet fabric, ${arrayPorts(a)} data interfaces in each IP storage network` : `FC SAN A and B, ${arrayPorts(a)} ports`, P.vcfCreates ? "VCF builds it" : "Build in vSphere, then converge or import", x.clusters.join(", ") || "–", nf(x.usedTiB, 1), x.usableTiB ? `${nf(x.effectiveTiB, 1)} (${nf(x.usableTiB)} usable × ${x.reduction}:1)` : "not entered", a.controllers ? CONTROLLERS[a.controllers] : "To be defined"]; });
  const supp = cl.flatMap(c => (c.ext || []).map(x => [c.name, arrayName(d.arrays.find(z => z.id === x.array) || { name: "" }), nf(x.tib, 1)]));
  const racks = L.sites.flatMap(s => s.racks.map(k => [s.name || "–", k.name, k.hosts, `${k.u} of ${k.free}U`, k.segs.map(g => `${g.cluster}${g.fd ? ` (FD ${g.fd})` : ""}: ${g.hosts}`).join("; ")]));
  // each site's fabric and racks
  const kitText = (k           ) => kitLines(k).map(x => `${x.count > 1 ? `${x.count} × ` : ""}${x.name.toLowerCase()}${x.u !== 1 ? ` (${x.u}U each)` : ""}`).join(", ") || "nothing";
  const siteRows = L.sites.map(s => [s.name || "–", s.label + (s.auto ? " (Auto)" : ""), s.racks.length, `${s.rack.u}U, ${s.rack.kept}U for ${kitText(s.kit)}`, s.rack.budgetW ? `${s.rack.budgetW / 1000} kW (${s.rack.kitW.toLocaleString("en-US")} W for the rack kit${s.rack.kitUnknown ? ", a component without a power figure" : ""})` : "Not set", s.rack.hosts || "Auto", s.fdRacks ? `${s.fdRacks} racks` : "Off"]);
  const lic = r.fleets.map((f, fi) => { const cs = cl.filter(c => c.fleet === fi); return [f.name, f.hosts, cs.reduce((q, c) => q + c.cores, 0), cs.reduce((q, c) => q + c.licCores, 0), nf(cs.reduce((q, c) => q + (c.vsan ? c.rawTiB : 0), 0), 1)]; });
  const mgmt = cl.flatMap(c => c.mgmt.items.map((i, j) => [j === 0 ? c.name : "", i.name, nf(i.vcpu), nf(i.ram), nf(i.disk)]));
  return {
    tool: TOOL, title: "VCF design", customer: d.project.customer || "Customer", site: "", version: "VCF 9.1", date: today, status: "Draft for review", brand: BRAND, summary,
    cover: [["VCF version", "9.1"], ["Date", today], ["Status", "Draft for review"], ["Design", `${nf(r.hosts)} hosts · ${r.fleets.length} fleet${r.fleets.length === 1 ? "" : "s"} · ${cl.length} clusters`]],
    sections: [
      sec("summary", "Executive summary", [p(summary), list([
        `Fleets: ${r.fleets.map(f => `${f.name}, ${nf(f.hosts)} hosts, ${f.instances} instance${f.instances === 1 ? "" : "s"}, ${f.domains} domains, deployment profile ${f.profile}`).join("; ")}.`,
        `Workload domains: ${nf(wl.reduce((q, c) => q + c.hosts, 0))} hosts in ${wl.length} clusters; management domains: ${nf(cl.filter(c => c.kind === "mgmt").reduce((q, c) => q + c.hosts, 0))} hosts, with room for ${nf(r.vmsMgmt)} more average VMs.`,
        `Licensing: ${nf(r.lic.licCores)} VCF cores (${nf(r.lic.physCores)} physical); vSAN raw ${nf(r.lic.rawVsan, 1)} TiB against ${nf(r.lic.entitled)} TiB included${r.lic.addOnTiB ? `, so ${nf(r.lic.addOnTiB)} TiB of vSAN capacity to add` : ""}.`,
        `Network: ${L.label}, ${L.racks} rack${L.racks === 1 ? "" : "s"}${L.sites.length > 1 ? " over two sites" : ""}.`,
        crit.length ? `${crit.length} check${crit.length === 1 ? "" : "s"} to fix before this design is complete (see Checks).` : `No blocking checks${warn.length ? `; ${warn.length} to review` : ""}.`,
      ]), ...(d.project.notes ? [p(`Notes: ${d.project.notes}`)] : [])]),
      sec("assumptions", "Sizing policy and assumptions", [p(`Global sizing policy: ${P.name}. Fleets, domains and clusters can use their own; the cluster table names each cluster's. Capacity is counted in average VMs of ${a.vcpu} vCPU, ${nf(a.ram)} GiB RAM and ${nf(a.stor)} GiB storage.`),
        table(["Setting", "Value", "Setting", "Value"], pol2)]),
      sec("hardware", "Hardware", [table(["Host type", "Specification", "Ethernet", "Hosts"], hw, [3]), ...tierBlock(d, cl)]),
      sec("fleet", "Fleet, instance and domain design", [p("Each VCF instance's management domain runs its management appliances, and the vCenter and NSX Manager of each of its workload domains. The first instance of a fleet also runs the fleet's management components."),
        table(["Fleet", "Instance", "Domain", "Type", "Clusters", "Hosts", "Sizing policy"], fleets, [4, 5]), table(["Cluster", "Domain", "Host type", "Hosts", "Principal storage", "Protection", "vSAN usable TiB", "Sizing policy"], clRows, [3, 6])]),
      identitySection(d),
      sec("storage", "Storage design", [
        p("vSAN usable capacity is after the storage policy, the free-space reserve and one host's (or one fault domain's) rebuild reserve, with the policy's space efficiency."),
        ...(arrs.length ? [table(["External storage", "Site", "Protocol", "Connection", "As principal storage", "Clusters", "TiB taken", "Effective TiB", "Controllers"], arrs, [6, 7]),
          p(multipathing(d)),
          p("Each storage system is at one site and serves clusters there. IP storage (NFS, iSCSI, NVMe over TCP) runs over the Ethernet fabric on each domain's IP storage network, with jumbo frames end to end; Fibre Channel storage is on a SAN with two fabrics, A and B, and has no IP networks in this plan.")] : [p("No external storage systems.")]),
        ...(supp.length ? [table(["Cluster", "External datastore on", "TiB"], supp, [2])] : []),
        ...(r.witnesses.length ? [p(`vSAN witness appliances, each at a third site: ${r.witnesses.map(w => witnessText(d, w)).join("; ")}.`)] : []),
        // stretched clusters with a site down: each site carries the whole cluster
        ...(r.clusters.some(c => c.failover) ? [p("Each stretched cluster keeps its whole load in each site, so either site carries it when the other is down."),
          table(["Stretched cluster", "Hosts at each site", "Hosts the cluster needs", "Spare", "With a site down"], r.clusters.filter(c => c.failover).map(c => [`${c.domain} / ${c.name}`, c.failover .siteHosts, c.failover .need, Math.max(0, c.failover .spare), { ok: "Carries it with a spare", tight: "Carries it, nothing spare", short: "Not enough hosts" }[c.failover .status]]), [1, 2, 3])] : []),
      ]),
      sec("capacity", "Capacity", [p("What each cluster holds after its share of VCF management and its HA spares. Each resource on its own would allow the VMs shown; the smallest sets the count."),
        table(["Cluster", "Hosts", "Cores", "Usable RAM GiB", "Mgmt vCPU", "Mgmt RAM GB", "VMs", "CPU allows", "RAM allows", "Storage allows", "Limited by"], capRows, [1, 2, 3, 4, 5, 6, 7, 8, 9])]),
      sec("network", "Physical network", [{ t: "diagram", id: "network", caption: `${L.sites.map(s => `${s.name ? s.name + ": " : ""}${s.label}, ${s.racks.length} rack${s.racks.length === 1 ? "" : "s"}`).join("; ")}.` },
        ...[...new Set(L.sites.map(s => s.topology))].map(t => { const x = (PHYS.topologies                                                                      )[t]; return p(`${x.label}: ${x.short}. ${x.tradeoff}`); }),
        table(["Site", "Topology", "Racks", "Rack", "Power per rack", "Hosts per rack", "Racks as fault domains"], siteRows, [2]),
        p("Racks as vSAN fault domains: each cluster spreads its hosts evenly over the site's fault-domain racks (rack 1 is fault domain 1 of every cluster), so losing a rack loses one fault domain; vSAN keeps one fault domain's capacity free to rebuild it. Auto takes what the site's vSAN clusters need with one fault domain to spare. A cluster with fewer hosts than racks has one host in each, so each host is its own fault domain."),
        table(["Site", "Rack", "Hosts", "Rack units", "Clusters"], racks, [2]),
        p(`Ports on each top-of-rack switch at the busiest rack: ${L.torPorts.map(x => `${x.ports} × ${x.gbps} GbE`).join(", ") || "none"}, plus uplinks.`)]),
      nsxSection(d),
      drSection(d, r),
      hcxSection(d),
      planSection(d, plan(d, r, L)),
      sec("licensing", "Licensing", [p("VCF is licensed per core, with at least 16 cores counted for each CPU. Each VCF core includes 1 TiB of vSAN raw capacity; raw capacity past that is licensed as vSAN capacity (Broadcom KB 313548)."),
        table(["Fleet", "Hosts", "Physical cores", "VCF cores", "vSAN raw TiB"], lic, [1, 2, 3, 4])]),
      sec("mgmt", "Management appliances", [table(["Cluster", "Appliance", "vCPU", "RAM GB", "Disk GB"], mgmt, [2, 3, 4])]),
      sec("checks", "Checks", r.warnings.length || L.warnings.length ? [list([...r.warnings, ...L.warnings].map(w => `${w.lvl === "crit" ? "Must fix" : w.lvl === "warn" ? "Review" : "Note"}: ${w.t}`))] : [p("No issues found.")]),
      sec("sources", "Sources", [list(sources()), p(DISCLAIMER)]),
    ],
  };
}

/** How hosts use the paths to each storage system: by its controllers (active/active or ALUA) and protocol. Block storage on the
 *  vSphere native multipathing plug-in (NVMe on the High Performance Plug-in); NFS v3 has one path per datastore. */
function multipathing(d        )         {
  const used = d.arrays.filter(a => walkUses(d, a.id) || d.fleets.some(f => f.instances.some(i => i.domains.some(m => m.clusters.some(c => (c.ext || []).some(x => x.array === a.id))))));
  if (!used.length) return "";
  const one = (a                           ) => {
    const k = a.protocol, n = arrayName(a), how = a.controllers === "aa" ? "both controllers serve every volume, so every path carries I/O" : a.controllers === "alua" ? "one controller owns each volume (ALUA) and hosts prefer its paths, failing over to the other controller" : "controllers to be defined";
    if (k === "nfs3") return `${n}: NFS v3 uses one path per datastore; spread datastores over the system's data interfaces (${how}).`;
    if (k === "nfs41") return `${n}: NFS v4.1 can use several paths per datastore (session trunking) (${how}).`;
    if (k === "nvmetcp" || k === "nvmefc") return `${n}: NVMe namespaces use the High Performance Plug-in with its default path selection; ${how}.`;
    return `${n}: ${how}; set the path policy the array vendor's vSphere guide gives (most use Round Robin on the native multipathing plug-in).`;
  };
  return `Multipathing: ${used.map(one).join(" ")} Size each controller so the other can carry its load after a failure: with active/active controllers, keep each under half its capacity.`;
}

/** what the storage team prepares for each kind of storage system (vSphere 9 storage; VMFS volumes up to 64 TB, configuration maximums) */
const STORAGE_PREREQ                         = {
  nfs3: "NFS exports read-write to every host's IP storage address (root access); its data interfaces in each IP storage network; jumbo frames end to end. NFS v3 uses one path per datastore.",
  nfs41: "NFS exports to every host's IP storage address; its data interfaces in each IP storage network; jumbo frames end to end. NFS v4.1 can use several paths (session trunking).",
  iscsi: "iSCSI targets on its data interfaces in each IP storage network; two VMkernel ports per host on separate uplinks with port binding; LUNs presented to every host in the cluster; VMFS datastores up to 64 TB.",
  nvmetcp: "NVMe/TCP targets on its data interfaces; two VMkernel ports per host on separate uplinks, tagged for NVMe/TCP; namespaces presented to every host in the cluster.",
  fc: "Zoning on fabrics A and B (one initiator per zone) with each host's WWPNs; LUNs masked and presented to every host in the cluster; VMFS datastores up to 64 TB.",
  nvmefc: "Zoning on fabrics A and B with each host's WWPNs; namespaces presented to every host in the cluster.",
};
const walkUses = (d        , id        ) => d.fleets.some(f => f.instances.some(i => i.domains.some(m => m.clusters.some(c => storageOf(d, c) === id || c.supp?.array === id))));
const ptr = (ip        ) => /^\d+\.\d+\.\d+\.\d+$/.test(ip) ? `${ip.split(".").reverse().join(".")}.in-addr.arpa` : "";
/** The IP and DNS plan's tables; a skipped plan keeps every row with blank values for the customer to fill in. */
/** NVMe memory tiering in the design document: each tiered cluster's drives per host (tier and vSAN) and memory per host, and the
 *  drive requirements (engine/knowledge/designer.json memoryTiering, Broadcom's vSphere 9.1 memory tiering pages) */
function tierBlock(d        , cl                    ) {
  const t = cl.filter(c => c.tier); if (!t.length) return [];
  const rows = t.map(c => { const h = d.hostTypes.find(x => x.id === c.hostTypeId), T = c.tier ;
    return [`${c.domain} / ${c.name}`, c.hostType, T.drives ? `${T.drives}${T.drives === 2 ? " (mirrored)" : ""}` : "none to spare", h ? String(Math.max(0, h.nvme - T.drives)) : "", nf(T.dramGB), T.drives ? nf(Math.round(T.tierGiB)) : "0", `${T.pct}%`]; });
  return [p(`NVMe memory tiering: dedicated NVMe drives in each host hold part of the VMs' memory, so each host offers its DRAM plus the tier. The tier drives come from the host type's NVMe drives and are never shared with vSAN. Order them as Mixed Use, ${MEMTIER.dwpd} drive writes per day, endurance ${MEMTIER.endurance}, performance ${MEMTIER.performance}, local to the host. VCF 9.1 mirrors two tier drives in software; Broadcom recommends a tier of 100% of DRAM (1:1), capped at 4 TB per host, for workloads whose active memory stays under ${MEMTIER.activeMaxPct}% of DRAM, with no memory overcommit. It's turned on per cluster in vCenter after deployment. Source: Broadcom, Memory Tiering over NVMe (vSphere 9.1).`),
    table(["Cluster", "Host type", "Tier drives per host", "vSAN drives per host", "DRAM per host GB", "Tier per host GB", "Tier size"], rows, [3, 4, 5])];
}

function planTables(d        , P         ) {
  const Q = { ...newPlan(), ...d.plan }, sk = P.skipped;
  return {
    prereq: [["DNS servers", sk ? "" : Q.dns], ["NTP servers", sk ? "" : Q.ntp],
      ...(walk(d).some(w => w.cl.tier) ? [["Memory tiering: turn on in vCenter after deployment (each host in maintenance mode)", walk(d).filter(w => w.cl.tier).map(w => clName(w.fleet, w.fi, w.ii, w.dom, w.ci)).join(", ")]] : []),
      ...d.sites.filter(S => S.dns || S.ntp).flatMap(S => [...(S.dns ? [[`DNS servers (${S.name})`, sk ? "" : S.dns]] : []), ...(S.ntp ? [[`NTP servers (${S.name})`, sk ? "" : S.ntp]] : [])]),
      ...(d.sites.filter(S => !S.witness).length > 1 ? d.sites.filter(S => !S.witness).map(S => [`First ToR ASN (${S.name})`, sk ? "" : String(siteTorAsn(d, S.id))]) : []),
      ["DNS domain", sk ? "" : Q.domain], ["Naming pattern", sk ? "" : Q.pattern],
      ...d.arrays.filter(a => walkUses(d, a.id)).map(a => [`${arrayName(a)} (${STORAGE_PROTOCOLS[a.protocol].label}, ${d.sites.find(s => s.id === arraySite(d, a))?.name || ""})`, STORAGE_PREREQ[a.protocol]])],
    nets: P.nets.map(n => [n.siteName, n.name, `${n.scope}${n.rack ? ` · ${n.rack}` : ""}${n.stretched ? " (stretched)" : ""}`, n.need, n.vlan ? String(n.vlan) : "", n.cidr, n.gw, String(n.mtu)]),
    addrs: P.addrs.map(a => [a.component, a.fqdn, a.ip]),
    dns: P.addrs.filter(a => a.fqdn || sk).filter(a => !a.pool).map(a => [a.fqdn, "A", /^\d/.test(a.ip) ? a.ip : "", /^\d/.test(a.ip) ? ptr(a.ip) : ""]),
    objs: P.objects.map(o => [o.domain, o.kind, o.name, o.note]),
    bgp: P.bgp.map(b => [b.t0, sk ? "" : String(b.asn), sk ? "" : String(b.peerAsn), b.torA, b.torB, b.edges.filter(Boolean).join("; "), b.vlans, ""]),
  };
}
/** Identity and access: the broker, the identity provider, a directory's connection, roles and break-glass. Never a password. */
function identityTables(d        ) {
  const I = idOf(d), kind = kindOf(I), D = I.dir, B = I.breakGlass;
  const main                        = [["Identity Broker", IDENTITY.modes[I.mode].label], ["Identity provider", I.idp ? IDENTITY.providers[I.idp].label : ""],
    ["Users and groups", I.provisioning ? IDENTITY.provisioning[I.provisioning].label : ""], ...(kind === "federated" ? [["Identity provider address", I.url]] : []),
    ...(kind === "directory" ? [["Directory display name", D.name], ["Domain controllers", [D.dc1, D.dc2].filter(Boolean).join(", ")], ["Connection", `${D.ldaps ? "LDAPS" : "LDAP (not encrypted)"}, port ${D.port}`],
      ["Search attribute", D.attr], ["Base DN", D.baseDn], ["Bind user", D.bindUser], ["Group base DN", D.groupDn], ["User base DN", D.userDn]] : [])];
  return { main, roles: I.roles.map(x => [x.group, scopeLabel(d, x.scope) || "(choose again)", accessLabel(x.access)]),
    glass: [["Held by", B.holder], ["Kept in", B.vault], ["Rotation", B.rotationDays ? `every ${B.rotationDays} days` : ""], ["Notes", B.notes]]                          };
}
function identitySection(d        )          {
  const I = idOf(d), T = identityTables(d);
  return sec("identity", "Identity and access", [
    ...(!I.idp ? [{ t: "tbd", text: "To be defined: the identity provider. VCF Single Sign-On is set up in VCF Operations after deployment." }         ] : []),
    p(`${IDENTITY.modes[I.mode].label}: ${IDENTITY.modes[I.mode].use} One identity provider per Identity Broker; federated providers use SAML 2.0 or OIDC, directories are read over LDAP.`),
    table(["Setting", "Value"], T.main),
    ...(T.roles.length ? [table(["Group", "Scope", "Access"], T.roles)] : [{ t: "tbd", text: "To be defined: the role matrix (which group gets which access, and where)." }         ]),
    table(["Break-glass accounts", "Value"], T.glass),
    p("Break-glass accounts are local administrator accounts that work when the identity provider is down. Their passwords are never part of this document."),
  ]);
}

/** Disaster recovery: each protection, each recovery cluster's room (fan-in summed), the Protection and Recovery appliances. */
function drSection(d        , r        )          {
  const R = r.dr, sn = (id        ) => d.sites.find(s => s.id === id)?.name || "";
  if (!R.protections.length) return sec("dr", "Disaster recovery", [{ t: "tbd", text: "To be defined: disaster recovery. No protections in this design; add them in Disaster recovery (VCF Protection and Recovery)." }         ]);
  const D = drOf(d);
  return sec("dr", "Disaster recovery", [
    { t: "diagram", id: "dr", caption: `${R.protections.length} protection${R.protections.length === 1 ? "" : "s"} with VCF Protection and Recovery: ${R.sites.map(s => `${sn(s.id)} (${s.role === "both" ? "production and recovery" : s.role})`).join(", ")}.` },
    p("Each protection sends a workload domain's or a cluster's VMs to a recovery cluster in another VCF instance, whose vCenter and Protection and Recovery appliance keep running when the protected site is lost. A domain can go to several recovery clusters and a recovery cluster can take several protections; each VM goes to one. Warm standby: the recovery cluster has the hosts to run the recovered VMs. Pilot light: it holds the replicas, and hosts are added at failover."),
    table(["#", "Protect", "Recover to", "Sites", "Method", "Standby", "VMs", "RPO (min)", "RTO (min)"], R.protections.map((x, i) => [i + 1, x.from, x.to, `${sn(x.fromSite)} to ${sn(x.toSite)}`, x.method, x.standby, x.vms, x.rpo, x.rto || "To be defined"]), [0, 6, 7]),
    table(["Recovery cluster", "Warm standby VMs", "Pilot light VMs", "Hosts", "Hosts needed now", "Hosts to run all", "Result"], R.targets.map(t => [t.name, t.warm, t.pilot, t.hosts, t.need, t.needAll, { ok: "Has the hosts", grow: `Add ${t.needAll - t.hosts} hosts at failover`, short: "Not enough hosts" }[t.status]]), [1, 2, 3, 4, 5]),
    table(["vCenter", "Runs on", "Paired with", "VMs", "Appliances"], R.vcenters.map(v => [v.domain, v.cluster, v.partners.join(", "), v.vms, `1 appliance${v.scaleOut ? ` + ${v.scaleOut} scale-out` : ""}`]), [3]),
    p(`Protection and Recovery 9.1 runs as one appliance per vCenter, at the protected and the recovery site, with vSphere Replication and vSAN snapshots and replication in it (8 vCPU, 24 GB RAM, about 800 GB). A scale-out appliance (4 vCPU, 8 GB, about 110 GB) is added for each further site pair or 5,000 VMs, up to 10 per vCenter. vSphere Replication supports an RPO from 5 minutes to 24 hours; vSAN snapshots and replication need a vSAN ESA recovery cluster; array-based replication isn't supported on NFS 4.1. ${D.protections.some(x => x.method === "vr") ? (D.repNet === "own" ? "vSphere Replication traffic is on a network of its own: a VMkernel adapter on each host of the protected and recovery clusters (see the IP plan)." : "vSphere Replication traffic is on the hosts' ESX management network.") : ""}`),
    p("Licensing: Protection and Recovery (replication and recovery plans) needs the VCF Advanced Cyber Compliance add-on, which the licensing section doesn't count."),
  ]);
}

/** HCX: each site pair, its service mesh and networks */
function hcxRows(d        )                        {
  const L = new Map(hcxDomains(d)), cl = (id         ) => { for (const f of d.fleets) for (const [ii, i] of f.instances.entries()) for (const m of i.domains) { const ci = m.clusters.findIndex(c => c.id === id); if (ci >= 0) return clName(f, d.fleets.indexOf(f), ii, m, ci); } return ""; };
  return hcxOf(d).map(x => [pairName(d, x), x.source ? L.get(x.source) || "" : x.sourceName?.trim() || "Outside this design", L.get(x.target) || "", cl(x.cluster) || "Auto (first cluster)", neCount(x) ? `${neCount(x)}${x.neHa ? " (HA pairs)" : ""}` : "None", x.uplink === "own" ? "Its own network" : "Management network"]);
}
function hcxSection(d        )          {
  const rows = hcxRows(d);
  if (!rows.length) return sec("hcx", "Migration (HCX)", [p("No HCX site pairs in this design.")]);
  return sec("hcx", "Migration (HCX)", [
    p(`VCF Operations HCX moves VMs into this design and can extend their networks during the move. Each side runs an HCX Manager per vCenter (${HCX9.manager[0]} vCPU, ${HCX9.manager[1]} GB RAM, ${HCX9.manager[2]} GB) on its management domain, and a service mesh on a cluster: an Interconnect for migration (${HCX9.ix[0]} vCPU, ${HCX9.ix[1]} GB), Network Extension appliances (${HCX9.ne[0]} vCPU, ${HCX9.ne[1]} GB each; with HA, an active and a standby per group). WAN Optimization is no longer part of HCX (removed in HCX 4.11.3 and VCF 9.0, Broadcom KB 407101). Storage doubles during upgrades and redeploys. HCX services are included with the VCF license.`),
    table(["Site pair", "From", "To", "Service mesh cluster", "Network Extension", "Uplink"], rows),
    p("Networks: the HCX Manager and each service mesh appliance take an address on the management network; the Interconnect also takes one on the hosts' vMotion network, and replication shares management unless the hosts have a vSphere Replication network. With its own uplink network, each appliance takes one more address there. The source side's addresses and firewall rules are planned with its environment."),
  ]);
}

/** NSX Federation: each federation's locations and Global Managers */
function fedRows(d        )                        {
  const M = new Map(nsxManagers(d).map(m => [m.domId, m.label])), I = new Map(gmInstances(d));
  return fedsOf(d).map((F, k) => [F.name?.trim() || `Federation ${k + 1}`, F.members.map(id => M.get(id) || id).join("; "), I.get(F.active) || "To be defined", F.standby ? I.get(F.standby) || "" : "None", GM_SIZES.find(x => x[0] === F.size)?.[1] || F.size]);
}

/** NSX: each domain's connectivity and VPC blocks, each Edge cluster's nodes, size and Tier-0. */
function nsxTables(d        ) {
  const doms                        = [], edges                        = [], many = d.fleets.length > 1;
  d.fleets.forEach((f, fi) => f.instances.forEach((inst, ii) => inst.domains.forEach(dm => {
    const C = connOf(f, dm), M = nsxMgrOf(f, dm), nm = domLabel(d, f, ii, dm), dn = (x           ) => domName(f, ii, x); void many;
    const mgr = dm.kind === "mgmt" ? "Its own" : M.mode === "own" ? "Its own" : `${dn(M.root)}'s`;
    const conn = C.conn === "centralized" ? (C.via ? `Centralized (${dn(C.via)}'s Edges)` : "Centralized (its own Edges)") : connLabel(C.conn);
    doms.push([nm, mgr, conn, C.conn === "centralized" ? haLabel(C.tgwHa) : C.conn ? "Distributed" : "", C.ext, C.priv]);
    dm.clusters.forEach((cl, ci) => { if (!cl.edge) return; const E = edgeOf(f, cl), sz = EDGE_SIZES.find(x => x[0] === E.size) [1];
      edges.push([clName(f, fi, ii, dm, ci), nm, E.nodes, sz, haLabel(E.t0)]); });
  })));
  return { doms, edges };
}
function nsxSection(d        )          {
  const T = nsxTables(d);
  return sec("nsx", "NSX", [
    p("Centralized connectivity reaches the physical network through an NSX Edge cluster's Tier-0 gateway (eBGP with BFD to both top-of-rack switches); distributed connectivity runs the transit gateway on the hosts over a routable VLAN, without Edges, and needs Edges only for stateful north/south services. VCF 9.1 workload connectivity design."),
    p("A workload domain can share the management domain's NSX Manager, or another workload domain's, and use the Edge clusters of any domain on that NSX Manager (VCF 9.1 domain models). Upgrades and patches of a shared NSX Manager affect every domain on it."),
    table(["Domain", "NSX Manager", "Connectivity", "Transit gateway", "External IP block", "Private transit gateway block"], T.doms),
    ...(T.edges.length ? [table(["Edge cluster", "Domain", "Edge nodes", "Size", "Tier-0"], T.edges, [2]), p("Each Edge node runs on its own host; the Edge VMs are counted in their cluster's management load. Configure Enhanced Datapath Standard on each Edge cluster's distributed switch where its NICs support it, for the best Edge throughput (VCF-VDS-COM-RCMD-CFG-003).")] : [p("No NSX Edge clusters.")]),
    ...(fedRows(d).length ? [p("NSX Federation joins NSX Managers in different VCF instances (Local Managers) under a Global Manager cluster of three nodes, with a cluster address, on the VM management network of one instance's management domain, and a standby cluster in a second instance (VCF 9.1 design, High Availability with Standby NSX Global Manager Model). Stretched Tier-0 and Tier-1 gateways and segments are made on the Global Manager; each location needs an Edge cluster with remote tunnel endpoints (RTEPs) on their own VLAN and subnet, with no NAT between locations and round trips under 500 ms. VPCs stay local to each location."),
      table(["Federation", "Locations", "Global Manager", "Standby", "Size"], fedRows(d))] : []),
  ]);
}

function planSection(d        , P         )          {
  const T = planTables(d, P);
  return sec("ipplan", "IP, VLAN and DNS plan", [
    ...(P.skipped ? [{ t: "tbd", text: "To be defined: the IP and DNS plan was skipped. The tables list every network, address, DNS name and BGP peer this design needs; fill in the blanks." }         ]
      : P.missing.length ? [p(`Still needed before deployment: ${P.missing.join(", ")}.`)] : []),
    table(["Prerequisite", "Value"], T.prereq),
    table(["Site", "Network", "Where", "IPs needed", "VLAN", "Subnet", "Gateway", "MTU"], T.nets, [3]),
    table(["Component", "FQDN", "IP"], T.addrs),
    table(["Domain", "Object", "Name", "What it's for"], T.objs),
    ...(T.bgp.length ? [table(["Tier-0", "NSX ASN", "Peer ASN", "ToR A", "ToR B", "Edge uplinks", "VLANs", "BGP password"], T.bgp)] : []),
    p("Host networks (ESX management, vMotion, vSAN, host TEP, IP storage) are one set per domain at each site, shared by its clusters, so every cluster's hosts are on one network; with Layer 3 at the leaf, one set per rack, and racks a cluster spans share one. A stretched cluster's are unique per site (VCF 9.1 stretched cluster model). Each subnet has room for twice today's addresses, within the plan's smallest and largest sizes, because VCF can't change an infrastructure subnet's mask later (VCF-NET-RCMD-IPA-001)."),
    p("The gateway is each subnet's first address and the next two are kept for the top-of-rack pair. vMotion, vSAN and TEP addresses are pools VCF assigns from, as is the VCF management services range. Object names follow the Planning and Preparation Workbook's layout: domain, datacenter, cluster, datastore, distributed switch and distributed port group. Every FQDN needs forward (A) and reverse (PTR) records before deployment."),
  ]);
}

/** The same design as an Excel workbook: one sheet per table. */
export function workbookSheets(d        , r        , L           )          {
  const cl = r.clusters;
  return [
    { name: "Summary", head: ["Item", "Value"], rows: [["Customer", d.project.customer], ["VCF version", "9.1"], ["Hosts", r.hosts], ["Clusters", cl.length], ["VMs in workload domains", r.vmsWld], ["VMs kept for disaster recovery", r.vmsKept], ["Average VM", `${r.avgVm.vcpu} vCPU, ${r.avgVm.ram} GiB, ${r.avgVm.stor} GiB`],
      ["Physical cores", r.lic.physCores], ["VCF cores", r.lic.licCores], ["vSAN raw TiB", +r.lic.rawVsan.toFixed(1)], ["vSAN TiB included", r.lic.entitled], ["vSAN TiB to add", r.lic.addOnTiB], ["Network", L.label], ["Racks", L.racks], ["Sizing policy", d.policy.name]] },
    { name: "Clusters", head: ["Fleet", "Domain", "Cluster", "Host type", "Hosts", "Principal storage", "Protection", "vSAN raw TiB", "vSAN usable TiB", "Cores", "VCF cores", "Usable RAM GiB", "Mgmt vCPU", "Mgmt RAM GB", "VMs", "CPU allows", "RAM allows", "Storage allows", "Limited by", "Sizing policy"],
      rows: cl.map(c => [r.fleets[c.fleet].name, c.domain, c.name, c.hostType, c.hosts, c.storage, c.protection, +c.rawTiB.toFixed(1), +c.usableTiB.toFixed(1), c.cores, c.licCores, Math.round(c.ramGiB), Math.round(c.mgmt.vcpu), Math.round(c.mgmt.ram), c.vms,
        isFinite(c.by.cpu) ? c.by.cpu : "no limit", isFinite(c.by.ram) ? c.by.ram : "no limit", c.vsan && isFinite(c.by.stor) ? c.by.stor : "–", c.limiter, c.policy.pol.name]) },
    { name: "Host types", head: ["Host type", "Specification", "NICs", "GbE", "Hosts"], rows: d.hostTypes.map(h => [h.name, hwText(h), h.nics, h.nicGbps, cl.filter(c => c.hostTypeId === h.id).reduce((q, c) => q + c.hosts, 0)]) },
    { name: "External storage", head: ["Name", "Protocol", "Clusters", "Usable TiB", "Data reduction", "Effective TiB", "Principal TiB", "External datastore TiB", "TiB left"], rows: r.arrays.map(x => [x.name, x.protocol, x.clusters.join(", "), x.usableTiB, `${x.reduction}:1`, +x.effectiveTiB.toFixed(1), +x.principalTiB.toFixed(1), +x.dsTiB.toFixed(1), x.effectiveTiB ? +x.leftTiB.toFixed(1) : ""]) },
    { name: "Racks", head: ["Site", "Topology", "Rack", "Hosts", "Rack units used", "Units for servers", "Cluster", "Cluster hosts", "Units per host", "Fault domain", "NICs", "GbE"], rows: L.sites.flatMap(s => s.racks.flatMap(k => k.segs.map(g => [s.name, s.label, k.name, k.hosts, k.u, k.free, g.cluster, g.hosts, g.u, g.fd || "", g.nics, g.gbps]))) },
    { name: "Management appliances", head: ["Cluster", "Appliance", "vCPU", "RAM GB", "Disk GB"], rows: cl.flatMap(c => c.mgmt.items.map(i => [c.name, i.name, i.vcpu, i.ram, i.disk])) },
    { name: "Checks", head: ["Level", "Check"], rows: [...r.warnings, ...L.warnings].map(w => [w.lvl === "crit" ? "Must fix" : w.lvl === "warn" ? "Review" : "Note", w.t]) },
    ...((P => { const T = planTables(d, P); return [
      { name: "Prerequisites", head: ["Prerequisite", "Value"], rows: T.prereq },
      { name: "Networks and VLANs", head: ["Site", "Network", "Where", "IPs needed", "VLAN", "Subnet", "Gateway", "MTU"], rows: T.nets },
      { name: "IP assignments", head: ["Component", "FQDN", "IP"], rows: T.addrs },
      { name: "DNS records", head: ["FQDN", "Type", "IP", "PTR"], rows: T.dns },
      { name: "Object names", head: ["Domain", "Object", "Name", "What it's for"], rows: T.objs },
      ...(T.bgp.length ? [{ name: "BGP", head: ["Tier-0", "NSX ASN", "Peer ASN", "ToR A", "ToR B", "Edge uplinks", "VLANs", "BGP password"], rows: T.bgp }] : []),
    ]; })(plan(d, r, L))),
    ...((T => [{ name: "NSX connectivity", head: ["Domain", "NSX Manager", "Connectivity", "Transit gateway", "External IP block", "Private transit gateway block"], rows: T.doms },
      ...(T.edges.length ? [{ name: "NSX Edge clusters", head: ["Edge cluster", "Domain", "Edge nodes", "Size", "Tier-0"], rows: T.edges }] : [])])(nsxTables(d))),
    ...((T => [{ name: "Identity and access", head: ["Setting", "Value"], rows: [...T.main, ...T.glass.map(([k, v]) => [`Break-glass: ${k}`, v])] },
      { name: "Roles", head: ["Group", "Scope", "Access"], rows: T.roles }])(identityTables(d))),
    ...(hcxRows(d).length ? [{ name: "HCX", head: ["Site pair", "From", "To", "Service mesh cluster", "Network Extension", "Uplink"], rows: hcxRows(d) }] : []),
    ...(fedRows(d).length ? [{ name: "NSX Federation", head: ["Federation", "Locations", "Global Manager", "Standby", "Size"], rows: fedRows(d) }] : []),
    ...(r.dr.protections.length ? [{ name: "Disaster recovery", head: ["#", "Protect", "Recover to", "From site", "To site", "Method", "Standby", "VMs", "RPO (min)", "RTO (min)"],
      rows: r.dr.protections.map((x, i) => [i + 1, x.from, x.to, d.sites.find(s => s.id === x.fromSite)?.name || "", d.sites.find(s => s.id === x.toSite)?.name || "", x.method, x.standby, x.vms, x.rpo, x.rto || ""]) }] : []),
    { name: "Sources", head: ["Source"], rows: sources().map(s => [s]) },
  ];
}
