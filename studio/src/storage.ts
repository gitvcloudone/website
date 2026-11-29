// External storage systems (arrays): defined with the hardware, used by clusters as principal storage or as
// supplemental datastores. The engine sizes external principal storage by its sizing kind (NFS or FC) and never
// sees the arrays; everything here reads them from the design. No DOM; tested.
import { STORAGE_PROTOCOLS, STORAGE_DEFAULTS } from "../../engine/src/index.ts";
import type { Design, Cluster, SizingResult, StorageArray, StorageProtocol } from "../../engine/src/index.ts";
import type { Op } from "./store.ts";
import type { Choice } from "./fields.ts";
import { allClusters, sizedClusters, srcId } from "./hostnet.ts";

export const PROTOCOL_CHOICES: Choice[] = Object.entries(STORAGE_PROTOCOLS).map(([k, p]) => [k, p.label]);
export const protocolLabel = (p: string) => STORAGE_PROTOCOLS[p as StorageProtocol]?.label || p;

/** The design cluster a cluster comes from (itself, or the one sizing copied it from). */
const designCluster = (d: Design, id: string) => allClusters(d).find(x => x.c.id === srcId(id))?.c;
/** A cluster's principal array, if its principal storage is external. */
export function arrayOf(d: Design, c: Pick<Cluster, "id" | "storage">): StorageArray | undefined {
  if (c.storage === "esa") return undefined;
  const id = designCluster(d, c.id)?.array; return d.storage.arrays.find(a => a.id === id);
}
/** "vSAN ESA" or "PowerStore-01 (NFS v3)". */
export function storageLabel(d: Design, c: Pick<Cluster, "id" | "storage">) {
  if (c.storage === "esa") return "vSAN ESA";
  const a = arrayOf(d, c); return a ? `${a.name} (${protocolLabel(a.protocol)})` : c.storage === "nfs" ? "NFS" : "VMFS on Fibre Channel";
}
/** A cluster's supplemental datastores, with their arrays. */
export function datastoresOf(d: Design, c: Pick<Cluster, "id">) {
  const dc = designCluster(d, c.id);
  return (dc?.datastores || []).map(z => ({ ...z, a: d.storage.arrays.find(a => a.id === z.array)! })).filter(z => z.a);
}

// ---------- principal storage (the cluster's "storage" field) ----------
export const principalValue = (c: Pick<Cluster, "storage" | "array">) => (c.storage === "esa" ? "esa" : `arr:${c.array || ""}`);
export function principalChoices(d: Design): Choice[] {
  return [["esa", "vSAN ESA (the hosts' NVMe drives)"], ...d.storage.arrays.map(a => [`arr:${a.id}`, `${a.name} (${protocolLabel(a.protocol)})`] as Choice)];
}
/** "esa" or "arr:<id>" → the cluster's sizing kind and array. */
export function principalFrom(d: Design, value: unknown): { storage: string; array: string } {
  const v = String(value);
  if (v.startsWith("arr:")) { const a = d.storage.arrays.find(x => x.id === v.slice(4)); if (a) return { storage: STORAGE_PROTOCOLS[a.protocol].kind, array: a.id }; }
  if (v === "nfs" || v === "fc") return { storage: v, array: "" };   // the old choices: loading gives the cluster an array of that kind
  return { storage: "esa", array: "" };
}

// ---------- arrays ----------
const arrayPath = (d: Design, id: string) => { const i = d.storage.arrays.findIndex(a => a.id === id); if (i < 0) throw new Error(`no storage system ${id}`); return i; };
/** A change to an array. A new protocol of another sizing kind (NFS ↔ block) changes the clusters that use it as principal storage. */
export function arrayOps(d: Design, id: string, key: string, value: unknown): Op[] {
  const i = arrayPath(d, id), a = d.storage.arrays[i];
  let v = value;
  if (key === "name") v = String(value).trim() || a.name;
  else if (key === "protocol") { if (!(String(value) in STORAGE_PROTOCOLS)) return []; }
  else if (key === "usableTiB") v = Math.max(0, Math.min(1e6, Number(value) || 0));
  else if (key === "reduction") v = Math.max(1, Math.min(10, Number(value) || 1));
  else if (key === "model") v = String(value);
  else return [];
  const ops: Op[] = [{ op: "set", path: ["storage", "arrays", i, key], value: v }];
  if (key === "protocol") {
    const kind = STORAGE_PROTOCOLS[v as StorageProtocol].kind;
    d.topology.instances.forEach((inst, ii) => [inst.mgmt, ...inst.wlds].forEach((dm, di) => dm.clusters.forEach((c, ci) => {
      if (c.storage !== "esa" && c.array === id && c.storage !== kind) ops.push({ op: "set", path: ["topology", "instances", ii, ...(di === 0 ? ["mgmt"] : ["wlds", di - 1]), "clusters", ci, "storage"], value: kind });
    })));
  }
  return ops;
}
export const newArray = (d: Design, id: string): StorageArray => ({ id, name: `Storage system ${d.storage.arrays.length + 1}`, protocol: "nfs3", usableTiB: STORAGE_DEFAULTS.usableTiB, reduction: STORAGE_DEFAULTS.reduction, model: "" });
/** The clusters that use an array, as principal storage or as a datastore. */
export function usersOf(d: Design, id: string) {
  const all = allClusters(d);
  return { principal: all.filter(x => x.c.storage !== "esa" && x.c.array === id).map(x => x.c), datastore: all.filter(x => (x.c.datastores || []).some(z => z.array === id)).map(x => x.c) };
}

/** What each array must hold: the principal capacity of every cluster on it (added clusters too) plus its datastores' capacity,
 *  against its usable capacity after data reduction. `short` when it doesn't fit (only when a usable capacity is entered). */
export function arrayLoad(d: Design, r: SizingResult) {
  const sized = sizedClusters(d, r);
  return d.storage.arrays.map(a => {
    const principal = sized.filter(x => x.c.storage !== "esa" && arrayOf(d, x.c)?.id === a.id).map(x => ({ name: x.c.name, tib: r.clusters.find(z => z.c.id === x.c.id)?.extTiB || 0 }));
    const ds = allClusters(d).flatMap(x => (x.c.datastores || []).filter(z => z.array === a.id).map(z => ({ name: x.c.name, purpose: z.purpose, tib: z.tib })));
    const need = principal.reduce((s, x) => s + x.tib, 0) + ds.reduce((s, x) => s + x.tib, 0), effective = a.usableTiB * a.reduction;
    return { a, principal, ds, need, effective, short: a.usableTiB > 0 && need > effective + 1e-9 };
  });
}

// ---------- datastores ----------
function cluPath(d: Design, cid: string): (string | number)[] {
  for (const [ii, inst] of d.topology.instances.entries()) for (const [di, dm] of [inst.mgmt, ...inst.wlds].entries()) {
    const ci = dm.clusters.findIndex(c => c.id === cid);
    if (ci >= 0) return ["topology", "instances", ii, ...(di === 0 ? ["mgmt"] : ["wlds", di - 1]), "clusters", ci];
  }
  throw new Error(`no cluster ${cid}`);
}
const cluOf = (d: Design, cid: string) => allClusters(d).find(x => x.c.id === cid)!.c;
/** Arrays a cluster can add as a datastore: any it doesn't already use. */
export const datastoreChoices = (d: Design, c: Cluster): Choice[] => d.storage.arrays.filter(a => a.id !== c.array && !(c.datastores || []).some(z => z.array === a.id)).map(a => [a.id, `${a.name} (${protocolLabel(a.protocol)})`]);
export function addDatastoreOps(d: Design, cid: string, array?: string): Op[] {
  const c = cluOf(d, cid), pick = array || datastoreChoices(d, c)[0]?.[0]; if (!pick) return [];
  return [{ op: "set", path: [...cluPath(d, cid), "datastores"], value: [...(c.datastores || []), { array: String(pick), purpose: "", tib: 0 }] }];
}
export function datastoreOps(d: Design, cid: string, i: number, key: "array" | "purpose" | "tib", value: unknown): Op[] {
  const c = cluOf(d, cid), list = [...(c.datastores || [])]; if (!list[i]) return [];
  list[i] = { ...list[i], [key]: key === "tib" ? Math.max(0, Math.min(1e6, Number(value) || 0)) : String(value) };
  return [{ op: "set", path: [...cluPath(d, cid), "datastores"], value: list }];
}
export function removeDatastoreOps(d: Design, cid: string, i: number): Op[] {
  const c = cluOf(d, cid); return [{ op: "set", path: [...cluPath(d, cid), "datastores"], value: (c.datastores || []).filter((_, k) => k !== i) }];
}
