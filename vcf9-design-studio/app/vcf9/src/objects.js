// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Object names: the names VCF gives the vSphere and NSX objects it builds (domain, datacenter, cluster, datastores, distributed switches
// and their port groups, Edge clusters and Tier-0 gateways, vSAN witness appliances), from the object prefix (plan.objPattern) and the
// domain token, laid out as the Broadcom VCF 9.1.1 Planning and Preparation Workbook does: sfo-m01, sfo-m01-dc01, sfo-m01-cl01,
// sfo-m01-cl01-ds-vsan01, sfo-m01-cl01-vds01-pg-esx-mgmt, sfo-m01-ec01, sfo-m01-ec01-t0-gw01. Pure functions.
// Switches: one distributed switch with two NICs per host; with four, storage traffic (vSAN or IP storage) moves to a second one, as the
// workbook's two-switch layout does.
                                                                                
import { witnessPlaces } from "./witness.js";
import { vrClusters } from "./dr.js";
import { siteAt, site2At, domName, newPlan, storageOf, hostTypeOf, domToken, siteName, extOf, extArrays, arrayName } from "./design.js";
import { STORAGE_PROTOCOLS } from "../../engine/src/knowledge.js";
import { connOf } from "./nsx.js";

                                                                                                        
                                                                                                                                                                            
                                                                                

/** A DNS label from the naming pattern: tokens filled in, the separator between adjacent tokens, lower case, DNS-safe. */
export function nameFrom(pattern        , sep        , vals                        )         {
  const parts = pattern.split(/(\{[a-z]+\})/).filter(x => x !== "");
  let out = "", lastTok = false, lastVal = "";
  for (const p of parts) {
    const m = /^\{([a-z]+)\}$/.exec(p);
    if (m) { const v = vals[m[1]] ?? ""; if (v && lastTok && lastVal && sep) out += sep; out += v; lastTok = true; if (v) lastVal = v; }
    else { out += p; lastTok = false; lastVal = ""; }
  }
  return out.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

const n2 = (n        ) => String(n).padStart(2, "0");
/** The datastore kind in a name: vsan, nfs or vmfs (VMFS on FC or iSCSI, NVMe namespaces too). */
const dsKind = (d        , id        ) => {
  if (id === "esa" || id === "osa") return "vsan";
  const a = d.arrays.find(x => x.id === id);
  return a && STORAGE_PROTOCOLS[a.protocol]?.kind === "nfs" ? "nfs" : "vmfs";
};

/** Every object name, per domain, in the order VCF builds them. */
/** what each distributed port group carries */
const PG_FOR                         = { "esx-mgmt": "ESX management", "vm-mgmt": "VM management", "vcf-mgmt": "VCF management", vmotion: "vMotion", vsan: "vSAN",
  nfs: "NFS storage", "ip-storage": "IP storage", replication: "vSphere Replication (Disaster recovery)", uplink01: "NSX Edge uplink 1, to ToR A", uplink02: "NSX Edge uplink 2, to ToR B" };
export function objectNames(d        )          {
  const P = { ...newPlan(), ...d.plan }, rows           = [], byCluster = new Map                     ();
  const code = (id        ) => d.sites.find(s => s.id === id)?.code || "", vr = vrClusters(d);
  d.fleets.forEach(f => f.instances.forEach((inst, ii) => inst.domains.forEach(dm => domainObjects(d, P, f, inst, ii, dm, code, rows, byCluster, vr))));
  return { rows, byCluster };
}

function domainObjects(d        , P                            , f        , inst           , ii        , dm         , code                        ,
  rows          , byCluster                          , vr             ) {
  const site = siteAt(d, f, inst, dm, dm.clusters[0]), tok = domToken(f, ii, dm, d.fleets.indexOf(f));
  const pre = nameFrom(P.objPattern || "{location}{domain}", "-", { customer: P.customer, env: dm.env || "", location: code(site), domain: tok }) || tok;
  const dn = domName(f, ii, dm), add = (kind        , name        , note = "", clusterId         ) => rows.push({ domain: dn, kind, name, note, ...(clusterId ? { clusterId } : {}) });
  add(dm.kind === "mgmt" ? "Management domain" : "Workload domain", pre, `${siteName(d, site)}`);
  add("Datacenter", `${pre}-dc01`, "the domain's vCenter datacenter");
  if (connOf(f, dm).conn) { add("VPC external IP block", `${pre}-vpc01-ext-ip-block`, "VPC public addresses, from the enterprise network"); add("Private transit gateway IP block", `${pre}-vpc01-priv-ip-block`, "addresses private to the transit gateway"); }
  let ec = 0; const sharedSeen = new Set        ();
  dm.clusters.forEach((cl          , ci) => {
    const c = `${pre}-cl${n2(ci + 1)}`, id = cl.id, pr = storageOf(d, cl), k = pr ? dsKind(d, pr) : "";
    add("Cluster", c, `${cl.hosts} hosts${cl.edge ? ", NSX Edges" : ""} · ${cl.stretched ? `stretched: ${siteName(d, siteAt(d, f, inst, dm, cl))} and ${siteName(d, site2At(d, siteAt(d, f, inst, dm, cl), cl))}` : siteName(d, siteAt(d, f, inst, dm, cl))}`, id);
    // principal datastore, then each external one (counted per kind within the cluster)
    const per = new Map                (), ds = (kind        ) => { const n = (per.get(kind) || 0) + 1; per.set(kind, n); return `${c}-ds-${kind}${n2(n)}`; };
    const principal = k ? ds(k) : "";
    if (principal) { const a = d.arrays.find(x => x.id === pr); add("Datastore (principal)", principal, k === "vsan" ? (pr === "osa" ? "vSAN OSA" : "vSAN ESA") : `${arrayName(a )} (${STORAGE_PROTOCOLS[a .protocol].label})`, id); }
    const exts = extArrays(cl).flatMap(x => { const a = d.arrays.find(y => y.id === x); return a ? [a] : []; }), extIds = extOf(cl).length ? extOf(cl).map(x => x.array) : exts.map(a => a.id);
    for (const x of extIds) { const a = d.arrays.find(y => y.id === x); if (a) add("Datastore (external)", ds(dsKind(d, a.id)), `${arrayName(a)} (${STORAGE_PROTOCOLS[a.protocol].label})${(() => { const t = extOf(cl).find(z => z.array === a.id)?.tib; return t ? `, ${t} TiB` : ""; })()}`, id); }
    // switches and port groups: management, vMotion and overlay on the first; storage on the second with four NICs
    const ipStor = [pr, ...exts.map(a => a.id)].some(x => { const a = d.arrays.find(y => y.id === x); return !!a && STORAGE_PROTOCOLS[a.protocol].ip; });
    const vsan = k === "vsan", nfs = [pr, ...exts.map(a => a.id)].some(x => !!x && dsKind(d, x) === "nfs");
    // a shared switch (VCF 9.1.1 and later) is the domain's, named without a cluster, and listed once with its port groups
    const sh = cl.vds === "shared", base = sh ? pre : c, once = (kind        , name        , note        ) => { if (sh && sharedSeen.has(name)) return; sharedSeen.add(name); add(kind, name, note, id); };
    const two = (hostTypeOf(d, cl)?.nics || 2) >= 4 && (vsan || ipStor), v1 = `${base}-vds01`, v2 = two ? `${base}-vds02` : v1, up = cl.lag ? ", LAG (LACP) uplinks" : "", shn = sh ? ", shared by the domain's clusters" : "";
    once("Distributed switch", v1, (two ? "management, vMotion and host overlay (two NICs)" : "all traffic: management, vMotion, storage and host overlay") + up + shn);
    if (two) once("Distributed switch", v2, `storage (the other two NICs)${up}${shn}`);
    // each port group says what it carries
    const pgs                         = {}, pg = (sw        , x        , note = "", nm = x) => { pgs[x] = `${sw}-pg-${nm}`; once("Distributed port group", pgs[x], `${PG_FOR[x] || x}${note ? `: ${note}` : ""}`); };
    pg(v1, "esx-mgmt");
    if (dm.kind === "mgmt" && ci === 0) { pg(v1, "vm-mgmt", "vCenters, NSX Managers, SDDC Manager"); if (P.vcfNet === "separate") pg(v1, "vcf-mgmt", "VCF Operations and the management services"); }
    pg(v1, "vmotion");
    if (vr.has(id)) pg(v1, "replication");
    if (vsan) pg(v2, "vsan");
    if (nfs) pg(v2, "nfs");
    else if (ipStor) pg(v2, "ip-storage");
    let ecName                    , t0                    ;
    if (cl.edge) {
      ec++; ecName = `${pre}-ec${n2(ec)}`; t0 = `${ecName}-t0-gw01`;
      // on a shared switch, each Edge cluster's uplink port groups carry its number
      pg(v1, "uplink01", "", sh && ec > 1 ? `ec${n2(ec)}-uplink01` : "uplink01"); pg(v1, "uplink02", "", sh && ec > 1 ? `ec${n2(ec)}-uplink02` : "uplink02");
      add("Edge cluster", ecName, `NSX Edge nodes on ${c}`, id); add("Tier-0 gateway", t0, "north/south routing, BGP to the ToRs", id);
    }
    if (cl.stretched && vsan) { const W = witnessPlaces(d).find(x => x.w.cl.id === cl.id); add("vSAN witness appliance", `${c}-vsw01`, W?.site ? `at ${siteName(d, W.site)}${W.host ? `, on ${W.host.w.dom.kind === "mgmt" && W.host.w.ci === 0 ? "its management cluster" : "a cluster there"}` : ""}` : "at a third site (none yet)", id); }
    byCluster.set(id, { cluster: c, datacenter: `${pre}-dc01`, domain: pre, datastore: principal, vds: two ? [v1, v2] : [v1], pg: pgs, ...(ecName ? { ec: ecName, t0 } : {}) });
  });
}
