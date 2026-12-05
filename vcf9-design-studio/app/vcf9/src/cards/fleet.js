// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Fleet design: fleets, VCF instances, domains and clusters, each cluster a host count on one host type. Names follow the level
// (Fleet 1, Management, WLD-01, fl1-i1-wld01-cl01); fleets, instances and domains can be renamed. Each fleet's hosts are the headline: they
// decide how the fleet is deployed. Sizing policies can be set per fleet, domain and cluster (the lowest level wins).
                                           
import { frame, textIn, numIn, selectIn, checkIn, button, esc, nf, policySelect, tip, fold } from "../ui.js";
import { MEMTIER, fleetName, instName, domName, domDefault, clName, hostTypeOf, storageOf, diskless, arrayName, hostSites, siteAt, site2At, siteName, fleetColor, arraySite, usesFc } from "../design.js";
import { layout } from "../network.js";
                                               
import { STORAGE_PROTOCOLS } from "../../../engine/src/knowledge.js";
                                                                         
import { policyAt } from "../engine.js";
import { witnessPlaces } from "../witness.js";
/** what limits a cluster, in words ("limited by memory") */
const LIMIT_WORD                         = { CPU: "CPU", RAM: "memory", Storage: "storage", cpu: "CPU", ram: "memory", storage: "storage" };

const PROFILES                     = [["Auto", "Auto"], ["Simple", "Simple"], ["HA Small", "HA Small"], ["HA Medium", "HA Medium"], ["HA Large", "HA Large"]];
const FROM = { cluster: "this cluster", domain: "domain", fleet: "fleet", global: "global" };
/** a Site select (only when the design has more than one site): Inherit (the parent's site) or a site */
function siteSel(v      , id        , key                  , cur                    , inherits        , aria        ) {
  const S = hostSites(v.d); if (S.length < 2) return "";
  const name = (x        ) => S.find(s => s.id === x)?.name || "";
  return `<label class="cc"><span>${key === "site2" ? "Second site" : "Site"}</span>${selectIn("", id, key, cur || "", [["", key === "site2" ? `Auto (${name(inherits) || "none"})` : `Inherit (${name(inherits)})`], ...S.map(s => [s.id, s.name]                    )], { aria, cls: cur ? "ovr" : "" })}</label>`;
}

/** the racks at each site, from the current placement (cached per result), for the Rack pickers */
const racksCache = new WeakMap                   ();
const lay = (v      ) => { let L = racksCache.get(v.r); if (!L) { L = layout(v.d, v.r); racksCache.set(v.r, L); } return L; };
/** a Rack picker: Auto, a rack of its own, or a rack at the cluster's site (the racks placed now, and the next number) */
function rackSel(v      , cl          , key                  , site        , aria        ) {
  const S = lay(v).sites.find(x => x.id === site), n = S ? S.racks.filter(k => !k.edge).length : 0, cur = cl[key];
  const max = Math.max(n + 1, typeof cur === "number" ? cur : 0), pre = S && S.name ? `${S.name}: ` : "";
  const opts                     = [["", "Auto"], ["own", "A rack of its own"], ...Array.from({ length: max }, (_, i) => [String(i + 1), `${pre}Rack ${i + 1}${i >= n ? " (new)" : ""}`]                    )];
  return `<label class="cc"><span>${key === "rack2" ? "Second site rack" : "Rack"}${key === "rack" ? tip("Auto places the cluster by the rules: in the design's order, each instance on racks of its own, a cluster in one rack whenever it fits. Pick a rack to place it there yourself; picked clusters go first.") : ""}</span>${selectIn("", cl.id, key, cur === undefined ? "" : String(cur), opts, { aria, cls: cur !== undefined ? "ovr" : "" })}</label>`;
}

function clusters(v      , f        , fi        , inst           , ii        , dom         ) {
  const d = v.d;
  return dom.clusters.map((cl, ci) => {
    const o = v.r.clusters.find(x => x.id === cl.id), h = hostTypeOf(d, cl), nm = clName(f, fi, ii, dom, ci);
    const inh = policyAt(d, f, dom, null);
    const sum = o ? `${nf(o.hosts)} hosts · ${o.limiter === "Not enough hosts" ? `<span style="color:var(--crit)">needs ${nf(o.need)}</span>` : o.limiter === "Management" ? "limited by management" : `limited by ${esc(LIMIT_WORD[o.limiter] || o.limiter.toLowerCase())}`} · ${nf(o.vms)} VMs${o.tier && o.tier.drives ? ` · ${nf(o.tier.dramGB)} GB + ${nf(Math.round(o.tier.tierGiB))} GB tier` : ""}${o.protBelow ? ` <span class="pill warn" title="The policy asks for ${esc(o.protBelow)}">Below policy</span>` : ""}` : "";
    // a node of its own: the header bar (name and summary) folds it; a domain with three or more clusters starts with them folded
    return fold(`cl:${cl.id}`, `<b>${esc(nm)}</b> · <span class="hint">${sum}${cl.edge ? " · Edge cluster" : ""}</span>`, () => `
      <div class="advr" data-clrow="${esc(cl.id)}"><div class="cs">
        <label class="cc"><span>Hosts</span>${numIn("", cl.id, "hosts", cl.hosts, { min: 1, max: 96, step: 1, t: "int", cls: "sth", aria: `${nm} hosts` })}</label>
        <label class="cc"><span>Host type</span>${selectIn("", cl.id, "hostType", cl.hostType || "", [["", `Default (${d.hostTypes.find(x => x.id === d.defaultHost)?.name || h.name})`], ...d.hostTypes.map(x => [x.id, x.name]                    )], { aria: `${nm} host type`, cls: cl.hostType ? "ovr" : "" })}</label>
        <label class="cc"><span>Sizing policy</span>${policySelect(v, cl.id, cl.policy, `${inh.pol.name}, ${FROM[inh.from]}`, `${nm} sizing policy`)}</label>
        ${siteSel(v, cl.id, "site", cl.site, siteAt(v.d, f, inst, dom), `${nm} site`)}
        ${cl.stretched ? siteSel(v, cl.id, "site2", cl.site2, site2At(v.d, siteAt(v.d, f, inst, dom, cl), { ...cl, site2: undefined }), `${nm} second site`) : ""}
        ${(cl.fd || 0) >= 3 && !cl.stretched ? "" : rackSel(v, cl, "rack", siteAt(d, f, inst, dom, cl), `${nm} rack`)}
        ${cl.stretched ? rackSel(v, cl, "rack2", site2At(d, siteAt(d, f, inst, dom, cl), cl), `${nm} second site rack`) : ""}
        ${storageCells(v, cl, nm, diskless(h), siteAt(d, f, inst, dom, cl))}
        ${shareCell(v, cl, nm, siteAt(d, f, inst, dom, cl))}
        ${vdsCells(cl, nm, dom.clusters.length)}
        ${tierCells(cl, nm, diskless(h))}
        <span class="cc"><span>&nbsp;</span>${checkIn("Runs NSX Edges", cl.id, "edge", !!cl.edge, { title: "This cluster runs NSX Edge nodes (an Edge cluster); with dedicated Edge racks it gets racks of its own" })}</span>
        ${dom.clusters.length > 1 ? `<span class="cc" style="align-self:end">${button("Remove", { "data-remove": cl.id, "aria-label": `Remove ${nm}` }, "link")}</span>` : ""}
      </div></div>`, { cls: `clb ${dom.kind === "mgmt" ? "cm" : "cw"}`, attrs: ` data-cl="${esc(cl.id)}"`, sumCls: "clh", def: dom.clusters.length < 3 });
  }).join("");
}

/** a stretched cluster's witness site (Auto: a witness site, else a third site with a VCF instance; witness.ts) and what a site
 *  failure leaves: the other site's hosts against what the whole cluster needs */
function witnessCells(v      , cl          , nm        ) {
  const P = witnessPlaces(v.d).find(x => x.w.cl.id === cl.id), o = v.r.clusters.find(x => x.id === cl.id), F = o?.failover;
  const sn = (id        ) => v.d.sites.find(s => s.id === id)?.name || "";
  const lab = (id        ) => { const S = v.d.sites.find(s => s.id === id); return S ? `${S.name}${S.witness ? " (witness site)" : id === P?.s1 || id === P?.s2 ? " (one of its sites)" : ""}` : "none yet"; };
  const opts                     = [["", `Auto (${P?.auto ? lab(P.auto) : "none yet"})`], ...v.d.sites.map(s => [s.id, lab(s.id)]                    )];
  const on = v.r.witnesses.find(x => x.id === cl.id);
  const where = on?.on ? `Runs on ${on.on} at ${sn(on.site)}` : P?.site && v.d.sites.find(s => s.id === P.site)?.witness ? `At ${sn(P.site)}, outside this design's clusters` : "";
  const fo = F ? (F.status === "short" ? `<span style="color:var(--crit)">${F.siteHosts} hosts, needs ${F.need}</span>` : `${F.siteHosts} hosts carry it${F.spare ? `, ${F.spare} spare` : `, <span style="color:var(--warn)">none spare</span>`}`) : "";
  return `<label class="cc"><span>Witness at${tip("A stretched cluster's vSAN witness appliance has to be at a third site, not at either of the cluster's two sites. Auto picks a witness site when the design has one, else a third site with a VCF instance, where the appliance runs on that instance's management cluster.")}</span>${selectIn("", cl.id, "witness", cl.witness || "", opts, { aria: `${nm} witness site`, cls: cl.witness ? "ovr" : "" })}${where ? `<small class="hint">${esc(where)}</small>` : ""}</label>`
    + (fo ? `<span class="cc"><span>If a site is down${tip("Each site of a stretched cluster carries the whole cluster when the other is down: management and the VMs that fit. The sizing policy's HA spare hosts are kept in each site.")}</span><span class="hint" style="padding-top:6px">${fo}</span></span>` : "");
}

/** a cluster's distributed switches: its own (Recommended) or shared with the domain's other clusters (VCF 9.1.1 and later, new
 *  deployments), and plain uplinks (Recommended) or a LAG; VCF 9.1 design, Single Distributed Switch Model */
function vdsCells(cl          , nm        , inDomain        ) {
  return (inDomain > 1 || cl.vds ? `<label class="cc"><span>Distributed switch${tip("Its own (Recommended, VCF-VDS-COM-RCMD-CFG-001): each cluster's switch is lifecycled on its own and a fault stays in one cluster. Shared: one switch for the clusters of this domain that pick it; supported from VCF 9.1.1, for new (greenfield) deployments, and the clusters need the same NICs.")}</span>${selectIn("", cl.id, "vds", cl.vds || "own", [["own", "Its own (Recommended)"], ["shared", "Shared in the domain"]], { aria: `${nm} distributed switch`, cls: cl.vds ? "ovr" : "" })}</label>` : "")
    + `<label class="cc"><span>Uplinks${tip("Uplinks (Recommended, VCF-VDS-COM-RCMD-CFG-005): no link aggregation on the switches, simpler to run, and NSX Edge BGP peers with each top-of-rack switch on a known path. LAG: LACP on the host uplinks, which needs a matching multi-chassis LAG on the top-of-rack pair.")}</span>${selectIn("", cl.id, "lag", cl.lag ? "lag" : "", [["", "Uplinks (Recommended)"], ["lag", "LAG (LACP)"]], { aria: `${nm} uplinks`, cls: cl.lag ? "ovr" : "" })}</label>`;
}

/** NVMe memory tiering: off, two mirrored drives (Recommended, VCF 9.1) or one, from the host type's NVMe drives; and the tier's size */
function tierCells(cl          , nm        , noDrives         ) {
  if (noDrives && !cl.tier) return "";
  const mode = cl.tier ? String(cl.tierDrives || 1) : "";
  return `<label class="cc"><span>Memory tiering${tip(`NVMe memory tiering: dedicated NVMe drives in each host hold part of the VMs' memory, so each host gets more memory than its DRAM and a memory-bound cluster needs fewer hosts. The drives come from the host type's NVMe drives (vSAN ESA keeps at least one); VCF 9.1 mirrors two in software (Recommended). Turned on in vCenter after deployment. Broadcom: Memory Tiering over NVMe (vSphere 9.1).`)}</span>${selectIn("", cl.id, "tierMode", mode, [["", "Off"], ["2", "On, 2 mirrored drives (Recommended)"], ["1", "On, 1 drive"]], { aria: `${nm} memory tiering` })}</label>`
    + (cl.tier ? `<label class="cc"><span>Tier size (% of memory)${tip(`The tier's size as a percentage of each host's DRAM, 1 to 400. Broadcom recommends 100 (1:1) for performance. Capped at 4 TB per host and by the drive's size.`)}</span>${numIn("", cl.id, "tierPct", cl.tierPct ?? MEMTIER.pctDefault, { min: MEMTIER.pctMin, max: MEMTIER.pctMax, step: 25, t: "int", aria: `${nm} memory tier size` })}</label>` : "");
}

/** at a site with Layer 3 at the leaf, a cluster over more than one rack can keep one set of host networks across them */
function shareCell(v      , cl          , nm        , site        ) {
  const S = lay(v).sites.find(x => x.id === site); if (!S || S.topology !== "l3") return "";
  const racks = S.racks.filter(k => k.segs.some(g => g.cluster === nm)).length; if (racks < 2 && !cl.netShare) return "";
  return `<span class="cc"><span>&nbsp;</span>${checkIn("Same networks across its racks", cl.id, "netShare", !!cl.netShare, { title: "One set of host networks (ESX management, vMotion, vSAN, host TEP) across every rack this cluster's hosts are in, fault-domain racks included, instead of a set per rack. Its VLANs then have to reach each of those racks (BGP-EVPN on a Layer 3 fabric); other clusters of its domain in those racks share the set too." })}</span>`;
}

const LOCAL                     = [["auto", "Auto"], ["none", "None"], ["r1", "RAID-1 (FTT=1)"], ["r5", "RAID-5 (FTT=1)"], ["r6", "RAID-6 (FTT=2)"]];
/** a cluster's storage: principal storage, then for vSAN stretched or fault domains, then its external datastores */
function storageCells(v      , cl          , nm        , noDrives         , site        ) {
  const d = v.d, pr = storageOf(d, cl), vs = pr === "esa" || pr === "osa", o = v.r.clusters.find(x => x.id === cl.id);
  // storage systems at the cluster's site; one picked earlier at another site stays listed, marked, and the checks flag it
  const sn = (id        ) => d.sites.find(x => x.id === id)?.name || "";
  const here = (keep        ) => d.arrays.filter(a => arraySite(d, a) === site || a.id === keep);
  const lab = (a                         ) => `${arrayName(a)} · ${STORAGE_PROTOCOLS[a.protocol].label}${arraySite(d, a) !== site ? ` (at ${sn(arraySite(d, a))})` : ""}`;
  // hosts without local drives: only external storage (the first system at the site is the default); a vSAN choice saved before
  // stays listed, marked, until it's changed, and the checks flag it
  const opts                     = noDrives
    ? [...(here(pr).length ? [] : [["", "Add a storage system in Hardware first"]                    ]),
      ...(pr === "esa" || pr === "osa" ? [[pr, `${pr === "esa" ? "vSAN ESA" : "vSAN OSA"} (needs local drives)`]                    ] : []),
      ...here(pr).map(a => [a.id, lab(a)]                    )]
    : [...(pr ? [] : [["", "Choose"]                    ]), ["esa", "vSAN ESA"], ["osa", "vSAN OSA"], ...here(pr).map(a => [a.id, lab(a)]                    )];
  const cc = (lab        , html        ) => `<label class="cc"><span>${lab}</span>${html}</label>`;
  let out = cc("Principal storage", selectIn("", cl.id, "storage", pr, opts, { aria: `${nm} principal storage`, cls: cl.storage ? "ovr" : "" }));
  if (vs) {
    out += `<span class="cc"><span>&nbsp;</span>${checkIn("Stretched (two sites)", cl.id, "stretched", !!cl.stretched, { title: "vSAN stretched cluster: half the hosts in each site and a witness appliance at a third" })}</span>`;
    out += cl.stretched ? cc("Each site's protection", selectIn("", cl.id, "local", cl.local || "auto", LOCAL, { aria: `${nm} protection in each site` })) + witnessCells(v, cl, nm)
      : cc(`Fault domains${tip("vSAN fault domains, for example one per rack: 0 for none, else 3 or more. The policy follows the number of fault domains, and one fault domain's capacity is kept free for rebuilds.")}`, numIn("", cl.id, "fd", cl.fd || 0, { min: 0, max: 64, step: 1, t: "int", cls: "sth", aria: `${nm} fault domains` }));
  }
  // external datastores: each on a storage system at the cluster's site, sized in TiB, taken from that system's effective capacity
  if (d.arrays.length) {
    const list = cl.ext || (cl.supp && o?.ext) || [], left = (id        ) => { const x = v.r.arrays.find(z => z.id === id); return x && x.effectiveTiB > 0 ? ` · ${nf(Math.max(0, x.leftTiB), 1)} of ${nf(x.effectiveTiB, 1)} TiB left` : " · capacity not entered"; };
    list.forEach((e, i) => {
      out += cc(i ? "&nbsp;" : "External datastore", selectIn("", cl.id, `ext.${i}.array`, e.array, here(e.array).map(a => [a.id, lab(a) + left(a.id)]                    ), { aria: `${nm} external datastore ${i + 1}: storage system` }))
        + cc("Size", `<span class="row excell" style="gap:4px;align-items:center">${numIn("", cl.id, `ext.${i}.tib`, e.tib, { min: 0, step: 1, cls: "sth", aria: `${nm} external datastore ${i + 1}: size (TiB)` })}<span class="hint" title="${esc(left(e.array).replace(/^ · /, ""))}">TiB${(() => { const x = v.r.arrays.find(z => z.id === e.array); return x && x.effectiveTiB > 0 ? ` · ${nf(Math.max(0, x.leftTiB), 1)} left` : ""; })()}</span>${button("✕", { "data-op": JSON.stringify({ op: "update", id: cl.id, values: { ext: { remove: i } } }), title: "Remove this external datastore", "aria-label": `Remove external datastore ${i + 1}` }, "link")}</span>`);
    });
    out += `<span class="cc"><span>&nbsp;</span>${button("+ External datastore", { "data-op": JSON.stringify({ op: "update", id: cl.id, values: { ext: { add: true } } }), title: "Put some of this cluster's VM storage on an external storage system at its site, sized in TiB" }, "ghost")}</span>`;
  }
  // Fibre Channel storage: an FC switch pair in the racks it's in (unticked: none; the checks flag it)
  if (usesFc(d, cl)) out += `<span class="cc"><span>&nbsp;</span>${checkIn("FC switches in its racks", cl.id, "fcSw", cl.fcSw !== false, { title: "A pair of FC switches (FC switch A and B) in each rack this cluster's hosts are in, for its Fibre Channel storage" })}</span>`;
  return out;
}

function domain(v      , f        , fi        , inst           , ii        , dom         ) {
  const d = v.d, mg = dom.kind === "mgmt", rs = v.r.clusters.filter(c => c.domId === dom.id);
  const hosts = rs.reduce((a, c) => a + c.hosts, 0), vms = rs.reduce((a, c) => a + c.vms, 0), inh = policyAt(d, f, { ...dom, policy: null }, null);
  const many = f.instances.length > 1, mgName = domName(f, ii, inst.domains[0]);
  const m = siteAt(d, f, inst, inst.domains[0], inst.domains[0].clusters[0]), here = siteAt(d, f, inst, dom, dom.clusters[0]), remote = !mg && hostSites(d).length > 1 && here !== m;
  // the node's header: where it sits (fleet, and instance when the fleet has several), its kind, who manages it, its totals
  const head = `<span class="hint">${esc(fleetName(f, fi))} ·${many ? ` ${esc(instName(inst, ii))} ·` : ""}</span> <b class="dn">${esc(domName(f, ii, dom))}</b>
    <span class="tag">${mg ? "Management domain" : "Workload domain"}</span>${!mg && many ? `<span class="tag mgby" title="Its vCenter and NSX Manager run in ${esc(mgName)}">Managed by ${esc(mgName)}</span>` : ""}${remote ? `<span class="tag remote" title="Its vCenter and NSX Manager run in ${esc(mgName)} at ${esc(siteName(d, m))}">remote site · managed from ${esc(siteName(d, m))}</span>` : ""}
    <span class="hint">${nf(hosts)} hosts · ${dom.clusters.length} cluster${dom.clusters.length === 1 ? "" : "s"} · ${nf(vms)} VMs${mg ? " of room after management" : ""}</span>`;
  return fold(`dom:${dom.id}`, head, () => `<div class="tbody">
    <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap">${textIn("", dom.id, "name", dom.name || "", { placeholder: domDefault(f, ii, dom), max: 40, cls: "ename", aria: "Domain name" })}
      <span class="hint">${mg && ii === 0 ? "runs the fleet's management appliances" : mg ? "runs this instance's management appliances" : `its vCenter and NSX Manager run in ${esc(mgName)}`}</span>${mg ? "" : `<span style="margin-left:auto">${button("Remove", { "data-remove": dom.id }, "link")}</span>`}</div>
    <div class="grid"><label class="f">Sizing policy${policySelect(v, dom.id, dom.policy, `${inh.pol.name}, ${FROM[inh.from]}`, `${domName(f, ii, dom)} sizing policy`)}</label>${siteSel(v, dom.id, "site", dom.site, siteAt(v.d, f, inst), `${domName(f, ii, dom)} site`).replace('class="cc"', 'class="f"')}</div>
    <div class="strun advl">${clusters(v, f, fi, inst, ii, dom)}</div>
    <div>${button("+ Cluster", { "data-add": "cluster", "data-to": dom.id })}</div>
  </div>`, { cls: `envb tnode ${mg ? "dmgmt" : "dwld"}`, attrs: ` data-dom="${esc(dom.id)}"`, sumCls: "dh", def: true });
}

function fleet(v      , f        , fi        ) {
  const r = v.r.fleets.find(x => x.id === f.id), nm = fleetName(f, fi), inh = policyAt(v.d, { ...f, policy: null }, { id: "", kind: "wld", clusters: [] }, null);
  // instances: a node each when the fleet has more than one (one instance: its domains sit right under the fleet)
  const insts = f.instances.map((inst, ii) => {
    const ih = v.r.clusters.filter(c => inst.domains.some(x => x.id === c.domId)).reduce((a, c) => a + c.hosts, 0);
    const body = () => `${f.instances.length > 1 ? `<div class="row" style="gap:8px;align-items:end;flex-wrap:wrap">
      ${siteSel(v, inst.id, "site", inst.site, siteAt(v.d, f), `${instName(inst, ii)} site`).replace('class="cc"', 'class="f"')}
      ${selectIn("Racks", inst.id, "ownRacks", (inst.ownRacks || f.ownRacks) ? "own" : "", [["", "Auto: share the site's racks"], ["own", "Racks of its own"]], { aria: `${instName(inst, ii)} racks`, cls: inst.ownRacks ? "ovr" : "", tip: f.ownRacks ? "The fleet has racks of its own; its instances share them." : "Auto puts its clusters in racks with free units and power at its site, shared with other instances and fleets, and adds racks only when they are full. Racks of its own keeps its clusters apart, for separate ownership or power." })}
      ${ii > 0 ? `${selectIn("Deployment profile", inst.id, "profile", inst.profile || "Auto", [["Auto", `As the fleet (${r ? r.profile : f.profile})`], ...PROFILES.slice(1)], { tip: "An additional instance runs its own management appliances: its profile sets their size." })}<span style="margin-left:auto">${button("Remove instance", { "data-remove": inst.id }, "link")}</span>` : `<span class="hint">holds the fleet's management</span>`}</div>` : ""}
    ${inst.domains.map(dom => domain(v, f, fi, inst, ii, dom)).join("")}
    <div class="row" style="gap:10px;align-items:center">${button("+ Workload domain", { "data-add": "domain", "data-to": inst.id })}<span class="hint">its vCenter and NSX Manager run in ${esc(domName(f, ii, inst.domains[0]))}</span></div>`;
    return f.instances.length > 1
      ? fold(`inst:${inst.id}`, `<b>${esc(instName(inst, ii))}</b> <span class="hint">· ${nf(ih)} hosts · ${inst.domains.length} domain${inst.domains.length === 1 ? "" : "s"} · managed by ${esc(domName(f, ii, inst.domains[0]))}</span>`, () => `<div class="tbody">${body()}</div>`, { cls: "instb tnode", attrs: ` data-inst="${esc(inst.id)}"`, sumCls: "ih", def: true })
      : `<div class="instb" data-inst="${esc(inst.id)}">${body()}</div>`;
  }).join("");
  const sw = v.d.fleets.length > 1 ? `<span class="fsw" style="background:${fleetColor(fi)}" title="${esc(nm)}'s colour in the network drawing"></span>` : "";
  return `<details class="fleetb" open data-fleet="${esc(f.id)}"><summary>${sw}<b>${esc(nm)}</b> · ${nf(r ? r.hosts : 0)} hosts · ${f.instances.length} instance${f.instances.length === 1 ? "" : "s"} · ${r ? r.domains : 0} domains</summary>
    <div class="fhosts"><div class="cc big"><span>Hosts in ${esc(nm)}</span><b class="big">${nf(r ? r.hosts : 0)}</b></div><div class="fhres">${nf(r ? r.vms - (r.kept || 0) : 0)} average VMs fit in workload domains${r?.kept ? ` (${nf(r.kept)} more kept for disaster recovery)` : ""} · deployment profile ${esc(r ? r.profile : f.profile)}</div></div>
    <div class="fleetctl grid">
      ${textIn("Fleet name", f.id, "name", f.name || "", { placeholder: `Fleet ${fi + 1}`, max: 40 })}
      ${selectIn("Deployment profile", f.id, "profile", f.profile, PROFILES.map(([a, b]) => [a, a === "Auto" && r ? `Auto (${r.profile.replace(/^Auto \((.*)\)$/, "$1")})` : b]), { tip: "Broadcom's VCF 9.1 fleet sizing models. Auto: HA Small up to 100 hosts and 1,000 VMs, HA Medium up to 128 hosts and 4,000 VMs, else HA Large." })}
      <label class="f">Sizing policy${policySelect(v, f.id, f.policy, `${inh.pol.name}, global`, `${nm} sizing policy`)}</label>
      ${siteSel(v, f.id, "site", f.site, hostSites(v.d)[0]?.id || "", `${nm} site`).replace('class="cc"', 'class="f"')}
      ${selectIn("Racks", f.id, "ownRacks", f.ownRacks ? "own" : "", [["", "Auto: share the site's racks"], ["own", "Racks of its own"]], { aria: `${nm} racks`, cls: f.ownRacks ? "ovr" : "", tip: "Auto puts the fleet's clusters in racks with free units and power at their site, shared with other fleets, and adds racks only when they are full. Racks of its own keeps the fleet apart." })}
    </div>
    <div class="row" style="gap:16px">${checkIn("Log Management", f.id, "logs", f.logs)}${checkIn("VCF Automation", f.id, "automation", f.automation)}</div>
    <div class="tree">${insts}</div>
    <div class="row" style="gap:10px;align-items:center;flex-wrap:wrap">${button("+ Instance", { "data-add": "instance", "data-to": f.id })}<span class="hint">another VCF instance in this fleet, with its own management domain</span>
      ${v.d.fleets.length > 1 ? `<span style="margin-left:auto">${button("Remove fleet", { "data-remove": f.id }, "link")}</span>` : ""}</div>
  </details>`;
}

export const fleetCard       = {
  id: "fleet", title: "Fleet design",
  render: (v) => frame("fleet", "Fleet design", `<span class="row" style="gap:10px;align-items:center;flex-wrap:wrap">${button("Fold all", { "data-act": "tree:fold", title: "Fold every instance, domain and cluster to its header" }, "link")}${button("Open all", { "data-act": "tree:open" }, "link")}<span class="hint">Fleets, instances, domains and clusters${tip("Each cluster is a host count on one host type. The first instance of a fleet runs the fleet's management appliances in its management domain; every workload domain's vCenter and NSX Manager run in its instance's management domain. Click a header to fold or open it.")}</span></span>`,
    v.d.fleets.length ? `<div id="fleets">${v.d.fleets.map((f, fi) => fleet(v, f, fi)).join("")}</div>
    <div class="row" style="gap:10px;align-items:center">${button("+ Fleet", { "data-add": "fleet" })}<span class="hint">a new VCF fleet with its own management</span></div>`
    : `<div class="firstfleet"><b>Start with your first fleet</b><p class="hint" style="margin:4px 0 10px">A VCF fleet with one instance: its management domain and management cluster. Add workload domains, more instances and fleets from there.</p>${button("Create fleet", { "data-add": "fleet" }, "primary")}</div>`),
};
