// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The VCF Installer deployment spec (JSON) for the first instance's management domain, in the shape of the VCF Installer API 9.1.1
// SddcSpec (developer.broadcom.com/xapis/vcf-installer-api/9.1.1/data-structures/SddcSpec/, checked 2026-12-02). It holds what the
// design decides: names, addresses, VLANs, MTUs, switches and port groups, NSX, the management components. It never holds a
// password: the installer generates the appliance passwords it's allowed to, and the ESX root passwords are added before use.
// The installer's own validation (Validate Sddc Spec) has the last word.
                                                    
import { newPlan, storageOf, hostTypeOf, siteAt, siteName, siteServers } from "./design.js";
                                          
                                              
import { plan, netsOfCluster } from "./ipplan.js";
                                           
import { objectNames } from "./objects.js";
import { idOf } from "./identity.js";
import { connOf } from "./nsx.js";
import { STORAGE_PROTOCOLS } from "../../engine/src/knowledge.js";

export const INSTALLER_SOURCE = "Broadcom VCF Installer API 9.1.1, SddcSpec (developer.broadcom.com/xapis/vcf-installer-api/9.1.1/data-structures/SddcSpec/), checked 2026-12-02";
const isIp = (t        ) => /^\d+\.\d+\.\d+\.\d+$/.test(t);
const mask = (prefix        ) => [24, 16, 8, 0].map(s => ((prefix ? (0xffffffff << (32 - prefix)) >>> 0 : 0) >>> s) & 255).join(".");
const ipNo = (t        ) => t.split(".").reduce((a, x) => a * 256 + Number(x), 0);
const ipOf = (n        ) => [24, 16, 8, 0].map(s => (n >>> s) & 255).join(".");

/** The spec, and notes on what's left to add or check. Empty spec when the plan is skipped. */
export function installerSpec(d        , r        , L           )                                                            {
  const P = plan(d, r, L), O = objectNames(d), Q = { ...newPlan(), ...d.plan }, notes           = [];
  if (P.skipped) return { spec: null, notes: ["The IP and DNS plan is skipped: plan it first, then export the installer spec."] };
  const f = d.fleets[0], inst = f.instances[0], mg = inst.domains[0], cl           = mg.clusters[0], C = O.byCluster.get(cl.id) ;
  const s1 = siteAt(d, f, inst, mg, cl);
  const at = (kind                 ) => netsOfCluster(P.nets, cl.id).find(n => n.kind === kind && n.site === s1);
  const addr = (comp        , owner         , node         ) => P.addrs.find(a => a.comp === comp && (!owner || a.owner === owner) && (node === undefined || a.node === node));
  const fq = (comp        , owner         , node         ) => addr(comp, owner, node)?.fqdn || "";
  const range = (n          ) => { const a = n && P.addrs.find(x => x.pool && x.net === n.key && / to /.test(x.ip)); return a ? a.ip.split(" to ") : null; };
  const servers = (t        ) => t.split(/[\s,;]+/).filter(Boolean);
  const label = (fqdn        ) => fqdn.split(".")[0];
  const vm = P.nets.find(n => n.key === `${inst.id}:vmmgmt`), vcf = Q.vcfNet === "separate" ? P.nets.find(n => n.key === `${inst.id}:vcfmgmt`) : undefined;
  const esx = at("esx"), vmo = at("vmotion"), vsan = at("vsan"), ipst = at("ipstor"), tep = at("tep");
  const pr = storageOf(d, cl), arr = d.arrays.find(a => a.id === pr), nfsPr = !!arr && STORAGE_PROTOCOLS[arr.protocol].kind === "nfs";
  const missing           = [];
  const need =     (v   , what        ) => { if (v === undefined || v === null || v === "") missing.push(what); return v; };

  // networks: the management cluster's, with their port groups (Planning and Preparation Workbook names)
  const netSpec = (type        , n                     , pg                    , pool = false) => {
    if (!n) return null;
    const c = n.cidr ? n.cidr.split("/") : null, rg = pool ? range(n) : null;
    if (!c) missing.push(`${n.name} subnet`); if (!n.vlan) missing.push(`${n.name} VLAN`);
    return { networkType: type, ...(c ? { subnet: n.cidr, gateway: n.gw, subnetMask: mask(+c[1]) } : {}), vlanId: n.vlan || 0, mtu: n.mtu,
      ...(rg ? { includeIpAddressRanges: [{ startIpAddress: rg[0], endIpAddress: rg[1] }] } : {}), ...(pg ? { portGroupKey: pg } : {}) };
  };
  const networkSpecs = [netSpec("MANAGEMENT", esx, C.pg["esx-mgmt"]), netSpec("VM_MANAGEMENT", vm, C.pg["vm-mgmt"]), vcf ? netSpec("FLEET_MANAGEMENT", vcf, C.pg["vcf-mgmt"]) : null,
    netSpec("VMOTION", vmo, C.pg.vmotion, true), pr === "esa" || pr === "osa" ? netSpec("VSAN", vsan, C.pg.vsan, true) : null, nfsPr ? netSpec("NFS", ipst, C.pg.nfs, true) : null].filter(Boolean);

  // switches: the first carries management, vMotion and the host overlay; a second, with four NICs, carries storage
  const nics = hostTypeOf(d, cl)?.nics || 2, per = Math.max(1, Math.floor(nics / C.vds.length));
  const storageTypes = [...(pr === "esa" || pr === "osa" ? ["VSAN"] : []), ...(nfsPr ? ["NFS"] : [])];
  const dvsSpecs = C.vds.map((name, i) => {
    const nets = i === 0 ? ["MANAGEMENT", "VM_MANAGEMENT", ...(vcf ? ["FLEET_MANAGEMENT"] : []), "VMOTION", ...(C.vds.length === 1 ? storageTypes : [])] : storageTypes;
    const on = i === 0 ? [esx, vm, vcf, vmo, tep, ...(C.vds.length === 1 ? [vsan, ipst] : [])] : [vsan, ipst];
    return { dvsName: name, networks: nets, mtu: Math.max(1500, ...on.filter((x)               => !!x).map(x => x.mtu)),
      vmnicsToUplinks: Array.from({ length: per }, (_, j) => ({ id: `vmnic${i * per + j}`, uplink: `uplink${j + 1}` })),
      ...(i === 0 ? { nsxtSwitchConfig: { transportZones: [{ name: `${C.domain}-tz-overlay01`, transportType: "OVERLAY" }, { name: `${C.domain}-tz-vlan01`, transportType: "VLAN" }] } } : {}) };
  });

  // hosts: the first site's (and first rack's) management hosts, by host name; the installer adds the DNS domain
  const hosts = P.addrs.filter(a => a.comp === "esx" && a.owner === cl.id && a.net === esx?.key && a.fqdn);
  const allHosts = P.addrs.filter(a => a.comp === "esx" && a.owner === cl.id).length;
  if (allHosts > hosts.length) notes.push(`${C.cluster}: ${allHosts - hosts.length} hosts on another site's or rack's network are added after deployment (stretch the cluster, or add the rack's hosts).`);

  // NSX: managers, VIP, the host TEP pool and VLAN; VPC connectivity when it's distributed
  const nsxNodes = P.addrs.filter(a => a.comp === "nsxNode" && a.owner === mg.id).sort((a, b) => (a.node || 0) - (b.node || 0));
  const tr = range(tep), cn = connOf(f, mg), dt = P.nets.find(n => n.key === `${mg.id}:dtgw`);
  const nsxtSpec = { nsxtManagers: nsxNodes.map(a => ({ hostname: a.fqdn })), vipFqdn: need(fq("nsxVip", mg.id), "NSX Manager VIP name"), transportVlanId: tep?.vlan || 0,
    ...(tep && tep.cidr && tr ? { ipAddressPoolSpec: { name: `${C.domain}-ip-pool01-host`, description: "ESX host overlay TEP pool", subnets: [{ cidr: tep.cidr, gateway: tep.gw, ipAddressPoolRanges: [{ start: tr[0], end: tr[1] }] }] } } : {}),
    ...(cn.conn === "distributed" && dt ? { vpcSpec: { vpcNetworkConfigurationType: "FULL_STACK_VPC", dtgwSpec: { vlan: dt.vlan || 0, gatewayCidr: dt.gw && dt.cidr ? `${dt.gw}/${dt.cidr.split("/")[1]}` : "", ...(cn.ext ? { externalIpBlockCidr: cn.ext } : {}), ...(cn.priv ? { privateTgwIpBlockCidr: cn.priv } : {}) } } } : {}) };

  // storage
  const datastoreSpec = pr === "esa" || pr === "osa" ? { vsanSpec: { datastoreName: C.datastore, esaConfig: { enabled: pr === "esa" } } }
    : arr && arr.protocol === "fc" ? { vmfsDatastoreSpec: { fcSpec: [{ datastoreName: C.datastore }] } }
    : nfsPr ? { nfsDatastoreSpec: { datastoreName: C.datastore, nasVolume: { serverName: [], path: "" } } } : null;
  if (nfsPr) notes.push("NFS principal storage: add the NFS server address and export path to nfsDatastoreSpec.");
  else if (!datastoreSpec) notes.push(`Principal storage (${arr ? STORAGE_PROTOCOLS[arr.protocol].label : "none"}) isn't built by the installer: build the cluster in vSphere first and converge it.`);

  // management components: VCF Operations, the collector, the management services (VSP), Identity Broker, License Server, Automation
  const ops = P.addrs.filter(a => a.comp === "ops" && a.owner === inst.id).sort((a, b) => (a.node || 0) - (b.node || 0));
  const svc = addr("mgmtSvcRange", inst.id)?.ip.split(" to ") || [], auto = addr("autoRange", inst.id)?.ip.split(" to ") || [];
  const I = idOf(d);
  const pool = (a          ) => a.length === 2 && isIp(a[0]) && isIp(a[1]) ? Array.from({ length: ipNo(a[1]) - ipNo(a[0]) + 1 }, (_, k) => ipOf(ipNo(a[0]) + k)) : [];
  const spec                          = {
    sddcId: need(C.domain.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 20), "management domain name"),
    workflowType: "VCF",
    vcfInstanceName: (inst.name || "").trim() || siteName(d, s1),
    ...(hosts.length ? { hostSpecs: hosts.map(h => ({ hostname: label(h.fqdn), credentials: { username: "root" } })) } : {}),
    vcenterSpec: { vcenterHostname: need(fq("vcenter", mg.id), "vCenter name") },
    clusterSpec: { datacenterName: C.datacenter, clusterName: C.cluster },
    ...(datastoreSpec ? { datastoreSpec } : {}),
    dvsSpecs, networkSpecs, managementPoolName: `${C.domain}-network-pool-01`,
    nsxtSpec,
    dnsSpec: { subdomain: need(Q.domain, "DNS domain"), nameservers: servers(siteServers(d, s1).dns) },
    ntpServers: servers(siteServers(d, s1).ntp),
    sddcManagerSpec: { hostname: need(fq("sddc", inst.id), "SDDC Manager name") },
    vcfOperationsSpec: { nodes: ops.map((a, k) => ({ hostname: a.fqdn, type: ["master", "replica", "data"][k] || "data" })) },
    vcfOperationsCollectorSpec: { hostname: fq("cloudProxy", inst.id) },
    vspClusterSpec: { platformFqdn: need(fq("runtime", inst.id), "VCF services runtime name"), instanceFqdn: fq("instSvc", inst.id), fleetFqdn: fq("fleetSvc", inst.id),
      ipv4Pool: svc.length === 2 ? { ipRange: { startIpAddress: svc[0], endIpAddress: svc[1] } } : {}, internalClusterCidrIpv4: "198.18.0.0/15" },
    ...(I.mode === "instance" && fq("idb", inst.id) ? { vidbSpec: { hostname: fq("idb", inst.id) } } : {}),
    licenseServerSpec: { hostname: fq("license", inst.id) },
    ...(f.automation ? { vcfAutomationSpec: { hostname: fq("auto", inst.id), platformFqdn: fq("autoRuntime", inst.id), ipPool: pool(auto), internalClusterCidr: "240.0.0.0/15",
      nodePrefix: (label(fq("auto", inst.id)) || "vcfa").toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, "") } } : {}),
    ...(vcf && vcf.cidr ? { vcfManagementComponentsInfrastructureSpec: Object.fromEntries(["localRegionNetwork", "xRegionNetwork"].map(k => [k, { networkName: C.pg["vcf-mgmt"], subnetMask: mask(+vcf.cidr.split("/")[1]), gateway: vcf.gw }])) } : {}),
  };
  if (!svc.length) missing.push("VCF management services address range");
  if (missing.length) notes.unshift(`Still to complete in the design: ${[...new Set(missing)].join(", ")}.`);
  if (d.fleets.length > 1 || f.instances.length > 1) notes.push("The spec covers the first fleet's first instance; other instances are deployed from their own spec (workflow VCF_EXTEND).");
  if (mg.clusters.some(c => c.edge)) notes.push("Edge clusters, Tier-0 gateways and workload domains are set up after the installer, in SDDC Manager or VCF Operations.");
  notes.push("No passwords are in the file: add the ESX root passwords (hostSpecs credentials); the installer generates the appliance passwords it can.", "Run the installer's spec validation before deploying.");
  return { spec, notes };
}
