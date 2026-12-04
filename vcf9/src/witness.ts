// vSAN witness placement for stretched clusters. Each stretched vSAN cluster has a witness appliance at a third location
// (vSAN Stretched Cluster Guide: "a third, tertiary location that is not the location of either one of the data sites").
// Auto: a witness site (a site for witness appliances only, run on someone else's vSphere) when the design has one; else a third
// site with hosts, where the appliance runs on that site's management cluster (a separate VCF instance can serve as the witness
// site, VCF design guide); else none yet. A cluster can name its witness site instead (ClusterD.witness).
import type { Design, Where, ClusterD } from "./design.ts";
import { walk, siteAt, site2At, storageOf } from "./design.ts";

export interface WitnessPlace {
  /** the stretched cluster and its two data sites */
  w: Required<Where>; s1: string; s2: string;
  /** where the witness is: a site id, or "" when there's nowhere yet */
  site: string;
  /** how it got there: Auto to a witness site, Auto to a third site with hosts, the cluster's own choice, or nowhere */
  how: "witness" | "third" | "chosen" | "none";
  /** at a site with hosts: the cluster the appliance runs on (the management cluster of a VCF instance there, else the first cluster
   *  there), and that cluster's own data sites */
  host?: { w: Required<Where>; sites: string[] };
  /** where Auto would put it (for the picker's Auto label) */
  auto: string;
}

export const isStretchedVsan = (d: Design, cl: ClusterD) => { const p = storageOf(d, cl); return !!cl.stretched && (p === "esa" || p === "osa"); };

const memo = new WeakMap<Design, WitnessPlace[]>();
/** Every stretched vSAN cluster's witness, in design order (memoized per design). */
export function witnessPlaces(d: Design): WitnessPlace[] {
  const hit = memo.get(d); if (hit) return hit;
  const all = walk(d), sitesOf = (x: Required<Where>) => { const a = siteAt(d, x.fleet, x.inst, x.dom, x.cl); return isStretchedVsan(d, x.cl) ? [a, site2At(d, a, x.cl)].filter(Boolean) : [a]; };
  // the cluster a witness runs on at a site with hosts: an instance's management cluster there, else the first cluster there
  const hostAt = new Map<string, Required<Where>>();
  for (const x of all) { if (x.ci !== 0 || x.dom.kind !== "mgmt") continue; const s = siteAt(d, x.fleet, x.inst, x.dom, x.cl); if (!hostAt.has(s)) hostAt.set(s, x); }
  for (const x of all) { const s = siteAt(d, x.fleet, x.inst, x.dom, x.cl); if (!hostAt.has(s)) hostAt.set(s, x); }
  // Auto: a witness site, else a third site with a cluster to run it, else none
  const autoOf = (s1: string, s2: string): { site: string; how: WitnessPlace["how"] } => {
    const ws = d.sites.find(s => s.witness)?.id; if (ws) return { site: ws, how: "witness" };
    const t = d.sites.find(s => !s.witness && s.id !== s1 && s.id !== s2 && hostAt.has(s.id))?.id;
    return t ? { site: t, how: "third" } : { site: "", how: "none" };
  };
  const out: WitnessPlace[] = [];
  for (const w of all) {
    if (!isStretchedVsan(d, w.cl)) continue;
    const s1 = siteAt(d, w.fleet, w.inst, w.dom, w.cl), s2 = site2At(d, s1, w.cl);
    const chosen = w.cl.witness && d.sites.some(s => s.id === w.cl.witness) ? w.cl.witness : "", auto = autoOf(s1, s2);
    const site = chosen || auto.site, how: WitnessPlace["how"] = chosen ? "chosen" : auto.how;
    const S = d.sites.find(s => s.id === site), hx = S && !S.witness ? hostAt.get(site) : undefined;
    out.push({ w, s1, s2, site, how, auto: auto.site, ...(hx ? { host: { w: hx, sites: sitesOf(hx) } } : {}) });
  }
  memo.set(d, out); return out;
}

/** one witness in words, for the Storage card and the HLD: "cl01 (medium) at Site C, on Management / cl01" */
export function witnessText(d: Design, w: { cluster: string; size: string; site: string; on?: string }): string {
  const S = d.sites.find(s => s.id === w.site);
  return `${w.cluster} (${w.size}) ${S ? `at ${S.name}${w.on ? `, on ${w.on}` : S.witness ? " (witness site)" : ""}` : "with no third site yet"}`;
}
