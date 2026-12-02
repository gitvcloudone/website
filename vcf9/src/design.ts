// VCF Design Studio (VCF 9.1): the design file. One versioned JSON object holds every choice; cards and the engine read it, and every
// change goes through apply() (ops.ts), so a person, an import or an AI assistant all change a design the same way.
// Design from hardware: no workload input. Fleets hold VCF instances, instances hold a management domain and workload domains, domains
// hold clusters, and each cluster is a host count on one host type.
import designer from "../../engine/knowledge/designer.json" with { type: "json" };
import type { HostType } from "../../engine/src/types.ts";
import type { StorageProtocol } from "../../engine/src/knowledge.ts";

export const FORMAT = "vcf9-design-studio";
export const FORMAT_VERSION = 1;

/** A sizing policy as assigned: the policy's full values, so a saved design keeps its numbers if the built-in changes. */
export interface PolicyAssign { id: string; name: string; ver: number; tier: "off" | "allowed" | "on"; values: Record<string, number | string | boolean> }

/** A host type: the engine's host fields plus its data NICs. template: the template it started from (S, M, L, MX). */
export interface HostTypeD extends HostType { template?: string; nics: number; nicGbps: number }

/** An external storage system (array): named by the user ("External storage" when not), on one protocol. usableTiB 0: not entered. */
export interface ArrayD { id: string; name: string; protocol: StorageProtocol; usableTiB: number; reduction: number }
/** storage: the cluster's principal storage, "esa", "osa" or an array id (unset: vSAN ESA, or the first array on hosts without drives);
 *  stretched: vSAN across two sites with a witness, local: each site's protection; fd: vSAN fault domains (3 or more, or 0);
 *  supp: a supplemental datastore on an array carrying pct % of the VMs' storage. */
export interface ClusterD {
  id: string; hosts: number; hostType?: string; policy?: PolicyAssign | null; tier?: boolean;
  storage?: string; stretched?: boolean; local?: "auto" | "none" | "r1" | "r5" | "r6"; fd?: number; supp?: { array: string; pct: number };
  /** runs NSX Edge nodes (an Edge cluster): with dedicated Edge racks, it gets racks of its own */
  edge?: boolean;
}
export interface DomainD { id: string; kind: "mgmt" | "wld"; name?: string; policy?: PolicyAssign | null; clusters: ClusterD[] }
export interface InstanceD { id: string; name?: string; profile?: string; domains: DomainD[] }
export interface FleetD { id: string; name?: string; profile: string; logs: boolean; automation: boolean; policy?: PolicyAssign | null; instances: InstanceD[] }

export interface Design {
  format: typeof FORMAT; formatVersion: number; nextId: number;
  project: { customer: string; notes: string; version: "9.1" };
  /** the global sizing policy (the Sizing policy card); fleets, domains and clusters can assign their own */
  policy: PolicyAssign;
  /** the average VM the capacity figures are counted in */
  avgVm: { vcpu: number; ram: number; stor: number };
  hostTypes: HostTypeD[]; defaultHost: string;
  /** external storage systems clusters can use, as principal storage or supplemental datastores */
  arrays: ArrayD[];
  /** management appliances' vCPU per physical core */
  mgmtRatio: number;
  fleets: FleetD[];
  /** the physical network: topology, hosts per rack, dedicated NSX Edge racks, two sites */
  network: NetworkD;
}
export type Topology = "auto" | "single" | "l3" | "l2" | "threetier";
/** twoSites "auto": on when a cluster is stretched */
export interface NetworkD { topology: Topology; hostsPerRack: number; edgeRacks: boolean; twoSites: "auto" | "on" | "off" }
export const newNetwork = (): NetworkD => ({ topology: "auto", hostsPerRack: 16, edgeRacks: false, twoSites: "auto" });

/** Sizing values a policy carries, with this designer's defaults (General purpose). Same keys and meaning as assets/policies.js. */
export const POLICY_DEFAULTS = {
  cpuRatio: 4, cpuUtil: 100, htWeight: 0, cpuHeadroom: 0, ramRatio: 1, memUtil: 100, memReserve: 8, memFill: 90, vmOverhead: 3,
  growth: 0, haSpare: 1, protection: "auto", vsanSlack: 10, compression: 1.25,
} as Record<string, number | string>;
export const POLICY_KEYS = Object.keys(POLICY_DEFAULTS);

export const generalPolicy = (): PolicyAssign => ({ id: "general", name: "General purpose", ver: 1, tier: "allowed", values: { ...POLICY_DEFAULTS } });

export const TEMPLATES = designer.tables.hostTemplates.data as Record<string, Omit<HostTypeD, "id" | "template">>;
export const ETHERNET = designer.tables.ethernet.data as [number, number][];
export const VSAN_NET = designer.tables.vsanNetwork.data as { esaMinGbps: number; esaRecommendedGbps: number };

export const fromTemplate = (key: string, id: string): HostTypeD => ({ ...TEMPLATES[key], id, template: key });

export function newDesign(): Design {
  const d: Design = {
    format: FORMAT, formatVersion: FORMAT_VERSION, nextId: 1,
    project: { customer: "", notes: "", version: "9.1" },
    policy: generalPolicy(), avgVm: { vcpu: 4, ram: 16, stor: 100 },
    hostTypes: Object.keys(TEMPLATES).map(k => fromTemplate(k, k)), defaultHost: "M", mgmtRatio: 2, arrays: [], network: newNetwork(),
    fleets: [],
  };
  const f = newFleet(d);
  f.instances[0].domains.push(newDomain(d, "wld", 4));
  d.fleets.push(f);
  return d;
}

export const uid = (d: Design, p: string) => `${p}${d.nextId++}`;
export const newCluster = (d: Design, hosts = 4, hostType?: string): ClusterD => ({ id: uid(d, "c"), hosts, ...(hostType ? { hostType } : {}) });
export const newDomain = (d: Design, kind: "mgmt" | "wld", hosts = 4): DomainD => ({ id: uid(d, "d"), kind, clusters: [newCluster(d, hosts)] });
export const newInstance = (d: Design): InstanceD => ({ id: uid(d, "i"), domains: [newDomain(d, "mgmt", 4)] });
export const newFleet = (d: Design): FleetD => ({ id: uid(d, "f"), profile: "Auto", logs: true, automation: false, instances: [newInstance(d)] });

// ---------- names ----------
// Fleets "Fleet 1"; domains "Management" (the first instance), "Instance 2 management", workload domains "WLD-01" numbered across
// the fleet; clusters f1-mgmt-cl01, f1-i2-mgmt-cl01, f1-wld01-cl02, so every name is unique across fleets. Any of them can be renamed
// except clusters, whose names follow their domain.
export interface Where { fleet: FleetD; fi: number; inst?: InstanceD; ii?: number; dom?: DomainD; di?: number; cl?: ClusterD; ci?: number }
export function walk(d: Design): Required<Where>[] {
  const out: Required<Where>[] = [];
  d.fleets.forEach((fleet, fi) => fleet.instances.forEach((inst, ii) => inst.domains.forEach((dom, di) => dom.clusters.forEach((cl, ci) => out.push({ fleet, fi, inst, ii, dom, di, cl, ci })))));
  return out;
}
export function find(d: Design, id: string): Where | null {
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
export const fleetName = (f: FleetD, fi: number) => (f.name || "").trim() || `Fleet ${fi + 1}`;
export const instName = (i: InstanceD, ii: number) => (i.name || "").trim() || `Instance ${ii + 1}`;
/** a workload domain's number in its fleet (1-based), counted across instances */
export function wldNo(f: FleetD, dom: DomainD) { let n = 0; for (const i of f.instances) for (const x of i.domains) { if (x.kind === "wld") n++; if (x === dom) return n; } return 0; }
export function domPrefix(f: FleetD, ii: number, dom: DomainD) { return dom.kind === "mgmt" ? (ii === 0 ? "mgmt" : `i${ii + 1}-mgmt`) : `wld${String(wldNo(f, dom)).padStart(2, "0")}`; }
/** the name a domain has when it isn't renamed */
export const domDefault = (f: FleetD, ii: number, dom: DomainD) => dom.kind === "mgmt" ? (ii === 0 ? "Management" : `Instance ${ii + 1} management`) : `WLD-${String(wldNo(f, dom)).padStart(2, "0")}`;
export const domName = (f: FleetD, ii: number, dom: DomainD) => (dom.name || "").trim() || domDefault(f, ii, dom);
export const clName = (f: FleetD, fi: number, ii: number, dom: DomainD, ci: number) => `f${fi + 1}-${domPrefix(f, ii, dom)}-cl${String(ci + 1).padStart(2, "0")}`;

export const hostTypeOf = (d: Design, cl: ClusterD) => d.hostTypes.find(h => h.id === cl.hostType) || d.hostTypes.find(h => h.id === d.defaultHost) || d.hostTypes[0];
export const diskless = (h: Pick<HostType, "nvme">) => !(h.nvme > 0);
/** A cluster's principal storage: "esa", "osa" or an array id. Unset: vSAN ESA, or on hosts without drives the first array ("" when
 *  there's none yet: the checks ask for one). */
export function storageOf(d: Design, cl: ClusterD): string {
  if (cl.storage && (cl.storage === "esa" || cl.storage === "osa" || d.arrays.some(a => a.id === cl.storage))) return cl.storage;
  return diskless(hostTypeOf(d, cl)) ? (d.arrays[0] ? d.arrays[0].id : "") : "esa";
}
export const arrayName = (a: Pick<ArrayD, "name">) => (a.name || "").trim() || "External storage";
