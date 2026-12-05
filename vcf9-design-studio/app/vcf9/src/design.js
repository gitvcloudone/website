// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// VCF Design Studio (VCF 9.1): the design file. One versioned JSON object holds every choice; cards and the engine read it, and every
// change goes through apply() (ops.ts), so a person, an import or an AI assistant all change a design the same way.
// Design from hardware: no workload input. Fleets hold VCF instances, instances hold a management domain and workload domains, domains
// hold clusters, and each cluster is a host count on one host type.
import designer from "../../engine/knowledge/designer.json" with { type: "json" };
import ipplanK from "../../engine/knowledge/ipplan.json" with { type: "json" };
                                                          
                                                                     
import { STORAGE_PROTOCOLS } from "../../engine/src/knowledge.js";

export const FORMAT = "vcf9-design-studio";
import { kitOf, kitTotals, kitForUnits } from "./components/catalog.js";
                                                       
export const FORMAT_VERSION = 1;

/** A sizing policy as assigned: the policy's full values, so a saved design keeps its numbers if the built-in changes. */
                                                                                                                                                          

/** A host type: the engine's host fields plus its data NICs. template: the template it started from (S, M, L, MX). */
/** u: the chassis height in rack units (else the template's, else 2); watts: typical draw, for a rack's power budget (optional) */
/** hba: Fibre Channel HBA ports (2 when unset and its clusters use Fibre Channel storage) */
                                                                                                                                          

/** An external storage system (array): named by the user ("External storage" when not), on one protocol. usableTiB 0: not entered. */
/** site: where it is (its capacity serves clusters there; the first site with hosts when unset); ports: its data interfaces (IP: in each
 *  IP storage network it serves; Fibre Channel: SAN ports, half on each fabric), 4 when unset */
/** controllers: how its controllers serve a volume: both at once ("aa"), or one owning it with the other standing by ("alua", ALUA);
 *  unset: not decided yet (the design document says to be defined) */
                                                                                                                                                                                 
export const CONTROLLERS = { aa: "Active/active", alua: "Active/standby (ALUA)" }         ;
/** storage: the cluster's principal storage, "esa", "osa" or an array id (unset: vSAN ESA, or the first array on hosts without drives);
 *  stretched: vSAN across two sites with a witness, local: each site's protection; fd: vSAN fault domains (3 or more, or 0);
 *  ext: external datastores, each on a storage system at the cluster's site with its size in TiB (taken from the system's effective
 *  capacity); supp: the older form (pct % of the VMs' storage), turned into ext when a design opens (app.ts). */
/** an external datastore: the storage system it's on and its size in TiB */
                                                     
                           
                                                                             
                                                                                                                                 
                                                                                                                        
                                                       
                                                                                                                                                         
                                                                                                                                      
                                                          
                                                
                                                                                                                     
                                                                                       
                                                                                                   
                 
                                                                            
                                
                                                                                                                            
                   
                                                                                                                                     
                 
                                                                                                                                      
                                                               
                     
                                                                                                                                         
                                                                                                                                      
                                
 
                                                                                                                                                                                                                
                                                                                                                               
                                                                                                                      
                                                                                                                                   
                    
/** ownRacks: its clusters get racks of their own instead of sharing the site's racks with other instances and fleets (Auto) */
                                                                                                                                 
                                                                                                                                                                                                   

                         
                                                               
                                                               
                                                                                                             
                       
                                                           
                                                     
                                              
                                                                                               
                   
                                                      
                    
                   
                                                                                            
                    
                 
              
                                                                               
                      
                                                                                    
           
                                                     
                              
                                                                                    
               
 
/** An HCX site pair with its service mesh: VMs move (and networks extend) from a source to a workload domain in this design. source: ""
 *  for an environment outside the design (named by sourceName), or a domain in it; target: the destination domain; cluster: where its
 *  Interconnect and Network Extension appliances run (the target domain's first cluster when unset); ne: Network Extension appliances
 *  (each HA group doubles them); uplink: the service mesh's uplink on the management network, or its own. */
                                                                                                                                                                             
/** NSX Federation: NSX Managers in different VCF instances (each a Local Manager, a location) joined under one Global Manager cluster.
 *  members: the domains whose NSX Manager joins (a management domain, or a workload domain with its own NSX Manager; workload domains
 *  sharing an NSX Manager are one location); active: the VCF instance whose management domain runs the active Global Manager cluster
 *  (three nodes); standby: the instance with the standby cluster ("": none); size: the Global Manager nodes' form factor. */
                                                                                                                                                    
/** Disaster recovery with VCF Protection and Recovery. Each protection sends a workload domain's or a cluster's VMs to one recovery
 *  cluster in another VCF instance, so a domain can go to several clusters (fan-out) and a cluster can take several (fan-in); each VM
 *  goes to one. method: vSphere Replication, vSAN snapshots and replication, or the storage arrays' replication. standby: warm (the
 *  recovery cluster has the hosts to run them) or pilot light (it holds the replicas; hosts are added at failover). vms: how many
 *  average VMs (unset: all the protected clusters hold). rpo and rto in minutes (rto 0: not set). repNet: vSphere Replication traffic
 *  on a network of its own on the hosts, or on ESX management. */
                                               
                                                                                                                                                          
                                                                          
export const drOf = (d        )      => ({ protections: [], repNet: "own", ...(d.dr || {}) });
/** Identity and access. mode: the Identity Broker in VCF management services (instance) or in the management vCenter (embedded);
 *  idp and provisioning: keys of engine/knowledge/identity.json ("" = not chosen); dir: a directory's connection (AD over LDAP,
 *  OpenLDAP), no passwords; roles: the customer's groups, each with a scope ("all", a fleet, instance or domain id) and access. */
                                                                                                              
                            
                                                                                
                                                                                                                                                                                                 
                 
                                                                                     
 
export const newIdentity = ()            => ({ mode: "instance", idp: "", provisioning: "", url: "",
  dir: { name: "", dc1: "", dc2: "", port: 636, ldaps: true, attr: "sAMAccountName", baseDn: "", bindUser: "", groupDn: "", userDn: "" },
  roles: [], breakGlass: { holder: "", vault: "", rotationDays: 0, notes: "" } });
                                                                     
/** edgeRacks: dedicated NSX Edge racks. Topology and hosts per rack are per site now (SiteD); a saved design's design-wide values
 *  (topology, hostsPerRack) move to each site when it loads. */
                                                                                            
export const newNetwork = ()           => ({ edgeRacks: false });

/** A site (data center or location): where fleets, instances, domains and clusters are, with the address block and VLAN range their
 *  networks come from. code: a short DNS code, used only when the naming pattern has {location}. witness: a third site for vSAN
 *  witness appliances only. dns, ntp: the site's own servers (else the design's, in the IP and DNS plan); torAsn: the first
 *  top-of-rack ASN at this site (else the design's, plus 100 for each site after the first). */
                                                                                                                                                                                   
                                                                                                                                 
                                                                                                                   
                                                                               
                                                                                                                                      
                                                                                                        
                                      
                                                                                                                
                             
export const newSite = (id        , n        )        => ({ id, name: `Site ${n}`, block: "", vlanStart: n * 1000, vlanEnd: n * 1000 + 999, code: "", fdRacks: "auto" });

/** The IP, VLAN and DNS plan. skip: left for later (outputs list every row, blank). mode "auto": the planner fills what isn't
 *  entered; "manual": nothing is filled. nets: what the user typed, by network key; kept: planned values fixed with "Keep these
 *  values". Names: pattern tokens {customer} {env} {component} {location} {n}, sep between adjacent tokens, digits for {n}. */
                                                                                     
                        
                                                                                   
                                                                                                                                   
                            
                                                                                                
                                                                                                                                 
                                        
                                                                                                                           
                  
                                                                                                 
                                                                                                               
                                                                                                            
                                               
                                                                                                                                         
                               
                                                                                                                                     
                                 
 
export const newPlan = ()        => ({ skip: false, mode: "auto", dns: "", ntp: "", domain: "", vcfNet: "separate", pattern: "{customer}{env}{component}{n}", sep: "", digits: 1, customer: "", names: {},
  fleetCode: "flt", objPattern: "{customer}{location}{domain}",
  vlanPerRack: "same", nets: {}, kept: {}, asn: { nsx: 65100, tor: 65000, perRack: true }, bgp: {},
  sizes: { smallest: ipplanK.tables.sizing.data.smallest, largest: ipplanK.tables.sizing.data.largest } });

/** Sizing values a policy carries, with this designer's defaults (General purpose). Same keys and meaning as assets/policies.js. */
export const POLICY_DEFAULTS = {
  cpuRatio: 4, cpuUtil: 100, htWeight: 0, cpuHeadroom: 0, ramRatio: 1, memUtil: 100, memReserve: 8, memFill: 90, vmOverhead: 3,
  growth: 0, haSpare: 1, protection: "auto", vsanSlack: 10, compression: 1.25,
}                                   ;
export const POLICY_KEYS = Object.keys(POLICY_DEFAULTS);

export const generalPolicy = ()               => ({ id: "general", name: "General purpose", ver: 1, tier: "allowed", values: { ...POLICY_DEFAULTS } });

/** NVMe memory tiering rules (engine/knowledge/designer.json memoryTiering, with Broadcom's sources) */
export const MEMTIER = designer.tables.memoryTiering.data;
export const TEMPLATES = designer.tables.hostTemplates.data                                                      ;
export const ETHERNET = designer.tables.ethernet.data                      ;
export const VSAN_NET = designer.tables.vsanNetwork.data                                                      ;

export const fromTemplate = (key        , id        )            => ({ ...TEMPLATES[key], id, template: key });
/** a host type's height in rack units: its own, its template's, else 2U */
export const hostU = (h           ) => h.u ?? (h.template ? TEMPLATES[h.template]?.u : undefined) ?? 2;
const RACK = designer.tables.physicalNetwork.data.rack;
/** a site's racks: size, units kept for switches and cabling, units for servers, the power budget (W, 0: none), hosts per rack (0: Auto) */
/** a cluster's external datastores (the older percentage form counts once it's converted, with the TiB the engine worked out) */
export const extOf = (cl          )          => cl.ext || [];
/** the storage systems a cluster's external datastores are on, the older form included */
export const extArrays = (cl          )           => [...new Set([...extOf(cl).map(x => x.array), ...(cl.supp && !cl.ext ? [cl.supp.array] : [])])];
/** a storage system's effective capacity: usable TiB times its data reduction (0: not entered) */
export const effectiveTiB = (a        ) => a.usableTiB > 0 ? a.usableTiB * Math.max(1, a.reduction) : 0;
/** Whether a cluster uses Fibre Channel storage (an FC storage system as principal storage or for an external datastore). */
export function usesFc(d        , cl          )          {
  const fc = (id        ) => { const a = d.arrays.find(x => x.id === id); return !!a && !STORAGE_PROTOCOLS[a.protocol].ip; };
  return [storageOf(d, cl), ...extArrays(cl)].some(fc);
}
/** The FC switch pair a rack gets when a cluster in it uses Fibre Channel storage (and the site's kit has no FC switches of its own). */
export const FC_PAIR          = { kind: "fcsw", count: 2, auto: true };
/** What each rack at a site holds besides servers: its kit (the default when unset; an older design's units kept, as a kit). The FC
 *  switch pair is added per rack, to the racks holding a cluster on Fibre Channel storage (network.ts). */
export function kitAt(_d                    , s                   )            {
  return s?.reservedU !== undefined && !s.kit ? kitForUnits(s.reservedU) : kitOf(s);
}
export function rackOf(s                   , d         ) {
  const u = s?.rackU ?? RACK.u, K = kitTotals(kitAt(d, s)), kept = Math.min(u - 1, K.u), budgetW = (s?.powerKw || 0) * 1000;
  // powerW: what's left for servers once the kit has its share (0: no power budget)
  return { u, kept, free: u - kept, budgetW, kitW: K.w, kitUnknown: K.unknown, powerW: budgetW ? Math.max(1, budgetW - K.w) : 0, hosts: s?.hostsPerRack || 0 };
}

export function newDesign()         {
  const d         = {
    format: FORMAT, formatVersion: FORMAT_VERSION, nextId: 1,
    project: { customer: "", notes: "", version: "9.1" },
    policy: generalPolicy(), avgVm: { vcpu: 4, ram: 16, stor: 100 },
    hostTypes: Object.keys(TEMPLATES).map(k => fromTemplate(k, k)), defaultHost: "M", mgmtRatio: 2, arrays: [], network: newNetwork(), sites: [newSite("s1", 1)], plan: newPlan(), identity: newIdentity(),
    fleets: [],
  };
  const f = newFleet(d);
  f.instances[0].domains.push(newDomain(d, "wld", 4));
  d.fleets.push(f);
  return d;
}

/** A blank design (the desktop app's start and New): a site and the host types, no fleets yet, so the diagrams start empty and the
 *  first fleet (a management domain and its cluster) draws in on its own */
export function blankDesign()         { const d = newDesign(); d.fleets = []; return d; }

export const uid = (d        , p        ) => `${p}${d.nextId++}`;
export const newCluster = (d        , hosts = 4, hostType         )           => ({ id: uid(d, "c"), hosts, ...(hostType ? { hostType } : {}) });
/** a new domain; a management domain's first cluster runs NSX Edges (Edges in a workload domain are a design choice) */
export const newDomain = (d        , kind                , hosts = 4)          => ({ id: uid(d, "d"), kind, clusters: [{ ...newCluster(d, hosts), ...(kind === "mgmt" ? { edge: true } : {}) }] });
export const newInstance = (d        )            => ({ id: uid(d, "i"), domains: [newDomain(d, "mgmt", 4)] });
export const newFleet = (d        )         => ({ id: uid(d, "f"), profile: "Auto", logs: true, automation: false, instances: [newInstance(d)] });

// ---------- names ----------
// Fleets "Fleet 1"; domains "Management" (the first instance), "Instance 2 management", workload domains "WLD-01" numbered across
// the fleet; clusters fl1-i1-mgmt-cl01, fl1-i2-mgmt-cl01, fl1-i1-wld01-cl02 (workload domains counted in each instance), so every name is unique. Any of them can be renamed
// except clusters, whose names follow their domain.
                                                                                                                                           
export function walk(d        )                    {
  const out                    = [];
  d.fleets.forEach((fleet, fi) => fleet.instances.forEach((inst, ii) => inst.domains.forEach((dom, di) => dom.clusters.forEach((cl, ci) => out.push({ fleet, fi, inst, ii, dom, di, cl, ci })))));
  return out;
}
export function find(d        , id        )               {
  for (const [fi, fleet] of d.fleets.entries()) {
    if (fleet.id === id) return { fleet, fi };
    for (const [ii, inst] of fleet.instances.entries()) {
      if (inst.id === id) return { fleet, fi, inst, ii };
      for (const [di, dom] of inst.domains.entries()) {
        if (dom.id === id) return { fleet, fi, inst, ii, dom, di };
        for (const [ci, cl] of dom.clusters.entries()) if (cl.id === id) return { fleet, fi, inst, ii, dom, di, cl, ci };
      }
    }
  }
  return null;
}
export const fleetName = (f        , fi        ) => (f.name || "").trim() || `Fleet ${fi + 1}`;
export const instName = (i           , ii        ) => (i.name || "").trim() || `Instance ${ii + 1}`;
/** a workload domain's number in its instance (1-based): each instance counts its own from 01 */
export function wldNo(f        , dom         ) { for (const i of f.instances) { let n = 0; for (const x of i.domains) { if (x.kind === "wld") n++; if (x === dom) return n; } } return 0; }
const nn = (n        ) => String(n).padStart(2, "0");
/** The domain token in names ({domain}), as in the Planning and Preparation Workbook: m01 for the management domain, w01, w02 for
 *  workload domains; an instance after the first adds its number (i2-m01, i2-w01), and a fleet after the first its own (f2-m01,
 *  f2-i2-w01), so names stay apart across instances and fleets. fi: the fleet's place in the design. */
export const domToken = (f        , ii        , dom         , fi = 0) => `${fi > 0 ? `f${fi + 1}-` : ""}${ii > 0 ? `i${ii + 1}-` : ""}${dom.kind === "mgmt" ? "m01" : `w${nn(wldNo(f, dom))}`}`;
/** a cluster name's domain part: the instance, then mgmt or wld01 (fl1-i1-wld01-cl01) */
export function domPrefix(f        , ii        , dom         ) { return `i${ii + 1}-${dom.kind === "mgmt" ? "mgmt" : `wld${nn(wldNo(f, dom))}`}`; }
/** the name a domain has when it isn't renamed: Management (Instance 2 management), WLD-01, WLD-02 counted in each instance */
export const domDefault = (f        , ii        , dom         ) => dom.kind === "mgmt" ? (ii === 0 ? "Management" : `${f.instances[ii] ? instName(f.instances[ii], ii) : `Instance ${ii + 1}`} management`) : `WLD-${nn(wldNo(f, dom))}`;
export const domName = (f        , ii        , dom         ) => (dom.name || "").trim() || domDefault(f, ii, dom);
/** a domain with its instance when the fleet has several, unless its name already starts with the instance's ("Instance 2 management") */
export function instDomName(f        , ii        , dom         )         {
  const i = instName(f.instances[ii], ii), n = domName(f, ii, dom);
  return f.instances.length > 1 && !n.toLowerCase().startsWith(i.toLowerCase()) ? `${i} · ${n}` : n;
}
/** a domain named in full wherever it could be mistaken: the fleet when the design has several, the instance when its fleet has several */
export const domLabel = (d        , f        , ii        , dom         ) =>
  `${d.fleets.length > 1 ? fleetName(f, d.fleets.indexOf(f)) + " · " : ""}${instDomName(f, ii, dom)}`;
/** a cluster's name: fleet, instance, domain and cluster numbers, each counted from 01 in its parent (fl1-i2-wld01-cl01) */
export const clName = (f        , fi        , ii        , dom         , ci        ) => `fl${fi + 1}-${domPrefix(f, ii, dom)}-cl${nn(ci + 1)}`;

export const hostTypeOf = (d        , cl          ) => d.hostTypes.find(h => h.id === cl.hostType) || d.hostTypes.find(h => h.id === d.defaultHost) || d.hostTypes[0];
export const diskless = (h                        ) => !(h.nvme > 0);
/** A cluster's principal storage: "esa", "osa" or an array id. Unset: vSAN ESA, or on hosts without drives the first array ("" when
 *  there's none yet: the checks ask for one). */
export function storageOf(d        , cl          )         {
  if (cl.storage && (cl.storage === "esa" || cl.storage === "osa" || d.arrays.some(a => a.id === cl.storage))) return cl.storage;
  if (!diskless(hostTypeOf(d, cl))) return "esa";
  // hosts without drives: the first storage system at the cluster's site (else the first one)
  const w = find(d, cl.id), s = w ? siteAt(d, w.fleet, w.inst , w.dom , cl) : "";
  const a = d.arrays.find(x => arraySite(d, x) === s) || d.arrays[0];
  return a ? a.id : "";
}
/** a storage system's site: its own when it's a site with hosts, else the first such site */
export const arraySite = (d        , a        ) => a.site && d.sites.some(s => s.id === a.site && !s.witness) ? a.site : (d.sites.find(s => !s.witness)?.id || "");
/** a storage system's data interfaces or SAN ports */
export const arrayPorts = (a        ) => a.ports ?? 4;
export const arrayName = (a                      ) => (a.name || "").trim() || "External storage";

// ---------- sites ----------
export const hostSites = (d        ) => d.sites.filter(s => !s.witness);
const siteOk = (d        , id         ) => !!id && d.sites.some(s => s.id === id && !s.witness);
/** The site of a fleet, instance, domain or cluster: its own, else its parent's, else the first site. */
export function siteAt(d        , f        , inst            , dom          , cl           )         {
  for (const x of [cl, dom, inst, f]) if (x && siteOk(d, x.site)) return x.site ;
  return (hostSites(d)[0] || d.sites[0]).id;
}
/** A stretched cluster's second site: its own choice, else the next host site; "" when the design has only one. */
export function site2At(d        , first        , cl          )         {
  if (siteOk(d, cl.site2) && cl.site2 !== first) return cl.site2 ;
  return hostSites(d).find(s => s.id !== first)?.id || "";
}
/** Fleet colours (the drawing's rack stripes, the Fleet design card's swatches): distinct from the role colours (management blue,
 *  workload teal, Edge orange, switches purple); a seventh fleet reuses the first. */
export const FLEET_COLORS = ["#d6336c", "#2f9e44", "#8c6d46", "#e03131", "#74b816", "#868e96"];
export const fleetColor = (fi        ) => FLEET_COLORS[fi % FLEET_COLORS.length];
/** A site's DNS and NTP servers: its own, else the IP and DNS plan's. */
export function siteServers(d        , siteId        )                               {
  const S = d.sites.find(x => x.id === siteId), P = { ...newPlan(), ...d.plan };
  return { dns: S?.dns || P.dns, ntp: S?.ntp || P.ntp };
}
/** A site's first top-of-rack ASN: its own, else the plan's first ToR ASN plus 100 for each host site before it. */
export function siteTorAsn(d        , siteId        )         {
  const S = d.sites.find(x => x.id === siteId), P = { ...newPlan(), ...d.plan }, i = hostSites(d).findIndex(x => x.id === siteId);
  return S?.torAsn ?? P.asn.tor + 100 * Math.max(0, i);
}
export const siteName = (d        , id        ) => d.sites.find(s => s.id === id)?.name || "Second site (not defined)";
