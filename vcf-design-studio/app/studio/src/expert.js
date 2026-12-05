// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Expert view: every setting on one page, in the order of the guided steps, beside the live summary.
// Topology is a tree; the selected instance, domain or cluster opens its settings next to it.
// A pure function of the design → HTML (no DOM), so tests can render it. Inputs carry data-edit
// (what they change); buttons carry data-xact (a structural change); main.ts turns both into proposals.
import { PROFILES, IDENTITY, NETWORK, workloadTotals, hostCfg, maxFor, tierMax, settingsFromDesign, clusterReason, hwText, HOST_LCPU_MAX } from "../../engine/src/index.js";
                                                                                                        
import { projectFields, policyFields, fleetFields, addonFields, identityFields, breakGlassFields, ACCESS, fleetNetFields, clusterNetFields, NIC_COUNTS, nsxFields, hostTypeFields, domainFields, domainNsxFields, edgeSizes, clusterFields, STORAGE } from "./fields.js";
                                                 
import { locate, moveTo91, actionOps } from "./edit.js";
import { sizeDesign, propose } from "./store.js";
import { allClusters, recommended, effective, networksOf, nicsOf, addedClusters, addedNames, addedEach, addedText, sizedClusters } from "./hostnet.js";
                                          
import { PROTOCOL_CHOICES, protocolLabel, storageLabel, principalValue, usersOf, arrayLoad, datastoreChoices } from "./storage.js";
import { STORAGE_PROTOCOLS } from "../../engine/src/index.js";
import { allDomains, recommendedNsx, effectiveNsx, asns, nsxNetworks } from "./nsx.js";
import { planNets, planIssues, dnsRecords } from "./ip.js";
import { evaluate, devKey } from "./rules.js";
                                             
import { overridden, estate } from "./rvimport.js";
                                                         

/** rv: RVTools files read during this visit (kept in memory only) and what the last rebuild reported. */
                                                                                                                                               

const esc = (s         ) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ));
const nf = (n        , d = 0) => (Number.isFinite(n) ? n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) : "–");
const attr = (o         ) => esc(JSON.stringify(o));
const plural = (n        , w        ) => `${nf(n)} ${w}${n === 1 ? "" : "s"}`;

/** One field. `edit` says what it changes: {t:"sec",sec,key} | {t:"node",id,key} | {t:"ht",id,key} | {t:"grp",i,sub?,key}. */
export function fieldHtml(f       , value         , edit                         )         {
  const off = f.on === false, changed = f.def !== undefined && value !== f.def;
  const da = `data-edit="${attr({ ...edit, key: f.key })}" data-type="${f.type}"${off ? " disabled" : ""}`;
  const why = f.why ? ` <span class="why" tabindex="0" role="note" title="${esc(f.why)}" aria-label="${esc(f.why)}">?</span>` : "";
  const mark = changed ? ` <span class="chg" title="Changed from the default (${esc(String(f.def))})">changed</span>` : "";
  // a dropdown with long choices gets two columns where the row has room (studio.css), so its value isn't cut short
  const wide = f.type === "select" && Math.max(0, ...(f.choices || []).map(c => String(c[1]).length)) > 18;
  const cls = `f${off ? " dim" : ""}${changed ? " changed" : ""}${wide ? " wide" : ""}`;
  const text = labelText(f.label, why + mark);
  if (f.type === "bool") return `<label class="toggle${off ? " dim" : ""}${changed ? " changed" : ""}"><input type="checkbox" ${value ? "checked" : ""} ${da}> <span>${text}</span></label>`;
  let input        ;
  if (f.type === "select") {
    const num = (f.choices || []).some(c => typeof c[0] === "number");
    input = `<select ${da}${num ? ' data-num="1"' : ""}>${(f.choices || []).map(([v, l, dis]) => `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""} ${dis ? "disabled" : ""}>${esc(l)}</option>`).join("")}</select>`;
  } else if (f.type === "textarea") input = `<textarea rows="2" ${da} placeholder="${esc(f.placeholder || "")}">${esc(value)}</textarea>`;
  else if (f.type === "number") input = `<input type="number" value="${esc(value)}" ${f.min !== undefined ? `min="${f.min}"` : ""} ${f.max !== undefined ? `max="${f.max}"` : ""} step="${f.step ?? 1}" ${da}>`;
  else input = `<input type="text" value="${esc(value)}" placeholder="${esc(f.placeholder || "")}" ${da}>`;
  return `<label class="${cls}"><span class="lbl">${text}</span>${input}</label>`;
}
/** A label with its marks (? and "changed") joined to the last word, so the marks wrap with it instead of onto a line alone. */
export function labelText(label        , marks        )         {
  if (!marks) return esc(label);
  const i = label.lastIndexOf(" ");
  return i < 0 ? `<span class="nw">${esc(label)}${marks}</span>` : `${esc(label.slice(0, i))} <span class="nw">${esc(label.slice(i + 1))}${marks}</span>`;
}
export const fields = (fs         , obj                         , edit                         ) => fs.map(f => fieldHtml(f, obj[f.key], edit)).join("");
export const btn = (act        , label        , o                          = {}, cls = "link") => `<button type="button" class="${cls}" data-xact="${attr({ act, ...o })}">${esc(label)}</button>`;

function section(id        , title        , status        , body        , ui          , step         ) {
  return `<details class="card xsec" data-sec="${id}" ${ui.closed.has(id) ? "" : "open"}>
    <summary><h2>${esc(title)}</h2><span class="hint">${esc(status)}</span>${step ? `<a class="link step" href="#/step/${step}">guided</a>` : ""}</summary>
    <div class="xbody">${body}</div></details>`;
}

/** Every cluster in the design, labelled for pickers ("Instance 1 / WLD-01 / wld01-cl01"). */
export function clusterChoices(d        )           {
  const out           = [], many = d.topology.instances.length > 1;
  for (const i of d.topology.instances) for (const dm of [i.mgmt, ...i.wlds]) for (const c of dm.clusters) out.push([c.id, `${many ? i.name + " / " : ""}${dm.name} / ${c.name}`]);
  return out;
}

// ---------- sections ----------
function rvtoolsHtml(d        , ui          ) {
  const files = ui.rv?.files || [], b = ui.rv?.stats, sc = d.workload.rvtoolsScope                                      ;
  const drop = `<div class="drop" data-act="rv-open" tabindex="0" role="button" aria-label="Add RVTools exports"><strong>Drop RVTools exports here</strong> or click to choose (.xlsx / .xlsm, several at once).<br><span class="hint">Files are read in your browser and never uploaded. Only the groups built from them are kept in the design.</span></div>`;
  const earlier = !files.length && d.workload.groups.some(g => g.source === "rvtools")
    ? `<p class="hint">The RVTools groups below were read earlier. Add the same files again to change the scope or re-read them; your edits, placements and peaks are kept.</p>` : "";
  if (!files.length) return drop + earlier;
  const list = `<div class="tablewrap"><table class="files"><thead><tr><th>Use</th><th>File</th><th>vCenter</th><th class="n">VMs</th><th>Status</th><th></th></tr></thead><tbody>${files.map((f, i) => `<tr>
    <td><input type="checkbox" data-rvfile="${i}" ${f.include ? "checked" : ""} ${f.status !== "ok" ? "disabled" : ""} aria-label="Include ${esc(f.fileName)}"></td>
    <td title="${esc(f.fileName)}">${esc(f.fileName.length > 34 ? f.fileName.slice(0, 31) + "…" : f.fileName)}</td><td>${esc(f.vcenter || "")}</td><td class="n num">${nf(f.vms.length)}</td>
    <td>${f.status === "ok" ? (f.issues && f.issues.length ? `<span class="pill warn" title="${esc(f.issues.join(" "))}">read, ${plural(f.issues.length, "note")}</span>` : `<span class="pill good">read</span>`) : `<span class="pill crit">error</span> <span class="hint">${esc(f.error)}</span>`}</td>
    <td><button type="button" class="link" data-rvdel="${i}">Remove</button></td></tr>`).join("")}</tbody></table></div>`;
  const ed = { t: "scope" };
  const scope = `<div class="grid">${[
    fieldHtml({ key: "includeOff", label: "Include powered-off VMs", type: "bool", def: true }, sc.includeOff, ed),
    fieldHtml({ key: "templatesStorage", label: "Count templates (storage only)", type: "bool", def: true }, sc.templatesStorage, ed),
    fieldHtml({ key: "exVcls", label: "Exclude vCLS agent VMs", type: "bool", def: true }, sc.exVcls, ed),
    fieldHtml({ key: "groupBy", label: "Group by", type: "select", choices: [["file", "vCenter (file)"], ["cluster", "vSphere cluster"]], def: "file" }, sc.groupBy, ed),
    fieldHtml({ key: "patterns", label: "Exclude VMs whose name matches", type: "text", placeholder: "test-*, *-old", why: "Comma-separated, * = any characters, not case-sensitive. Examples: test-* · *-old · *temp* · APP01" }, sc.patterns, ed),
  ].join("")}</div>`;
  let stat = "";
  if (b) {
    const pct = (x        ) => `${Math.round(x * 100)}%`;
    const tip = (r                                                     ) => r.count ? `${r.label} matched ${plural(r.count, "VM")}, e.g. ${r.samples.join(", ")}${r.count > r.samples.length ? ` …and ${nf(r.count - r.samples.length)} more` : ""}` : `${r.label} didn't match any VM. Check the spelling, or remove it.`;
    const big = b.rules.filter(r => b.considered > 0 && r.count / b.considered > 0.5);
    stat = `<p class="statusline">${b.rules.length ? `Excluded: ${b.rules.map(r => `<span title="${esc(tip(r))}" class="excl">${esc(r.label)} ${nf(r.count)}${r.count ? "" : " ⚠"}</span>`).join(" · ")} · ${nf(b.excluded)} VMs in total` : "No VMs excluded by name."}
      ${big.map(r => `<br><span class="pill warn">⚠ ${esc(r.label)} excludes ${pct(r.count / b.considered)} of the VMs. Check it's what you meant.</span>`).join("")}<br>
      ${nf(b.dups)} duplicates removed · ${nf(b.templates)} templates (${sc.templatesStorage ? "storage only" : "not counted"})${sc.includeOff ? "" : ` · ${nf(b.offExcluded)} powered-off VMs left out`}</p>`;
  }
  const e = estate(files);
  const vcpu = workloadTotals(d.workload.groups.filter(g => g.source === "rvtools")                      ).vcpu;
  const est = e ? `<p class="note"><b>Current estate (from vHost):</b> ${nf(e.hosts)} hosts · ${nf(e.cores)} cores · ${nf(e.ramGiB)} GiB RAM · ${nf(vcpu / e.cores, 2)} vCPU per core (VMs in scope)<br>${e.models.map(([m, c]) => `${esc(m)} × ${c}`).join(" · ")}</p>` : "";
  return drop + list + scope + stat + est;
}

export function workloadHtml(d        , ui          ) {
  const gs = d.workload.groups, cl = clusterChoices(d);
  const COLS                             = [["vms", "VMs", 0], ["vcpu", "vCPU", 0], ["vramGiB", "vRAM GiB", 0], ["usedTiB", "Used TiB", 1], ["allocTiB", "Allocated TiB", 1], ["templTiB", "Templates TiB", 1]];
  const sel = (i        , key        , v        , opts          ) => `<select data-edit="${attr({ t: "grp", i, sub: "opts", key })}" data-type="select" aria-label="${key}">${opts.map(([k, l]) => `<option value="${esc(k)}" ${String(k) === String(v) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const pct = (i        , key        , v        ) => `<input type="number" min="0" max="100" step="1" value="${v || ""}" placeholder="ratio" data-edit="${attr({ t: "grp", i, sub: "opts", key })}" data-type="number" data-blank="0" aria-label="${key}">`;
  const rows = gs.map((g, i) => {
    const o = g.opts || {}, over = overridden(g), rv = g.source === "rvtools";
    const snap = rv && g.meta && (g.meta                                                                                      ).snap;
    const p = (x               ) => (x === null || x === undefined ? "–" : Math.round(x * 100) + "%");
    return `<tr>
      <td><input type="checkbox" ${g.include ? "checked" : ""} data-edit="${attr({ t: "grp", i, key: "include" })}" data-type="bool" aria-label="Include ${esc(g.name)}"></td>
      <td>${rv ? `${esc(g.name)} <span class="pill">RVTools</span>${snap ? `<br><span class="hint" title="Point-in-time values from the RVTools export (powered-on VMs). Reference only.">snapshot: CPU ${p(snap.cpuPct)} · RAM active ${p(snap.actPct)}</span>` : ""}`
        : `<input type="text" value="${esc(g.name)}" data-edit="${attr({ t: "grp", i, key: "name" })}" data-type="text" aria-label="Group name">`}</td>
      ${COLS.map(([k, , dp]) => `<td class="n"><input type="number" min="0" step="${dp ? 0.1 : 1}" value="${+Number(g.values[k] || 0).toFixed(dp)}" class="${over.includes(k) ? "ov" : ""}" ${over.includes(k) ? `title="Read from RVTools: ${nf(Number(g.parsed [k]), dp)}"` : ""} data-edit="${attr({ t: "grp", i, sub: "values", key: k })}" data-type="number" aria-label="${k}"></td>`).join("")}
      <td>${sel(i, "place", o.place || "auto", [["auto", "Auto"], ...cl])}</td>
      <td>${pct(i, "cpuPeak", o.cpuPeak || 0)}</td><td>${pct(i, "ramPeak", o.ramPeak || 0)}</td>
      <td>${sel(i, "drTo", o.drTo || "", [["", "None"], ...cl])}${o.drTo ? sel(i, "drMode", o.drMode || "storage", [["storage", "Replica storage only"], ["full", "Storage + failover compute"]]) : ""}</td>
      <td>${rv ? (over.length ? btn("resetGroup", "Reset", { index: i }) : "") : btn("delGroup", "Remove", { index: i })}</td></tr>`;
  }).join("");
  const t                         = workloadTotals(gs                      );
  const tot = gs.length ? `<tr class="tot"><td></td><td>Total in scope</td>${COLS.map(([k, , dp]) => `<td class="n num">${nf(t[k], dp)}</td>`).join("")}<td colspan="5"></td></tr>` : "";
  return rvtoolsHtml(d, ui) + `${gs.length ? `<div class="tablewrap"><table class="groups"><thead><tr><th>Use</th><th>Group</th>${COLS.map(c => `<th class="n">${c[1]}</th>`).join("")}<th>Place in</th><th title="Size on measured peak instead of the ratio: cores = vCPU × peak ÷ 80%">Peak CPU %</th><th>Peak RAM %</th><th>Protect to</th><th></th></tr></thead><tbody>${rows}${tot}</tbody></table></div>` : `<p class="hint">No workload yet.</p>`}
    <div class="row">${btn("addGroup", "Add manual group", {}, "ghost")}<span class="hint">Amber values are edited by hand (Reset goes back to RVTools). Place in: Auto spreads a group over clusters that take auto workloads. Peak CPU % / RAM % (from monitoring) size a group on use instead of the ratios.</span></div>`;
}

/** "Add to design" for the clusters sizing added after a cluster: what it does to the host count, worked out by the
 *  engine first (once added they fill one after another to their max, so the last can be smaller). Cached per design. */
const keepCache = new WeakMap                                                                                ();
export function keepPreview(d        , r              , a       ) {
  let m = keepCache.get(d); if (!m) keepCache.set(d, m = new Map());
  if (!m.has(a.src)) {
    try { const o = propose(d, { source: "preview", ops: actionOps(d, { act: "keepClus", id: a.src, names: a.names }).ops });
      m.set(a.src, o.ok ? (z => ({ hosts: [r.hosts, z.hosts], lic: [r.licCores, z.licCores] }))(sizeDesign(o.design)) : null); }
    catch { m.set(a.src, null); }
  }
  return m.get(a.src) ;
}
export function keepHtml(d        , r              , a       ) {
  const pv = keepPreview(d, r, a); if (!pv) return "";
  const change = pv.hosts[0] === pv.hosts[1] ? `stays at ${nf(pv.hosts[0])} hosts` : `changes the design from ${nf(pv.hosts[0])} to ${nf(pv.hosts[1])} hosts (${nf(pv.lic[0])} → ${nf(pv.lic[1])} VCF cores)`;
  return `<div class="added-card"><p><b>${esc(addedNames(a))}</b> <span class="hint">${a.names.length > 1 ? `${a.names.length} clusters, ` : ""}${esc(addedEach(a))} · added by sizing, with the same settings as ${esc(a.srcName)}</span></p>
    <p class="hint">Add ${a.names.length === 1 ? "it to the design to set its storage, memory tiering and networking" : "them to the design to set storage, memory tiering and networking on each"}. Adding ${change}${pv.hosts[0] === pv.hosts[1] ? "" : ": clusters in the design fill one after another up to their max, while those sizing adds share the rest evenly"}.</p>
    <div class="row"><button type="button" class="ghost" data-xact="${attr({ act: "keepClus", id: a.src, names: a.names })}">Add ${a.names.length === 1 ? "it" : `these ${a.names.length}`} to the design</button></div></div>`;
}

/** A cluster's supplemental datastores: external arrays presented besides its principal storage (no effect on host counts). */
export function datastoresHtml(d        , c         ) {
  const list = c.datastores || [], free = datastoreChoices(d, c);
  const rows = list.map((z, i) => { const a = d.storage.arrays.find(x => x.id === z.array), ed = (key        ) => attr({ t: "ds", cid: c.id, i, key });
    return `<tr><td><select data-edit="${ed("array")}" data-type="select" aria-label="Storage system">${[[z.array, a ? `${a.name} (${protocolLabel(a.protocol)})` : z.array], ...free].map(([k, l]) => `<option value="${esc(String(k))}" ${k === z.array ? "selected" : ""}>${esc(String(l))}</option>`).join("")}</select></td>
      <td><input type="text" value="${esc(z.purpose)}" placeholder="e.g. backups, templates, archive" data-edit="${ed("purpose")}" data-type="text" aria-label="Purpose"></td>
      <td><input type="number" min="0" step="1" value="${z.tib || ""}" placeholder="TiB" data-edit="${ed("tib")}" data-type="number" data-blank="0" aria-label="Capacity (TiB)"></td>
      <td>${btn("delDs", "Remove", { id: c.id, index: i })}</td></tr>`; }).join("");
  return `<div class="datastores"><h5>Datastores <span class="hint">supplemental storage besides the principal storage; no effect on host counts</span></h5>
    ${list.length ? `<div class="tablewrap"><table class="ds"><thead><tr><th>Storage system</th><th>Purpose</th><th class="n">TiB</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : ""}
    <div class="row">${free.length ? btn("addDs", "Add datastore", { id: c.id }, "ghost") : `<span class="hint">${d.storage.arrays.length ? "Every storage system is in use here." : `Define a storage system in <a href="#/step/hosts">Hardware</a> to add one.`}</span>`}</div></div>`;
}

/** Storage systems (external arrays) on the Hardware step: protocol, capacity, what uses each and whether it fits. */
export function storageSystemsHtml(d        , r              ) {
  const load = arrayLoad(d, r);
  const cards = d.storage.arrays.map(a => {
    const u = usersOf(d, a.id), l = load.find(x => x.a.id === a.id) , ed = (key        ) => ({ t: "arr", id: a.id, key }), p = STORAGE_PROTOCOLS[a.protocol];
    const flds = `${fieldHtml({ key: "name", label: "Name", type: "text" }, a.name, { t: "arr", id: a.id })}
      ${fieldHtml({ key: "protocol", label: "Protocol", type: "select", choices: PROTOCOL_CHOICES, why: "As principal storage, VCF creates clusters on NFS v3 or VMFS on Fibre Channel. iSCSI, NFS v4.1 and NVMe over Fabrics clusters are built in vSphere and converged or imported into VCF (Broadcom KB 416270). Any can be a supplemental datastore." }, a.protocol, { t: "arr", id: a.id })}
      ${fieldHtml({ key: "usableTiB", label: "Usable capacity (TiB)", type: "number", min: 0, why: "The array's usable capacity before data reduction. Leave 0 if not known yet: the capacity check then has nothing to compare against." }, a.usableTiB, { t: "arr", id: a.id })}
      ${fieldHtml({ key: "reduction", label: "Data reduction (x:1)", type: "number", min: 1, max: 10, step: 0.1, why: "Expected compression and dedupe on the array; 1 assumes none. Effective capacity = usable × this." }, a.reduction, { t: "arr", id: a.id })}
      ${fieldHtml({ key: "model", label: "Vendor and model", type: "text" }, a.model, { t: "arr", id: a.id })}`;
    void ed;
    const used = [...u.principal.map(c => `${c.name} (principal)`), ...u.datastore.map(c => `${c.name} (datastore)`)];
    const fit = !l.need ? "" : l.a.usableTiB > 0 ? `needs ${nf(l.need, 1)} of ${nf(l.effective, 1)} TiB effective${l.short ? ` <span class="pill crit">short by ${nf(l.need - l.effective, 1)} TiB</span>` : ""}` : `needs ${nf(l.need, 1)} TiB · enter its usable capacity to check it fits`;
    return `<div class="ht arr"><div class="dh"><b>${esc(a.name)}</b><span class="hint">${esc(p.label)}${a.model ? " · " + esc(a.model) : ""}</span>
      ${u.principal.length ? `<span class="hint">principal storage for ${esc(u.principal.map(c => c.name).join(", "))}</span>` : btn("delArr", "Remove", { id: a.id })}</div>
      <div class="grid">${flds}</div>
      <p class="hint">${used.length ? `Used by ${esc(used.join(", "))}` : "Not used by a cluster yet: choose it as principal storage or add it as a datastore in Cluster storage."}${fit ? ` · ${fit}` : ""}${!p.vcfCreates && u.principal.length ? ` · <span class="pill warn">VCF can't create clusters on ${esc(p.label)}: build them in vSphere and converge or import them</span>` : ""}</p></div>`;
  }).join("");
  return `${cards}<div class="row">${btn("addArr", "Add storage system", {}, "ghost")}<span class="hint">External arrays (NFS, Fibre Channel, iSCSI, NVMe over Fabrics), used as a cluster's principal storage or as extra datastores.</span></div>`;
}

/** The Hardware step: the servers (host types) and the external storage systems. */
export function hardwareHtml(d        , r              ) {
  return `<h4>Host types</h4>${hostTypesHtml(d)}<h4>Storage systems</h4>${storageSystemsHtml(d, r)}`;
}

/** NICs per host for VCF traffic: part of the host's spec, so it's set with the host type (Host networking uses it). */
const NIC_FIELD        = { key: "nics", label: "NICs per host", type: "select", choices: NIC_COUNTS,
  why: "Physical NICs for VCF traffic. 4 or more let vSAN traffic have its own distributed switch (storage separation, recommended on vSAN clusters); 2 share one switch." };

export function hostTypesHtml(d        ) {
  const users = (id        ) => d.topology.instances.flatMap(i => [i.mgmt, ...i.wlds].flatMap(dm => dm.clusters.filter(c => c.hostType === id).map(c => c.name)));
  return d.hostTypes.map(h => {
    const u = users(h.id), cores = h.sockets * h.cores, thr = h.ht ? cores * 2 : cores;
    return `<div class="ht"><div class="dh"><b>${esc(h.name)}</b><span class="hint">${esc(hwText(h))}</span>
      ${btn("dupHt", "Duplicate", { id: h.id })}${u.length ? `<span class="hint">used by ${esc(u.join(", "))}</span>` : btn("delHt", "Remove", { id: h.id })}</div>
      <div class="grid">${fields(hostTypeFields(h), h                                      , { t: "ht", id: h.id })}${fieldHtml(NIC_FIELD, nicsOf(d, h.id), { t: "nics", ht: h.id })}</div>
      <p class="hint">${cores} cores, ${thr} threads${thr > HOST_LCPU_MAX ? ` <span class="pill warn">above vSphere's ${HOST_LCPU_MAX} per host</span>` : ""} · ${nf(h.sockets * Math.max(16, h.cores))} licensed cores · ${nf(h.ramGB)} GB RAM · NVMe ${nf(h.nvme * h.nvmeTB * 1e12 / 1024 ** 4, 2)} TiB raw · ${nicsOf(d, h.id)} NICs</p></div>`;
  }).join("") + `<div class="row">${btn("addHt", "Add host type", {}, "ghost")}<span class="hint">Only real configurations are offered: current Xeon / EPYC core counts and balanced memory. A host types file opens with Open file.</span></div>`;
}

function treeHtml(d        , r              , sel        ) {
  const hosts = new Map                (), added = addedClusters(r);
  for (const c of r.clusters) hosts.set(c.c.id, (hosts.get(c.c.id) || 0) + c.total);
  const node = (id        , label        , hint        , cls        ) => `<button type="button" class="ghost node ${cls} ${id === sel ? "on" : ""}" data-sel="${esc(id)}" ${id === sel ? 'aria-current="true"' : ""}><span>${esc(label)}</span><span class="hint">${esc(hint)}</span></button>`;
  const dom = (dm        ) => `<li>${node(dm.id, dm.name, dm.kind === "mgmt" ? "management" : "workload domain", "dom")}
    <ul>${dm.clusters.map(c => `<li>${node(c.id, c.name, hosts.has(c.id) ? plural(hosts.get(c.id) , "host") : "", "clu")}</li>${(a => a ? `<li class="added" title="${esc(addedText(a))}. Change the cluster's max hosts to change how many are added."><span class="node clu added"><span>${esc(addedNames(a))}</span><span class="hint">${a.names.length > 1 ? `${a.names.length} clusters, ` : ""}${esc(addedEach(a))} · added by sizing</span></span>${(pv => pv ? `<button type="button" class="link" data-xact="${attr({ act: "keepClus", id: a.src, names: a.names })}" title="${esc(pv.hosts[0] === pv.hosts[1] ? `Stays at ${nf(pv.hosts[0])} hosts` : `Changes the design from ${nf(pv.hosts[0])} to ${nf(pv.hosts[1])} hosts`)}">Add to design${pv.hosts[0] === pv.hosts[1] ? "" : ` (${nf(pv.hosts[0])} → ${nf(pv.hosts[1])} hosts)`}</button>` : "")(keepPreview(d, r, a))}</li>` : "")(added.find(x => x.src === c.id))}`).join("")}</ul></li>`;
  return `<ul class="tree">${d.topology.instances.map(i => `<li>${node(i.id, i.name, plural(1 + i.wlds.length, "domain"), "inst")}<ul>${[i.mgmt, ...i.wlds].map(dom).join("")}</ul></li>`).join("")}</ul>
    <div class="row">${btn("addInst", "Add instance", {}, "ghost")}</div>`;
}

function instPanel(d        , inst          ) {
  const ii = d.topology.instances.indexOf(inst);
  const prof        = ii === 0
    ? { key: "profile", label: "Deployment model", type: "select", choices: [["", `${d.fleet.profile} (set in Fleet management)`]], on: false }
    : { key: "profile", label: "Deployment model", type: "select", choices: [["", `Same as fleet (${d.fleet.profile})`], ...Object.keys(PROFILES).map(k => [k, k]          )], why: "An additional instance can use a different model from the fleet, e.g. a smaller remote site." };
  return `<h3>${esc(inst.name)} <span class="hint">instance${ii === 0 ? " · fleet management runs here" : ""}</span></h3>
    <div class="grid">${fieldHtml({ key: "name", label: "Instance name", type: "text" }, inst.name, { t: "node", id: inst.id })}${fieldHtml(prof, ii === 0 ? "" : inst.profile || "", { t: "node", id: inst.id })}</div>
    <div class="row">${btn("addWld", "Add workload domain", { id: inst.id }, "ghost")}${btn("dupInst", "Duplicate instance", { id: inst.id })}${btn("delInst", "Remove instance", { id: inst.id })}</div>`;
}

function domPanel(d        , dm        , inst          ) {
  const ii = d.topology.instances.indexOf(inst), p = PROFILES[ii === 0 || !inst.profile ? d.fleet.profile : inst.profile] || PROFILES[d.fleet.profile];
  const mg = dm.kind === "mgmt", obj = dm                                      , ed = { t: "node", id: dm.id };
  const head = mg
    ? `<p class="hint">Management domain · vCenter ${esc(p.vc)} · NSX ${p.nsx[0]} × ${esc(p.nsx[1])} (set by the deployment model). Its first cluster runs the VCF management appliances and every workload domain's vCenter and NSX Managers.</p>`
    : `<div class="grid">${fields(domainFields(), obj, ed)}${dm.nsx === "dedicated" ? fields(domainNsxFields(), obj, ed) : ""}</div>`;
  const onOpts           = [...dm.clusters.map(c => [c.id, `on ${c.name}`]          ), ["bm", "bare-metal servers"]];
  const edges = dm.edges.map(e => {
    const eo = e                                      , ee = { t: "node", id: e.id };
    return `<tr><td>${fieldHtml({ key: "name", label: "Name", type: "text" }, e.name, ee)}</td>
      <td>${fieldHtml({ key: "nodes", label: "Nodes", type: "number", min: 1, max: 16 }, e.nodes, ee)}</td>
      <td>${fieldHtml({ key: "size", label: "Size", type: "select", choices: edgeSizes(), on: e.on !== "bm" }, e.size, ee)}</td>
      <td>${fieldHtml({ key: "on", label: "Runs", type: "select", choices: onOpts }, dm.clusters.some(c => c.id === e.on) || e.on === "bm" ? e.on : (dm.clusters[0] || {}           ).id, ee)}</td>
      <td>${e.on === "bm" ? fieldHtml({ key: "bmCores", label: "Cores each", type: "number", min: 8, max: 128 }, eo.bmCores, ee) : ""}</td>
      <td>${btn("delEdge", "Remove", { id: e.id })}</td></tr>`;
  }).join("");
  return `<h3>${esc(dm.name)} <span class="hint">${mg ? "management domain" : "workload domain"}</span></h3>${head}
    <div class="row">${btn("addClu", "Add cluster", { id: dm.id }, "ghost")}${mg ? "" : btn("delDom", "Remove domain", { id: dm.id })}${d.hostTypes.length ? "" : '<span class="hint">Add a host type first.</span>'}</div>
    <h4>NSX Edge clusters</h4>
    ${dm.edges.length ? `<div class="tablewrap"><table class="edges"><tbody>${edges}</tbody></table></div>` : `<p class="hint">None. Add one for north-south routing or services in this domain.</p>`}
    <div class="row">${btn("addEdge", "Add edge cluster", { id: dm.id })}</div>`;
}

function cluPanel(d        , c         , dm        , r              , omit                    = []) {
  const hw = d.hostTypes.find(h => h.id === c.hostType) || d.hostTypes[0];
  if (!hw) return `<p class="hint">Add a host type for this cluster.</p>`;
  const S = settingsFromDesign(d), hc = hostCfg({ ...c, hw }, S), vs = c.storage === "esa", tMax = tierMax(c, hw);
  const res = r.clusters.filter(x => x.c.id === c.id);
  const isMgmtDefault = dm.kind === "mgmt" && dm.clusters[0] === c;
  return `<h3>${esc(c.name)} <span class="hint">cluster in ${esc(dm.name)}</span>${isMgmtDefault ? ' <span class="pill warn">management appliances</span>' : ""}</h3>
    ${res.length ? `<p class="reason">${res.map(x => esc((x.c.name !== c.name ? x.c.name + ": " : "") + clusterReason(x))).join("<br>")}</p>` : ""}
    <div class="grid">${fields(clusterFields(c, hw, d, maxFor(c), tMax).filter(f => !omit.includes(f.key)), { ...c, storage: principalValue(c) }                                      , { t: "node", id: c.id })}</div>
    ${omit.includes("storage") ? "" : datastoresHtml(d, c)}
    <p class="hint">${esc(hw.name)} · ${esc(storageLabel(d, c))} · per host: ${hc.cores} cores · ${nf(hc.licCores)} licensed · ${vs ? `${nf(hc.rawTiB, 2)} TiB raw vSAN · ` : ""}${nf(hc.ramUsable)} GiB usable RAM after reserves${hc.tiering ? ` · ${nf(hc.tierGiB)} GiB memory tier` : ""}</p>
    <div class="row">${btn("dupClu", "Duplicate cluster", { id: c.id })}${btn("delClu", "Remove cluster", { id: c.id })}</div>`;
}

/** omit: cluster fields to leave out (the guided Topology step leaves storage to its own step). */
export function topologyHtml(d        , r              , ui          , omit                    = []) {
  if (!d.topology.instances.length) return `<p class="hint">No instances yet. Add one, then clusters in its management domain and any workload domains.</p><div class="row">${btn("addInst", "Add instance", {}, "ghost")}</div>`;
  const at = locate(d, ui.sel) || locate(d, d.topology.instances[0].id) ;
  const panel = at.kind === "inst" ? instPanel(d, at.inst) : at.kind === "dom" ? domPanel(d, at.dom , at.inst)
    : at.kind === "clu" ? cluPanel(d, at.obj                      , at.dom , r, omit) : domPanel(d, at.dom , at.inst);
  const sel = at.kind === "edge" ? at.dom .id : (at.obj                  ).id;
  return `<div class="topo2"><nav class="treecol" aria-label="Instances, domains and clusters">${treeHtml(d, r, sel)}</nav><div class="panel">${panel}</div></div>`;
}

/** Where a role applies: the whole fleet, an instance, or a domain. */
export function scopeChoices(d        )           {
  const out           = [["fleet", "Whole fleet"]];
  for (const i of d.topology.instances) { out.push([i.id, `${i.name} (instance)`]); for (const dm of [i.mgmt, ...i.wlds]) out.push([dm.id, `${i.name} / ${dm.name}`]); }
  return out;
}

export function identityHtml(d        ) {
  const x = d.identity, sc = scopeChoices(d);
  const sel = (i        , key        , v        , opts          ) => `<select data-edit="${attr({ t: "role", i, key })}" data-type="select" aria-label="${key}">${opts.map(([k, l]) => `<option value="${esc(k)}" ${String(k) === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const rows = x.roles.map((r, i) => `<tr>
    <td><input type="text" value="${esc(r.group)}" placeholder="IdP group name" data-edit="${attr({ t: "role", i, key: "group" })}" data-type="text" aria-label="Group"></td>
    <td>${sel(i, "scope", r.scope, r.scope ? sc : [["", "Removed: choose a scope"], ...sc])}</td>
    <td>${sel(i, "access", r.access, ACCESS)}</td>
    <td>${btn("delRole", "Remove", { index: i })}</td></tr>`).join("");
  return `<div class="grid">${fields(identityFields(x), x                                      , { t: "sec", sec: "identity" })}</div>
    <h4>Role matrix</h4>
    <p class="hint">Which identity-provider group gets which access, and where. Access levels are design intent; the design document maps each to the components' own roles.</p>
    ${x.roles.length ? `<div class="tablewrap"><table class="roles"><thead><tr><th>Group</th><th>Scope</th><th>Access</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : ""}
    <div class="row">${btn("addRole", "Add role", {}, "ghost")}${x.roles.length ? "" : btn("suggestRoles", "Start from suggested roles", {}, "link")}</div>
    <h4>Break-glass access</h4>
    <div class="grid">${fields(breakGlassFields(), x.breakGlass                                      , { t: "sec", sec: "identity.breakGlass" })}</div>`;
}

/** Project fields, and for a design brought in at VCF 9.0 the move to 9.1 with what it would change. */
export function projectHtml(d        ) {
  let note = "";
  if (d.project.version === "9.0") {
    const m = moveTo91(d, sizeDesign);
    const what = m.clusters.length || m.hosts[0] !== m.hosts[1] || m.licCores[0] !== m.licCores[1]
      ? `Moving changes: ${m.clusters.map(c => `${esc(c.name)} ${c.before} → ${c.after} hosts`).join(", ")}${m.clusters.length ? "; " : ""}total ${nf(m.hosts[0])} → ${nf(m.hosts[1])} hosts, ${nf(m.licCores[0])} → ${nf(m.licCores[1])} VCF cores.`
      : "Moving changes no numbers in this design.";
    note = `<div class="choicebar st-skipped"><div><b>This design is for VCF 9.0.</b> <span class="hint">VCF Design Studio designs for 9.1 and later. It stays at 9.0, with its numbers unchanged, until you move it.</span></div>
      <p class="hint">${what}</p><div class="row"><button type="button" data-xact="${attr({ act: "moveTo91" })}">Move to VCF 9.1</button></div></div>`;
  }
  return note + `<div class="grid">${fields(projectFields(d.project.version), d.project                                      , { t: "sec", sec: "project" })}</div>`;
}

/** Host networking: fleet DNS / NTP, NICs per host type, and per cluster the switch model, speed, MTU, TEP addressing and the networks that follow. */
export function hostnetHtml(d        , r              ) {
  const own = new Map(r.clusters.map(x => [x.c.id, x.total])), added = addedClusters(r), multi = d.topology.instances.length > 1;
  const nics = d.hostTypes.map(h => `<tr><td>${esc(h.name)}</td><td class="num">${nicsOf(d, h.id)} NICs</td></tr>`).join("");
  const cards = allClusters(d).map(({ inst, dm, c }) => {
    const rec = recommended(d, c), v = effective(d, c), n = own.get(c.id) || 0, a = added.find(x => x.src === c.id);
    const rows = networksOf(d, c, n).map(x => `<tr><td>${esc(x.net)}</td><td class="n">0${x.vds}</td><td class="n num">${x.mtu}</td><td>${esc(x.addr)}</td><td class="n num">${nf(x.ips)}</td></tr>`).join("");
    return `<div class="addon"><h4>${esc(c.name)} <span class="hint">${esc((multi ? inst.name + " / " : "") + dm.name)} · ${plural(n, "host")}</span></h4>
      <div class="grid">${fields(clusterNetFields(rec), v                                      , { t: "net", cid: c.id })}</div>
      <div class="tablewrap"><table class="nets"><thead><tr><th>Network</th><th class="n">vDS</th><th class="n">MTU</th><th>Addressing</th><th class="n">IPs</th></tr></thead><tbody>${rows}</tbody></table></div></div>${a ? keepHtml(d, r, a) : ""}`;
  }).join("");
  return `<h4>DNS and NTP</h4><div class="grid">${fields(fleetNetFields(), d.network                                      , { t: "sec", sec: "network" })}</div>
    <h4>NICs per host for VCF traffic</h4>
    <p class="hint">Set with each host type in <a href="#/step/hosts">Hardware</a>. Hosts with 4 or more NICs get storage separation recommended on vSAN clusters (two distributed switches).</p>
    ${d.hostTypes.length ? `<div class="tablewrap"><table class="nics"><tbody>${nics}</tbody></table></div>` : `<p class="hint">Add host types first.</p>`}
    <h4>Clusters</h4>
    ${cards ? `<div class="addons">${cards}</div>` : `<p class="hint">No clusters yet. Add them in Topology.</p>`}
    <p class="hint">Addresses are per network at today's host count, with no room for growth. VCF can't change an infrastructure subnet's mask later, so the IP plan sizes subnets with headroom. VLAN IDs and subnets come with that plan.</p>`;
}

/** NSX connectivity per domain: model, gateway HA, BGP, edge TEPs, VPC IP blocks, and the networks that follow. */
export function nsxHtml(d        ) {
  const multi = d.topology.instances.length > 1;
  const cards = allDomains(d).map(({ inst, dm }) => {
    const rec = recommendedNsx(d, dm), v = effectiveNsx(d, dm), a = asns(d, dm), nodes = dm.edges.reduce((s, e) => s + (e.nodes || 0), 0);
    const vals = { ...v, localAsn: a.localAsn || "", peerAsn: a.peerAsn || "" };
    const rows = nsxNetworks(d, dm).map(x => `<tr><td>${esc(x.net)}</td><td>${esc(x.size)}</td><td class="n num">${esc(x.ips)}</td></tr>`).join("");
    const fs = nsxFields(rec, v.model, dm.edges.length > 0).filter(f => f.on !== false);
    return `<div class="addon"><h4>${esc((multi ? inst.name + " / " : "") + dm.name)} <span class="hint">${dm.edges.length ? `${plural(dm.edges.length, "edge cluster")}, ${plural(nodes, "node")}` : "no edge cluster"}</span></h4>
      <div class="grid">${fields(fs, vals                                      , { t: "nsx", did: dm.id })}</div>
      <div class="tablewrap"><table class="nets"><thead><tr><th>Network or block</th><th>Size</th><th class="n">IPs</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }).join("");
  return cards ? `<div class="addons">${cards}</div><p class="hint">Edge clusters and their nodes are set in Topology. VLAN IDs and subnets come with the IP plan.</p>` : `<p class="hint">No domains yet. Add them in Topology.</p>`;
}

const LEVEL                         = { required: "Required", recommended: "Recommended", consider: "Consider" };
const STATUS                         = { met: "Met", accepted: "Deviation accepted", open: "Not met", na: "Not applicable" };
/** The best-practice rules for one or more steps: level badge, status, why and source, and for each place a rule isn't met, a reason box that accepts the deviation. */
export function rulesBox(d        , r              , steps          , res               = evaluate(d, r)) {
  const rs = res.filter(x => steps.includes(x.rule.step)); if (!rs.length) return "";
  const li = (x            ) => {
    const src = x.rule.url ? `<a href="${esc(x.rule.url)}" target="_blank" rel="noopener">${esc(x.rule.source)}</a>` : esc(x.rule.source);
    const fs = x.findings.map(f => `<li><span>${esc(f.where)}</span><input type="text" value="${esc(f.reason || "")}" placeholder="Reason, to accept this as a design decision" data-edit="${attr({ t: "dev", key: devKey(x.rule, f) })}" data-type="text" aria-label="Reason for the deviation: ${esc(f.where)}"></li>`).join("");
    return `<li class="rule st-${x.status}"><div class="rhead"><span class="lvl lvl-${x.rule.level}">${LEVEL[x.rule.level]}</span> <b>${esc(x.rule.title)}</b> <span class="rstat">${STATUS[x.status]}</span></div>
      <p class="hint">${esc(x.rule.why)} <span class="src">Source: ${src}</span></p>${fs ? `<ul class="findings">${fs}</ul>` : ""}</li>`;
  };
  const order = { open: 0, accepted: 1, met: 2, na: 3 }                          ;
  return `<div class="rules"><h4>Best practices</h4><ul>${[...rs].sort((a, b) => order[a.status] - order[b.status]).map(li).join("")}</ul></div>`;
}

/** The IP / VLAN plan (editable, with the proposer and its checks) and the DNS records the design needs. */
export function planHtml(d        , r              ) {
  const nets = planNets(d, r), { issues, missing } = planIssues(d, r), recs = dnsRecords(d, r), multi = d.topology.instances.length > 1;
  const cell = (key        , f        , v         , ph        , w = "") => `<input type="text" class="${w}" value="${esc(v ?? "")}" placeholder="${ph}" data-edit="${attr({ t: "plan", key, f })}" data-type="text" aria-label="${f}">`;
  const rows = nets.map(n => { const x = d.plan.rows[n.key] || {};
    return `<tr class="${n.kind}"><td data-l="Network"><b>${esc(n.name)}</b></td><td data-l="Where">${esc(n.where)}</td><td class="n num" data-l="IPs needed">${n.kind === "vlan" ? nf(n.need) : ""}</td><td class="n num" data-l="Size">/${n.prefix}</td>
      <td data-l="VLAN">${n.kind === "vlan" ? cell(n.key, "vlan", x.vlan, "VLAN", "vlan") : ""}</td><td data-l="Subnet">${cell(n.key, "cidr", x.cidr, "a.b.c.d/nn")}</td><td data-l="Gateway">${n.kind === "vlan" ? cell(n.key, "gw", x.gw, "gateway") : ""}</td></tr>`; }).join("");
  const byInst = d.topology.instances.map(inst => {
    const rs = recs.filter(x => x.inst === inst);
    return `${multi ? `<h5>${esc(inst.name)}</h5>` : ""}<div class="tablewrap"><table class="dns"><thead><tr><th>Component</th><th class="n">FQDNs</th><th class="n">Static IPs</th><th>Network</th></tr></thead><tbody>
      ${rs.map(x => `<tr><td>${esc(x.label)}</td><td class="n num">${nf(x.fqdn)}</td><td class="n num">${nf(x.ips)}</td><td>${esc(nets.find(n => n.key === x.net)?.name || "")}</td></tr>`).join("")}
      <tr class="total"><td>Total</td><td class="n num">${nf(rs.reduce((a, x) => a + x.fqdn, 0))}</td><td class="n num">${nf(rs.reduce((a, x) => a + x.ips, 0))}</td><td></td></tr></tbody></table></div>`;
  }).join("");
  const crit = issues.filter(i => i.lvl === "crit"), warn = issues.filter(i => i.lvl === "warn");
  return `<p class="hint">Every network the design needs, the addresses each needs at today's size, and a subnet size with room to grow (VCF can't change an infrastructure subnet's mask later). Enter VLANs and subnets, or fill the empty rows from a base block. Host management (ESX) and the management VMs each get their own VLAN and subnet (Broadcom's default runs the management VMs on the ESX management network; a dedicated network is a supported option).</p>
    <div class="grid">${fields([{ key: "base", label: "Base block to plan from", type: "text", placeholder: "e.g. 10.10.0.0/16" }, { key: "vlanStart", label: "First VLAN ID", type: "number", min: 1, max: 4094, step: 1 }],
      d.plan                                      , { t: "sec", sec: "plan" })}</div>
    <div class="row"><button type="button" data-plan="propose">Fill empty rows</button>${Object.keys(d.plan.rows).length ? `<button type="button" class="link" data-plan="clear">Clear the plan</button>` : ""}</div>
    <div class="tablewrap"><table class="plan"><thead><tr><th>Network</th><th>Where</th><th class="n">IPs needed</th><th class="n">Size</th><th>VLAN</th><th>Subnet</th><th>Gateway</th></tr></thead><tbody>${rows}</tbody></table></div>
    <h4>Plan checks</h4>
    ${missing ? `<p class="hint">${plural(missing, "network")} still without a VLAN or subnet.</p>` : ""}
    ${issues.length ? `<ul class="warns">${[...crit, ...warn].map(i => `<li class="${i.lvl}">${esc(i.t)}</li>`).join("")}</ul>` : `<p class="hint">${missing ? "Nothing wrong in what's entered." : "No issues."}</p>`}
    <h4>DNS records</h4>
    <p class="hint">Each needs a forward (A) and reverse (PTR) record${d.network.domain ? ` in ${esc(d.network.domain)}` : ""}, with no capital letters. VCF management services, VCF Automation and the Identity Broker don't support .local domains. VCF services runtime nodes use the internal 198.18.0.0/15 block (change it at deployment if that range is in use). Every instance has its own vCenters, NSX Managers, SDDC Manager, Cloud Proxy, services runtime and VCF Automation; VCF Operations, the License Server and other fleet components are in the first instance only.</p>
    ${byInst}
    ${rulesBox(d, r, ["plan"])}`;
}

export function addonsHtml(d        ) {
  const S = d.addons                                      ;
  return `<div class="addons">${addonFields(d.addons, clusterChoices(d)).map(g => `<div class="addon"><h4>${esc(g.title)}</h4><div class="grid">${fields(g.fields, S, { t: "sec", sec: "addons" })}</div><p class="hint">${esc(g.note)}</p></div>`).join("")}</div>`;
}

// ---------- the page ----------
export function expertHtml(d        , r              , ui          )         {
  const nClu = d.topology.instances.reduce((a, i) => a + [i.mgmt, ...i.wlds].reduce((b, dm) => b + dm.clusters.length, 0), 0);
  const t                         = workloadTotals(d.workload.groups                      );
  const addOns = (["vdefend", "vlrOn", "aviOn", "hcxOn", "dsmOn"]         ).filter(k => k === "vdefend" ? d.addons.vdefend !== "off" : d.addons[k]).length;
  return [
    `<section class="card xhead"><header><h2>Expert view</h2><span class="hint">Every setting on one page, on the same design as the guided steps. Hover <span class="why">?</span> for why a default was chosen; changed values are marked.</span></header></section>`,
    section("project", "Project", d.project.customer || "Untitled", projectHtml(d), ui, "project"),
    section("workload", "Workload", `${plural(d.workload.groups.length, "group")}${d.workload.groups.length ? ` · ${nf(t.vcpu)} vCPU · ${nf(t.vramGiB)} GiB vRAM` : ""}`, workloadHtml(d, ui), ui, "workload"),
    section("policy", "Sizing policy", `${d.policy.cpuRatio}:1 CPU · RAM ${d.policy.ramRatio}:1 · fill ${d.policy.memFill}%`, `<div class="grid">${fields(policyFields(), d.policy                                      , { t: "sec", sec: "policy" })}</div>`, ui, "policy"),
    section("fleet", "Fleet management", d.fleet.profile, `<div class="grid">${fields(fleetFields(d.fleet), d.fleet                                      , { t: "sec", sec: "fleet" })}</div>`, ui, "fleet"),
    section("identity", "Identity & access", d.identity.mode ? (d.identity.mode === "instance" ? "Instance mode" : "Embedded mode") + (d.identity.idp ? " · " + IDENTITY.providers[d.identity.idp].label : "") : "not decided", identityHtml(d) + rulesBox(d, r, ["identity"]), ui, "identity"),
    section("hosts", "Hardware", `${plural(d.hostTypes.length, "host type")}${d.storage.arrays.length ? `, ${plural(d.storage.arrays.length, "storage system")}` : ""}`, hardwareHtml(d, r), ui, "hosts"),
    section("topology", "Topology", `${plural(d.topology.instances.length, "instance")} · ${plural(nClu, "cluster")}`, topologyHtml(d, r, ui) + rulesBox(d, r, ["topology", "storage"]), ui, "topology"),
    section("hostnet", "Host networking", d.network.domain || "DNS domain not set", hostnetHtml(d, r) + rulesBox(d, r, ["hostnet"]), ui, "hostnet"),
    section("nsx", "NSX & connectivity", plural(Object.values(d.network.domains).filter(x => x.model === "distributed").length, "distributed domain"), nsxHtml(d) + rulesBox(d, r, ["nsx"]), ui, "nsx"),
    section("plan", "IP / VLAN / DNS plan", (m => m ? `${plural(m, "network")} to fill` : "complete")(planIssues(d, r).missing), planHtml(d, r), ui, "plan"),
    section("addons", "Add-ons", addOns ? `${addOns} on` : "none", addonsHtml(d), ui, "addons"),
  ].join("");
}
