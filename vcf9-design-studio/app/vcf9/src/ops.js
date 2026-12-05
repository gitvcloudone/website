// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Every change to a design is an operation: add, remove or update something named by its id. The cards send these; an import or the
// AI assistant (later, as a card in front of the designer) sends the same ones, so whatever builds a design goes through the same checks
// and the engine recalculates every number. apply() never changes the design it's given.
//   { op: "add", kind: "fleet" }                                 a new fleet with its first instance and management domain
//   { op: "add", kind: "instance", to: "<fleet id>" }            an additional VCF instance (its own management domain)
//   { op: "add", kind: "domain", to: "<instance id>", hosts }    a workload domain with one cluster
//   { op: "add", kind: "cluster", to: "<domain id>", hosts, hostType }
//   { op: "add", kind: "hostType", template: "S" | "M" | "L" | "MX", from: "<host type id>" (a copy) }
//   { op: "add", kind: "array", name, protocol }                 an external storage system
//   { op: "add", kind: "site", name, witness }                    a site (or a witness site for vSAN witnesses)
//   { op: "add", kind: "role", group, scope, access }             a role in the identity role matrix (starter: true adds the usual three)
//   { op: "add", kind: "protection", from, to, method, standby }  a DR protection: a workload domain or cluster to a recovery cluster
//   { op: "add", kind: "federation", members, active, standby }  an NSX Federation (Auto: every management domain's NSX Manager)
//   { op: "remove", id }                                         a fleet, instance, workload domain, cluster, unused host type or array
//   { op: "update", id, values }                                 fields of the project, avgVm, policy, settings or anything by id
import { fixHw } from "../../engine/src/hardware.js";
import { STORAGE_PROTOCOLS, IPPLAN } from "../../engine/src/knowledge.js";
                                                                     
                                                                                                                  
import { drOf } from "./design.js";
import { scopeOf, METHODS } from "./dr.js";
import { nsxManagers, GM_SIZES } from "./federation.js";
                                                     
import { hcxDomains } from "./hcx.js";
import { MEMTIER, find, newCluster, newDomain, newFleet, newInstance, fromTemplate, TEMPLATES, ETHERNET, POLICY_KEYS, uid, walk, hostTypeOf, storageOf, arrayName, newNetwork, newSite, newPlan, hostSites, rackOf, arraySite, siteAt, extArrays, kitAt, diskless, clName } from "./design.js";
import { parseCidr, ipNum, ipText, cidrText } from "./ipv4.js";
import { idOf, IDENTITY, STARTER_ROLES, scopes } from "./identity.js";
import { COMPONENTS, DEFAULT_KIT, kitForUnits, kitTotals } from "./components/catalog.js";
                                                       

                
                                
                                               
                                                             
                                                                                 
                                                                     
                                                                                                
                                                                 
                                                                                                   
                                                                                                    
                                                                                            
                                                                
                                
                                                                  

/** notes: what an operation changed besides what it asked for (said on the status line) */
                                                                                               

/** hosts in one cluster: a whole number from 1 to 96 (the vSphere cluster maximum); the checks say when it's below a minimum */
export const HOSTS_MAX = 96;
const int = (v         , lo        , hi        ) => { const n = Math.round(Number(v)); return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };
const num = (v         , lo        , hi        ) => { const n = Number(v); return v !== "" && v !== null && isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };
const str = (v         , n = 80) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
/** allowed range of each policy value */
export const POLICY_LIMITS                                   = { cpuRatio: [0.5, 32], cpuUtil: [1, 100], htWeight: [0, 100], cpuHeadroom: [0, 90], ramRatio: [1, 4], memUtil: [1, 100],
  memReserve: [0, 50], memFill: [10, 100], vmOverhead: [0, 50], growth: [0, 500], haSpare: [0, 4], vsanSlack: [0, 60], compression: [1, 4] };
const PROFILES_OK = ["Auto", "Simple", "HA Small", "HA Medium", "HA Large"];

/** a policy assignment, checked: full values for every key (missing ones from the given defaults), or null to inherit */
export function checkPolicy(p         , base                         )                      {
  if (!p || typeof p !== "object") return null;
  const q = p                         , v = (q.values && typeof q.values === "object" ? q.values : {})                           ;
  const values                         = {};
  for (const k of POLICY_KEYS) { const x = k in v ? v[k] : base[k]; values[k] = typeof x === "number" || typeof x === "string" || typeof x === "boolean" ? x : base[k]          ; }
  return { id: str(q.id, 60) || "custom", name: str(q.name, 60) || "Custom", ver: Number(q.ver) || 1, tier: q.tier === "off" || q.tier === "on" ? q.tier : "allowed", values };
}

export function apply(design        , ops      )          {
  const d         = JSON.parse(JSON.stringify(design)), errors           = [], added           = [], notes           = [];
  for (const o of ops) {
    const e = one(d, o, added); if (e) { errors.push(e); continue; }
    // a host type without local drives can't run vSAN: a change of host type (a cluster's, the default, or a host type's drives)
    // takes the clusters it leaves on vSAN to the external storage default
    if (o.op === "update" && o.values && ["hostType", "defaultHost", "nvme"].some(k => k in o.values )) notes.push(...noVsanWithoutDrives(d));
    // a removed domain or cluster takes the protections from or to it
    if (o.op === "remove") notes.push(...dropProtections(d), ...dropFederated(d), ...dropHcx(d));
  }
  return { design: d, errors, added, notes };
}

/** Protections whose source or recovery cluster is gone: removed, said in words. */
function dropProtections(d        )           {
  if (!d.dr) return [];
  const keep = d.dr.protections.filter(p => scopeOf(d, p.from).length && find(d, p.to)?.cl), n = d.dr.protections.length - keep.length;
  d.dr.protections = keep;
  return n ? [`${n} disaster recovery protection${n > 1 ? "s" : ""} went with it.`] : [];
}
/** Federation members and Global Manager instances that are gone: dropped, said in words. */
function dropFederated(d        )           {
  if (!d.federations) return [];
  // a member that's still a domain stays (if it lost its own NSX Manager, the checks say so)
  const inst = (id         ) => !!id && !!find(d, id)?.inst && !find(d, id)?.dom; let n = 0;
  for (const F of d.federations) { const k = F.members.length; F.members = F.members.filter(id => !!find(d, id)?.dom); n += k - F.members.length;
    if (!inst(F.active)) F.active = ""; if (F.standby && !inst(F.standby)) delete F.standby; }
  return n ? [`${n} NSX Federation location${n > 1 ? "s" : ""} went with it.`] : [];
}
/** HCX pairs whose destination is gone go; a source domain that's gone becomes an outside environment */
function dropHcx(d        )           {
  if (!d.hcx) return [];
  const has = (id        ) => !!find(d, id)?.dom, n = d.hcx.length; d.hcx = d.hcx.filter(x => has(x.target)); const gone = n - d.hcx.length;
  for (const x of d.hcx) { if (x.source && !has(x.source)) x.source = ""; if (x.cluster && !find(d, x.cluster)?.cl) delete x.cluster; }
  if (!d.hcx.length) delete d.hcx;
  return gone ? [`${gone} HCX site pair${gone > 1 ? "s" : ""} went with it.`] : [];
}
function hcxSet(d        , x      , v                         )                {
  const doms = new Set(hcxDomains(d).map(z => z[0]));
  if ("name" in v) { const t = str(v.name, 40); if (t) x.name = t; else delete x.name; }
  if ("sourceName" in v) { const t = str(v.sourceName, 60); if (t) x.sourceName = t; else delete x.sourceName; }
  if ("source" in v) { const s0 = String(v.source ?? ""); if (s0 && !doms.has(s0)) return "Source: a domain, or an environment outside the design."; x.source = s0; }
  if ("target" in v) { if (!doms.has(String(v.target))) return "Destination: a domain."; x.target = String(v.target); if (x.cluster && find(d, x.cluster)?.dom?.id !== x.target) delete x.cluster; }
  if ("cluster" in v) { const c = String(v.cluster ?? ""); if (!c) delete x.cluster; else if (find(d, c)?.dom?.id !== x.target) return "Service mesh cluster: a cluster of the destination domain."; else x.cluster = c; }
  if ("ne" in v) { const n = int(v.ne, 0, 16); if (n === null) return "Network Extension appliances: 0 to 16."; x.ne = n; }
  if ("neHa" in v) x.neHa = !!v.neHa;
  if ("uplink" in v) { if (v.uplink !== "mgmt" && v.uplink !== "own") return "Uplink: mgmt or own."; x.uplink = v.uplink; }
  return null;
}
/** a federation's fields, checked */
function federationSet(d        , F             , v                         )                {
  const isInst = (id         ) => !!id && !!find(d, String(id))?.inst && !find(d, String(id))?.dom;
  if ("name" in v) { const t = str(v.name, 40); if (t) F.name = t; else delete F.name; }
  if ("members" in v) { if (!Array.isArray(v.members)) return "members: a list of NSX Managers."; const ok = new Set(nsxManagers(d).map(m => m.domId)), bad = v.members.find(x => !ok.has(String(x)));
    if (bad !== undefined) return `${bad} isn't a domain with its own NSX Manager.`; F.members = [...new Set(v.members.map(String))]; }
  // member: { <domain id>: true | false } joins or leaves one location (the card's checkboxes)
  if ("member" in v && v.member && typeof v.member === "object") for (const [id, on] of Object.entries(v.member                           )) {
    if (on && !nsxManagers(d).some(m => m.domId === id)) return `${id} isn't a domain with its own NSX Manager.`;
    F.members = on ? [...new Set([...F.members, id])] : F.members.filter(x => x !== id); }
  if ("active" in v) { if (!isInst(v.active)) return "Global Manager: a VCF instance."; F.active = String(v.active); }
  if ("standby" in v) { if (!v.standby) delete F.standby; else if (!isInst(v.standby)) return "Standby Global Manager: a VCF instance, or none."; else F.standby = String(v.standby); }
  if ("size" in v) { if (!GM_SIZES.some(x => x[0] === v.size)) return "Global Manager size: medium, large or xlarge."; F.size = v.size           ; }
  return null;
}
const STANDBYS = ["warm", "pilot"];
/** a protection's fields, checked (the Disaster recovery card and AI proposals send the same) */
function protectionSet(d        , p             , v                         )                {
  if ("from" in v) { if (!scopeOf(d, String(v.from)).length || find(d, String(v.from))?.dom?.kind !== "wld") return "Protect: a workload domain or one of its clusters."; p.from = String(v.from); }
  if ("to" in v) { if (!find(d, String(v.to))?.cl) return "Recover to: a cluster."; p.to = String(v.to); }
  if ("method" in v) { if (!METHODS[v.method            ]) return "Method: vr, vsan or array."; p.method = v.method            ; }
  if ("standby" in v) { if (!STANDBYS.includes(String(v.standby))) return "Standby: warm or pilot."; p.standby = v.standby          ; }
  if ("vms" in v) { if (v.vms === "" || v.vms === null || v.vms === undefined) delete p.vms; else { const x = int(v.vms, 0, 1e6); if (x === null) return "VMs: a whole number, or empty for all."; p.vms = x; } }
  if ("rpo" in v) { const x = int(v.rpo, 1, 10080); if (x === null) return "RPO: minutes, 1 to 10,080."; p.rpo = x; }
  if ("rto" in v) { const x = int(v.rto, 0, 100000); if (x === null) return "RTO: minutes (0: not set)."; p.rto = x; }
  return null;
}

/** Clusters on vSAN whose hosts have no local drives: their vSAN choice and vSAN-only settings go, so they use the external storage
 *  default (the first system at their site); what changed, in words. */
function noVsanWithoutDrives(d        )           {
  const out           = [];
  for (const w of walk(d)) {
    const s = w.cl.storage; if ((s !== "esa" && s !== "osa") || !diskless(hostTypeOf(d, w.cl))) continue;
    delete w.cl.storage; delete w.cl.stretched; delete w.cl.local; delete w.cl.fd; delete w.cl.witness;
    out.push(`${clName(w.fleet, w.fi, w.ii, w.dom, w.ci)}: its hosts have no local drives, so vSAN was cleared and it uses external storage${storageOf(d, w.cl) ? "" : " (add a storage system in Hardware)"}.`);
  }
  return out;
}

function one(d        , o    , added          )                {
  if (o.op === "add") {
    if (o.kind === "fleet") { const f = newFleet(d); d.fleets.push(f); added.push(f.id); return null; }
    if (o.kind === "hostType") {
      const src = o.from ? d.hostTypes.find(h => h.id === o.from) : null;
      if (o.from && !src) return `No host type ${o.from} to copy.`;
      if (!src && !(o.template && TEMPLATES[o.template])) return `Unknown host template ${o.template}.`;
      const id = uid(d, "h"), h            = src ? { ...src, id, name: `${src.name} copy`.slice(0, 60) } : fromTemplate(o.template , id);
      d.hostTypes.push(h); added.push(id); return null;
    }
    if (o.kind === "site") {
      const id = uid(d, "s"), x = newSite(id, d.sites.length + 1); if (o.name) x.name = str(o.name, 40); if (o.witness) { x.witness = true; x.name = o.name ? x.name : "Witness site"; }
      d.sites.push(x); added.push(id); return null;
    }
    if (o.kind === "role") {
      const I = d.identity = idOf(d);
      if (o.starter) { for (const x of STARTER_ROLES) { const id = uid(d, "r"); I.roles.push({ id, ...x }); added.push(id); } return null; }
      const scope = o.scope || "all", access = (o.access || "admin")           ;
      if (!scopes(d).some(x => x[0] === scope)) return `No scope ${scope}.`;
      if (!["admin", "operator", "readonly"].includes(access)) return "access: admin, operator or readonly.";
      if (I.roles.length >= 50) return "Up to 50 roles.";
      const id = uid(d, "r"); I.roles.push({ id, group: str(o.group, 120), scope, access }); added.push(id); return null;
    }
    if (o.kind === "hcx") {
      // a pair from outside the design into the first workload domain (else the first domain), one Network Extension in an HA pair
      const doms = hcxDomains(d), wl = walk(d).find(w => w.dom.kind === "wld")?.dom.id || doms[0]?.[0] || "";
      const x       = { id: uid(d, "hx"), source: "", target: "", ne: 1, neHa: true, uplink: "mgmt" };
      const e = hcxSet(d, x, { target: o.target || wl, ...(o.source ? { source: o.source } : {}) }); if (e) return e;
      (d.hcx = d.hcx || []).push(x); added.push(x.id); return null;
    }
    if (o.kind === "federation") {
      // Auto: every management domain's NSX Manager, the Global Manager in the first instance and the standby in the second
      const mg = nsxManagers(d).filter(m => m.dom.kind === "mgmt"), insts = [...new Set(mg.map(m => m.inst.id))];
      const F              = { id: uid(d, "x"), members: [], active: "", size: "medium" };
      const e = federationSet(d, F, { members: o.members || mg.map(m => m.domId), active: o.active || insts[0] || "", ...(o.standby || insts[1] ? { standby: o.standby || insts[1] } : {}) }); if (e) return e;
      (d.federations = d.federations || []).push(F); added.push(F.id); return null;
    }
    if (o.kind === "protection") {
      const D = d.dr = drOf(d); if (D.protections.length >= 100) return "Up to 100 protections.";
      const p              = { id: uid(d, "p"), from: "", to: "", method: "vr", standby: "warm", rpo: 60, rto: 0 };
      const e = protectionSet(d, p, { ...(o.from ? { from: o.from } : {}), ...(o.to ? { to: o.to } : {}), ...(o.method ? { method: o.method } : {}), ...(o.standby ? { standby: o.standby } : {}) });
      if (e) return e;
      if (!p.from || !p.to) return "A protection needs what to protect and where to recover it.";
      D.protections.push(p); added.push(p.id); return null;
    }
    if (o.kind === "array") {
      // a copy (the same system at another site: the next site with hosts unless one is given), or a new one at the first site
      const src = o.from ? d.arrays.find(a => a.id === o.from) : undefined; if (o.from && !src) return `No storage system ${o.from}.`;
      const pr = (src ? src.protocol : o.protocol || "nfs3")                   ; if (!STORAGE_PROTOCOLS[pr]) return `Unknown storage protocol ${o.protocol}.`;
      const hs = d.sites.filter(s => !s.witness), cur = src ? arraySite(d, src) : "";
      const site = o.site || (src ? (hs[(hs.findIndex(s => s.id === cur) + 1) % hs.length]?.id || cur) : hs[0]?.id || "");
      if (!hs.some(s => s.id === site)) return `No site ${site} for storage.`;
      const id = uid(d, "a"); d.arrays.push({ ...(src ? { ...src } : { name: str(o.name, 60), protocol: pr, usableTiB: 0, reduction: 1 }), id, site }); added.push(id); return null;
    }
    const w = find(d, o.to);
    if (o.kind === "instance") { if (!w || w.inst) return `No fleet ${o.to}.`; const i = newInstance(d); w.fleet.instances.push(i); added.push(i.id); return null; }
    if (o.kind === "domain") {
      if (!w || !w.inst || w.dom) return `No instance ${o.to}.`;
      const x = newDomain(d, "wld", int(o.hosts, 1, HOSTS_MAX) || 4); w.inst.domains.push(x); added.push(x.id); return null;
    }
    if (o.kind === "cluster") {
      if (!w || !w.dom || w.cl) return `No domain ${o.to}.`;
      if (o.hostType && !d.hostTypes.some(h => h.id === o.hostType)) return `No host type ${o.hostType}.`;
      const c = newCluster(d, int(o.hosts, 1, HOSTS_MAX) || 4, o.hostType); w.dom.clusters.push(c); added.push(c.id); return null;
    }
    return "Unknown kind.";
  }
  if (o.op === "remove") {
    const hi = d.hcx ? d.hcx.findIndex(x => x.id === o.id) : -1;
    if (hi >= 0) { d.hcx .splice(hi, 1); if (!d.hcx .length) delete d.hcx; return null; }
    const xi = d.federations ? d.federations.findIndex(x => x.id === o.id) : -1;
    if (xi >= 0) { d.federations .splice(xi, 1); if (!d.federations .length) delete d.federations; return null; }
    const pi = d.dr ? d.dr.protections.findIndex(x => x.id === o.id) : -1;
    if (pi >= 0) { d.dr .protections.splice(pi, 1); return null; }
    const I = idOf(d), ri = I.roles.findIndex(x => x.id === o.id);
    if (ri >= 0) { I.roles.splice(ri, 1); d.identity = I; return null; }
    const si = d.sites.findIndex(x => x.id === o.id);
    if (si >= 0) {
      const S = d.sites[si], uses = d.fleets.some(f => f.site === o.id || f.instances.some(i => i.site === o.id || i.domains.some(m => m.site === o.id || m.clusters.some(c => c.site === o.id || c.site2 === o.id || c.witness === o.id))));
      if (uses) return `${S.name} is chosen for part of the design.`;
      if (!S.witness && hostSites(d).length === 1) return "A design needs at least one site.";
      d.sites.splice(si, 1); return null;
    }
    const ai = d.arrays.findIndex(x => x.id === o.id);
    if (ai >= 0) {
      if (walk(d).some(x => x.cl.storage === o.id || extArrays(x.cl).includes(o.id) || storageOf(d, x.cl) === o.id)) return `${arrayName(d.arrays[ai])} is used by a cluster.`;
      d.arrays.splice(ai, 1); return null;
    }
    const h = d.hostTypes.findIndex(x => x.id === o.id);
    if (h >= 0) {
      if (d.hostTypes.length === 1) return "A design needs at least one host type.";
      // clusters on the default host type count too
      if (walk(d).some(x => hostTypeOf(d, x.cl).id === o.id)) return `Host type ${d.hostTypes[h].name} is used by a cluster.`;
      d.hostTypes.splice(h, 1); if (d.defaultHost === o.id) d.defaultHost = d.hostTypes[0].id; return null;
    }
    const w = find(d, o.id); if (!w) return `Nothing with id ${o.id}.`;
    if (w.cl) { if (w.dom .clusters.length === 1) return "A domain needs at least one cluster: remove the domain instead."; w.dom .clusters.splice(w.ci , 1); return null; }
    if (w.dom) { if (w.dom.kind === "mgmt") return "The management domain is its instance's: remove the instance instead."; w.inst .domains.splice(w.di , 1); return null; }
    if (w.inst) { if (w.ii === 0) return "The first instance holds the fleet's management: remove the fleet instead."; w.fleet.instances.splice(w.ii , 1); return null; }
    if (d.fleets.length === 1) return "A design needs at least one fleet."; d.fleets.splice(w.fi, 1); return null;
  }
  // update
  const v = o.values || {}, base = d.policy ? d.policy.values : {};
  const pol = (k        ) => k in v ? (v[k] === null ? null : checkPolicy(v[k], base)) : undefined;
  if (o.id === "project") { if ("customer" in v) d.project.customer = str(v.customer); if ("notes" in v) d.project.notes = String(v.notes ?? "").slice(0, 4000); return null; }
  if (o.id === "avgVm") {
    for (const [k, lo, hi] of [["vcpu", 1, 768], ["ram", 0.5, 24576], ["stor", 0, 1e6]]         ) if (k in v) { const x = num(v[k], lo, hi); if (x === null) return `avgVm.${k}: not a number.`; d.avgVm[k] = x; }
    return null;
  }
  if (o.id === "policy") {
    // set: change single values of the global policy (it keeps its name, and the card says it's edited)
    if (v.set && typeof v.set === "object") {
      for (const [k, x] of Object.entries(v.set                           )) {
        if (!POLICY_KEYS.includes(k)) return `policy.${k}: not a policy value.`;
        if (k === "protection") { if (!["auto", "raid1", "raid5", "raid6"].includes(String(x))) return "policy.protection: auto, raid1, raid5 or raid6."; d.policy.values[k] = String(x); continue; }
        const lim = POLICY_LIMITS[k] || [0, 1e6], y = num(x, lim[0], lim[1]); if (y === null) return `policy.${k}: not a number.`; d.policy.values[k] = y;
      }
      return null;
    }
    const p = checkPolicy(v.policy ?? v, d.policy.values); if (!p) return "policy: not a policy."; d.policy = p; return null;
  }
  if (o.id === "plan") return planUpdate(d, v);
  if (o.id === "identity") return identityUpdate(d, v);
  if (o.id === "dr") { const D = d.dr = drOf(d); if ("repNet" in v) { if (v.repNet !== "own" && v.repNet !== "esx") return "Replication network: own or esx."; D.repNet = v.repNet; } return null; }
  const hx = d.hcx?.find(x => x.id === o.id);
  if (hx) return hcxSet(d, hx, v);
  const fx = d.federations?.find(x => x.id === o.id);
  if (fx) return federationSet(d, fx, v);
  const pr = d.dr?.protections.find(x => x.id === o.id);
  if (pr) return protectionSet(d, pr, v);
  const role = idOf(d).roles.find(x => x.id === o.id);
  if (role) {
    d.identity = idOf(d); const rr = d.identity.roles.find(x => x.id === o.id) ;
    if ("group" in v) rr.group = str(v.group, 120);
    if ("scope" in v) { if (!scopes(d).some(x => x[0] === v.scope)) return `No scope ${v.scope}.`; rr.scope = String(v.scope); }
    if ("access" in v) { if (!["admin", "operator", "readonly"].includes(String(v.access))) return "access: admin, operator or readonly."; rr.access = v.access           ; }
    return null;
  }
  const site = d.sites.find(x => x.id === o.id);
  if (site) {
    if ("name" in v) site.name = str(v.name, 40) || site.name;
    if ("block" in v) { const t = str(v.block, 20); if (t) { const c = parseCidr(t); if (!c) return `"${t}" isn't an address block (a.b.c.d/nn).`; if (c.hostBits) return `${t} has host bits set.`; if (c.prefix > 26) return "An address block for a site should be a /26 or larger."; } site.block = t; }
    for (const k of ["vlanStart", "vlanEnd"]         ) if (k in v) { const x = int(v[k], 1, 4094); if (x === null) return `${k}: a VLAN ID from 1 to 4094.`; site[k] = x; }
    if (site.vlanEnd < site.vlanStart) return "The VLAN range ends before it starts.";
    if ("code" in v) site.code = String(v.code ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 12);
    if ("witness" in v) site.witness = !!v.witness || undefined;
    for (const k of ["dns", "ntp"]         ) if (k in v) {
      const x = serverList(v[k], k); if (typeof x === "string") return `${site.name}: ${x}`;
      if (x.length) site[k] = x.join(", "); else delete site[k];
    }
    if ("torAsn" in v) { if (v.torAsn === "" || v.torAsn === null || v.torAsn === undefined) delete site.torAsn; else { const x = asnOk(v.torAsn); if (x === null) return "ToR ASN: an AS number from 1 to 4294967294."; site.torAsn = x; } }
    const e = siteRacks(d, site, v); if (e) return e;
    if (hostSites(d).length === 0) return "A design needs at least one site for hosts.";
    return null;
  }
  if (o.id === "network") {
    const N = d.network;
    // topology and hosts per rack are per site: here they set every site with hosts
    const pick                          = {}; for (const k of ["topology", "hostsPerRack"]) if (k in v) pick[k] = v[k];
    if (Object.keys(pick).length) for (const st of d.sites.filter(x => !x.witness)) { const e = siteRacks(d, st, pick); if (e) return e; }
    if ("edgeRacks" in v) N.edgeRacks = !!v.edgeRacks;
    return null;
  }
  if (o.id === "settings") {
    if ("defaultHost" in v) { if (!d.hostTypes.some(h => h.id === v.defaultHost)) return `No host type ${v.defaultHost}.`; d.defaultHost = String(v.defaultHost); }
    if ("mgmtRatio" in v) { const x = num(v.mgmtRatio, 1, 8); if (x !== null) d.mgmtRatio = x; }
    return null;
  }
  const ar = d.arrays.find(x => x.id === o.id);
  if (ar) {
    if ("name" in v) ar.name = str(v.name, 60);
    if ("protocol" in v) { if (!STORAGE_PROTOCOLS[v.protocol                   ]) return `Unknown storage protocol ${v.protocol}.`; ar.protocol = v.protocol                   ; }
    if ("usableTiB" in v) { const x = num(v.usableTiB, 0, 1e6); if (x !== null) ar.usableTiB = x; }
    if ("reduction" in v) { const x = num(v.reduction, 1, 10); if (x !== null) ar.reduction = x; }
    if ("site" in v) { if (!d.sites.some(s => s.id === v.site && !s.witness)) return `No site ${v.site} for storage.`; ar.site = String(v.site); }
    if ("controllers" in v) { if (!v.controllers) delete ar.controllers; else if (v.controllers !== "aa" && v.controllers !== "alua") return "Controllers: aa or alua."; else ar.controllers = v.controllers; }
    if ("ports" in v) { if (v.ports === "" || v.ports === null) delete ar.ports; else { const x = int(v.ports, 1, 32); if (x === null || Number(v.ports) < 1 || Number(v.ports) > 32) return "Data interfaces or ports: 1 to 32."; ar.ports = x; } }
    return null;
  }
  const h = d.hostTypes.find(x => x.id === o.id);
  if (h) {
    const nx                          = { ...h };
    for (const k of ["name", "vendor", "sockets", "cores", "ramGB", "ht", "nvme", "nvmeTB"]) if (k in v) nx[k] = k === "name" ? str(v.name, 60) : k === "vendor" ? v.vendor : k === "ht" ? !!v.ht : Number(v[k]);
    const fx = fixHw(nx), out            = { ...fx, id: h.id, nics: h.nics, nicGbps: h.nicGbps, ...(h.template ? { template: h.template } : {}),
      ...(h.u !== undefined ? { u: h.u } : {}), ...(h.watts !== undefined ? { watts: h.watts } : {}), ...(h.hba !== undefined ? { hba: h.hba } : {}) };
    if ("u" in v) { const x = int(v.u, 1, 8); if (x === null || Number(v.u) < 1 || Number(v.u) > 8) return "Height: 1U to 8U."; out.u = x; }
    if ("hba" in v) { if (v.hba === "" || v.hba === null) delete out.hba; else { const x = int(v.hba, 0, 8); if (x === null || Number(v.hba) < 0 || Number(v.hba) > 8) return "FC HBA ports: 0 to 8."; out.hba = x; } }
    if ("watts" in v) { if (v.watts === "" || v.watts === null || Number(v.watts) === 0) delete out.watts; else { const x = int(v.watts, 50, 5000); if (x === null || Number(v.watts) < 50 || Number(v.watts) > 5000) return "Power: 50 to 5,000 W, or empty."; out.watts = x; } }
    if ("nics" in v || "nicGbps" in v) {
      const n = Number(v.nics ?? h.nics), g = Number(v.nicGbps ?? h.nicGbps);
      if (!ETHERNET.some(([a, b]) => a === n && b === g)) return `${n} × ${g} GbE isn't one of the Ethernet choices.`;
      out.nics = n; out.nicGbps = g;
    }
    Object.assign(h, out); return null;
  }
  const w = find(d, o.id); if (!w) return `Nothing with id ${o.id}.`;
  if (w.cl) {
    if ("hosts" in v) { const x = int(v.hosts, 1, HOSTS_MAX); if (x === null) return "hosts: not a number."; w.cl.hosts = x; }
    if ("hostType" in v) { if (v.hostType && !d.hostTypes.some(x => x.id === v.hostType)) return `No host type ${v.hostType}.`; if (v.hostType) w.cl.hostType = String(v.hostType); else delete w.cl.hostType; }
    // NVMe memory tiering: on (two mirrored drives unless one is chosen), off; drives 1 or 2; the tier's size as a % of DRAM
    if ("tier" in v) { if (v.tier) { w.cl.tier = true; if (!w.cl.tierDrives) w.cl.tierDrives = 2; } else { delete w.cl.tier; delete w.cl.tierDrives; delete w.cl.tierPct; } }
    // the Fleet design card's one choice: off, two mirrored drives, or one drive
    if ("tierMode" in v) { const m = String(v.tierMode ?? ""); if (!m || m === "off") { delete w.cl.tier; delete w.cl.tierDrives; delete w.cl.tierPct; } else if (m === "1" || m === "2") { w.cl.tier = true; w.cl.tierDrives = Number(m)         ; } else return "Memory tiering: off, 1 or 2 drives."; }
    if ("tierDrives" in v) { const x = Number(v.tierDrives); if (x !== 1 && x !== 2) return "Memory-tier drives: 1, or 2 (mirrored)."; w.cl.tierDrives = x; }
    if ("tierPct" in v) { if (v.tierPct === "" || v.tierPct === null || v.tierPct === undefined || Number(v.tierPct) === MEMTIER.pctDefault) delete w.cl.tierPct;
      else { const x = int(v.tierPct, MEMTIER.pctMin, MEMTIER.pctMax); if (x === null || Number(v.tierPct) < MEMTIER.pctMin || Number(v.tierPct) > MEMTIER.pctMax) return `Memory tier size: ${MEMTIER.pctMin} to ${MEMTIER.pctMax}% of memory.`; w.cl.tierPct = x; } }
    if ("edge" in v) { if (v.edge) w.cl.edge = true; else delete w.cl.edge; }
    // FC switches in the racks of a cluster on Fibre Channel storage: yes (the default, unset) or no (declined; the checks flag it)
    if ("fcSw" in v) { if (v.fcSw === false) w.cl.fcSw = false; else delete w.cl.fcSw; }
    if ("netShare" in v) { if (v.netShare) w.cl.netShare = true; else delete w.cl.netShare; }
    if ("vds" in v) { if (v.vds === "shared") w.cl.vds = "shared"; else if (!v.vds || v.vds === "own") delete w.cl.vds; else return "Distributed switch: own or shared."; }
    if ("lag" in v) { if (v.lag === true || v.lag === "lag") w.cl.lag = true; else delete w.cl.lag; }
    for (const k of ["rack", "rack2"]         ) if (k in v) {
      const x = v[k];
      if (x === "" || x === null || x === undefined || x === "auto") delete w.cl[k];
      else if (x === "own") w.cl[k] = "own";
      else { const n = Number(x); if (!Number.isInteger(n) || n < 1 || n > 64) return "Rack: Auto, a rack of its own, or a rack number from 1 to 64."; w.cl[k] = n; }
    }
    if (v.edgeCfg && typeof v.edgeCfg === "object") {
      const x = v.edgeCfg                           , c = { ...(w.cl.edgeCfg || {}) };
      if ("nodes" in x) { if (x.nodes === "" || x.nodes === null) delete c.nodes; else { const n = int(x.nodes, 2, 8); if (n === null || Number(x.nodes) < 2 || Number(x.nodes) > 8) return "Edge nodes: 2 to 8 (an active/active Tier-0 scales to 8)."; c.nodes = n; } }
      if ("size" in x) { if (!x.size || x.size === "auto") delete c.size; else if (!["medium", "large", "xlarge"].includes(String(x.size))) return "Edge size: medium, large or xlarge."; else c.size = x.size           ; }
      if ("t0" in x) { if (x.t0 !== "aa" && x.t0 !== "as") return "Tier-0: aa or as."; if (x.t0 === "aa") delete c.t0; else c.t0 = "as"; }
      if (Object.keys(c).length) w.cl.edgeCfg = c; else delete w.cl.edgeCfg;
    }
    if ("site2" in v) { const e = place(d, w.cl, "site2", v.site2); if (e) return e; }
    if ("site" in v) { const e = place(d, w.cl, "site", v.site); if (e) return e; }
    if ("storage" in v) {
      const s = String(v.storage ?? "");
      if (s && s !== "esa" && s !== "osa" && !d.arrays.some(a => a.id === s)) return `No storage ${s}.`;
      if ((s === "esa" || s === "osa") && diskless(hostTypeOf(d, w.cl))) return `${hostTypeOf(d, w.cl).name} has no local drives, so this cluster can't use vSAN. Pick an external storage system.`;
      if (s) w.cl.storage = s; else delete w.cl.storage;
      if (s && s !== "esa" && s !== "osa") { delete w.cl.stretched; delete w.cl.local; delete w.cl.fd; delete w.cl.witness; }
    }
    if ("stretched" in v) { if (v.stretched) { w.cl.stretched = true; delete w.cl.fd; } else { delete w.cl.stretched; delete w.cl.local; delete w.cl.witness; } }
    // a stretched cluster's witness site: any site ("" for Auto); the checks flag one at either of the cluster's own sites
    if ("witness" in v) { const id = String(v.witness ?? ""); if (!id || id === "auto") delete w.cl.witness; else if (!d.sites.some(s => s.id === id)) return `No site ${id} for the witness.`; else w.cl.witness = id; }
    if ("local" in v) { if (!["auto", "none", "r1", "r5", "r6"].includes(String(v.local))) return "local: auto, none, r1, r5 or r6."; if (v.local === "auto") delete w.cl.local; else w.cl.local = v.local        ; }
    if ("fd" in v) { const x = int(v.fd, 0, 64); if (x === null) return "fd: not a number."; if (x === 1 || x === 2) return "Fault domains: at least 3 (vSAN needs 3 for FTT=1), or 0 for none."; if (x) { w.cl.fd = x; delete w.cl.stretched; delete w.cl.witness; } else delete w.cl.fd; }
    // the older percentage form: a whole new one becomes an external datastore of 10 TiB (the engine converts saved ones)
    if ("supp" in v) { const sp = v.supp                             ; if (!sp) { delete w.cl.supp; delete w.cl.ext; } else { const e = extOp(d, w.cl, siteAt(d, w.fleet, w.inst , w.dom , w.cl), { add: sp.array || true }); if (e) return e; } }
    if ("ext" in v) { const e = extOp(d, w.cl, siteAt(d, w.fleet, w.inst , w.dom , w.cl), v.ext); if (e) return e; }
    const p = pol("policy"); if (p !== undefined) { if (p) w.cl.policy = p; else delete w.cl.policy; }
    return null;
  }
  const sv = "site" in v ? place(d, (w.cl || w.dom || w.inst || w.fleet)                     , "site", v.site) : null; if (sv) return sv;
  if (w.cl) return null;
  if (w.dom) {
    if ("env" in v) { const e = String(v.env ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 12); if (e) w.dom.env = e; else delete w.dom.env; }
    if ("name" in v) { const s = str(v.name, 40); if (s) w.dom.name = s; else delete w.dom.name; }
    if (v.nsxCfg && typeof v.nsxCfg === "object") {
      const x = v.nsxCfg                           , c = { ...(w.dom.nsxCfg || {}) };
      const doms = () => d.fleets.flatMap(f => f.instances.flatMap(i => i.domains.includes(w.dom ) ? i.domains : []));
      if ("conn" in x) { const s = String(x.conn ?? "");
        if (!s || s === "auto") delete c.conn;
        else if (s.startsWith("via:")) { if (!doms().some(o => o.id === s.slice(4) && o !== w.dom)) return "Edges: a domain in the same instance."; c.conn = s                   ; }
        else if (s !== "centralized" && s !== "distributed") return "conn: centralized, distributed or via:<domain>."; else c.conn = s; }
      if ("mgr" in x) { const s = String(x.mgr ?? "");
        if (w.dom.kind !== "wld") return "The management domain has its own NSX Manager.";
        if (!s || s === "auto") delete c.mgr;
        else if (s === "own" || s === "mgmt") c.mgr = s;
        else if (!doms().some(o => o.id === s && o.kind === "wld" && o !== w.dom)) return "NSX Manager: Auto, own, mgmt or a workload domain in the same instance.";
        else c.mgr = s; }
      if ("tgwHa" in x) { if (!x.tgwHa || x.tgwHa === "auto") delete c.tgwHa; else if (x.tgwHa !== "aa" && x.tgwHa !== "as") return "tgwHa: aa or as."; else c.tgwHa = x.tgwHa; }
      for (const k of ["ext", "priv"]         ) if (k in x) {
        const t = str(x[k], 20); if (!t) { delete c[k]; continue; }
        const p = parseCidr(t); if (!p) return `"${t}" isn't an address block (a.b.c.d/nn).`; if (p.hostBits) return `${t} has host bits set.`; c[k] = t;
      }
      if (Object.keys(c).length) w.dom.nsxCfg = c; else delete w.dom.nsxCfg;
    }
    const p = pol("policy"); if (p !== undefined) { if (p) w.dom.policy = p; else delete w.dom.policy; }
    return null;
  }
  if (w.inst) {
    if ("name" in v) { const s = str(v.name, 40); if (s) w.inst.name = s; else delete w.inst.name; }
    if ("profile" in v) { if (v.profile && !PROFILES_OK.includes(String(v.profile))) return `Unknown profile ${v.profile}.`; if (v.profile && v.profile !== "Auto") w.inst.profile = String(v.profile); else delete w.inst.profile; }
    if ("ownRacks" in v) { if (v.ownRacks === true || v.ownRacks === "own") w.inst.ownRacks = true; else delete w.inst.ownRacks; }
    return null;
  }
  if ("name" in v) { const s = str(v.name, 40); if (s) w.fleet.name = s; else delete w.fleet.name; }
  if ("profile" in v) { if (!PROFILES_OK.includes(String(v.profile))) return `Unknown profile ${v.profile}.`; w.fleet.profile = String(v.profile); }
  if ("logs" in v) w.fleet.logs = !!v.logs;
  if ("automation" in v) w.fleet.automation = !!v.automation;
  if ("ownRacks" in v) { if (v.ownRacks === true || v.ownRacks === "own") w.fleet.ownRacks = true; else delete w.fleet.ownRacks; }
  const p = pol("policy"); if (p !== undefined) { if (p) w.fleet.policy = p; else delete w.fleet.policy; }
  return null;
}

/** A saved design or file: checked and brought to this version. Unknown or broken input gives a new design and says why. */
/** note: why the file can't be opened (a fresh design comes back); info: what loading changed, for the status line */
export function load(raw         , fresh              )                                                  {
  const x = raw                          ;
  if (!x || typeof x !== "object" || x.format !== "vcf9-design-studio") return { design: fresh(), note: "Not a VCF Design Studio design file." };
  if (!(Number(x.formatVersion) >= 1)) return { design: fresh(), note: "This design file has no version." };
  if (Number(x.formatVersion) > 1) return { design: fresh(), note: "This design file is from a newer version of VCF Design Studio." };
  const d = fresh(), n = JSON.parse(JSON.stringify(x))          ;
  // shape checks: anything missing comes from a new design
  const out         = { ...d, ...n, project: { ...d.project, ...(n.project || {}) }, avgVm: { ...d.avgVm, ...(n.avgVm || {}) },
    policy: checkPolicy(n.policy, d.policy.values) || d.policy };
  if (!Array.isArray(out.hostTypes) || !out.hostTypes.length) out.hostTypes = d.hostTypes;
  if (!Array.isArray(out.fleets) || !out.fleets.length) out.fleets = d.fleets;
  if (!Array.isArray(out.arrays)) out.arrays = [];
  out.network = { ...newNetwork(), ...(n.network && typeof n.network === "object" ? n.network : {}) };
  delete (out.network                                      ).twoSites;
  if (!Array.isArray(out.sites) || !out.sites.some(x => !x.witness)) out.sites = d.sites;
  rackPerSite(out, n);
  arraysAtSites(out);
  kitFromUnits(out);
  out.plan = { ...newPlan(), ...(n.plan && typeof n.plan === "object" ? n.plan : {}) };
  out.plan.sizes = { ...newPlan().sizes, ...(out.plan.sizes || {}) };
  hostNetsByDomain(out);
  out.identity = idOf(out);
  // memory tiering saved before its drives could be chosen used one drive: keep it so the numbers don't move
  for (const f of out.fleets) for (const i of f.instances) for (const dm of i.domains) for (const c of dm.clusters) if (c.tier && !c.tierDrives) c.tierDrives = 1;
  // WAN Optimization left HCX in 4.11.3 and VCF 9.0 (KB 407101): a pair that had it loads without it, and the status line says so
  let info = "";
  if (Array.isArray(n.hcx)) { if (n.hcx.some(x => x && (x                                      ).wanOpt)) info = "WAN Optimization was taken off the HCX site pairs: it is no longer part of HCX (removed in HCX 4.11.3 and VCF 9.0).";
    out.hcx = n.hcx.filter(x => x && typeof x === "object" && x.id && x.target).map(x => { const { wanOpt: _w, ...y } = x                               ; return { ...y, ne: Number(y.ne) || 0, neHa: !!y.neHa, uplink: y.uplink === "own" ? "own" : "mgmt", source: y.source || "" }; }); }
  if (Array.isArray(n.federations)) out.federations = n.federations.filter(F => F && typeof F === "object" && F.id && Array.isArray(F.members)).map(F => ({ ...F, size: GM_SIZES.some(x => x[0] === F.size) ? F.size : "medium" }));
  if (n.dr) { const D = drOf(out); out.dr = { repNet: D.repNet === "esx" ? "esx" : "own", protections: Array.isArray(D.protections) ? D.protections.filter(p => p && typeof p === "object" && p.id && p.from && p.to) : [] }; }
  out.nextId = Math.max(Number(n.nextId) || 1, d.nextId);
  return { design: out, note: "", ...(info ? { info } : {}) };
}

/** A site's fabric and racks: topology (auto clears it), hosts per rack ("" or auto: Auto), rack size, units kept, power per rack. */
function siteRacks(d        , site       , v                         )                {
  const clear = (x         ) => x === "" || x === null || x === undefined || x === "auto";
  if ("topology" in v) { if (clear(v.topology)) delete site.topology; else if (!["single", "l3", "l2", "threetier"].includes(String(v.topology))) return "topology: auto, single, l3, l2 or threetier."; else site.topology = v.topology        ; }
  // host networks: one set per rack (Layer 3 at the leaf) or the same VLANs and subnets in every rack (VLANs across racks)
  if ("hostNets" in v) { if (v.hostNets === "rack") site.topology = "l3"; else if (v.hostNets === "site") site.topology = "l2"; else return "hostNets: rack or site."; }
  if ("hostsPerRack" in v) { if (clear(v.hostsPerRack)) delete site.hostsPerRack; else { const x = int(v.hostsPerRack, 1, 64); if (x === null || Number(v.hostsPerRack) < 1 || Number(v.hostsPerRack) > 64) return "Hosts per rack: Auto, or 1 to 64."; site.hostsPerRack = x; } }
  if ("rackU" in v) { if (clear(v.rackU)) delete site.rackU; else { const x = int(v.rackU, 4, 60); if (x === null || Number(v.rackU) < 4 || Number(v.rackU) > 60) return "Rack size: 4U to 60U."; site.rackU = x; } }
  // units kept, as older designs and copied settings say it: the default kit's components that fit, then spare units
  if ("reservedU" in v) { if (clear(v.reservedU)) delete site.kit; else { const x = int(v.reservedU, 0, 20); if (x === null || Number(v.reservedU) < 0 || Number(v.reservedU) > 20) return "Units for switches and cabling: 0U to 20U."; site.kit = kitForUnits(x); } delete site.reservedU; }
  if ("kit" in v) { const e = kitOp(site, v.kit); if (e) return e; }
  if (kitTotals(kitAt(d, site)).u >= rackOf(site).u) return "The rack has no room left for servers: take components out of the rack kit, or use a bigger rack.";
  if ("fdRacks" in v) { const x = v.fdRacks; if (x === "" || x === null || x === undefined || x === "auto") site.fdRacks = "auto"; else if (x === "off" || Number(x) === 0) site.fdRacks = 0;
    else { const k = int(x, 2, 16); if (k === null || Number(x) < 2 || Number(x) > 16) return "Fault-domain racks: Auto, off, or 2 to 16 racks."; site.fdRacks = k; } }
  if ("powerKw" in v) { if (clear(v.powerKw) || Number(v.powerKw) === 0) delete site.powerKw; else { const x = num(v.powerKw, 1, 100); if (x === null || Number(v.powerKw) < 1 || Number(v.powerKw) > 100) return "Power per rack: 1 to 100 kW, or empty for no limit."; site.powerKw = x; } }
  return null;
}

/** A change to a cluster's external datastores: { add: true | array id } (on a storage system at the cluster's site), { remove: index },
 *  or changes to lines by index ({ 0: { array, tib } }); null removes them all. */
function extOp(d        , cl          , here        , x         )                {
  const w = { cl };
  if (x === null) { delete w.cl.ext; delete w.cl.supp; return null; }
  if (typeof x !== "object") return "ext: a change to the external datastores.";
  const atSite = d.arrays.filter(a => arraySite(d, a) === here);
  const list          = (w.cl.ext || []).map(e => ({ ...e })), o = x                           ;
  if ("add" in o) {
    const id = typeof o.add === "string" ? o.add : (atSite[0] || d.arrays[0])?.id;
    if (!id || !d.arrays.some(a => a.id === id)) return "Add an external storage system first (Storage).";
    list.push({ array: id, tib: 10 });
  } else if ("remove" in o) { const i = Number(o.remove); if (!(i >= 0 && i < list.length)) return "No such external datastore."; list.splice(i, 1); }
  else for (const [i, ch] of Object.entries(o)) {
    const e = list[Number(i)]; if (!e || typeof ch !== "object" || !ch) return "No such external datastore.";
    const c = ch                           ;
    if ("array" in c) { if (!d.arrays.some(a => a.id === c.array)) return "That storage system isn't in the design."; e.array = String(c.array); }
    if ("tib" in c) { const t = num(c.tib, 0, 100000); if (t === null || Number(c.tib) < 0 || Number(c.tib) > 100000) return "An external datastore's size: 0 to 100,000 TiB."; e.tib = t; }
  }
  delete w.cl.supp; if (list.length) w.cl.ext = list; else delete w.cl.ext; return null;
}

/** A change to a site's rack kit: a whole list, { add: kind }, { remove: index }, { reset: true } (back to the default), or changes to
 *  lines by index ({ 0: { count: 3 } }; an empty u, watts or name goes back to the catalogue's). */
function kitOp(site       , x         )                {
  if (x === null || x === "" || (typeof x === "object" && (x                       ).reset)) { delete site.kit; return null; }
  const kit            = (site.kit || DEFAULT_KIT).map(k => ({ ...k }));
  const line = (o                         , k         )                => {
    if ("kind" in o) { if (!COMPONENTS[String(o.kind)]) return `No rack component "${String(o.kind)}".`; k.kind = String(o.kind); delete k.u; delete k.watts; delete k.name; }
    if ("count" in o) { const n = int(o.count, 0, 20); if (n === null || Number(o.count) < 0 || Number(o.count) > 20) return "Each rack holds 0 to 20 of a component."; k.count = n; }
    if ("u" in o) { if (o.u === "" || o.u === null) delete k.u; else { const n = int(o.u, 0, 10); if (n === null || Number(o.u) > 10) return "A component's height: 0U to 10U."; k.u = n; } }
    if ("watts" in o) { if (o.watts === "" || o.watts === null) delete k.watts; else { const n = num(o.watts, 0, 20000); if (n === null || Number(o.watts) > 20000) return "A component's power: 0 to 20,000 W."; k.watts = n; } }
    if ("name" in o) { const t = String(o.name ?? "").trim().slice(0, 40); if (t) k.name = t; else delete k.name; }
    return null;
  };
  if (Array.isArray(x)) { const out            = []; for (const o of x) { const k          = { kind: "other", count: 1 }; const e = line(o                           , k); if (e) return e; out.push(k); } site.kit = out; return null; }
  if (typeof x !== "object") return "kit: a list of components, or a change to it.";
  const o = x                           ;
  if ("add" in o && !o.add) return null;   // the "+ Add a component" line itself
  if ("add" in o) { if (!COMPONENTS[String(o.add)]) return `No rack component "${String(o.add)}".`; kit.push({ kind: String(o.add), count: 1 }); }
  else if ("remove" in o) { const i = Number(o.remove); if (!(i >= 0 && i < kit.length)) return "No such line in the rack kit."; kit.splice(i, 1); }
  else for (const [i, ch] of Object.entries(o)) { const k = kit[Number(i)]; if (!k || typeof ch !== "object" || !ch) return "No such line in the rack kit."; const e = line(ch                           , k); if (e) return e; }
  site.kit = kit; return null;
}

/** Sites saved before rack kits said only how many units each rack kept: that becomes the kit (the default kit when it was 4U). */
function kitFromUnits(d        ) {
  for (const s of d.sites) { if (s.reservedU === undefined) continue; if (!s.kit && s.reservedU !== kitTotals(DEFAULT_KIT).u) s.kit = kitForUnits(s.reservedU); delete s.reservedU; }
}

/** A storage system saved before systems had a site takes the site of the first cluster that uses it (else the first site). */
function arraysAtSites(d        ) {
  for (const a of d.arrays) {
    if (a.site && d.sites.some(s => s.id === a.site && !s.witness)) continue;
    const w = walk(d).find(x => x.cl.storage === a.id || extArrays(x.cl).includes(a.id));
    a.site = w ? siteAt(d, w.fleet, w.inst, w.dom, w.cl) : arraySite(d, a);
  }
}

/** Topology and hosts per rack used to be design-wide (network.topology, network.hostsPerRack, 16 by default); each site with hosts
 *  takes them over, so a saved design's racks don't move. */
function rackPerSite(d        , n                 ) {
  const N = (n.network || {})                           ;
  for (const st of d.sites.filter(x => !x.witness)) {
    // racks as fault domains came later: a site saved before it keeps its racks (off)
    if (!(n.sites || []).some(x => x.id === st.id && "fdRacks" in x) && n.sites) st.fdRacks = 0;
    if (typeof N.topology === "string" && N.topology !== "auto" && st.topology === undefined) st.topology = N.topology        ;
    if (typeof N.hostsPerRack === "number" && st.hostsPerRack === undefined) st.hostsPerRack = N.hostsPerRack;
  }
  delete d.network.topology; delete d.network.hostsPerRack;
}

/** Host networks used to be one per cluster (keys "<cluster id>:esx:<site>[:rack]"); they're one per domain now. A value typed or
 *  kept for a cluster's network moves to its domain's, the first cluster's winning; the others stay under their old key, and the plan
 *  reports them as values that no longer match a network. */
function hostNetsByDomain(d        ) {
  const domOf = new Map                (); for (const f of d.fleets) for (const i of f.instances) for (const dm of i.domains) for (const c of dm.clusters) domOf.set(c.id, dm.id);
  for (const k of ["nets", "kept"]         ) {
    const src = d.plan[k]; if (!src || typeof src !== "object") continue;
    const outN             = {};
    for (const [key, val] of Object.entries(src)) {
      const p = key.split(":"), dm = domOf.get(p[0]);
      if (dm && ["esx", "vmotion", "vsan", "tep", "ipstor"].includes(p[1])) { const nk = [dm, ...p.slice(1)].join(":"); if (!(nk in outN) && !(nk in src)) { outN[nk] = val; continue; } }
      outN[key] = val;
    }
    d.plan[k] = outN;
  }
}

/** a site choice: a host site's id, or "" to inherit */
function place(d        , x                                   , k                  , v         )                {
  const id = String(v ?? "");
  if (!id) { delete x[k]; return null; }
  if (!d.sites.some(s => s.id === id && !s.witness)) return `No site ${id} for hosts.`;
  x[k] = id; return null;
}

/** DNS or NTP servers as typed: separated by commas, spaces, semicolons or "and". DNS servers are IP addresses, at most two (VCF's
 *  limit); NTP servers are IP addresses or host names. A list, or what's wrong. */
export function serverList(raw         , k               )                    {
  const list = String(raw ?? "").replace(/\s+(and|&)\s+/gi, ",").split(/[\s,;]+/).filter(Boolean);
  const bad = list.filter(x => ipNum(x) === null && (k === "dns" || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(x)));
  if (bad.length) return k === "dns" ? `DNS servers: ${bad.join(", ")} is not an IP address (DNS servers are IP addresses).` : `NTP servers: ${bad.join(", ")} is not an IP address or host name.`;
  if (k === "dns" && list.length > IPPLAN.servers.dnsMax) return `DNS servers: VCF takes at most ${IPPLAN.servers.dnsMax} (the first is the primary).`;
  return [...new Set(list)];
}

/** Identity and access fields: mode, idp, provisioning, url, dir.{...}, breakGlass.{...}. Passwords are never taken. */
function identityUpdate(d        , v                         )                {
  const I = d.identity = idOf(d);
  if ("mode" in v) { if (v.mode !== "instance" && v.mode !== "embedded") return "mode: instance or embedded."; I.mode = v.mode; }
  if ("idp" in v) {
    const k = String(v.idp ?? ""); if (k && !IDENTITY.providers[k]) return `Unknown identity provider ${k}.`;
    const was = I.idp ? IDENTITY.providers[I.idp].kind : ""; I.idp = k;
    if (!k || IDENTITY.providers[k].kind !== was) I.provisioning = k && IDENTITY.providers[k].kind === "directory" ? "directory" : "";
  }
  if ("provisioning" in v) {
    const k = String(v.provisioning ?? ""), kind = I.idp ? IDENTITY.providers[I.idp].kind : "";
    if (k && (!IDENTITY.provisioning[k] || IDENTITY.provisioning[k].for !== kind)) return `${k} isn't a provisioning method for this identity provider.`;
    I.provisioning = k;
  }
  if ("url" in v) { const t = str(v.url, 300); if (t && !/^https:\/\/[^\s]+$/i.test(t)) return "The identity provider address starts with https://."; I.url = t; }
  if (v.dir && typeof v.dir === "object") {
    const x = v.dir                           , D = I.dir = { ...I.dir };
    for (const k of ["name", "baseDn", "bindUser", "groupDn", "userDn"]         ) if (k in x) D[k] = str(x[k], 300);
    for (const k of ["dc1", "dc2"]         ) if (k in x) { const t = str(x[k], 255).toLowerCase(); if (t && ipNum(t) === null && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(t)) return `${t}: not a host name or IP address.`; D[k] = t; }
    if ("port" in x) { const n = int(x.port, 1, 65535); if (n === null) return "Port: 1 to 65535."; D.port = n; }
    if ("ldaps" in x) { D.ldaps = !!x.ldaps; if ("port" in x === false) D.port = D.ldaps ? (D.port === 389 ? 636 : D.port) : (D.port === 636 ? 389 : D.port); }
    if ("attr" in x) { if (x.attr !== "sAMAccountName" && x.attr !== "userPrincipalName") return "Search attribute: sAMAccountName or userPrincipalName."; D.attr = x.attr; }
  }
  if (v.breakGlass && typeof v.breakGlass === "object") {
    const x = v.breakGlass                           , B = I.breakGlass = { ...I.breakGlass };
    for (const k of ["holder", "vault"]         ) if (k in x) B[k] = str(x[k], 120);
    if ("notes" in x) B.notes = str(x.notes, 1000);
    if ("rotationDays" in x) { const n = int(x.rotationDays, 0, 3650); if (n === null) return "Rotation: 0 to 3650 days."; B.rotationDays = n; }
  }
  return null;
}

const asnOk = (n         ) => { const x = Math.round(Number(n)); return Number.isFinite(x) && x >= 1 && x <= 4294967294 ? x : null; };
const NAME_KEYS = ["vcenter", "nsxNode", "nsxVip", "sddc", "cloudProxy", "ops", "license", "fleetSvc", "instSvc", "runtime", "idb", "auto", "autoRuntime", "edge", "esx", "witness"];
/** The IP and DNS plan's fields. net: { key, cidr, vlan, gw } (empty removes); kept: every planned value, or null to release them. */
function planUpdate(d        , v                         )                {
  const P = d.plan = { ...newPlan(), ...d.plan };
  if ("skip" in v) P.skip = !!v.skip;
  if ("mode" in v) { if (v.mode !== "auto" && v.mode !== "manual") return "mode: auto or manual."; P.mode = v.mode; }
  for (const k of ["dns", "ntp"]         ) if (k in v) { const x = serverList(v[k], k); if (typeof x === "string") return x; P[k] = x.join(", "); }
  if ("domain" in v) { const t = String(v.domain ?? "").trim().toLowerCase().replace(/\.$/, ""); if (t && !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(t)) return `"${t}" isn't a DNS domain.`; P.domain = t; }
  if ("pattern" in v) { const t = String(v.pattern ?? "").trim().slice(0, 120); if (!t.includes("{component}")) return "The naming pattern needs {component}."; if (!t.includes("{n}")) return "The naming pattern needs {n}, so names stay unique."; P.pattern = t; }
  if ("sep" in v) { if (!["", "-"].includes(String(v.sep))) return "Separator: none or a hyphen."; P.sep = String(v.sep); }
  if ("digits" in v) { const x = int(v.digits, 1, 3); if (x !== null) P.digits = x; }
  if ("vcfNet" in v) { if (v.vcfNet !== "separate" && v.vcfNet !== "vm") return "vcfNet: separate or vm."; P.vcfNet = v.vcfNet; }
  if ("fleetCode" in v) P.fleetCode = String(v.fleetCode ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 12);
  if ("ppwWld" in v) { const id = String(v.ppwWld ?? ""); if (id && !walk(d).some(x => x.dom.id === id && x.dom.kind === "wld")) return `No workload domain ${id}.`; if (id) P.ppwWld = id; else delete P.ppwWld; }
  if ("objPattern" in v) { const t = String(v.objPattern ?? "").trim().slice(0, 80), bad = [...t.matchAll(/\{([a-z]+)\}/g)].map(m => m[1]).filter(k => !["customer", "env", "location", "domain"].includes(k));
    if (bad.length) return `Object name prefix: {${bad[0]}} isn't one of {customer} {env} {location} {domain}.`; P.objPattern = t; }
  if ("customer" in v) P.customer = String(v.customer ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 20);
  // names: a whole set replaces them (a preset); a partial set changes those
  if (v.names && typeof v.names === "object" && (v                              ).namesReplace) P.names = {};
  if (v.names && typeof v.names === "object") for (const [k, x] of Object.entries(v.names                           )) {
    if (!NAME_KEYS.includes(k)) return `names.${k}: not a component.`;
    const t = String(x ?? "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 20); P.names = { ...P.names }; if (t) P.names[k] = t; else delete P.names[k];
  }
  if ("vlanPerRack" in v) { if (v.vlanPerRack !== "same" && v.vlanPerRack !== "unique") return "vlanPerRack: same or unique."; P.vlanPerRack = v.vlanPerRack; }
  if (v.asn && typeof v.asn === "object") { const a = v.asn                           ; P.asn = { ...P.asn };
    for (const k of ["nsx", "tor"]         ) if (k in a) { const x = asnOk(a[k]); if (x === null) return `asn.${k}: an AS number from 1 to 4294967294.`; P.asn[k] = x; }
    if ("perRack" in a) P.asn.perRack = !!a.perRack; }
  if (v.sizes && typeof v.sizes === "object") { const a = v.sizes                           , z = { ...P.sizes };
    for (const k of ["smallest", "largest"]         ) if (k in a) { const x = int(a[k], 16, 29); if (x === null || Number(a[k]) < 16 || Number(a[k]) > 29) return "Subnet sizes: a prefix length from /16 to /29."; z[k] = x; }
    if (z.largest > z.smallest) return "The largest subnet can't be smaller than the smallest."; P.sizes = z; }
  if (v.bgp && typeof v.bgp === "object") {
    const b = v.bgp                                                          , c = String(b.cluster || ""); if (!c) return "bgp: which Edge cluster?";
    const cur = { ...(P.bgp[c] || {}) };
    for (const k of ["asn", "peerAsn"]         ) if (k in b) { if (b[k] === "" || b[k] === null) delete cur[k]; else { const x = asnOk(b[k]); if (x === null) return `bgp.${k}: an AS number from 1 to 4294967294.`; cur[k] = x; } }
    P.bgp = { ...P.bgp }; if (Object.keys(cur).length) P.bgp[c] = cur; else delete P.bgp[c];
  }
  if (v.net && typeof v.net === "object") {
    const n = v.net                                                                  , key = String(n.key || ""); if (!key) return "net: which network?";
    const cur = { ...(P.nets[key] || {}) };
    if ("cidr" in n) { const t = String(n.cidr ?? "").trim(); if (!t) delete cur.cidr; else { const c = parseCidr(t); if (!c) return `"${t}" isn't a subnet: four numbers from 0 to 255 and a prefix from /0 to /32 (a.b.c.d/nn).`; if (c.hostBits) return `${t} isn't a network address: did you mean ${cidrText(c)}?`; cur.cidr = cidrText(c); } }
    if ("vlan" in n) { const t = String(n.vlan ?? "").trim(); if (!t) delete cur.vlan; else { const x = Number(t); if (!Number.isInteger(x) || x < 1 || x > 4094) return "A VLAN ID is a whole number from 1 to 4094."; cur.vlan = x; } }
    if ("gw" in n) { const t = String(n.gw ?? "").trim(); if (!t) delete cur.gw; else { if (ipNum(t) === null) return `"${t}" isn't an IPv4 address (four numbers from 0 to 255).`; cur.gw = ipText(ipNum(t) ); } }
    if ("mtu" in n) { const t = String(n.mtu ?? "").trim(); if (!t) delete cur.mtu; else { const x = Number(t); if (!Number.isInteger(x) || x < 1280 || x > 9216) return "MTU: a whole number from 1280 to 9216."; cur.mtu = x; } }
    P.nets = { ...P.nets }; if (Object.keys(cur).length) P.nets[key] = cur; else delete P.nets[key];
  }
  // a component's own address: { key, ip } ("" goes back to the planned one)
  if (v.ip && typeof v.ip === "object") {
    const o = v.ip                                  , key = String(o.key || ""); if (!key) return "ip: which address?";
    const t = String(o.ip ?? "").trim(); P.ips = { ...(P.ips || {}) };
    if (!t) delete P.ips[key]; else { const x = ipNum(t); if (x === null) return `"${t}" isn't an IPv4 address (four numbers from 0 to 255).`; P.ips[key] = ipText(x); }
    if (!Object.keys(P.ips).length) delete P.ips;
  }
  // a component's own DNS name: { key, name } ("" goes back to the naming pattern); a host name, or a full name with its own domain
  if (v.host && typeof v.host === "object") {
    const o = v.host                                    , key = String(o.key || ""); if (!key) return "host: which component?";
    const t = String(o.name ?? "").trim().toLowerCase().replace(/\.$/, ""); P.hosts = { ...(P.hosts || {}) };
    if (!t) delete P.hosts[key];
    else {
      const labels = t.split("."), bad = labels.find(l => !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(l));
      if (bad !== undefined) return `"${t}" isn't a DNS name: letters, digits and hyphens, up to 63 characters between dots, not starting or ending with a hyphen.`;
      if (t.length > 253) return "A DNS name is at most 253 characters.";
      P.hosts[key] = t;
    }
    if (!Object.keys(P.hosts).length) delete P.hosts;
  }
  if ("kept" in v) {
    if (v.kept === null) P.kept = {};
    else if (typeof v.kept === "object") { const k                                                                = {};
      for (const [key, x] of Object.entries(v.kept                                                                               )) { if (x.cidr && !parseCidr(x.cidr)) return `kept: ${x.cidr} isn't a subnet.`; k[key] = { ...(x.cidr ? { cidr: x.cidr } : {}), ...(x.vlan ? { vlan: x.vlan } : {}), ...(x.gw ? { gw: x.gw } : {}), ...(x.mtu ? { mtu: x.mtu } : {}) }; }
      P.kept = k; }
  }
  return null;
}
