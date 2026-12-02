// Amazon EVS Advanced Designer (built on the VMware Cloud on AWS sizer's report): the ranked recommendation across host types and storage, and the sizing report (one content
// model, rendered by VCF Design Studio's exporters to Word and to HTML for printing to PDF). Pure functions:
// the page passes its engine (size, HOSTS) and state in; tested with the page's own engine on real exports.

const nf = (n, d = 0) => (Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (x) => (x === null || x === undefined ? "–" : `${Math.round(x * 100)}%`);
const LIMIT = { CPU: "CPU", RAM: "memory", Storage: "storage", VMs: "the VMs-per-host limit", Minimum: "the minimum host count" };

/** Every host type with vSAN only and with vSAN + FSx for NetApp ONTAP, sized on the same workload and settings (each host
 *  type's CPU performance factor included). Ranked by what an architect would pick, not by the most hardware per host: options that
 *  fit, are offered on EVS and in the region (offered(hostId)) first, then the newer platform generation, then fewest hosts and
 *  cores. The first is recommended; older-generation hosts are alternatives, recommended only where the newer one isn't offered. */
/** @param {(hostId: string) => boolean} [offered] */
// The disclaimer on the page, in the report (cover and end) and in Excel
export const DISCLAIMER = "Amazon EVS Advanced Designer is an independent tool by vCloudOne. It is not an official AWS or Broadcom tool and is not affiliated with, endorsed by or supported by Amazon Web Services or Broadcom. Results are estimates based on public documentation and the inputs you provide. Validate every design against current AWS and Broadcom documentation, and confirm sizing, limits and quotas with your account team before you order. Amazon EVS, AWS, VMware and VCF are trademarks of their respective owners.";

export function rankOptions(size, HOSTS, S, groups, offered = (hostId) => true) {
  const fsxPct = S.extOn ? S.extPct : 100;
  const modes = [{ key: "vsan", label: "vSAN only", extOn: false }, { key: "fsxn", label: `vSAN + FSxN (${fsxPct}% of workload storage)`, extOn: true }];
  const s = { ...S, extPct: fsxPct };
  const out = [];
  // a diskless host (r7i) has no vSAN: its principal storage is FSx for NetApp ONTAP, so it has that one option
  const disklessMode = { key: "fsxn", label: "FSxN principal storage (no local drives)", extOn: true, diskless: true };
  for (const h of HOSTS) for (const m of (h.diskless ? [disklessMode] : modes)) {
    const r = size(s, groups, { hostId: h.id, extOn: m.extOn });
    const pv = Number((S.hostPerf || {})[h.id]), perf = pv > 0 ? pv : (h.perf || 1);
    out.push({ host: h.id, future: !!h.future, storage: m.key, storageLabel: m.label, hosts: r.hosts, cores: r.cores, n: r.n, clusters: r.clusters,
      limiter: r.limiter, feasible: r.feasible !== false, fsxTiB: r.fsxTiB || 0, current: h.id === S.hostType && (h.diskless || m.extOn === !!S.extOn),
      perf, perfCores: r.cores * perf, platform: h.platform || "", gen: h.rank || 0, offered: !!offered(h.id) });
  }
  out.sort((a, b) => (b.feasible - a.feasible) || (a.future - b.future) || (b.offered - a.offered) || (b.gen - a.gen) || (a.hosts - b.hosts) || (a.cores - b.cores) || (a.storage === "vsan" ? -1 : 1));
  const best = out.find(o => o.feasible && !o.future && o.offered) || out.find(o => o.feasible && !o.future) || out[0];
  for (const o of out) o.best = o === best;
  // FSxN only helps a storage-bound design: say so when it changes nothing
  for (const o of out) if (o.storage === "fsxn" && !HOSTS.find(h => h.id === o.host && h.diskless)) { const v = out.find(x => x.host === o.host && x.storage === "vsan"); o.sameAsVsan = !!v && v.hosts === o.hosts; }
  return out;
}

/** One line on the ranking: the recommendation and why, the previous-generation alternative, and how the selection compares. */
export function rankSummary(ranked) {
  const best = ranked.find(o => o.best), cur = ranked.find(o => o.current);
  if (!best) return "";
  const older = ranked.filter(o => o.feasible && !o.future && o.gen < best.gen && o.storage === best.storage).sort((a, b) => a.hosts - b.hosts)[0];
  const why = older ? "the current platform generation" : best.offered ? "" : "the newer host type isn't offered in this region";
  const b = `${nf(best.hosts)} × ${best.host} with ${best.storageLabel} (${best.platform ? `${best.platform}; ` : ""}${nf(best.cores)} cores, limited by ${LIMIT[best.limiter] || best.limiter})`;
  let t = `Recommended: ${b}${why ? `, ${why}` : ""}.`;
  if (older) t += ` Alternative: ${nf(older.hosts)} × ${older.host} (previous generation${older.platform ? `: ${older.platform}` : ""}); EVS hosts are priced per host, so compare the two on price.`;
  if (cur && cur !== best) t += ` The selected ${cur.host} with ${cur.storageLabel} needs ${nf(cur.hosts)} hosts.`;
  else t += " This is the selected configuration.";
  return t;
}

const table = (head, rows, num = []) => ({ t: "table", head, rows: rows.map(r => r.map(c => (c === null || c === undefined ? "–" : String(c)))), num });
const p = (text) => ({ t: "p", text });
const list = (items) => ({ t: "list", items });
const sec = (id, title, blocks, sub) => ({ id, title, blocks, ...(sub ? { sub } : {}) });
const fig = (id, caption) => ({ t: "diagram", id, caption });   // the page supplies the picture: SVG for the PDF, PNG for Word
const CAP = {
  topology: "Topology: environments and clusters with hosts per cluster. Under each cluster: CPU, RAM and vSAN use after headroom.",
  capacity: "Capacity breakdown: where CPU, RAM and storage go (overheads, headroom and slack, HA admission control, vSAN policy copies, VCF management, workload and free), in total and per cluster.",
};

// Total resources and usage, laid out like the Broadcom VMware Cloud Sizer's report: Consumed (workloads, VCF management),
// Reserved (headroom, HA admission control, system overheads, slack, vSAN overheads), Free and Total, for cores, memory and storage.
// cap: the page's capBreakAll(r) (the numbers the capacity chart draws). Storage consumed includes the vSAN policy copies, as in
// Broadcom's report: each consumer's share of them goes with it.
function usageRows(b) {
  const v = (k, sg) => (b[k].segs.find(x => x.k === sg) || { v: 0 }).v;
  const pol = v("stor", "pol"), sw = v("stor", "wl"), sm = v("stor", "mg"), f = sw + sm > 0 ? pol / (sw + sm) : 0;
  const rows = {
    wl: [v("cpu", "wl"), v("ram", "wl"), sw * (1 + f)], mg: [v("cpu", "mg"), v("ram", "mg"), sm * (1 + f)],
    hd: [v("cpu", "hd"), v("ram", "hd"), v("stor", "hd")], ac: [v("cpu", "ac"), v("ram", "ac"), null], ov: [null, v("ram", "ov"), null], vo: [null, null, v("stor", "vo")],
    fr: [v("cpu", "fr"), v("ram", "fr"), v("stor", "fr")], cap: [b.cpu.cap, b.ram.cap, b.stor.cap],
  };
  if (pol > 0 && sw + sm <= 0) rows.wl[2] += pol;
  rows.used = [0, 1, 2].map(i => rows.wl[i] + rows.mg[i]);
  return rows;
}
const UNIT_D = [2, 0, 2];
function usageTable(b) {
  const r = usageRows(b), cell = (x, i) => (x === null ? "–" : nf(x, UNIT_D[i]));
  const share = (i) => (r.cap[i] > 0 ? ` (${(r.used[i] / r.cap[i] * 100).toFixed(1)}%)` : "");
  const line = (name, xs) => [name, ...xs.map(cell)];
  return table(["", "Cores", "Memory (GiB)", "Storage (TiB)"], [
    ["Consumed", ...r.used.map((x, i) => cell(x, i) + share(i))],
    line("· Workloads", r.wl), line("· VCF management", r.mg),
    line("Reserved: headroom (CPU), host reserve and fill (memory), slack (storage)", r.hd),
    line("Reserved: HA admission control", r.ac), line("Reserved: system overheads", r.ov), line("Reserved: vSAN overheads", r.vo),
    line("Free", r.fr), line("Total", r.cap),
  ], [1, 2, 3]);
}
function usageBlocks(cap, stretched) {
  if (!cap || !cap.cpu) return [];
  const per = cap.per || [];
  const out = [
    p(`Total resources and usage${per.length > 1 ? ", all clusters" : ""}. Cores are weighted for hyper-threading; storage is raw vSAN capacity, with consumed storage after compression and including the vSAN policy copies.${stretched ? " Stretched clusters count CPU and memory per AZ (the other AZ mirrors it)." : ""}`),
    usageTable(cap),
  ];
  if (per.length > 1 && per.length <= 12) for (const q of per) out.push(p(`${q.name}${q.c.stretched ? " (stretched, per AZ)" : ""}: ${nf(q.c.total)} hosts`), usageTable(q.b));
  else if (per.length > 12) out.push(p("Per cluster: consumed of total."), table(["Cluster", "Hosts", "Cores", "Memory (GiB)", "Storage (TiB)"], per.map(q => { const r = usageRows(q.b); return [q.name + (q.c.stretched ? " · stretched" : ""), nf(q.c.total), ...[0, 1, 2].map(i => `${nf(r.used[i], UNIT_D[i])} of ${nf(r.cap[i], UNIT_D[i])}`)]; }), [1]));
  return out;
}
// a region's name when the page's region list is loaded (the report module runs in the page)
// what an environment runs: the first carries the VCF fleet and its instance, each additional one its own instance (one AZ each on EVS)
// environment names from the design ("Fleet 1 · WLD-01"), set by each report from design.names
let NM = [];
const en = (k) => (NM[+k - 1] && NM[+k - 1].full) || `Environment ${k}`;
const cn = (k, c) => `${(NM[+k - 1] && NM[+k - 1].pre) || `env${k}`}-cl${String(c).padStart(2, "0")}`;
const sddcType = (x) => (x.appliance === "wld" || x.role === "wld" ? `workload domain of ${en(x.owner)}, one AZ` : x.appliance === "first" ? `fleet and instance management${x.mgmt && x.mgmt.profile ? ` (${x.mgmt.profile})` : ""}, one AZ` : `additional instance management${x.mgmt && x.mgmt.profile ? ` (${x.mgmt.profile})` : ""}, one AZ`);
// an environment's region: its own (set per environment) or the project region
const regOf = (x, S) => (x && x.region) || (S && S.region) || "";
const regionName = (code) => { const l = typeof globalThis !== "undefined" && globalThis.EVS_REGIONS; const x = l && l.find(y => y.code === code); return x ? x.name : code; };
// The topology: one figure per environment (topo: the page's parts, each { id, sddc, cont }), or one figure for every environment
function topoFigs(r, topo, S) {
  if (!topo || !topo.length) return [fig("topology", CAP.topology)];
  const out = [p(CAP.topology + (r.sddcs.some(x => x.stretched) ? " Stretched clusters (thick outline) split their hosts across AZ-a and AZ-b; each AZ can run the full workload." : ""))];
  for (const q of topo) {
    const x = r.sddcs[q.sddc]; if (!x) continue;
    const dr = [...new Set(x.clusters.filter(c => c.dr).flatMap(c => c.groups))];
    out.push(fig(q.id, `${en(q.sddc + 1)}${regOf(x, S) ? ` (${regionName(regOf(x, S))})` : ""}${q.cont ? " (continued)" : ""}: ${nf(x.total)} hosts, ${nf(x.clusters.length)} cluster${x.clusters.length === 1 ? "" : "s"}, ${sddcType(x)}${dr.length ? `; DR replicas of ${dr.join(", ")}` : ""}.`));
  }
  return out;
}
// The report's branding: a header on every page (wordmark, and the credit with a link), "Page X of Y" in the footer, the cover line
export const BRAND = {
  mark: [{ text: "vCloud", color: "#0f1923" }, { text: "One", color: "#ff9900" }],
  credit: "Created with Amazon EVS Advanced Designer on",
  link: { text: "vCloudOne.com", url: "https://vcloudone.com/vmc-sizing/" },
  cover: "Created with the Amazon EVS Advanced Designer on vCloudOne.com (vcloudone.com/evs-sizing). " + DISCLAIMER,
};
const plain = (t) => String(t).replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/**
 * The sizing report as a document content model (the same shape VCF Design Studio's HLD uses), for Word and PDF.
 * @param {object} x { S, groups, r, ranked, scope, files, sources, today, tool }
 */

// The VCF fleet design, external storage and EVS network, shared by both reports. design (from the page): { domains: [{ k, fleet, name,
// role, owner, profile, vc, nsx, hosts, clusters, edges, region }], mgmt: [{ k, label, items }], ext: [{ label, tib, clusters }],
// vlans: [{ name, use, mtu }], needs: [{ k, label, rows: [[name, ips, fit]] }], netChecks: [text] }
function designBlocks(design, S) {
  if (!design) return { fleet: [], ext: [], net: [] };
  const D = design.domains || [], nF = new Set(D.map(d => d.fleet)).size, nI = D.filter(d => d.role !== "wld").length, nW = D.length - nI;
  const fleet = [
    p(`${nF} fleet${nF === 1 ? "" : "s"}, ${nI} VCF instance${nI === 1 ? "" : "s"} and ${nW} workload domain${nW === 1 ? "" : "s"} across ${D.length} EVS environment${D.length === 1 ? "" : "s"}. Each EVS environment is its own VPC in one Availability Zone. The first instance of each fleet runs the fleet's management (VCF Operations${S.vcfAutomation ? ", VCF Automation" : ""}${S.logMgmt ? ", Log Management" : ""}); a workload-domain environment has no management cluster: its vCenter and NSX Manager run in the management domain of the instance it belongs to.`),
    fig("topology", "Topology: each fleet, its management domains and workload domains (one EVS environment each), their clusters and NSX Edge pairs."),
    table(["Fleet", "Domain", "VPC", "Region", "Role", "Profile", "vCenter", "NSX Manager", "Hosts", "Clusters", "NSX Edges"], D.map(d => [d.fleetName || `Fleet ${d.fleet}`, d.name, d.vpc || `VPC ${d.k}`, d.region || "–",
      d.role === "wld" ? `workload domain of ${en(d.owner)}` : d.role === "first" ? "fleet and instance management" : "additional instance", d.profile || "–", d.vc || "–", d.nsx || "–", nf(d.hosts), nf(d.clusters), d.edges]), [8, 9]),
    // site placement: each site's domains, region and who manages them
    ...((design.sites || []).length ? [
      p(`Design decision: workload placed by site. ${design.sites.map(x => `${x.label} runs ${x.place === "site:mgmt" ? "in the fleet's management domain" : x.place === "site:fleet" ? "as a fleet of its own" : x.mgmt === "instance" ? "in a separate VCF instance of the fleet, with its own management domain" : "in workload domains managed from the fleet's management domain"}${x.region ? ` (${x.region})` : ""}${x.mgmtAuto ? ", chosen automatically by geography" : ""}.`).join(" ")}`),
      ...design.sites.filter(x => x.place === "site:own" && x.mgmt === "same" && x.far).map(x => p(`Risk: ${x.label} is in another geography but managed from the fleet's management domain. Its vCenter and NSX Manager run in the fleet's region and depend on the link between the regions. Mitigation: a separate instance in ${x.region || "its region"}, or a resilient link; the customer checks the latency between the regions against VCF's requirements.`)),
      table(["Site", "Workload groups", "Placement", "Region", "Managed by", "Domains"], design.sites.map(x => [x.label, x.groups.join(", "), x.place === "site:mgmt" ? "Management domain" : x.place === "site:fleet" ? "New fleet" : "Own workload domains", x.region || "–",
        x.place === "site:mgmt" ? "Fleet management" : x.place === "site:fleet" ? "Its own fleet" : (x.mgmt === "instance" ? "Separate instance" : "Fleet's management domain") + (x.mgmtAuto ? " (Auto)" : ""), x.domains.join(", ")]))] : []),
    // sizing policies by fleet, domain and cluster: each domain's, and every assigned policy's values and where it applies
    ...(D.some(d => d.policy) ? [table(["Domain", "Sizing policy"], D.map(d => [d.name, d.policy || "–"]))] : []),
    ...((design.policies || []).length ? [
      p(`Design decision: sizing policies by fleet, domain and cluster. The lowest level wins (cluster, then domain, then fleet). ${design.hostMode ? "Each cluster is sized with its policy." : "A domain's or fleet's policy sizes the workload placed in that domain (Place in) and its Cluster-1; workload placed automatically keeps the global policy, so a cluster never mixes policies."} Everything else uses the global ${design.globalPolicy || ""} policy.`),
      table(["Sizing policy", "Applied to", "CPU", "Memory", "HA", "vSAN ESA", "Memory tiering", "Growth"], design.policies.map(q => [q.name, q.where, q.cpu, q.mem, q.ha, q.vsan, q.tier, q.growth]))] : []),
    ...(nW ? [p("Design decision: workload domains in their own EVS environments. Their hosts reach the owning instance's vCenter and NSX Manager across VPCs through the Transit Gateway (VPC peering isn't supported). Amazon EVS documentation doesn't describe this layout, so confirm it with AWS and Broadcom.")] : []),
    ...(design.fed ? design.fed.sets.map(q => p(q.active ? `Design decision: NSX Federation of the ${q.label} (${q.locations.map(l => l.name).join(", ")}), with the Global Manager active in ${en(q.active)} and standby ${q.standby > 0 ? `in ${en(q.standby)}` : "in another site"}, for multi-site networking and disaster recovery at the NSX layer (EVS can't stretch the VLAN underlay between environments). Broadcom federates only domains of the same type: management domains with management domains, workload domains with workload domains.${q.shared ? " Workload domains that share an NSX Manager are one location." : ""}` : `NSX Federation of the ${q.label}: this design has no workload domain to federate.`)) : []),
    p(`NSX: workload domain NSX Managers are ${S.wldNsx === "shared" ? "shared per instance" : "dedicated per workload domain"}. Every NSX Edge pair is active/standby on its own Tier-0, up to 10 pairs per environment (two VPC Route Server endpoints with 20 BGP sessions each). Workloads run on NSX overlay networks only; there is no distributed, Edge-less connectivity on EVS.`),
  ];
  const ext = (design.ext || []).length ? [
    table(["External storage", "Clusters", "TiB"], design.ext.map(q => [q.label, q.clusters.join(", "), nf(q.tib, 1)]), [2]),
    p("Logical capacity before the storage system's own efficiencies. Diskless r7i clusters keep all their storage, management included, on external storage; a diskless management domain's principal datastore is NFS v3 for the VCF Installer."),
  ] : [];
  const net = (design.vlans || []).length ? [
    p("Each EVS environment has its own VPC in one Availability Zone with 10 VLAN subnets for the VCF underlay, a service access subnet with two VPC Route Server endpoints and a NAT gateway. Every Edge pair's Tier-0 peers with both endpoints over BGP. All VPCs attach to one Transit Gateway (MTU 8500) for each other and for on-premises over Direct Connect or Site-to-Site VPN; the Transit Gateway doesn't learn NSX routes from Route Server, so add static routes for overlay prefixes."),
    fig("network", "EVS network overview: every VPC on the Transit Gateway, by fleet, with its Edge pairs and VPC Route Server sessions."),
    // each VPC's routing: its Edge cluster, the Route Server endpoints and BGP, the VPC and Transit Gateway route tables, its VLAN subnets
    ...(design.netFigs || []).map(q => fig(q.id, q.caption)),
    table(["VLAN subnet", "Carries", "MTU"], design.vlans.map(v => [v.name, v.use, nf(v.mtu)]), [2]),
    ...(design.needs || []).map(e => table([e.label, "IPs needed", "Fits in"], e.rows, [1])),
    p("AWS recommends /24 for every VLAN subnet (251 usable addresses, the largest EVS allows); they can't be added or resized after the environment is created. IPs needed is an estimate from this sizing."),
    ...((design.netChecks || []).length ? [list(design.netChecks.map(plain))] : []),
    ...(design.fed ? [p(`NSX Federation. Each federation joins domains of one type and has its own Global Manager cluster (${design.fed.nodes} × ${design.fed.gm}) in a management domain, with a standby cluster in another location and its own compute manager. Each location's NSX Manager is a Local Manager. Every Edge node in a federated location carries a remote tunnel endpoint (RTEP) on the environment's Expansion 1 VLAN subnet (MTU ${design.fed.rtepMtu}; set it as high as the Transit Gateway path allows, up to 8500), with no NAT between locations and at most 500 ms round trip between Global Managers, Local Managers and RTEPs. Stateful Tier-0 failover uses active/standby Tier-0 gateways, which EVS already requires.`),
      table(["Federation", "Global Manager", "Location", "Edge pairs with RTEP"], design.fed.sets.flatMap(q => q.active ? q.locations.map((l, i) => [i ? "" : `${q.label[0].toUpperCase()}${q.label.slice(1)}`, i ? "" : `active in ${en(q.active)}; standby ${q.standby > 0 ? `in ${en(q.standby)}` : "in another site"}`, l.name, nf(l.pairs)]) : [[`${q.label[0].toUpperCase()}${q.label.slice(1)}`, "none (no workload domain)", "–", "–"]]), [3])] : []),
  ] : [];
  const mgmt = (design.mgmt || []).flatMap(m => [p(`${en(m.k)}: ${cn(m.k, 1)} (${m.label}).`), table(["Component", "vCPU", "RAM GB", "Disk GB"], m.items.map(i => [i.name, nf(i.vcpu), nf(i.ram), nf(i.disk)]), [1, 2, 3])]);
  return { fleet, ext, net, mgmt };
}

export function vmcReport({ S, groups, r, ranked, scope = {}, files = [], sources = [], today, tool = "Amazon EVS Advanced Designer", set = "", region = "", cap = null, topo = null, design = null }) {
  NM = (design && design.names) || []; const DB = designBlocks(design, S);
  const h = r.host, inc = groups.filter(g => g.include), w = r.workload;
  const lim = LIMIT[r.limiter] || r.limiter;
  const role = (c, i) => (c.role === "mgmt" ? "Cluster-1 (management only)" : c.role === "shared" ? "Cluster-1 (management + workloads)" : `Cluster-${i + 1}`) + (c.hostId ? ` · ${c.hostId}` : "") + (c.dr ? " · DR replica" : "") + (c.stretched ? " · stretched" : r.stAny ? " · single AZ" : "") + (c.setHosts ? " · set hosts" : "") + (c.policy ? ` · ${c.policy.name} policy` : "");
  const storPct = S.storPct !== undefined && isFinite(+S.storPct) ? Math.min(100, Math.max(0, +S.storPct)) : (S.storageBasis === "allocated" ? 100 : 0);
  const stor = (x) => x.usedTiB + (x.allocTiB - x.usedTiB) * storPct / 100;
  const stList = r.sddcs.map((x, i) => x.stretched ? `${en(i + 1)} ${x.clusters.map((c, ci) => c.stretched ? `${cn(i + 1, ci + 1)}${ci === 0 ? (c.role === "mgmt" ? " (management)" : " (management + workloads)") : ""}${c.setHosts ? ` (set ${c.setHosts} hosts)` : ""}` : "").filter(Boolean).join(", ")}` : "").filter(Boolean).join("; ");
  const summary = `${nf(r.hosts)} × ${h.id} hosts in ${r.n === 1 ? "1 environment" : `${nf(r.n)} environments`} (${nf(r.clusters)} cluster${r.clusters === 1 ? "" : "s"}), limited by ${lim}, for ${nf(w.vms)} VMs with ${nf(w.vcpu)} vCPU and ${nf(w.vramGiB)} GiB of memory.`;

  const best = ranked.find(o => o.best);
  const raw = (h.drives * (h.driveTB * 1e12) / 1024 ** 4);
  const DRIVEN = { CPU: "CPU", RAM: "MEMORY", Storage: "STORAGE", VMs: "VMS PER HOST", Minimum: "MINIMUM HOSTS" };
  const all = r.sddcs.flatMap(x => x.clusters);
  const dCores = all.reduce((a, c) => a + c.d.cores, 0), dRam = all.reduce((a, c) => a + c.d.ram, 0);
  const execItems = [
    `Driven by ${DRIVEN[r.limiter] || r.limiter}.`,
    ...(r.bom ? [`Host types: ${r.bom.map(b => `${nf(b.hosts)} × ${b.id}`).join(" + ")}, set per cluster.`] : []),
    ...(r.sddcs.some(x => x.region) ? [`Regions: ${r.sddcs.map((x, i) => `${en(i + 1)} ${regionName(regOf(x, S))}`).join("; ")}.`] : []),
    `Recommended: ${nf(r.hosts)} × ${h.id} (${nf(h.cores)} physical cores, ${nf(h.ramGiB)} GiB, ${nf(raw, 2)} TiB raw each)${h.future ? " (not yet offered on EVS: estimate only)" : ""}, ${r.n === 1 ? "one environment" : `${nf(r.n)} environments`}, ${nf(r.clusters)} cluster${r.clusters === 1 ? "" : "s"}, ${nf(r.cores)} physical cores.`,
    `The host count is set by ${lim}: CPU needs ${nf(r.need.cpu)} hosts, memory ${nf(r.need.ram)}, storage ${nf(r.need.stor)}${S.haSpare > 0 ? `, plus ${S.haSpare === 1 ? "one host" : `${nf(S.haSpare)} hosts`} per cluster reserved for HA admission control${r.sddcs.some(x => x.stretched) ? " (in each AZ when stretched)" : ""}` : "; no host is reserved for HA admission control (you replace failed hosts on EVS)"}.`,
    `Workload: ${nf(w.vms)} VMs, ${nf(w.vcpu)} vCPU (${nf(r.vcpuPerCore, 2)} allocated per physical core; the CPU policy's ${S.cpuRatio}:1 applies to the ${S.cpuUtil ?? 100}% in use), ${nf(w.vramGiB)} GiB vRAM, ${nf(stor(w), 1)} TiB of storage (${storPct >= 100 ? "allocated" : storPct <= 0 ? "guest used" : `guest used + ${storPct}% of the gap to allocated`})${S.growth ? `, plus ${S.growth}% growth` : ""}.`,
    `Storage: vSAN ${r.vsanPct === null ? "not used for workloads" : `${pct(r.vsanPct)} used (${nf(r.vsanDemand, 1)} of ${nf(r.vsanUsable, 1)} TiB usable)`}${r.fsxTiB ? `; ${nf(r.fsxTiB, 1)} TiB on FSx for NetApp ONTAP` : ""}.`,
    ...(best ? [rankSummary(ranked)] : []),
    ...(r.stAny ? [`Stretched clusters across two availability zones: ${r.sddcs.map((x, i) => `${en(i + 1)} ${sddcType(x)}`).join("; ")}. Stretched clusters: ${stList || "none"}; the other clusters run in one AZ.`] : []),
    ...(set ? [`Sizing assumptions: ${set}.`] : []),
  ];

  const groupsTable = table(["Workload group", "VMs", "vCPU", "vRAM GiB", "Used TiB", "Allocated TiB"],
    [...inc.map(g => [g.name, nf(g.values.vms), nf(g.values.vcpu), nf(g.values.vramGiB), nf(g.values.usedTiB, 1), nf(g.values.allocTiB, 1)]),
      ["Total", nf(w.vms), nf(w.vcpu), nf(w.vramGiB), nf(w.usedTiB, 1), nf(w.allocTiB, 1)]], [1, 2, 3, 4, 5]);

  const assumptions = table(["Setting", "Value", "Setting", "Value"], (() => {
    const kv = [...(set ? [["Assumption set", set]] : []), ["CPU ratio (vCPU : core)", `${S.cpuRatio}:1`], ["Hyper-threading weight", `${S.htWeight || 0}%`], ["CPU headroom", `${S.cpuHeadroom || 0}%`], ["CPU utilization", `${S.cpuUtil ?? 100}%`], ["Memory utilization", `${S.memUtil ?? 100}%`], ["Host memory overhead (ESA / OSA)", `${S.memOvEsa ?? 0} / ${S.memOvOsa ?? 0} GiB per host`], ["HA admission control", S.haSpare ? `${S.haSpare} host${S.haSpare > 1 ? "s" : ""} per cluster` : "none (no spare host for HA)"], ["Max VMs per host", S.maxVmsHost ? nf(S.maxVmsHost) : "no limit"], ["CPU performance (× i4i)", `${h.id} ${nf((Number((S.hostPerf || {})[h.id]) > 0 ? +S.hostPerf[h.id] : (h.perf || 1)), 2)}: workload ${nf(S.cpuRatio * (Number((S.hostPerf || {})[h.id]) > 0 ? +S.hostPerf[h.id] : (h.perf || 1)), 2)} vCPU per core`], ["VCF management vCPU per core", S.mgmtCpuRatio ? `${S.mgmtCpuRatio}:1` : "at the CPU ratio"], ["Target RAM ratio", `${S.ramRatio}:1`], ["Host memory reserve", `${S.memReserve}%`], ["Memory fill target", `${S.memFill}%`],
      ["VM memory overhead", `${S.vmOverhead}%`], ["Growth over the term", `${S.growth}%`], ["Size storage on", storPct >= 100 ? "allocated" : storPct <= 0 ? "guest used" : `guest used + ${storPct}% of the gap to allocated`], ["vSAN overhead (ESA / OSA)", `${S.vsanOvEsa ?? 0}% / ${S.vsanOvOsa ?? 0}% of raw`], ["vSAN free-space reserve", `${S.vsanSlack}%`],
      ["Compression ratio", `${S.compression}:1`], ["Max hosts per cluster", nf(S.maxCluster)], ["Clusters per environment (max)", nf(S.maxClusters)], ["Management cluster", S.mgmtCluster === "separate" ? `separate (${S.mgmtHosts} hosts)` : "shared with workloads"],
      ["VCF deployment profiles", (design && design.fleetProfiles) || S.profile], ["VCF licensed cores", nf(r.licCores || 0)], ["External storage", S.extScope === "cluster" ? "set per cluster" : S.extOn ? `${S.extPct}% of workload storage` : "off"], ["VCF fleet design", `environments 2+: ${{ wld: "workload domains", instance: "additional instances", fleet: "new fleets" }[S.envRoleDefault] || "workload domains"}; NSX ${S.wldNsx}`], ["NSX Edges", `${S.edgePairs} pair${+S.edgePairs === 1 ? "" : "s"} per environment, ${S.edgeSize}`], ["NSX Federation", S.fedOn ? `${{ mgmt: "management domains", wld: "workload domains", both: "management domains and workload domains (two federations)" }[S.fedScope] || "management domains"}, Global Manager ${S.fedGm === "large" ? "Large" : "Medium"}` : "off"], ["Memory tiering", S.tierOn ? `on (${S.tierRatio}% of DRAM, active ${S.activePct}%)` : "off"],
      ["HCX", S.hcxOn ? `on (${S.hcxNe} Network Extension${S.hcxNe === 1 ? "" : "s"}${S.hcxNeHa ? ", HA" : ""})` : "off"], ["VMware Live Recovery", S.vlrOn ? `on (${nf(r.drVms || S.vlrVms)} protected VMs)` : "off"], ["vDefend distributed IDS/IPS", S.afwOn ? "on" : "off"]];
    const rows = []; for (let i = 0; i < kv.length; i += 2) rows.push([...kv[i], ...(kv[i + 1] || ["", ""])]); return rows;
  })());

  const sddcRows = r.sddcs.flatMap((x, i) => x.clusters.map((c, ci) => [ci === 0 ? `${en(i + 1)}${regOf(x, S) ? ` (${regionName(regOf(x, S))})` : ""}` : "", role(c, ci), c.stretched ? `${nf(c.total)} (${nf(c.total / 2)} per AZ)` : nf(c.total), nf(c.total * c.hostCores), nf(c.total * c.effRamGiB),
    nf(c.vsanUsable, 1), c.atMin ? `minimum (${c.floor})` : (LIMIT[c.limiter] || c.limiter), c.prot + (c.protBelow ? ` (below policy: ${c.protBelow})` : "")]));
  const sddcBlocks = [
    p(`${r.n === 1 ? "One environment" : `${nf(r.n)} environments`}${r.n > 1 && r.splitWhy ? ` (split by ${r.splitWhy === "hosts" ? "the hosts-per-environment limit" : r.splitWhy})` : ""}. ${r.sddcs.map((x, i) => `${en(i + 1)}: ${sddcType(x)}`).join("; ")}.`),
    ...topoFigs(r, topo, S),
    table(["Environment", "Cluster", "Hosts", "Cores", "RAM GiB", "vSAN usable TiB", "Hosts set by", "vSAN policy"], sddcRows, [2, 3, 4, 5]),
  ];

  const cu = S.cpuUtil ?? 100, mu = S.memUtil ?? 100, pf = Number((S.hostPerf || {})[h.id]) > 0 ? +S.hostPerf[h.id] : (h.perf || 1);
  const needBlocks = [
    fig("limits", "Hosts each resource needs across workload clusters: the longest sets the host count."),
    table(["Resource", "Workload and management", "Sized as", "Hosts needed"], [
      ["CPU", `${nf(r.D.vcpu)} vCPU`, `${nf(dCores, 2)} cores (vCPU × ${cu}% ÷ ${pf !== 1 ? `${nf(S.cpuRatio * pf, 2)} per core: ${S.cpuRatio} × ${nf(pf, 2)} CPU performance` : `${S.cpuRatio} per core`}; VCF management ${S.mgmtCpuRatio > 0 ? `at ${S.mgmtCpuRatio} vCPU per core` : "at the same ratio"})`, nf(r.need.cpu)],
      ["Memory", `${nf(r.D.ram)} GiB`, `${nf(dRam)} GiB of host memory (vRAM × ${mu}% ÷ ${S.ramRatio}; VCF management 1:1)`, nf(r.need.ram)],
      ["Storage", `${nf(r.D.stor, 1)} TiB`, `${nf(r.vsanDemand, 1)} TiB on vSAN, before compression and the vSAN policy${r.fsxTiB ? `; ${nf(r.fsxTiB, 1)} TiB on FSxN` : ""}`, nf(r.need.stor)]], [3]),
    p(`The largest of the three sets the host count (${lim}). Each host gives ${nf(h.cores)} cores × ${nf(1 + (S.htWeight || 0) / 100, 2)} for hyper-threading, less ${S.cpuHeadroom || 0}% headroom; memory less ${nf(r.sddcs[0] && r.sddcs[0].stretched ? (S.memOvOsa ?? 0) : (S.memOvEsa ?? 0), 1)} GiB system overhead per host. Physical cores: ${nf(r.cores)}; ${nf(r.vcpuPerCore, 2)} vCPU per core across all hosts.`),
  ];

  const optBlocks = ranked.length ? [
    p("Every host type, with vSAN only and with part of the workload storage on FSx for NetApp ONTAP, sized on the same workload and settings, each with its CPU performance factor. Ranked newest platform first, then fewest hosts: a previous-generation host with more cores and memory per host isn't the better design just because it needs fewer hosts. EVS hosts are priced per host, so compare the options on price."),
    table(["Rank", "Host type", "Platform", "CPU perf. (× i4i)", "Storage", "Hosts", "Cores", "Set by", "Note"], ranked.map((o, i) => [String(i + 1), o.host, o.platform || "–", nf(o.perf, 2), o.storageLabel, nf(o.hosts), nf(o.cores), LIMIT[o.limiter] || o.limiter,
      [o.best ? "recommended" : "", o.current ? "selected" : "", o.future ? "not yet on EVS" : "", o.offered ? "" : "not offered in this region", o.storage === "fsxn" && o.sameAsVsan ? "no gain: not storage-bound" : "", o.feasible ? "" : "doesn't fit the limits"].filter(Boolean).join(", ")]), [3, 5, 6]),
  ] : [];

  const mgmt = r.sddcs[0] && r.sddcs[0].mgmt;
  const mgmtBlocks = DB.mgmt.length ? [p("Management, workload domain appliances, add-ons and NSX Edges each environment's Cluster-1 carries."), ...DB.mgmt] : mgmt ? [
    p(`Management and add-on load in Cluster-1${r.n > 1 ? " of each environment (environment 1 shown)" : ""}.`),
    table(["Component", "vCPU", "RAM GB", "Disk GB"], mgmt.items.map(i => [i.name, nf(i.vcpu), nf(i.ram), nf(i.stor * 1024)]), [1, 2, 3]),
  ] : [];

  const checks = (r.warnings || []).map(x => `${x.lvl === "crit" ? "Action: " : x.lvl === "warn" ? "Check: " : ""}${plain(x.t)}`);
  const big = (r.fit || []).slice(0, 25).map(f => [f.name, f.group, nf(f.cpus), nf(f.memGiB, 1), f.lvl, nf(f.cores), nf(f.threads)]);
  const checkBlocks = [
    checks.length ? list(checks) : p("No checks raised."),
    ...(big.length ? [p(`Large VMs against ${h.id} (${nf(h.cores)} cores, ${nf(h.threads)} threads per host)${r.fit.length > 25 ? `: the first 25 of ${nf(r.fit.length)}, all in the Excel export` : ""}:`),
      table(["VM", "Group", "vCPU", "vRAM GiB", "Level", "Host cores", "Host threads"], big, [2, 3, 5, 6])] : []),
  ];

  const srcBlocks = [
    ...(files.length ? [p(`RVTools exports: ${files.map(f => f.fileName).join(", ")}. Scope: ${scope.includeOff === false ? "powered-off VMs left out" : "powered-off VMs included"}; templates ${scope.templatesStorage === false ? "not counted" : "count as storage only"}; grouped by ${scope.groupBy || "file"}${scope.patterns ? `; excluded names matching ${scope.patterns}` : ""}.`)] : []),
    ...(sources.length ? [list(sources.map(plain))] : []),
    p("Disclaimer. " + DISCLAIMER),
  ];

  return {
    tool, title: "Amazon EVS sizing report", customer: S.customer || "Customer", site: region || S.region || "", version: "Amazon EVS", date: today, status: "Draft for review",
    cover: [["AWS region", region || S.region || "–"], ["Service", "Amazon Elastic VMware Service (EVS)"], ["Date", today], ["Status", "Draft for review"]],
    brand: BRAND, summary,
    sections: [
      sec("summary", "Executive summary", [p(summary), list(execItems), ...(S.notes ? [p(`Notes: ${S.notes}`)] : [])]),
      sec("workload", "Workload", [groupsTable]),
      sec("assumptions", "Sizing assumptions", [assumptions]),
      ...(DB.fleet.length ? [sec("fleet", "VCF fleet design", DB.fleet)] : []),
      sec("sddcs", "Recommended configuration", sddcBlocks),
      sec("need", "Resource demand and the deciding factor", needBlocks),
      sec("capacity", "Capacity breakdown", [fig("capacity", CAP.capacity), ...usageBlocks(cap, r.sddcs.some(x => x.stretched))]),
      ...(optBlocks.length ? [sec("options", "Options compared", optBlocks)] : []),
      ...(DB.ext.length ? [sec("storage", "External storage", DB.ext)] : []),
      ...(DB.net.length ? [sec("network", "EVS network design", DB.net)] : []),
      ...(mgmtBlocks.length ? [sec("mgmt", "Management and add-ons", mgmtBlocks)] : []),
      sec("checks", "Checks and large VMs", checkBlocks),
      sec("sources", "Sources and assumptions", srcBlocks),
    ],
  };
}

/** Host-based report: how many average VMs fit on the hosts set per cluster (r from hostCapacity). Same shape as vmcReport. */
export function hostReport({ S, r, sources = [], today, tool = "Amazon EVS Advanced Designer", set = "", region = "", notes = [], deducted = "", cap = null, topo = null, design = null }) {
  NM = (design && design.names) || []; const DB = designBlocks(design, S);
  const a = r.avg, LIM = { cpu: "CPU", ram: "RAM", stor: "Storage" };
  const fin = (v) => (isFinite(v) ? nf(v) : "no limit");
  const summary = `${nf(r.vms)} VMs of ${a.vcpu} vCPU, ${nf(a.ram)} GiB RAM and ${nf(a.stor)} GiB storage fit on ${r.bom ? `${nf(r.hosts)} hosts (${r.bom.map(b => `${nf(b.hosts)} × ${b.id}`).join(" + ")})` : `${nf(r.hosts)} × ${r.host.id} hosts`} in ${r.n === 1 ? "1 environment" : `${nf(r.n)} environments`} (${nf(r.clusters)} cluster${r.clusters === 1 ? "" : "s"}), limited by ${LIMIT[r.limiter] || r.limiter}.`;
  const items = [
    `On its own, CPU would allow ${fin(r.by.cpu)} VMs, memory ${fin(r.by.ram)} and storage ${fin(r.by.stor)}.`,
    `Physical cores: ${nf(r.cores)}; at ${nf(r.vms)} VMs that is ${nf(a.vcpu * r.vms / Math.max(1, r.cores), 2)} allocated vCPU per physical core. The CPU policy's ${S.cpuRatio}:1 applies to the vCPU in use (${S.cpuUtil ?? 100}%)${((Number((S.hostPerf || {})[r.host.id]) > 0 ? +S.hostPerf[r.host.id] : (r.host.perf || 1))) !== 1 ? ` on ${r.host.id} cores worth ${nf(Number((S.hostPerf || {})[r.host.id]) > 0 ? +S.hostPerf[r.host.id] : r.host.perf, 2)} × i4i` : ""}, as in Broadcom's VMware Cloud Sizer, so the allocated figure is higher.`,
    ...(deducted ? [deducted] : []),
    ...(r.vmsToday !== null && r.vmsToday !== undefined ? [`Growth over the term (${S.growth}%) is applied to each VM: ${nf(r.vmsToday)} fit today; ${nf(r.vms)} leaves room for that growth.`] : []),
    ...(r.host.future ? [`${r.host.id} isn't offered on Amazon EVS yet: these figures use the EC2 specification and are an estimate.`] : []),
    ...(r.bom ? [`Host types: ${r.bom.map(b => `${nf(b.hosts)} × ${b.id}`).join(" + ")}, set per cluster.`] : []),
    ...(r.sddcs.some(x => x.region) ? [`Regions: ${r.sddcs.map((x, i) => `${en(i + 1)} ${regionName(regOf(x, S))}`).join("; ")}.`] : []),
    ...(set ? [`Sizing assumptions: ${set}.`] : []),
    ...(r.stAny ? [`Stretched clusters: ${r.sddcs.map((x, i) => x.stretched ? `${en(i + 1)} ${x.clusters.map((c, ci) => (c.stretched ? cn(i + 1, ci + 1) : "")).filter(Boolean).join(", ")}` : "").filter(Boolean).join("; ") || "none"}; each holds its VMs in both AZs.`] : []),
  ];
  const kv = [...(set ? [["Assumption set", set]] : []), ["Average VM size", `${a.vcpu} vCPU · ${nf(a.ram)} GiB · ${nf(a.stor)} GiB`], ["Host type", r.host.id + (r.host.future ? " (not yet on EVS: estimate)" : "")], ["Growth over the term", `${S.growth || 0}%`],
    ["CPU ratio (vCPU : core)", `${S.cpuRatio}:1`], ["Hyper-threading weight", `${S.htWeight || 0}%`], ["CPU headroom", `${S.cpuHeadroom || 0}%`], ["Target RAM ratio", `${S.ramRatio}:1`],
    ["VM memory overhead", `${S.vmOverhead}%`], ["Memory fill target", `${S.memFill}%`], ["CPU utilization", `${S.cpuUtil ?? 100}%`], ["Memory utilization", `${S.memUtil ?? 100}%`], ["Host memory overhead (ESA / OSA)", `${S.memOvEsa ?? 0} / ${S.memOvOsa ?? 0} GiB per host`], ["HA admission control", S.haSpare ? `${S.haSpare} host${S.haSpare > 1 ? "s" : ""} per cluster` : "none"], ["Max VMs per host", S.maxVmsHost ? nf(S.maxVmsHost) : "no limit"], ["CPU performance (× i4i)", nf(Number((S.hostPerf || {})[r.host.id]) > 0 ? +S.hostPerf[r.host.id] : (r.host.perf || 1), 2)], ["vSAN overhead (ESA / OSA)", `${S.vsanOvEsa ?? 0}% / ${S.vsanOvOsa ?? 0}% of raw`],
    ["vSAN free-space reserve", `${S.vsanSlack}%`], ["Compression ratio", `${S.compression}:1`], ["Management cluster", `${(r.mgmtMode || S.mgmtCluster) === "shared" ? "Cluster-1 runs management and workloads" : "Cluster-1 runs management only"}${S.mgmtCluster === "auto" ? " (Auto)" : ""}`],
    ["VCF deployment profiles", (design && design.fleetProfiles) || S.profile], ["VCF licensed cores", nf(r.licCores || 0)], ["External storage", S.extScope === "cluster" ? "set per cluster" : S.extOn ? `${S.extPct}% of VM storage` : "off"], ["VCF fleet design", `environments 2+: ${{ wld: "workload domains", instance: "additional instances", fleet: "new fleets" }[S.envRoleDefault] || "workload domains"}; NSX ${S.wldNsx}`], ["NSX Edges", `${S.edgePairs} pair${+S.edgePairs === 1 ? "" : "s"} per environment, ${S.edgeSize}`], ["NSX Federation", S.fedOn ? `${{ mgmt: "management domains", wld: "workload domains", both: "management domains and workload domains (two federations)" }[S.fedScope] || "management domains"}, Global Manager ${S.fedGm === "large" ? "Large" : "Medium"}` : "off"]];
  const rows2 = []; for (let i = 0; i < kv.length; i += 2) rows2.push([...kv[i], ...(kv[i + 1] || ["", ""])]);
  const rows = r.sddcs.flatMap((x, i) => x.clusters.map((c, ci) => [ci === 0 ? `${en(i + 1)}${regOf(x, S) ? ` (${regionName(regOf(x, S))})` : ""}` : "",
    (ci === 0 ? (c.role === "mgmt" ? "Cluster-1 (management only)" : "Cluster-1 (management + workloads)") : `Cluster-${ci + 1}`) + (c.hostId ? ` · ${c.hostId}` : "") + (c.stretched ? " · stretched" : r.stAny ? " · single AZ" : "") + (c.policy ? ` · ${c.policy.name} policy` : ""),
    c.stretched ? `${nf(c.total)} (${nf(c.total / 2)} per AZ)` : nf(c.total), nf(c.vms), pct(c.total ? c.d.cores / (c.total * c.hostCores * (c.eff || ((1 + (S.htWeight || 0) / 100) * (1 - (S.cpuHeadroom || 0) / 100)))) : null),
    pct(c.total ? c.d.ram / (c.total * c.effRamGiB) : null), pct(c.vsanUsable ? c.d.vsan / c.vsanUsable : null), c.role === "mgmt" ? "–" : LIM[Object.entries(c.by).sort((p1, q) => p1[1] - q[1])[0][0]], c.prot + (c.protBelow ? ` (below policy: ${c.protBelow})` : "")]));
  return {
    tool, title: "Amazon EVS host-based sizing report", customer: S.customer || "Customer", site: region || S.region || "", version: "Amazon EVS", date: today, status: "Draft for review",
    cover: [["AWS region", region || S.region || "–"], ["Service", "Amazon Elastic VMware Service (EVS)"], ["Date", today], ["Status", "Draft for review"]],
    brand: BRAND, summary,
    sections: [
      sec("summary", "Executive summary", [p(summary), list(items), ...(S.notes ? [p(`Notes: ${S.notes}`)] : [])]),
      sec("assumptions", "Sizing assumptions", [table(["Setting", "Value", "Setting", "Value"], rows2)]),
      ...(DB.fleet.length ? [sec("fleet", "VCF fleet design", DB.fleet)] : []),
      sec("sddcs", "Environments and clusters", [p("Each cluster holds as many average VMs as fit with the same rules as workload-based sizing: the sizing policy, Cluster-1 management and add-ons, the vSAN policy, compression and free-space reserve, stretched clusters and HA admission control. Use is at that number of VMs."),
        ...topoFigs(r, topo, S),
        table(["Environment", "Cluster", "Hosts", "VMs", "CPU", "RAM", "vSAN", "Limited by", "vSAN policy"], rows, [2, 3, 4, 5, 6])]),
      sec("capacity", "Capacity breakdown", [fig("limits", "VMs each resource would allow on its own: the shortest sets how many fit."), fig("capacity", CAP.capacity), ...usageBlocks(cap, r.stAny)]),
      ...(DB.ext.length ? [sec("storage", "External storage", DB.ext)] : []),
      ...(DB.net.length ? [sec("network", "EVS network design", DB.net)] : []),
      ...(DB.mgmt.length ? [sec("mgmt", "Management and add-ons", DB.mgmt)] : []),
      ...(notes.length ? [sec("checks", "Checks", [list(notes.map(plain))])] : []),
      sec("sources", "Sources and assumptions", [list(sources.map(plain)), p("Disclaimer. " + DISCLAIMER)]),
    ],
  };
}

// a CSS string for content: "…"
const cssStr = (t) => `"${String(t).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\n\r]+/g, " ").replace(/</g, "\\3C ")}"`;   // \3C: a "<" can't end the style element
// the wordmark as a small SVG picture, so it keeps its two colours in the page header
const markSvg = (mark) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="74" height="13"><text x="0" y="13" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700">${mark.map(m => `<tspan fill="${m.color}">${m.text}</tspan>`).join("")}</text></svg>`);

/** A standalone HTML page for the report, styled for screen and print (the PDF is the browser printing it).
 *  opts.brand and opts.footer: a header and footer on every printed page (page margin boxes: Chrome and Edge; elsewhere the cover line still credits it). */
export function reportPage(bodyHtml, title, opts = {}) {
  const B = opts.brand, mbox = "font: 7.5pt \"Segoe UI\", Arial, sans-serif; color: #5b6b7c;";
  const margins = B ? `
    @top-left { content: url("${markSvg(B.mark)}"); vertical-align: bottom; padding-bottom: 2.5mm; margin-bottom: 4mm; border-bottom: 0.75pt solid #0b6fb8; }
    @top-center { content: ""; margin-bottom: 4mm; border-bottom: 0.75pt solid #0b6fb8; }
    @top-right { content: ${cssStr(`${B.credit} ${B.link.text}`)}; ${mbox} vertical-align: bottom; padding-bottom: 2.5mm; margin-bottom: 4mm; border-bottom: 0.75pt solid #0b6fb8; }
    @bottom-left { content: ${cssStr(opts.footer || title)}; ${mbox} vertical-align: top; padding-top: 2.5mm; margin-top: 4mm; border-top: 0.5pt solid #cfd8e3; }
    @bottom-center { content: ""; margin-top: 4mm; border-top: 0.5pt solid #cfd8e3; }
    @bottom-right { content: "Page " counter(page) " of " counter(pages); ${mbox} vertical-align: top; padding-top: 2.5mm; margin-top: 4mm; border-top: 0.5pt solid #cfd8e3; }` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title.replace(/</g, "&lt;")}</title>
<style>
  @page { size: A4; margin: ${B ? "24mm 14mm 22mm" : "16mm 14mm"};${margins}
  }
  body { font: 10.5pt/1.45 "Segoe UI", Arial, sans-serif; color: #1a2430; margin: 0; }
  .hld { max-width: 180mm; margin: 0 auto; }
  .hld-cover { border-bottom: 2px solid #1f5fa6; padding-bottom: 10px; margin-bottom: 14px; }
  .hld-kicker { color: #1f5fa6; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; font-size: 9pt; margin: 0; }
  .hld-cover h2 { font-size: 20pt; margin: 4px 0 8px; }
  .hld-cover dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 12px; margin: 0 0 8px; }
  .hld-cover dt { color: #5b6b7c; } .hld-cover dd { margin: 0; }
  .hint { color: #5b6b7c; font-size: 9pt; }
  .hld-toc ol { margin: 4px 0 12px; padding-left: 20px; columns: 2; }
  .hld-toc h3 { font-size: 11pt; margin: 8px 0 0; }
  .hld-sec h3 { font-size: 13pt; color: #1f5fa6; margin: 16px 0 6px; break-after: avoid; }
  .hld-sec h4 { font-size: 11pt; margin: 12px 0 4px; break-after: avoid; }
  table.hld-table { border-collapse: collapse; width: 100%; font-size: 9pt; margin: 6px 0 10px; }
  .hld-table th { background: #eef3f9; text-align: left; font-weight: 600; }
  .hld-table th, .hld-table td { border: 1px solid #cfd8e3; padding: 3px 6px; vertical-align: top; }
  .hld-table .n { text-align: right; font-variant-numeric: tabular-nums; }
  .hld-table tr { break-inside: avoid; }
  ul { margin: 4px 0 8px; padding-left: 18px; }
  .hld-fig { margin: 8px 0 12px; break-inside: avoid; page-break-inside: avoid; }
  thead { display: table-header-group; } tr { break-inside: avoid; } h2, h3 { break-after: avoid; }
  .hld-fig svg { width: 100%; height: auto; display: block; }
  .hld-fig figcaption { color: #5b6b7c; font-size: 9pt; margin-top: 4px; }
</style></head><body>${bodyHtml}</body></html>`;
}
