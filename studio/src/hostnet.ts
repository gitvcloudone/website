// Host networking (VCF 9.1+), design level: each cluster's switch model, NIC speed, MTU and host TEP
// addressing, and the VMkernel networks that follow from them with the addresses each needs.
// Only values that differ from the recommendation are stored (design.network.clusters). No DOM; tested.
import { NETWORK, STORAGE_PROTOCOLS, isVsan } from "../../engine/src/index.ts";
import type { Design, Cluster, ClusterNet, SizingResult, Instance, Domain } from "../../engine/src/index.ts";

export type NetValues = Required<ClusterNet>;
export const NET_KEYS = ["vds", "nicGbps", "mtu", "tep"] as const;

/** Physical NICs per host for VCF traffic on a host type (2 unless set). */
export const nicsOf = (d: Design, htId: string) => d.network.hostNics[htId] || NETWORK.defaults.nicsPerHost;

/** The recommendation for a cluster: storage separation when its hosts have 4+ NICs and it runs vSAN, otherwise one switch. */
export function recommended(d: Design, c: Cluster): NetValues {
  const vds = isVsan(c) && nicsOf(d, c.hostType) >= NETWORK.vdsModels.storage.nics ? "storage" : "single";
  return { vds, nicGbps: NETWORK.defaults.nicGbps, mtu: NETWORK.mtu.recommended, tep: NETWORK.defaults.tep };
}
/** A cluster sizing added ("c1+3") takes the network choices of the cluster it copies ("c1"). */
export const srcId = (id: string) => id.split("+")[0];
export const effective = (d: Design, c: Cluster): NetValues => ({ ...recommended(d, c), ...(d.network.clusters[c.id] ?? d.network.clusters[srcId(c.id)]) });

/** Every cluster in the design, with where it sits. */
export function allClusters(d: Design) {
  return d.topology.instances.flatMap(inst => [inst.mgmt, ...inst.wlds].flatMap(dm => dm.clusters.map(c => ({ inst, dm, c }))));
}

/** The IP storage protocols a cluster's hosts reach (principal storage and datastores): each needs a storage VMkernel network.
 *  A cluster sizing added uses its source cluster's storage. */
export function ipStorage(d: Design, c: Pick<Cluster, "id" | "storage">): string[] {
  const dc = allClusters(d).find(x => x.c.id === srcId(c.id))?.c; if (!dc) return [];
  const ids = [...(c.storage !== "esa" && dc.array ? [dc.array] : []), ...(dc.datastores || []).map(z => z.array)];
  const labels = ids.map(id => d.storage.arrays.find(a => a.id === id)).filter(a => a && STORAGE_PROTOCOLS[a.protocol].ip).map(a => STORAGE_PROTOCOLS[a!.protocol].label);
  return [...new Set(labels)];
}

/** Every cluster the engine sized, in design order: each design cluster, then the clusters sizing added after it
 *  (copies of it, with their own names and host counts). What outputs list, so none of them miss an added cluster. */
export interface SizedCl { inst: Instance; dm: Domain; c: Cluster; hosts: number; added: boolean; from?: Cluster }
export function sizedClusters(d: Design, r: SizingResult): SizedCl[] {
  const out: SizedCl[] = [];
  for (const { inst, dm, c } of allClusters(d)) {
    out.push({ inst, dm, c, hosts: r.clusters.find(x => x.c.id === c.id)?.total ?? 0, added: false });
    for (const x of r.clusters) if (x.c.clone && srcId(x.c.id) === c.id) out.push({ inst, dm, c: x.c, hosts: x.total, added: true, from: c });
  }
  return out;
}

/** The VMkernel networks of a cluster, which switch carries each, MTU, addressing and the addresses needed for `hosts` hosts. */
export function networksOf(d: Design, c: Cluster, hosts: number) {
  const v = effective(d, c), m = NETWORK.vdsModels[v.vds], M = NETWORK.methods;
  const rows = [
    { net: "ESX management", vds: 1, mtu: NETWORK.mtu.management, addr: M.static, ips: hosts },
    { net: "vMotion", vds: 1, mtu: v.mtu, addr: M.pool, ips: hosts },
  ];
  if (isVsan(c)) rows.push({ net: "vSAN", vds: m.storageVds, mtu: v.mtu, addr: M.pool, ips: hosts });
  rows.push({ net: "Host TEP (NSX overlay)", vds: 1, mtu: v.mtu, addr: M[v.tep], ips: hosts * NETWORK.tepPerHost });
  const ip = ipStorage(d, c);
  if (ip.length) rows.push({ net: `IP storage (${ip.join(", ")})`, vds: m.storageVds, mtu: v.mtu, addr: M.pool, ips: hosts });
  return rows;
}

/** Hosts per design cluster from a sizing result, spill-over clusters counted with the cluster they come from. */
export function hostsByCluster(r: SizingResult) {
  const out = new Map<string, number>();
  for (const x of r.clusters) { const id = x.c.id.split("+")[0]; out.set(id, (out.get(id) || 0) + x.total); }
  return out;
}

/** Host networking choices still open, and settings that can't work as set. */
export function hostnetOpen(d: Design): string[] {
  const out: string[] = [], n = d.network;
  // DNS domain, DNS and NTP servers: the MG-DNS-NTP best-practice rule (so a deviation can be accepted)
  for (const { c } of allClusters(d)) {
    const v = effective(d, c), need = NETWORK.vdsModels[v.vds].nics, have = nicsOf(d, c.hostType);
    if (have < need) out.push(`${c.name}: the ${v.vds === "storage" ? "storage separation" : "switch"} model needs ${need} NICs per host; its host type has ${have}.`);
    if (v.vds === "storage" && !isVsan(c)) out.push(`${c.name}: storage separation puts vSAN on its own switch, but this cluster doesn't run vSAN.`);
  }
  return out;
}

/** Fill in a change to one cluster value: stored only when it differs from the recommendation. */
export function netOps(d: Design, cid: string, key: (typeof NET_KEYS)[number], value: unknown) {
  const c = allClusters(d).find(x => x.c.id === cid)?.c; if (!c) return [];
  if (key === "mtu") value = Math.min(NETWORK.mtu.max, Math.max(NETWORK.mtu.overlayMin, Math.round(Number(value))));
  const rec = recommended(d, c) as unknown as Record<string, unknown>;
  const cur: Record<string, unknown> = { ...d.network.clusters[cid], [key]: value };
  if (cur[key] === rec[key]) delete cur[key];
  const all = { ...d.network.clusters } as Record<string, unknown>;
  if (Object.keys(cur).length) all[cid] = cur; else delete all[cid];
  return [{ op: "set" as const, path: ["network", "clusters"], value: all }];
}
export function nicsOps(d: Design, htId: string, value: number) {
  const all = { ...d.network.hostNics }; if (value === NETWORK.defaults.nicsPerHost) delete all[htId]; else all[htId] = value;
  return [{ op: "set" as const, path: ["network", "hostNics"], value: all }];
}

/** Clusters the sizing added (copies of a domain's last auto cluster, filled up to its max), grouped under the cluster they copy. */
export interface Added { src: string; srcName: string; dom: string; names: string[]; hosts: number[]; max: number }
export function addedClusters(r: SizingResult): Added[] {
  const out: Added[] = [];
  for (const x of r.clusters) {
    if (!x.c.clone) continue;
    const src = x.c.id.split("+")[0], s = r.clusters.find(y => y.c.id === src);
    let a = out.find(o => o.src === src);
    if (!a) out.push(a = { src, srcName: s?.c.name || src, dom: x.d.name, names: [], hosts: [], max: s?.max || x.max });
    a.names.push(x.c.name); a.hosts.push(x.total);
  }
  return out;
}
export const addedNames = (a: Added) => a.names.length === 1 ? a.names[0] : `${a.names[0]} … ${a.names[a.names.length - 1]}`;
export const addedEach = (a: Added) => { const lo = Math.min(...a.hosts), hi = Math.max(...a.hosts); return `${lo === hi ? lo : `${lo}–${hi}`} host${hi === 1 ? "" : "s"}${a.names.length > 1 ? " each" : ""}`; };
/** "Sizing added 12 clusters to WLD-01 (32 hosts each; c1's max is 32)" */
export const addedText = (a: Added) => `Sizing added ${a.names.length === 1 ? "1 cluster" : `${a.names.length} clusters`} to ${a.dom} (${addedEach(a)}; ${a.srcName}'s max is ${a.max})`;
