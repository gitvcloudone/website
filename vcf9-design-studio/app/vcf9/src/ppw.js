// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Filling the user's own copy of Broadcom's VCF Planning and Preparation Workbook (9.1.x) from the design: the workbook's input
// cells have Excel names (input_mgmt_vc_fqdn, mgmt_vcf_management_network_chosen and so on), so a value goes to the cell its
// name points at, whatever the layout of the release. What's filled: the first instance's management domain (Deploy Management
// Domain), its first Edge cluster (Configure Management Domain), the first workload domain and its first Edge cluster (Deploy and
// Configure Workload Domain). Passwords are never filled. Cells holding a formula are left alone. Everything runs in the browser:
// the workbook never leaves the user's machine. The workbook itself isn't part of this site (it's Broadcom's).
                                                             
import { newPlan, storageOf, hostTypeOf, instName, siteAt, site2At, siteName, find, domName, siteServers } from "./design.js";
                                          
                                              
import { plan, netsOfCluster } from "./ipplan.js";
                                                    
import { objectNames } from "./objects.js";
import { idOf, IDENTITY } from "./identity.js";
import { connOf, edgeOf, nsxMgrOf } from "./nsx.js";
import { STORAGE_PROTOCOLS } from "../../engine/src/knowledge.js";
import { readZip, itemText, newItem, writeZip } from "../../studio/src/export/zipedit.js";
import { xml } from "../../studio/src/export/zip.js";

                                        
                                                                          
                                                                                                                                                                                              

const isIp = (t        ) => /^\d+\.\d+\.\d+\.\d+$/.test(t);
const mask = (prefix        ) => [24, 16, 8, 0].map(s => ((prefix ? (0xffffffff << (32 - prefix)) >>> 0 : 0) >>> s) & 255).join(".");

/** The workbook values this design gives, by the workbook's cell names; notes say what's left for the user. */
export function ppwFields(d        , r        , L           )                                          {
  const P = plan(d, r, L), O = objectNames(d), Q = { ...newPlan(), ...d.plan }, fields             = [], notes           = [];
  if (P.skipped) return { fields, notes: ["The IP and DNS plan is skipped: plan it first, then fill the workbook."] };
  const put = (name        , value                              , what        ) => { if (value !== undefined && value !== null && value !== "") fields.push({ name, value, what }); };
  const f = d.fleets[0], inst = f.instances[0], mg = inst.domains[0], mc = mg.clusters[0];
  const net = (kind                 , owner        ) => P.nets.find(n => n.kind === kind && n.key.startsWith(owner + ":"));
  const gwCidr = (n          ) => n?.gw && n.cidr ? `${n.gw}/${n.cidr.split("/")[1]}` : "";
  const pool = (n          ) => { const a = n && P.addrs.find(x => x.pool && x.net === n.key && / to /.test(x.ip)); return a ? a.ip.split(" to ") : ["", ""]; };
  const addr = (comp        , owner         , node         ) => P.addrs.find(a => a.comp === comp && (!owner || a.owner === owner) && (node === undefined || a.node === node));
  const ip = (comp        , owner         , node         ) => { const a = addr(comp, owner, node); return a && isIp(a.ip) ? a.ip : ""; };
  const fq = (comp        , owner         , node         ) => addr(comp, owner, node)?.fqdn || "";
  const vm = net("vmmgmt", inst.id), vcf = Q.vcfNet === "separate" ? net("vcfmgmt", inst.id) : undefined;
  const servers = (t        ) => t.split(/[\s,;]+/).filter(Boolean);

  // ---------- Deploy Management Domain ----------
  put("input_vcf_instance_name", (inst.name || "").trim() || siteName(d, siteAt(d, f, inst, mg, mc)), "VCF instance name");
  put("input_mgmt_sddc_domain", O.byCluster.get(mc.id)?.domain, "Management domain name");
  const SV = siteServers(d, siteAt(d, f, inst, mg, mc));   // the management domain's site's servers (its own, else the plan's)
  servers(SV.dns).slice(0, 2).forEach((x, i) => put(`input_region_dns${i + 1}_ip`, x, `DNS server ${i + 1}`));
  servers(SV.ntp).slice(0, 2).forEach((x, i) => put(`input_region_ntp${i + 1}_server`, x, `NTP server ${i + 1}`));
  put("input_parent_dns_zone", Q.domain, "DNS domain");
  put("mgmt_dpg_reuse_chosen", "Use a separate dedicated network", "VM management network: its own network");
  put("mgmt_vcf_management_network_chosen", vcf ? "Use a separate dedicated network" : "Use VM management network", "VCF management network");
  const opsNodes = P.addrs.filter(a => a.comp === "ops" && a.owner === inst.id).length;
  put("mgmt_domain_vcf_operations_ha_mode_chosen", opsNodes > 1 ? "High Availability (Three-Node)" : "Simple", "VCF Operations deployment model");
  const net3 = (pre        , n                     , what        ) => { if (!n) return; put(`${pre}_vlan`, n.vlan || "", `${what} VLAN`); put(`${pre}_mtu`, n.mtu, `${what} MTU`); put(`${pre}_gateway_cidr`, gwCidr(n), `${what} gateway`); };
  net3("input_mgmt_az1_mgmt_vm", vm, "VM management");
  if (vcf) net3("input_mgmt_az1_vcf_mgmt", vcf, "VCF management");
  const svc = addr("mgmtSvcRange", inst.id)?.ip.split(" to ") || [], auto = addr("autoRange", inst.id)?.ip.split(" to ") || [];
  put("input_flt_vcfms_node_pool_start_ip", svc[0], "VCF management services range start"); put("input_flt_vcfms_node_pool_end_ip", svc[1], "VCF management services range end");
  put("input_flt_auto_node_pool_start_ip", auto[0], "VCF Automation range start"); put("input_flt_auto_node_pool_end_ip", auto[1], "VCF Automation range end");
  ["a", "b", "c"].forEach((x, i) => { put(`input_xreg_vrops_node${x}_fqdn`, fq("ops", inst.id, i), `VCF Operations node ${i + 1} FQDN`); put(`input_xreg_vrops_node${x}_ip`, ip("ops", inst.id, i), `VCF Operations node ${i + 1} IP`); });
  for (const [k, comp, what] of [["input_xreg_vrops_collector", "cloudProxy", "Cloud Proxy"], ["input_flt_fc", "fleetSvc", "Fleet components"], ["input_flt_ic", "instSvc", "Instance components"],
    ["input_flt_vidb_vip", "idb", "Identity Broker"], ["input_flt_sr", "runtime", "VCF services runtime"], ["input_flt_lc", "license", "VCF License Server"], ["input_xreg_vra_virtual", "auto", "VCF Automation"],
    ["input_sddc_mgr", "sddc", "SDDC Manager"]]         ) { put(`${k}_fqdn`, fq(comp, inst.id), `${what} FQDN`); put(`${k}_ip`, ip(comp, inst.id), `${what} IP`); }
  put("input_flt_auto_sr_fqdn", fq("autoRuntime", inst.id), "VCF Automation services runtime FQDN");
  put("input_mgmt_vc_fqdn", fq("vcenter", mg.id), "Management vCenter FQDN"); put("input_mgmt_vc_ip", ip("vcenter", mg.id), "Management vCenter IP");
  put("input_mgmt_nsxt_vip_fqdn", fq("nsxVip", mg.id), "Management NSX Manager VIP FQDN"); put("input_mgmt_nsxt_vip_ip", ip("nsxVip", mg.id), "Management NSX Manager VIP IP");
  ["a", "b", "c"].forEach((x, i) => { put(`input_mgmt_nsxt_mgr${x}_fqdn`, fq("nsxNode", mg.id, i), `Management NSX Manager ${x.toUpperCase()} FQDN`); put(`input_mgmt_nsxt_mgr${x}_ip`, ip("nsxNode", mg.id, i), `Management NSX Manager ${x.toUpperCase()} IP`); });
  cluster("mgmt", mg, mc, true);
  const mEdge = mg.clusters.find(c => c.edge); if (mEdge) edge("mgmt", mEdge);
  connectivity("mgmt", mg);

  // ---------- Deploy Workload Domain: the first workload domain ----------
  const wlds = f.instances.flatMap(i => i.domains).filter(x => x.kind === "wld"), wd = wlds.find(x => x.id === Q.ppwWld) || wlds[0];
  if (wd) {
    const wc = wd.clusters[0];
    put("input_wld_sddc_domain", O.byCluster.get(wc.id)?.domain, "Workload domain name");
    put("input_wld_vc_fqdn", fq("vcenter", wd.id), "Workload domain vCenter FQDN"); put("input_wld_vc_ip", ip("vcenter", wd.id), "Workload domain vCenter IP");
    const WM = nsxMgrOf(f, wd), wn = (x         ) => domName(f, f.instances.findIndex(i => i.domains.includes(x)), x);
    put("wld_cl01_nsxt_deployent_type_chosen", WM.mode === "own" ? "Create new NSX Manager instance" : "Join existing NSX Manager instance", "NSX Manager: create new or join existing");
    put("wld_bf_nsx_join_manager_chosen", WM.mode === "own" ? "Create new NSX Manager Instance" : "Join existing NSX Manager Instance", "NSX Manager: create new or join existing");
    if (WM.mode !== "own") notes.push(`${wn(wd)} joins ${wn(WM.root)}'s NSX Manager: pick that NSX Manager when you deploy the domain.`);
    if (WM.mode === "own" && addr("nsxVip", wd.id)) {
      put("input_wld_nsxt_vip_fqdn", fq("nsxVip", wd.id), "Workload domain NSX Manager VIP FQDN"); put("input_wld_nsxt_vip_ip", ip("nsxVip", wd.id), "Workload domain NSX Manager VIP IP");
      ["a", "b", "c"].forEach((x, i) => { put(`input_wld_nsxt_mgr${x}_fqdn`, fq("nsxNode", wd.id, i), `Workload domain NSX Manager ${x.toUpperCase()} FQDN`); put(`input_wld_nsxt_mgr${x}_ip`, ip("nsxNode", wd.id, i), `Workload domain NSX Manager ${x.toUpperCase()} IP`); });
    }
    cluster("wld", wd, wc, false);
    const wEdge = wd.clusters.find(c => c.edge), WC = connOf(f, wd); if (wEdge) edge("wld", wEdge);
    else if (WC.via) notes.push(`${wn(wd)} uses ${wn(WC.via)}'s Edge clusters: the workbook's Configure Workload Domain Edge section stays empty.`);
    connectivity("wld", wd);
    const more = wlds.length - 1;
    const dn = (x         ) => domName(f, f.instances.findIndex(i => i.domains.includes(x)), x);
    if (more > 0) notes.push(`The workload domain sheets hold ${dn(wd)}. For ${wlds.filter(x => x !== wd).map(dn).join(", ")}, choose it under Design output and fill another copy.`);
  }
  // ---------- Deploy Fleet Management Day-N: VCF authentication with a directory (the workbook covers AD and OpenLDAP) ----------
  const I = idOf(d), Dr = I.dir;
  if (I.idp === "adldap" || I.idp === "openldap") {
    put("flt_vidb_chosen", "Include", "Configure VCF authentication");
    put("flt_vidb_identity_provider_chosen", I.idp === "adldap" ? "AD/LDAP" : "Open LDAP", "Identity provider");
    put("input_flt_vidb_directory_name", Dr.name, "Directory display name");
    put("flt_vidb_encrypted_connection_chosen", Dr.ldaps ? "Selected" : "Unselected", "Encrypted connection (LDAPS)");
    put("input_flt_vidb_primary_domain_controller", Dr.dc1, "Primary domain controller"); if (Dr.dc1) put("input_flt_vidb_primary_domain_controller_port", Dr.port, "Primary domain controller port");
    put("input_flt_vidb_secondary_domain_controller", Dr.dc2, "Secondary domain controller"); if (Dr.dc2) put("input_flt_vidb_secondary_domain_controller_port", Dr.port, "Secondary domain controller port");
    put("flt_vidb_directory_search_chosen", Dr.attr, "Directory search attribute");
    put("input_flt_vidb_base_dn", Dr.baseDn, "Base DN"); put("input_flt_vidb_bind_username", Dr.bindUser, "Bind user");
    put("input_flt_vidb_group_base_dn", Dr.groupDn, "Group base DN"); put("input_flt_vidb_user_base_dn", Dr.userDn, "User base DN");
  } else if (I.idp) notes.push(`${IDENTITY.providers[I.idp].label}: the workbook's authentication section covers AD and OpenLDAP only; set up the federation in VCF Operations.`);
  if (d.fleets.length > 1 || f.instances.length > 1) notes.push("Only the first fleet's first instance is filled; the design document has the rest.");
  notes.push("Passwords, certificates, backups and other choices outside this design are left for you.");
  return { fields, notes };

  /** A cluster's networks, hosts, storage, switches and port groups: the management domain's first cluster (Deploy Management
   *  Domain) or a workload domain's (Deploy Workload Domain); the two sheets name some cells differently. */
  function cluster(k                , dm         , cl          , isMgmt         ) {
    // the cluster's networks by site and rack: the first rack of its first site is "AZ1"; a stretched cluster's second site is "AZ2";
    // more racks with Layer 3 at the leaf go to the workbook's Additional Racks sheet (workload domains only)
    const W = find(d, cl.id) , s1 = siteAt(d, f, W.inst , dm, cl), s2 = cl.stretched ? site2At(d, s1, cl) : "";
    const at = (kind                 , site        ) => netsOfCluster(P.nets, cl.id).filter(n => n.kind === kind && n.site === site);
    const C = O.byCluster.get(cl.id), esx = at("esx", s1)[0], vmo = at("vmotion", s1)[0], vsan = at("vsan", s1)[0], ipst = at("ipstor", s1)[0], tep = at("tep", s1)[0];
    const pr = storageOf(d, cl), arr = d.arrays.find(a => a.id === pr), proto = arr ? arr.protocol : "", nfsPr = !!proto && STORAGE_PROTOCOLS[proto].kind === "nfs";
    const hostsOn = (n          ) => n ? P.addrs.filter(a => a.comp === "esx" && a.owner === cl.id && a.net === n.key) : [];
    const putHosts = (pre        , n                     , where        ) => {
      const hs = hostsOn(n); if (hs.length > 16) notes.push(`${C?.cluster || "A cluster"}${where}: the workbook lists 16 hosts; the other ${hs.length - 16} aren't filled.`);
      hs.slice(0, 16).forEach((h, i) => { put(`${pre}_host${i + 1}_fqdn`, h.fqdn, `Host ${i + 1} FQDN${where}`); put(`${pre}_host${i + 1}_mgmt_ip`, isIp(h.ip) ? h.ip : "", `Host ${i + 1} management IP${where}`); });
    };
    putHosts(`input_${k}_az1`, esx, "");
    // the split layout the AZ2 and rack sections use: network, mask, gateway, range
    const split = (pre        , n                     , what        , pools = true, cidrKey = "") => {
      if (!n) return; put(`${pre}_vlan`, n.vlan || "", `${what} VLAN`); put(`${pre}_mtu`, n.mtu, `${what} MTU`); put(`${pre}_gateway_ip`, n.gw, `${what} gateway`);
      if (n.cidr) { if (cidrKey) put(`${pre}_${cidrKey}`, n.cidr, `${what} subnet`); else { put(`${pre}_network`, n.cidr.split("/")[0], `${what} network`); put(`${pre}_mask`, mask(+n.cidr.split("/")[1]), `${what} mask`); } }
      if (pools) { const [a, b] = pool(n); put(`${pre}_pool_start_ip`, a, `${what} range start`); put(`${pre}_pool_end_ip`, b, `${what} range end`); }
    };
    if (s2) {
      const z = (kind                 ) => at(kind, s2)[0];
      put(`${k}_stretched_cluster_chosen`, "Include", "vSAN stretched cluster");
      split(`input_${k}_az2_mgmt`, z("esx"), "AZ2 ESX management", false, "cidr");
      putHosts(`input_${k}_az2`, z("esx"), " (AZ2)");
      put(`${k}_az2_reuse_vcf_networkpool_chosen`, "Create a new VCF Network Pool", "AZ2 network pool");
      split(`input_${k}_az2_vmotion`, z("vmotion"), "AZ2 vMotion");
      if (isMgmt) split("input_mgmt_az2_vsan", z("vsan"), "AZ2 vSAN"); else split("input_wld_az2_principal_storage", z("vsan"), "AZ2 vSAN");
      put(`${k}_az2_host_overlay_new_pool_chosen`, "Create New Static IP Pool", "AZ2 host TEP pool");
      split(`input_${k}_az2_host_overlay`, z("tep"), "AZ2 host TEP", true, "cidr");
      // the witness: its name and address, and the witness site's network
      const wa = P.addrs.find(a => a.comp === "witness" && a.owner === cl.id), wn = wa ? P.nets.find(n => n.key === wa.net) : undefined;
      if (wa) { put(`input_${k}_witness_fqdn`, wa.fqdn, "Witness FQDN"); put(`input_${k}_witness_hostname`, wa.fqdn.split(".")[0], "Witness host name"); put(`input_${k}_witness_ip`, isIp(wa.ip) ? wa.ip : "", "Witness IP"); }
      const WS = d.sites.find(x => x.id === wn?.site), WV = WS ? siteServers(d, WS.id) : { dns: Q.dns, ntp: Q.ntp };
      servers(WV.dns).slice(0, 2).forEach((x, i) => put(`input_${k}_witness_dns${i + 1}_ip`, x, `Witness DNS server ${i + 1}`));
      servers(WV.ntp).slice(0, 2).forEach((x, i) => put(`input_${k}_witness_ntp${i + 1}_server`, x, `Witness NTP server ${i + 1}`));
      if (wn) split(`input_${k}_witnessaz_mgmt`, wn, "Witness network", false, "cidr");
    }
    const racks = at("esx", s1).slice(1);
    if (racks.length && isMgmt) notes.push(`${C?.cluster || "The management cluster"}: hosts in ${racks.length} more rack${racks.length > 1 ? "s" : ""} aren't filled; the workbook's Additional Racks sheet covers workload domains only.`);
    else if (racks.length) {
      if (racks.length > 7) notes.push(`${C?.cluster || "A cluster"}: the workbook takes 8 racks; racks after the eighth aren't filled.`);
      racks.slice(0, 7).forEach((rn, j) => {
        const pre = `input_wld_az1_rack${j + 2}`, rk = (kind                 ) => at(kind, s1).find(n => n.rack === rn.rack), where = ` (${rn.rack})`;
        split(`${pre}_mgmt`, rn, `ESX management${where}`, false, "cidr"); putHosts(pre, rn, where);
        put(`wld_az1_rack${j + 2}_reuse_vcf_networkpool_chosen`, "Create a new VCF Network Pool", `Network pool${where}`);
        split(`${pre}_vmotion`, rk("vmotion"), `vMotion${where}`); split(`${pre}_principal_storage`, rk("vsan") || rk("ipstor"), `Principal storage${where}`);
        put(`wld_az1_rack${j + 2}_host_overlay_new_pool_chosen`, "Create New Static IP Pool", `Host TEP pool${where}`); split(`${pre}_host_overlay`, rk("tep"), `Host TEP${where}`);
      });
    }
    const nw = (pre        , n                     , what        , pools = true) => {
      if (!n) return; put(`${pre}_vlan`, n.vlan || "", `${what} VLAN`); put(`${pre}_mtu`, n.mtu, `${what} MTU`); put(`${pre}_gateway_cidr`, gwCidr(n), `${what} gateway`);
      if (pools) { const [a, b] = pool(n); put(`${pre}_pool_start_ip`, a, `${what} range start`); put(`${pre}_pool_end_ip`, b, `${what} range end`); }
    };
    nw(`input_${k}_az1_mgmt`, esx, "ESX management", false);
    nw(`input_${k}_az1_vmotion`, vmo, "vMotion");
    if (isMgmt) { nw("input_mgmt_az1_vsan", vsan, "vSAN"); if (nfsPr) nw("input_mgmt_az1_secondary_storage", ipst, "NFS storage"); }
    else nw("input_wld_az1_principal_storage", vsan || ipst, "Principal storage");
    if (tep) {
      put(`input_${k}_az1_host_overlay_vlan`, tep.vlan || "", "Host TEP VLAN"); put(`input_${k}_az1_host_overlay_mtu`, tep.mtu, "Host TEP MTU");
      if (isMgmt) put("input_mgmt_az1_host_overlay_gateway_cidr", gwCidr(tep), "Host TEP gateway"); else put("input_wld_az1_host_overlay_cidr", tep.cidr, "Host TEP subnet");
      const [a, b] = pool(tep); put(`input_${k}_az1_host_overlay_pool_start_ip`, a, "Host TEP range start"); put(`input_${k}_az1_host_overlay_pool_end_ip`, b, "Host TEP range end");
      if (isMgmt) put("mgmt_host_overlay_addressing_chosen", "IP Pool", "Host TEP addressing");
    }
    put(`input_${k}_cl01_cluster`, C?.cluster, "Cluster name");
    if (isMgmt) put("input_mgmt_datacenter", C?.datacenter, "Datacenter name");
    const ds = C?.datastore || "";
    if (pr === "esa" || pr === "osa") put(`input_${k}_cl01_vsan_datastore`, ds, "vSAN datastore name");
    else if (!isMgmt && proto === "fc") put("input_wld_cl01_vmfs_datastore_name", ds, "VMFS datastore name");
    else if (!isMgmt && proto && STORAGE_PROTOCOLS[proto].kind === "nfs") put("input_wld_cl01_nfs_datastore_name", ds, "NFS datastore name");
    if (isMgmt) {
      const opt                         = { esa: "vSAN-ESA", osa: "vSAN-OSA", fc: "VMFS on Fibre Channel (FC)", nfs3: "NFSv3" }, o = opt[pr] || opt[proto];
      if (o) put("mgmt_principal_storage_chosen", o, "Principal storage"); else notes.push(`Management domain principal storage (${arr ? STORAGE_PROTOCOLS[arr.protocol].label : "none"}) isn't one of the workbook's choices: VCF converges it from an existing vSphere cluster.`);
    }
    // switches: the workbook's "Default" profile is one switch; "Storage Traffic Separation" puts storage on a second
    const vds = C?.vds || [], nics = hostTypeOf(d, cl)?.nics || 2, per = Math.max(1, Math.floor(nics / Math.max(1, vds.length)));
    put(`${k}_cl01_vds_profile_chosen`, vds.length > 1 ? "Storage Traffic Separation" : "Default", "Distributed switch profile");
    vds.forEach((v, i) => {
      const on = i === 0 ? [esx, vmo, tep, ...(vds.length === 1 ? [vsan, ipst] : [])] : [vsan, ipst], mtu = Math.max(1500, ...on.filter(Boolean).map(n => n .mtu));
      const s = `input_${k}_cl01_vds0${i + 1}`, nicList = Array.from({ length: per }, (_, j) => `vmnic${i * per + j}`);
      put(`${s}_name`, v, `Distributed switch ${i + 1} name`); put(`${s}_mtu`, mtu, `Distributed switch ${i + 1} MTU`); put(`${s}_uplink_count`, per, `Distributed switch ${i + 1} uplinks`);
      if (isMgmt) nicList.forEach((x, j) => put(`${s}_uplink${j + 1}`, x, `Distributed switch ${i + 1} uplink ${j + 1}`)); else put(`${s}_pnics`, nicList.join(","), `Distributed switch ${i + 1} physical NICs`);
    });
    const pg = C?.pg || {};
    put(`input_${k}_cl01_az1_mgmt_pg`, pg["esx-mgmt"], "ESX management distributed port group");
    if (isMgmt) { put("input_mgmt_cl01_az1_mgmt_vm_pg", pg["vm-mgmt"], "VM management distributed port group"); put("input_mgmt_cl01_az1_vcf_mgmt_pg", pg["vcf-mgmt"], "VCF management distributed port group"); }
    put(`input_${k}_cl01_az1_vmotion_pg`, pg.vmotion, "vMotion distributed port group");
    if (isMgmt) { put("input_mgmt_cl01_az1_vsan_pg", pg.vsan, "vSAN distributed port group"); put("input_mgmt_cl01_az1_nfs_pg", pg.nfs, "NFS distributed port group"); }
    else put("input_wld_cl01_az1_principal_storage_pg", pg.vsan || pg.nfs || pg["ip-storage"], "Principal storage distributed port group");
  }

  /** A domain's NSX connectivity: the model, the transit gateway's external VLAN (distributed), the VPC IP blocks. */
  function connectivity(k                , dm         ) {
    const C = connOf(f, dm); if (!C.conn) return;
    const pre = O.byCluster.get(dm.clusters[0].id)?.domain || "";
    put(k === "mgmt" ? "mgmt_vns_chosen" : "wld_bgp_chosen", C.conn === "centralized" ? "Centralized Connectivity" : "Distributed Connectivity", "NSX network connectivity");
    if (k === "mgmt") put("mgmt_nsx_overlay_transit_gateway_chosen", C.conn === "centralized" ? "Centralized connectivity" : "Distributed connectivity", "VPC gateway connectivity");
    else put("wld_centralized_connectivity_chosen", C.conn === "centralized" ? "Centralized Connectivity" : "Distributed Connectivity", "Network connectivity");
    const g = P.nets.find(n => n.key === `${dm.id}:dtgw`);
    if (g) { put(`input_${k}_az1_dtgw_vlan`, g.vlan || "", "Transit gateway external VLAN"); put(`input_${k}_az1_dtgw_gateway_cidr`, gwCidr(g), "Transit gateway external gateway"); }
    if (pre) { put(`input_${k}_vpc_ext_ip_blocks_name`, `${pre}-vpc01-ext-ip-block`, "VPC external IP block name"); put(`input_${k}_vpc_priv_ip_blocks_name`, `${pre}-vpc01-priv-ip-block`, "Private transit gateway IP block name"); }
    put(`input_${k}_vpc_ext_ip_blocks_cidr`, C.ext, "VPC external IP block"); put(`input_${k}_vpc_transit_gateway_ip_blocks_cidr`, C.priv, "Private transit gateway IP block");
  }

  /** An Edge cluster: its nodes, Edge TEPs, Tier-0, BGP and uplinks (Configure Management or Workload Domain). */
  function edge(k                , cl          ) {
    const C = O.byCluster.get(cl.id), et = net("etep", cl.id), u1 = net("up1", cl.id), u2 = net("up2", cl.id), b = P.bgp.find(x => x.clusterId === cl.id), pre = vm?.cidr.split("/")[1];
    put(`input_${k}_ec_name`, C?.ec, "Edge cluster name"); put(`input_${k}_tier0_name`, C?.t0, "Tier-0 gateway name");
    const E = edgeOf(f, cl), ff                         = { medium: "Medium", large: "Large", xlarge: "Extra Large" };
    if (k === "mgmt" && E.size === "xlarge") notes.push("Management domain Edges are extra large: the workbook's management Edge form factor stops at Large; set it at deployment.");
    else put(`${k}_ec_formfactor_chosen`, ff[E.size], "Edge form factor");
    put(`${k}_tier0_ha_chosen`, E.t0 === "as" ? "Active Standby" : "Active Active", "Tier-0 high availability");
    if (E.nodes > 2) notes.push(`${C?.ec || "An Edge cluster"} has ${E.nodes} Edge nodes; the workbook lists two, so add the others at deployment.`);
    if (et) put(`input_${k}_ec_mtu`, et.mtu, "Edge tunnel endpoint MTU");
    [0, 1].forEach(i => { const a = addr("edge", cl.id, i); put(`input_${k}_az1_en${i + 1}_fqdn`, a?.fqdn, `Edge node ${i + 1} FQDN`); put(`input_${k}_az1_en${i + 1}_mgmt_cidr`, a && isIp(a.ip) && pre ? `${a.ip}/${pre}` : "", `Edge node ${i + 1} management IP`); });
    if (et) {
      put(`input_${k}_az1_edge_overlay_vlan`, et.vlan || "", "Edge TEP VLAN"); put(`input_${k}_az1_edge_overlay_cidr`, et.cidr, "Edge TEP subnet"); put(`input_${k}_az1_edge_overlay_gateway_ip`, et.gw, "Edge TEP gateway");
      if (et.cidr) put(`input_${k}_az1_edge_overlay_mask`, mask(+et.cidr.split("/")[1]), "Edge TEP subnet mask");
      const [a, z] = pool(et); put(`input_${k}_az1_edge_overlay_pool_start_ip`, a, "Edge TEP range start"); put(`input_${k}_az1_edge_overlay_pool_end_ip`, z, "Edge TEP range end");
      if (k === "mgmt") put("input_mgmt_az1_edge_overlay_mtu", et.mtu, "Edge TEP MTU");
    }
    if (b) put(`input_${k}_en_asn`, b.asn, "NSX ASN");
    ([[u1, 1, b?.torA], [u2, 2, b?.torB]]         ).forEach(([u, n, tor]) => {
      if (!u) return; const p = u.cidr.split("/")[1];
      put(`input_${k}_az1_uplink0${n}_vlan`, u.vlan || "", `Uplink ${n} VLAN`); put(`input_${k}_az1_uplink0${n}_mtu`, u.mtu, `Uplink ${n} MTU`);
      put(`input_${k}_az1_uplink0${n}_gateway_ip`, u.gw, `Uplink ${n} gateway`); put(`input_${k}_az1_uplink0${n}_cidr`, u.cidr, `Uplink ${n} subnet`);
      put(`input_${k}_az1_tor${n}_peer_ip`, tor, `ToR ${n} BGP peer IP`); if (b) put(`input_${k}_az1_tor${n}_peer_asn`, b.peerAsn, `ToR ${n} BGP peer ASN`);
      [0, 1].forEach(e => { const x = (b?.edges[e] || "").split(", ")[n - 1]; put(`input_${k}_az1_en${e + 1}_uplink0${n}_interface_cidr`, x && p ? `${x}/${p}` : "", `Edge node ${e + 1} uplink ${n} IP`); });
      put(`input_${k}_cl01_az1_uplink0${n}_pg`, C?.pg[`uplink0${n}`], `Uplink ${n} distributed port group`);
    });
  }
}

// ---------- the workbook ----------
const unxml = (s        ) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const attrs = (tag        ) => Object.fromEntries([...tag.matchAll(/([\w:]+)="([^"]*)"/g)].map(m => [m[1], unxml(m[2])]));
const colNo = (c        ) => [...c].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);

/** One cell's new XML, keeping its style; null when the cell holds a formula. */
function cellXml(ref        , old               , v           )                {
  if (old && /<f[\s>/]/.test(old)) return null;
  const s = old ? /\ss="(\d+)"/.exec(old)?.[1] : undefined, st = s ? ` s="${s}"` : "";
  return typeof v === "number" ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
}
/** The sheet with one cell set: replaced in place, or added to its row (and the row to the sheet) in order. */
export function setCell(sheet        , ref        , v           )                {
  const m = /^([A-Z]+)(\d+)$/.exec(ref) , col = colNo(m[1]), row = +m[2];
  const re = new RegExp(`<c r="${ref}"(?:\\s[^>]*?)?(?:/>|>[\\s\\S]*?</c>)`), hit = re.exec(sheet);
  if (hit) { const x = cellXml(ref, hit[0], v); return x === null ? null : sheet.slice(0, hit.index) + x + sheet.slice(hit.index + hit[0].length); }
  const x = cellXml(ref, null, v) ;
  const rr = new RegExp(`<row r="${row}"(?:\\s[^>]*?)?(/>|>([\\s\\S]*?)</row>)`).exec(sheet);
  if (rr) {
    if (rr[1] === "/>") { const open = rr[0].slice(0, -2) + ">"; return sheet.slice(0, rr.index) + open + x + "</row>" + sheet.slice(rr.index + rr[0].length); }
    const body = rr[2], start = rr.index + rr[0].length - body.length - "</row>".length;
    let at = body.length; for (const c of body.matchAll(/<c r="([A-Z]+)\d+"/g)) if (colNo(c[1]) > col) { at = c.index ; break; }
    return sheet.slice(0, start + at) + x + sheet.slice(start + at);
  }
  const nr = `<row r="${row}">${x}</row>`;
  if (/<sheetData\s*\/>/.test(sheet)) return sheet.replace(/<sheetData\s*\/>/, `<sheetData>${nr}</sheetData>`);
  for (const rm of sheet.matchAll(/<row r="(\d+)"/g)) if (+rm[1] > row) return sheet.slice(0, rm.index) + nr + sheet.slice(rm.index);
  const end = sheet.indexOf("</sheetData>"); return end < 0 ? null : sheet.slice(0, end) + nr + sheet.slice(end);
}

/** The user's workbook with the fields filled in: names resolved through the workbook's defined names, Excel told to
 *  recalculate on open. Throws when the file isn't a Planning and Preparation Workbook. */
export async function fillPpw(bytes            , fields            , notes           = [])                   {
  const items = readZip(bytes), find = (n        ) => items.findIndex(i => i.name === n);
  const wi = find("xl/workbook.xml"), ri = find("xl/_rels/workbook.xml.rels");
  if (wi < 0 || ri < 0) throw new Error("it isn't an Excel workbook");
  let wb = await itemText(items[wi]); const rels = await itemText(items[ri]);
  const names = new Map                ();
  for (const m of wb.matchAll(/<definedName\b([^>]*)>([^<]*)<\/definedName>/g)) { const a = attrs(m[1]); if (a.name && (!names.has(a.name) || a.localSheetId === undefined)) names.set(a.name, unxml(m[2])); }
  if (!names.has("input_mgmt_vc_fqdn") || !names.has("input_mgmt_sddc_domain")) throw new Error("it doesn't look like the VCF Planning and Preparation Workbook (its input names are missing)");
  const target = new Map([...rels.matchAll(/<Relationship\b[^>]*>/g)].map(m => attrs(m[0])).map(a => [a.Id, a.Target]));
  const sheetFile = new Map([...wb.matchAll(/<sheet\b[^>]*\/?>/g)].map(m => attrs(m[0])).map(a => { const t = target.get(a["r:id"]) || ""; return [a.name, t.startsWith("/") ? t.slice(1) : `xl/${t}`]; }));
  const filled                    = [], skipped                     = [], bySheet = new Map                                                       ();
  for (const f of fields) {
    const ref = names.get(f.name), m = ref ? /^(?:'((?:[^']|'')+)'|([^!]+))!\$?([A-Z]{1,3})\$?(\d+)$/.exec(ref) : null;
    if (!m) { skipped.push({ name: f.name, what: f.what, why: ref ? "the name points at more than one cell" : "not in this release of the workbook" }); continue; }
    const sheet = (m[1] ?? m[2]).replace(/''/g, "'"), file = sheetFile.get(sheet);
    if (!file || find(file) < 0) { skipped.push({ name: f.name, what: f.what, why: `sheet ${sheet} not found` }); continue; }
    bySheet.set(file, [...(bySheet.get(file) || []), { f, ref: m[3] + m[4], sheet }]);
  }
  for (const [file, list] of bySheet) {
    const i = find(file); let x = await itemText(items[i]);
    for (const { f, ref, sheet } of list) { const y = setCell(x, ref, f.value); if (y === null) skipped.push({ name: f.name, what: f.what, why: "the cell holds a formula" }); else { x = y; filled.push({ name: f.name, what: f.what, sheet, cell: ref }); } }
    items[i] = await newItem(items[i], x);
  }
  // Excel recalculates every formula on open, so the workbook's checks and summaries follow the new values
  wb = /<calcPr\b[^>]*fullCalcOnLoad=/.test(wb) ? wb.replace(/fullCalcOnLoad="[^"]*"/, 'fullCalcOnLoad="1"')
    : /<calcPr\b/.test(wb) ? wb.replace(/<calcPr\b/, '<calcPr fullCalcOnLoad="1"')
    : wb.replace(/(<\/definedNames>|<\/sheets>)(?![\s\S]*<\/definedNames>)/, `$1<calcPr fullCalcOnLoad="1"/>`);
  items[wi] = await newItem(items[wi], wb);
  return { bytes: writeZip(items), filled, skipped, notes };
}
