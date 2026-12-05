// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The AI assistant's tools in VCF Design Studio Pro: read the design, read the architect's files, size a workload with the engine,
// check the design, and propose changes. A proposal is a list of the same operations the form sends (ops.ts), applied to a draft
// copy so the architect sees the result before anything changes. Host counts, licensing and checks always come from the engine.
// No DOM; tested with a stand-in API.
                                           
import { walk, fleetName, instName, domName, clName, hostSites, rackOf, siteAt, storageOf, hostTypeOf, newPlan, drOf, kitAt, TEMPLATES } from "../design.js";
                                                 
import { idOf, IDENTITY } from "../identity.js";
import { COMPONENTS } from "../components/catalog.js";
import { METHODS } from "../dr.js";
import { GM_SIZES } from "../federation.js";
import { hcxDomains } from "../hcx.js";
import { plan as ipPlan } from "../ipplan.js";
import { objectNames } from "../objects.js";
import { STORAGE_PROTOCOLS } from "../../../engine/src/knowledge.js";
                                          
import { apply } from "../ops.js";
                                    
import { design as run, hostsFor } from "../engine.js";
                                           
import { layout } from "../network.js";
                                                                    
                                         
import { describe } from "./files.js";

/** One batch of changes the assistant proposed, as the architect sees it. */
                                                                        
                          
                                                                                                             
                                                                 
                                                                                                                 
                       
                                                                                                                                    
                                                                                              
                                    
 
                                                                                                       

const r1 = (n        ) => Math.round(n * 10) / 10;

/** The design as the assistant reads it: ids to name things by, every choice that shapes sizing, and the engine's numbers. */
export function designView(d        , r         = run(d)) {
  const L = layout(d, r), byCl = new Map(r.clusters.map(c => [c.id, c])), P = { ...newPlan(), ...d.plan }, I = idOf(d), D = drOf(d);
  const pol = (x                      ) => x ? x.name : "inherit";
  return {
    project: { customer: d.project.customer || "", notes: d.project.notes || "", dns_domain: P.domain || "" },
    average_vm: d.avgVm,
    sizing_policy: { id: d.policy.id, name: d.policy.name, values: d.policy.values },
    settings: { default_host_type: d.defaultHost, management_cpu_ratio: d.mgmtRatio, edge_racks_of_their_own: !!d.network.edgeRacks },
    host_types: d.hostTypes.map(h => ({ id: h.id, name: h.name, vendor: h.vendor, sockets: h.sockets, cores_per_socket: h.cores, ram_gb: h.ramGB, hyperthreading: h.ht, nics: `${h.nics} × ${h.nicGbps} GbE`,
      vsan_drives: h.nvme ? `${h.nvme} × ${h.nvmeTB} TB NVMe` : "none", rack_units: h.u ?? null, watts: h.watts ?? null, fc_hba_ports: h.hba ?? null, default: h.id === d.defaultHost })),
    sites: d.sites.map(s => { const R = rackOf(s, d), x = L.sites.find(y => y.id === s.id);
      return { id: s.id, name: s.name, witness_site: !!s.witness, dns_code: s.code || "", address_block: s.block || "", vlans: `${s.vlanStart}-${s.vlanEnd}`, dns: s.dns || "", ntp: s.ntp || "", tor_asn: s.torAsn ?? null,
        topology: s.topology || "auto", hosts_per_rack: s.hostsPerRack || "auto", rack_u: R.u, power_kw_per_rack: s.powerKw ?? null,
        rack_kit: kitAt(d, s).map(k => `${k.count} × ${k.name || COMPONENTS[k.kind]?.name || k.kind}`), racks_as_fault_domains: s.fdRacks ?? "auto", racks_now: x?.racks.length || 0 }; }),
    storage_systems: d.arrays.map(a => ({ id: a.id, name: a.name, protocol: a.protocol, usable_tib: a.usableTiB, reduction: a.reduction, site: a.site || "", controllers: a.controllers || "", ports: a.ports ?? null })),
    fleets: d.fleets.map((f, fi) => ({ id: f.id, name: fleetName(f, fi), site: f.site || "", profile: f.profile, vcf_automation: f.automation, log_management: f.logs, racks_of_its_own: !!f.ownRacks, policy: pol(f.policy),
      instances: f.instances.map((inst, ii) => ({ id: inst.id, name: instName(inst, ii), site: inst.site || "", profile: inst.profile || "fleet's", racks_of_its_own: !!inst.ownRacks,
        domains: inst.domains.map(dm => ({ id: dm.id, kind: dm.kind, name: domName(f, ii, dm), site: dm.site || "", env: dm.env || "", policy: pol(dm.policy), nsx: dm.nsxCfg || {},
          clusters: dm.clusters.map((cl, ci) => { const o = byCl.get(cl.id);
            return { id: cl.id, name: clName(f, fi, ii, dm, ci), hosts: cl.hosts, engine_needs: o?.need ?? null, limited_by: o?.limiter || "", average_vms_that_fit: o?.vms ?? 0,
              host_type: hostTypeOf(d, cl).id, policy: pol(cl.policy), storage: storageOf(d, cl), vsan_local_protection: cl.local || "auto", fault_domains: cl.fd || 0,
              stretched: !!cl.stretched, site: siteAt(d, f, inst, dm, cl), site2: cl.site2 || "", witness: cl.witness || "auto",
              external_datastores: (cl.ext || []).map(e => ({ storage: e.array, tib: e.tib })), edge_cluster: !!cl.edge, edge: cl.edgeCfg || {},
              memory_tiering: o?.tier ? { drives_per_host: o.tier.drives, tier_gb_per_host: Math.round(o.tier.tierGiB), dram_gb_per_host: o.tier.dramGB, tier_pct: o.tier.pct } : "off",
              rack: cl.rack ?? "auto", rack2: cl.rack2 ?? "auto", distributed_switch: cl.vds || "own", lacp: !!cl.lag, shared_host_networks: !!cl.netShare, fc_switches: cl.fcSw !== false }; }) })) })) })),
    nsx_federations: (d.federations || []).map(F => ({ id: F.id, name: F.name || "", members: F.members, active: F.active, standby: F.standby || "", size: F.size })),
    disaster_recovery: { replication_network: D.repNet,
      protections: r.dr.protections.map(p => ({ id: p.id, protects: p.from, protects_ids: p.fromIds, recovers_to: p.to, recovers_to_id: p.toId, from_site: p.fromSite, to_site: p.toSite, method: p.method, standby: p.standby, vms: p.vms, rpo_min: p.rpo, rto_min: p.rto })),
      recovery_clusters: r.dr.targets.map(t => ({ id: t.id, name: t.name, hosts: t.hosts, hosts_needed: t.need, room_vms: t.room, status: t.status })),
      protection_appliances: r.dr.vcenters.map(v => ({ domain: v.domain, runs_on: v.cluster, servers: v.servers, scale_out: v.scaleOut })) },
    hcx: (d.hcx || []).map(x => ({ id: x.id, name: x.name || "", source: x.source || "outside the design", source_name: x.sourceName || "", destination: x.target, service_mesh_cluster: x.cluster || "", network_extension: x.ne, ne_ha: x.neHa, uplink: x.uplink })),
    identity: { mode: I.mode, provider: I.idp, provisioning: I.provisioning, url: I.url,
      directory: { name: I.dir.name, dc1: I.dir.dc1, dc2: I.dir.dc2, port: I.dir.port, ldaps: I.dir.ldaps, attr: I.dir.attr, baseDn: I.dir.baseDn, bindUser: I.dir.bindUser, groupDn: I.dir.groupDn, userDn: I.dir.userDn },
      roles: I.roles.map(x => ({ id: x.id, group: x.group, scope: x.scope, access: x.access })), break_glass: { holder: I.breakGlass.holder, vault: I.breakGlass.vault, rotation_days: I.breakGlass.rotationDays } },
    ip_and_dns_plan: { skipped: P.skip, mode: P.mode, dns: P.dns, ntp: P.ntp, domain: P.domain, naming_pattern: P.pattern, separator: P.sep, digits: P.digits, naming_prefix: P.customer, fleet_code: P.fleetCode,
      object_prefix: P.objPattern, component_names: P.names, vcf_management_network: P.vcfNet, vlans_per_rack: P.vlanPerRack, asn: P.asn, subnet_sizes: P.sizes, bgp: P.bgp, typed_networks: Object.keys(P.nets).length },
    totals: { hosts: r.hosts, clusters: r.clusters.length, licensed_cores: r.lic.licCores, vsan_raw_tib: r.lic.rawVsan, average_vms_that_fit: r.vmsWld },
    must_fix: r.warnings.filter(w => w.lvl === "crit").map(w => w.t).slice(0, 20),
    to_review: r.warnings.filter(w => w.lvl === "warn").map(w => w.t).slice(0, 20),
  };
}

/** The design as it is now, in short: every site, host type, storage system, fleet, instance, domain and cluster with its id, the
 *  names the architect sees (and the vSphere object name VCF gives each cluster), and what DR, HCX and Federation do. It goes with every
 *  request, refreshed after each proposal, so a name the architect uses can be matched without a read. Long designs are cut short. */
export function outline(d        , r         = run(d), max = 24_000)         {
  const byCl = new Map(r.clusters.map(c => [c.id, c])), O = objectNames(d), site = (id        ) => d.sites.find(s => s.id === id)?.name || id;
  const stor = (s        ) => s === "esa" ? "vSAN ESA" : s === "osa" ? "vSAN OSA" : d.arrays.find(a => a.id === s)?.name || s || "storage not set";
  const L           = [];
  L.push(`Sites: ${d.sites.map(s => `${s.name} [${s.id}]${s.witness ? " (witness)" : ""}`).join(", ")}`);
  L.push(`Host types: ${d.hostTypes.map(h => `${h.name} [${h.id}] ${h.sockets}×${h.cores} cores, ${h.ramGB} GB${h.id === d.defaultHost ? " (default)" : ""}`).join("; ")}`);
  if (d.arrays.length) L.push(`Storage systems: ${d.arrays.map(a => `${a.name || a.protocol} [${a.id}] ${a.protocol} at ${site(a.site || "")}`).join("; ")}`);
  L.push(`Sizing policy: ${d.policy.name}`);
  d.fleets.forEach((f, fi) => {
    L.push(`${fleetName(f, fi)} [${f.id}]${f.site ? ` at ${site(f.site)}` : ""}, profile ${f.profile}${f.automation ? ", VCF Automation" : ""}${f.policy ? `, policy ${f.policy.name}` : ""}`);
    f.instances.forEach((inst, ii) => {
      L.push(`  ${instName(inst, ii)} [${inst.id}]${inst.site ? ` at ${site(inst.site)}` : ""}`);
      for (const dm of inst.domains) {
        L.push(`    ${dm.kind === "mgmt" ? "Management domain" : "Workload domain"} ${domName(f, ii, dm)} [${dm.id}]${dm.site ? ` at ${site(dm.site)}` : ""}${dm.policy ? `, policy ${dm.policy.name}` : ""}`);
        dm.clusters.forEach((cl, ci) => { const o = byCl.get(cl.id), obj = O.byCluster.get(cl.id)?.cluster;
          L.push(`      cluster ${clName(f, fi, ii, dm, ci)}${obj ? ` (vSphere ${obj})` : ""} [${cl.id}] ${cl.hosts} hosts${o ? ` (engine needs ${o.need}, ${o.limiter})` : ""}, ${hostTypeOf(d, cl).name}, ${stor(storageOf(d, cl))}, at ${site(siteAt(d, f, inst, dm, cl))}${cl.stretched ? ` stretched to ${site(cl.site2 || "")}` : ""}${cl.edge ? ", Edge cluster" : ""}${o?.tier ? `, memory tiering ${o.tier.drives} drive${o.tier.drives === 1 ? "" : "s"} (+${Math.round(o.tier.tierGiB)} GB per host)` : ""}${cl.policy ? `, policy ${cl.policy.name}` : ""}`); });
      }
    });
  });
  for (const p of r.dr.protections) L.push(`Protection [${p.id}]: ${p.from} → ${p.to} [${p.toId}], ${p.method}, ${p.standby}, RPO ${p.rpo} min`);
  for (const x of d.hcx || []) L.push(`HCX pair [${x.id}]: ${x.source || x.sourceName || "outside the design"} → ${x.target}`);
  for (const F of d.federations || []) L.push(`NSX Federation [${F.id}]: ${F.members.length} locations`);
  const crit = r.warnings.filter(w => w.lvl === "crit");
  L.push(`Totals: ${r.hosts} hosts, ${r.lic.licCores} licensed cores${crit.length ? `; must fix: ${crit.slice(0, 5).map(w => w.t).join(" | ")}` : ""}`);
  const t = L.join("\n");
  return t.length > max ? t.slice(0, max) + "\n… (cut short: get_design has the rest)" : t;
}

/** What the designer offers to choose from: sizing policies, host templates, storage protocols, rack components, identity providers. */
export function reference(ctx         ) {
  const d = ctx.draft;
  return {
    sizing_policies: (ctx.policies?.list() || []).map(p => ({ id: p.id, name: p.name, built_in: p.builtin, note: p.note || "" })),
    policy_values: POLICY_HELP,
    host_templates: Object.entries(TEMPLATES).map(([k, t]) => ({ template: k, name: t.name, sockets: t.sockets, cores_per_socket: t.cores, ram_gb: t.ramGB, nvme: t.nvme })),
    storage_protocols: Object.entries(STORAGE_PROTOCOLS).map(([k, x]) => ({ id: k, name: x.label })),
    rack_components: Object.values(COMPONENTS).map(c => ({ kind: c.kind, name: c.name, u: c.u })),
    deployment_profiles: ["Auto", "Simple", "HA Small", "HA Medium", "HA Large"],
    dr_methods: Object.entries(METHODS).map(([k, m]) => ({ id: k, name: m.label, about: m.tip })),
    global_manager_sizes: GM_SIZES.map(x => x[0]),
    hcx_domains: hcxDomains(d).map(([id, name]) => ({ id, name })),
    identity_modes: Object.entries(IDENTITY.modes).map(([k, m]) => ({ id: k, name: m.label, use: m.use })),
    identity_providers: Object.entries(IDENTITY.providers).map(([k, x]) => ({ id: k, name: x.label, kind: x.kind })),
    provisioning: Object.entries(IDENTITY.provisioning).map(([k, x]) => ({ id: k, name: x.label, for: x.for })),
  };
}
const POLICY_HELP = "cpuRatio (vCPU per core, 0.5-32), cpuUtil (% of CPU to fill, 1-100), htWeight (% a hyperthread counts, 0-100), cpuHeadroom (%), ramRatio (memory overcommit, 1-4), memUtil (%), memReserve (% kept for ESX), memFill (%), vmOverhead (%), growth (%), haSpare (spare hosts per cluster, 0-4), protection (auto, raid1, raid5, raid6), vsanSlack (% free), compression (1-4)";

/** The IP / VLAN / DNS plan as it stands: each network (its key to change it), with the planned or typed values. */
export function ipView(d        , site         ) {
  const r = run(d), P = ipPlan(d, r, layout(d, r)), nets = P.nets.filter(n => !site || n.site === site || n.siteName === site);
  return { skipped: P.skipped, missing: P.missing.slice(0, 20),
    networks: nets.slice(0, 300).map(n => ({ key: n.key, name: n.name, site: n.siteName, rack: n.rack, cidr: n.cidr, vlan: n.vlan, gateway: n.gw, mtu: n.mtu, from: n.src || "not set" })),
    more_networks: Math.max(0, nets.length - 300),
    addresses: P.addrs.filter(a => !site || nets.some(n => n.key === a.net)).filter(a => !a.pool).slice(0, 400).map(a => ({ key: a.key || "", component: a.component, fqdn: a.fqdn, ip: a.ip, network: a.net })),
    bgp: P.bgp.map(b => ({ edge_cluster: b.cluster, edge_cluster_id: b.clusterId, tier0: b.t0, asn: b.asn, peer_asn: b.peerAsn })),
    problems: P.warnings.map(w => w.t).slice(0, 20) };
}

/** What a proposal changes, from the engine: hosts and racks before and after, the clusters, and anything that must be fixed. */
export function impact(before        , after        ) {
  const a = run(before), b = run(after), La = layout(before, a), Lb = layout(after, b);
  return { hosts: { before: a.hosts, after: b.hosts }, racks: { before: La.racks, after: Lb.racks }, licensed_cores: { before: a.lic.licCores, after: b.lic.licCores },
    clusters: b.clusters.map(c => ({ id: c.id, name: c.name, hosts: c.hosts, engine_needs: c.need, limited_by: c.limiter, short: c.short })),
    must_fix: b.warnings.filter(w => w.lvl === "crit").map(w => w.t).slice(0, 20) };
}

/** Ops whose ids name something added earlier in the same batch: "as" names it, "@name" uses it (in to, id, from or any value). */
function resolve(o                      , names                     )     {
  const swap = (v         )          => typeof v === "string" && v.startsWith("@") ? (names.get(v.slice(1)) ?? v)
    : Array.isArray(v) ? v.map(swap) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v;
  const { as: _a, ...rest } = o; return swap(rest)      ;
}

/** A sizing policy named by its id (as get_reference lists them) becomes the policy itself; "inherit" (or null) clears an assigned one. */
function policyIds(o    , ctx         )     {
  if (o.op !== "update" || !o.values || !("policy" in o.values)) return o;
  const v = o.values.policy;
  if (v === null || v === "" || v === "inherit") return { ...o, values: { ...o.values, policy: null } };
  if (typeof v !== "string") return o;
  const p = ctx.policies?.assign(v); if (!p) throw new Error(`No sizing policy ${v}. get_reference lists them.`);
  return { ...o, values: { ...o.values, policy: p } };
}

const OPS_GUIDE = `Operations (each an object in "ops"). Name something you add with "as" and use it later in the same list as "@name" (for example "to":"@f2", "values":{"site":"@dal"}); a domain added as "w1" has its first cluster as "@w1.cluster", and a fleet added as "f2" its first instance as "@f2.instance".
Add:
- {"op":"add","kind":"site","name":"Dallas","as":"dal"} a site; {"op":"add","kind":"site","witness":true,"name":"Witness"} a witness site (vSAN witnesses only)
- {"op":"add","kind":"fleet","as":"f2"} a fleet with its first instance and management domain (4-host management cluster)
- {"op":"add","kind":"instance","to":"<fleet id>","as":"i2"} another VCF instance (its own management domain)
- {"op":"add","kind":"domain","to":"<instance id>","hosts":8,"as":"w1"} a workload domain with one cluster of that many hosts
- {"op":"add","kind":"cluster","to":"<domain id>","hosts":6,"hostType":"<host type id>"} another cluster in a domain
- {"op":"add","kind":"hostType","template":"S"|"M"|"L"|"MX"} or {"op":"add","kind":"hostType","from":"<host type id>"} (a copy)
- {"op":"add","kind":"array","name":"PowerStore","protocol":"nfs3"|"nfs41"|"fc"|"iscsi"|"nvmetcp"|"nvmefc","site":"<site id>"} an external storage system; "from":"<array id>" copies one to another site
- {"op":"add","kind":"protection","from":"<workload domain or cluster id>","to":"<recovery cluster id>","method":"vr"|"vsan"|"array","standby":"warm"|"pilot"} disaster recovery (VCF Protection and Recovery): protects a workload domain (every cluster) or one cluster, recovering to a cluster in another VCF instance, normally at another site. Then set rpo/rto/vms with update.
- {"op":"add","kind":"federation"} NSX Federation (Auto: every management domain's NSX Manager; needs two or more VCF instances); or with "members":["<domain id>",…],"active":"<instance id>","standby":"<instance id>"
- {"op":"add","kind":"hcx","source":"<domain id, or empty for an environment outside the design>","target":"<domain id>"} an HCX site pair for migration
- {"op":"add","kind":"role","group":"vcf-admins","scope":"all","access":"admin"|"operator"|"readonly"} a role in the role matrix; {"op":"add","kind":"role","starter":true} the usual three
Remove: {"op":"remove","id":"<id>"} a fleet, instance, workload domain, cluster, unused host type or storage system, site, protection, federation, HCX pair or role.
Update: {"op":"update","id":"<id>","values":{...}} with, by what the id names:
- "project": customer, notes. "avgVm": vcpu, ram (GB), stor (GB). "settings": defaultHost (host type id), mgmtRatio (management vCPU per core, 1-8). "network": edgeRacks (true: Edge clusters get racks of their own)
- "policy": {"policy":"<policy id from get_reference>"} the global sizing policy, or {"set":{"cpuRatio":5,…}} single values
- site: name, code (location in DNS names: the short code the naming pattern puts at {location}), block (address block a.b.c.d/nn), vlanStart, vlanEnd, dns, ntp (the site's own servers, comma separated; DNS: IP addresses, at most two; two of each recommended), torAsn, witness, topology ("auto","single","l3","l2","threetier"), hostNets ("rack": networks per rack, "site": the same in every rack), hostsPerRack ("auto" or 1-64), rackU (4-60), powerKw (per rack), fdRacks (racks as vSAN fault domains for every vSAN cluster at the site: "auto", 0 off, or 2-16), kit (the rack kit: {"add":"<component kind>"}, {"remove":<line>}, {"<line>":{"count":2}}, or {"reset":true})
- fleet: name, site, profile ("Auto","Simple","HA Small","HA Medium","HA Large"), automation (VCF Automation), logs (VCF Operations for logs), ownRacks, policy ("<policy id>" or "inherit")
- instance: name, site, profile, ownRacks
- domain: name, site, env (DNS environment code, e.g. prod), policy, nsxCfg: {conn: "auto"|"centralized"|"distributed"|"via:<domain id>" (how workloads reach the outside: Edges of its own, distributed transit gateway without Edges, or another domain's Edges), mgr: "auto"|"own"|"mgmt"|"<workload domain id>" (its NSX Manager: own, the management domain's, or shared with that domain), tgwHa: "aa"|"as", ext, priv (VPC external and private transit gateway blocks)}
- cluster: hosts, hostType, policy, tier (NVMe memory tiering: true turns it on with 2 mirrored drives, false off), tierDrives (1, or 2 mirrored: Recommended), tierPct (the tier as % of DRAM, 1-400; 100 recommended), site, storage ("esa","osa" or a storage system id), local (vSAN protection: "auto","none","r1","r5","r6"), fd (fault domains of its own, 0 or 3+, only when it differs from the site's fdRacks), stretched (true/false), site2 (the stretched cluster's second site), witness (witness site id or "auto"), ext (external datastores: {"add":"<storage system id>"}, {"remove":<n>}, {"<n>":{"tib":20}}, or null), edge (true: runs NSX Edges), edgeCfg {nodes 2-8, size "auto"|"medium"|"large"|"xlarge", t0 "aa"|"as"}, rack and rack2 ("auto", "own", or a rack number), vds ("own"|"shared"), lag (LACP), netShare (one set of host networks across its racks), fcSw (false: no FC switches in its racks)
- storage system: name, protocol, usableTiB, reduction (1-10), site, controllers ("aa"|"alua"), ports
- host type: name, vendor ("intel"|"amd"), sockets, cores (per socket), ramGB, ht, nvme (drives), nvmeTB, nics and nicGbps (together), u, watts, hba
- protection: from, to, method, standby, vms (how many average VMs; empty for all), rpo (minutes, 1-10080), rto (minutes, 0 not set). "dr": repNet ("own": vSphere Replication on a network of its own, "esx": on ESX management)
- federation: name, members, member {"<domain id>":true|false}, active, standby, size ("medium","large","xlarge")
- HCX pair: name, source, sourceName (the outside environment's name), target, cluster (service mesh cluster in the destination), ne (Network Extension appliances, 0-16), neHa, uplink ("mgmt"|"own")
- role: group, scope ("all", a fleet, instance or domain id), access
- "identity": mode ("instance"|"embedded"), idp (provider id), provisioning, url (https://), dir {name, dc1, dc2, port, ldaps, attr, baseDn, bindUser, groupDn, userDn}, breakGlass {holder, vault, rotationDays, notes}. Never passwords.
- "plan" (IP and DNS plan): skip, mode ("auto"|"manual"), dns (default DNS servers for sites without their own: IP addresses, at most two), ntp, domain, pattern (naming, with {component} and {n}; tokens {customer} {env} {location} {domain} {rack}), sep ("" or "-"), digits (1-3), customer (naming prefix), fleetCode, objPattern, names {<component>: "<short name>"}, vcfNet ("separate"|"vm"), vlanPerRack ("same"|"unique"), asn {nsx, tor, perRack}, sizes {smallest, largest} (prefix lengths), bgp {cluster: "<edge cluster id>", asn, peerAsn}, net {key: "<network key from get_ip_plan>", cidr, vlan, gw, mtu}, ip {key, ip}, host {key, name}`;

export const TOOLS           = [
  { name: "get_design", description: "The design as it stands with your proposed changes so far (the draft): sites, host types, storage systems, fleets, instances, domains and clusters with their ids, and the engine's numbers (hosts, what limits each cluster, average VMs that fit, checks that must be fixed). Read it before proposing anything.",
    input_schema: { type: "object", properties: {} },
    run: (_i, ctx) => designView(ctx.draft) },
  { name: "get_reference", description: "What the designer offers to choose from: sizing policies (by id), what each policy value means, host templates, storage protocols, rack components, deployment profiles, disaster recovery methods, Global Manager sizes, domains HCX can pair, identity modes, providers and provisioning methods.",
    input_schema: { type: "object", properties: {} },
    run: (_i, ctx) => reference(ctx) },
  { name: "get_ip_plan", description: "The IP, VLAN and DNS plan of the draft: every network with its key (to change it with the plan's net), site, rack, subnet, VLAN, gateway and MTU, whether each was planned or typed; each component's DNS name and address (with its key for the plan's ip and host); the BGP peering per Edge cluster; and what's missing. Give a site id or name to see one site.",
    input_schema: { type: "object", properties: { site: { type: "string" } } },
    run: (i, ctx) => ipView(ctx.draft, i.site ? String(i.site) : undefined) },
  { name: "list_files", description: "The files the architect added, each with its id, kind (rvtools, ppw for Broadcom's Planning and Preparation Workbook, table, text, pdf, image) and a one-line summary.",
    input_schema: { type: "object", properties: {} },
    run: (_i, ctx) => ctx.files.map(f => ({ id: f.id, name: f.name, kind: f.kind, note: f.note })) },
  { name: "read_file", description: "One file's contents as this tool can read them: an RVTools export's workload totals (VMs, vCPU, RAM GiB, used and allocated TiB, today's hosts and cores, CPU models, cluster names), a Planning and Preparation Workbook's filled input cells, a spreadsheet's sheets and first rows, or a document's text. VM-level rows of RVTools exports are never sent.",
    input_schema: { type: "object", properties: { id: { type: "string" }, part: { type: "integer", description: "For long text: 1 (default), 2, 3…" } }, required: ["id"] },
    run: (i, ctx) => { const f = ctx.files.find(x => x.id === i.id || x.name === i.id); if (!f) throw new Error(`No file ${i.id}. list_files shows them.`);
      const part = Math.max(1, Number(i.part) || 1); if (part > 1 && f.text) return { id: f.id, text: f.text.slice((part - 1) * 40_000, part * 40_000) || "(no more text)" };
      return describe(f); } },
  { name: "hosts_for_workload", description: "How many hosts a cluster in the draft needs to also run a workload, from the sizing engine (the cluster's policy, host type, storage and what it already runs), and what limits it. Use the totals from an RVTools file. Then set the cluster's hosts with propose_changes.",
    input_schema: { type: "object", properties: { cluster_id: { type: "string" }, vms: { type: "number" }, vcpu: { type: "number" }, ram_gib: { type: "number" }, used_tib: { type: "number" } }, required: ["cluster_id", "vms", "vcpu", "ram_gib", "used_tib"] },
    run: (i, ctx) => { const r = run(ctx.draft), x = hostsFor(r, String(i.cluster_id), { vms: Number(i.vms) || 0, vcpu: Number(i.vcpu) || 0, ramGiB: Number(i.ram_gib) || 0, usedTiB: Number(i.used_tib) || 0 });
      if (!x) throw new Error(`No cluster ${i.cluster_id} in the draft. get_design lists them.`);
      return { cluster_id: i.cluster_id, hosts_needed: x.hosts, limited_by: x.limiter, by_cpu: x.cpuH, by_ram: x.ramH, by_storage: r1(x.storH), minimum: x.floor }; } },
  { name: "check_design", description: "The draft's checks from the engine: what must be fixed, what to review, and notes.",
    input_schema: { type: "object", properties: {} },
    run: (_i, ctx) => { const r = run(ctx.draft); return { must_fix: r.warnings.filter(w => w.lvl === "crit").map(w => w.t), to_review: r.warnings.filter(w => w.lvl === "warn").map(w => w.t), notes: r.warnings.filter(w => w.lvl === "info").map(w => w.t).slice(0, 25) }; } },
  { name: "propose_changes", description: `Propose a batch of changes to the draft. They are checked like any edit; if one fails, nothing in the batch is taken and you get the reason. The architect sees every batch with its effect and applies them together. ${OPS_GUIDE}`,
    input_schema: { type: "object", properties: {
      summary: { type: "string", description: "One plain sentence: what this batch does and why." },
      sources: { type: "array", items: { type: "string" }, description: "Where customer facts came from (a file name, or 'the architect')." },
      ops: { type: "array", items: { type: "object" } } }, required: ["summary", "ops"] },
    run: (i, ctx) => {
      const list = Array.isArray(i.ops) ? i.ops                             : []; if (!list.length) throw new Error("No operations.");
      let d = ctx.draft; const names = new Map                (), done       = [], added                         = {};
      for (const [k, o] of list.entries()) {
        const op = policyIds(resolve(o, names), ctx), a = apply(d, [op]);
        if (a.errors.length) throw new Error(`Operation ${k + 1} (${JSON.stringify(o).slice(0, 160)}): ${a.errors.join(" ")} Nothing in this batch was taken.`);
        if (o.as && a.added[0]) { names.set(o.as, a.added[0]); added[o.as] = a.added[0];
          // what came with it: a domain's first cluster ("@name.cluster"), a fleet's first instance ("@name.instance")
          const w = op.op === "add" && (op.kind === "domain" || op.kind === "fleet") ? walk(a.design).find(x => x.dom.id === a.added[0] || x.fleet.id === a.added[0]) : undefined;
          if (w && op.op === "add" && op.kind === "domain") { names.set(`${o.as}.cluster`, w.cl.id); added[`${o.as}.cluster`] = w.cl.id; }
          if (w && op.op === "add" && op.kind === "fleet") { names.set(`${o.as}.instance`, w.inst.id); added[`${o.as}.instance`] = w.inst.id; } }
        d = a.design; done.push(op);
      }
      const before = ctx.draft; ctx.draft = d;
      ctx.batches.push({ summary: String(i.summary || "Changes"), ops: done, sources: Array.isArray(i.sources) ? i.sources.map(String) : [] });
      return { taken: done.length, new_ids: added, effect: impact(before, d) };
    } },
  { name: "discard_proposal", description: "Throw away every change proposed so far in this conversation and start again from the design as it is.",
    input_schema: { type: "object", properties: {} },
    run: (_i, ctx) => { ctx.draft = ctx.base; ctx.batches.length = 0; return "Discarded. The draft is the design as it is."; } },
  { name: "ask_user", description: "Ask the architect a question when you need something only they know (which file is which site, which site is the main one, names, how many fault-domain racks). Give 2 to 5 short options when there are obvious answers; they can also type their own. Ask one question at a time; the conversation waits for the answer.",
    input_schema: { type: "object", properties: { question: { type: "string" }, options: { type: "array", items: { type: "string" } } }, required: ["question"] },
    run: () => "asked" },
];
export const toolSpecs = ()             => TOOLS.map(({ name, description, input_schema }) => ({ name, description, input_schema }));
export { OPS_GUIDE, hostSites, walk, policyIds };
