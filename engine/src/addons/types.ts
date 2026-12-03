// What an add-on is to the engine: the appliances it adds, at the points of sizing where they belong. Each add-on is one module in
// index.ts's list; the engine (fleet.ts) calls every add-on's hooks in list order, so adding one is a new module and a line there.
// Appliance sizes come from the knowledge files (addons.json, management.json), never from the module itself.
import type { Settings, Instance, Domain, Cluster, SizedCluster } from "../types.ts";
import type { Placed } from "../fleet.ts";

/** Put an appliance (vCPU, RAM GB, disk GB) n times on a cluster's load; cat "addon" lists it with the add-ons, ratio is its CPU ratio. */
export type ItemFn = (cl: Cluster | undefined | null, name: string, spec: number[], n?: number, cat?: string, ratio?: number) => void;
export interface AddOnCtx { s: Settings; item: ItemFn; instances: Instance[]; flat: Placed<SizedCluster>[]; byId: Map<string, Placed<SizedCluster>>; mgmtCl(inst: Instance): Cluster | undefined }
/** an NSX Manager instance and the domains it serves */
export interface NsxSet { name: string; size: string; inst: Instance; domains: Domain[] }

export interface AddOn {
  id: string; name: string;
  /** the first instance's management cluster, after the fleet's management components and Log Management */
  firstInstance?(x: AddOnCtx & { inst: Instance; cl: Cluster }): void;
  /** each instance's management cluster, after its domains' vCenters and NSX Managers; vlrVms: the VMs to protect */
  instance?(x: AddOnCtx & { inst: Instance; ii: number; cl: Cluster; vlrVms: number }): void;
  /** each NSX Manager instance (the management NSX of each VCF instance, and each workload domain's own) */
  nsx?(x: AddOnCtx & { set: NsxSet }): void;
  /** each cluster, after the NSX Edges */
  cluster?(x: AddOnCtx & { p: Placed<SizedCluster> }): void;
  /** once for the whole design, last */
  fleet?(x: AddOnCtx): void;
}
