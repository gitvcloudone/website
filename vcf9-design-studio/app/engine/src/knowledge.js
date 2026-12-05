// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The knowledge layer: VCF limits, appliance sizes, hardware catalogue and defaults live in
// engine/knowledge/*.json (each table with its source and last-verified date). This module is the
// only place that reads them; it turns them into the compact shapes the engine works with.
import hardware from "../knowledge/hardware.json" with { type: "json" };
import management from "../knowledge/management.json" with { type: "json" };
import addons from "../knowledge/addons.json" with { type: "json" };
import vsan from "../knowledge/vsan.json" with { type: "json" };
import defaults from "../knowledge/defaults.json" with { type: "json" };
import identity from "../knowledge/identity.json" with { type: "json" };
import network from "../knowledge/network.json" with { type: "json" };
import storage from "../knowledge/storage.json" with { type: "json" };
import nsx from "../knowledge/nsx.json" with { type: "json" };
import ipplan from "../knowledge/ipplan.json" with { type: "json" };
import rules from "../knowledge/rules.json" with { type: "json" };
import designer from "../knowledge/designer.json" with { type: "json" };
                                                                                   

                                                            
const spec = (s    )       => [s.vcpu, s.ramGB, s.diskGB];
const map =       (o                   , f             )                    => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));

export const TIB = 1024 ** 4, GIB = 1024 ** 3, TB = 1e12;

const hw = hardware.tables;
export const VENDORS                         = map(hw.vendors.data                                                                                                                                       ,
  v => ({ label: v.label, sockets: v.sockets, channels: v.memoryChannels, dpc: v.dimmsPerChannel, cores: v.coresPerSocket }));
export const DIMMS           = hw.dimmsGB.data;
export const NVME_TB           = hw.nvmeTB.data;
export const TIER_MAX_GIB = hw.limits.data.memoryTierMaxBytes / GIB;
export const HOST_RAM_MAX_GB         = hw.limits.data.hostRamMaxGB;
export const HOST_LCPU_MAX         = hw.limits.data.hostLogicalCpuMax;

const mg = management.tables;
export const PROFILES                          = map(mg.profiles.data, p => ({
  ha: p.ha, vc: p.mgmtVcenterSize, nsx: [p.mgmtNsx.nodes, p.mgmtNsx.size], first: spec(p.firstInstance), add: spec(p.additionalInstance),
  auto: [p.automation.label, p.automation.vcpu, p.automation.ramGB, p.automation.diskGB],
  workers: [p.mgmtServicesWorkers.count, p.mgmtServicesWorkers.vcpu, p.mgmtServicesWorkers.ramGB], logW: [p.logManagementWorker.vcpu, p.logManagementWorker.ramGB],
}));
// vCPU, GB, disk GB, max hosts, max VMs
export const VCENTER                           = map(mg.vcenter.data, v => [...spec(v), v.maxHosts, v.maxVms]);
// per node + host and cluster limits
export const NSXMGR                           = map(mg.nsxManager.data, v => [...spec(v), v.maxHosts, v.maxClusters]);
export const EDGE                       = map(mg.edge.data, spec);
export const WITNESS                       = map(mg.witness.data, v => [v.vcpu, v.ramGB, v.maxVms]);
export const OPSNET                                       = map(mg.opsNetworks.data                                      , t => map(t, spec));
export const SUPERVISOR                       = map(mg.supervisor.data, spec);

const ad = addons.tables;
export const ADDON = {
  hcxMgr: spec(ad.hcx.data.manager), hcxIx: spec(ad.hcx.data.interconnect), hcxNe: spec(ad.hcx.data.networkExtension),
  srmLight: spec(ad.liveRecovery.data.siteRecoveryLight), srmStd: spec(ad.liveRecovery.data.siteRecoveryStandard),
  vr: spec(ad.liveRecovery.data.vsphereReplication), vrServer: spec(ad.liveRecovery.data.replicationServer),
  sspCtl: spec(ad.vdefend.data.sspController), sspWorker: spec(ad.vdefend.data.sspWorker), sspInstaller: spec(ad.vdefend.data.sspInstaller),
  ssp: ad.vdefend.data.sspWorkersBySize                          ,
  mpsSvm: spec(ad.vdefend.data.malwarePreventionSvm), idsRamGiB: ad.vdefend.data.idsRamGiBPerHost,
  aviCtl: map(ad.avi.data.controller, spec), aviSe: map(ad.avi.data.serviceEngineByVcpu                      , spec),
  dsm: spec(ad.dataServicesManager.data.provider),
};
/** VCF Operations HCX 9.x appliances ([vCPU, RAM GB, disk GB]; addons.json hcxVcf9): the designer's HCX section */
const hx = ad.hcxVcf9.data;
export const HCX9 = { manager: spec(hx.manager), ix: spec(hx.interconnect), ne: spec(hx.networkExtension) };
/** VCF Protection and Recovery 9.1: the appliance and a scale-out server ([vCPU, RAM GB, disk GB]) and their limits (addons.json) */
const pr = ad.protectionRecovery.data;
export const PNR = { appliance: spec(pr.appliance), scaleOut: spec(pr.scaleOut), vmsPerServer: pr.vmsPerServer, serversPerVcenter: pr.serversPerVcenter,
  groups: pr.protectionGroups, vrRpo: pr.vrRpoMinutes                     };

// vSAN policy: [capacity factor, label, minimum hosts]
                                                                                                          
const polOf = (t        ) => map(t, a => map(a, p => [p.capacityFactor, p.label, p.minHosts]                            ));
/** vSAN ESA policies (the VCF Sizing page's table) */
export const POL                                                           = polOf(vsan.tables.policies.data          );
/** vSAN ESA and OSA policies (VCF Design Studio for VCF 9.1 also designs OSA clusters) */
export const VSAN_POL                                                           = { ...POL, ...polOf({ osa: designer.tables.vsanOsaPolicies.data }          ) };

export const DEFAULTS           = defaults.tables.settings.data            ;
export const CLUSTER_DEFAULTS                  = defaults.tables.cluster.data                   ;

// VCF Single Sign-On (VCF 9.1+): Identity Broker modes, identity providers, provisioning methods
export const IDENTITY = {
  modes: identity.tables.modes.data                                                  ,
  providers: identity.tables.providers.data                                                                      ,
  provisioning: identity.tables.provisioning.data                                                                     ,
};

// ESX host networking (VCF 9.1+): switch models, MTU, addressing, and the studio's own defaults
export const NETWORK = {
  vdsModels: network.tables.vdsModels.data                                                                                    ,
  mtu: network.tables.mtu.data,
  methods: network.tables.addressing.data.methods                          ,
  tepPerHost: network.tables.addressing.data.tepPerHost,
  defaults: network.tables.studioDefaults.data,
};

// NSX workload connectivity (VCF 9.1+): models, Tier-0 / transit gateway, peering, edge TEPs, VPC IP blocks
export const NSX = {
  models: nsx.tables.models.data                                                                                  ,
  centralized: nsx.tables.centralized.data,
  distributed: nsx.tables.distributed.data,
  edge: nsx.tables.edgeNodes.data,
};

// IP / VLAN / DNS plan: components needing FQDNs and IPs, reserved ranges, subnet room
                                                                                                                                                             
export const IPPLAN = {
  records: ipplan.tables.records.data                ,
  reserved: ipplan.tables.reserved.data,
  growth: ipplan.tables.sizing.data.growth,
  minPrefix: ipplan.tables.sizing.data.minPrefix,
  /** the VCF 9 designer's default smallest and largest subnet prefixes */
  smallest: ipplan.tables.sizing.data.smallest, largest: ipplan.tables.sizing.data.largest,
  /** DNS and NTP servers: VCF takes at most two DNS servers; two of each recommended (source in the file) */
  servers: { ...ipplan.tables.servers.data, source: ipplan.tables.servers.url },
};

// Best-practice rules: pillar, level, step, why, risk, source (checks in the studio, by id)
                                                                                                               
/** `input: "customer"`: only the customer can supply what the rule checks (DNS, identity, ASNs, the IP plan), so the easy button never fills it. */
                                                                                                                                                                                                                                      
export const RULES = rules.rules          ;

/** Every knowledge table with its source, link and last-verified date (the HLD appendix lists them). */
                                                                                                                  
                                                                                                      
export const SOURCES                = Object.entries({ hardware, management, addons, vsan, defaults, identity, network, nsx, ipplan, storage }                                     )
  .flatMap(([file, j]) => Object.entries(j.tables).filter(([, t]) => t.source).map(([table, t]) => ({ file, table, source: t.source , url: t.url ?? null, verified: t.verified || "" })));
export const PILLARS = rules.pillars                          ;

/** External storage protocols (principal storage or supplemental datastores) and array defaults. */
                                                                         
export const STORAGE_PROTOCOLS = storage.tables.protocols.data                                                                                                    ;
export const STORAGE_DEFAULTS = storage.tables.defaults.data                                                                                       ;
