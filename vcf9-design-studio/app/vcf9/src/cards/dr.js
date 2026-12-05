// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Disaster recovery: VCF Protection and Recovery 9.1. Each protection sends a workload domain's or a cluster's VMs to a recovery
// cluster in another VCF instance (fan-out: a domain to several clusters; fan-in: several to one cluster), by vSphere Replication, vSAN
// snapshots and replication, or the storage arrays, as warm standby or pilot light. The engine adds the appliances to the management
// clusters and checks each recovery cluster's room (engine.ts drEval); the rules and names are in dr.ts.
                                     
import { frame, selectIn, numIn, button, esc, nf, tip } from "../ui.js";
import { drOf, walk, siteAt } from "../design.js";
import { METHODS, STANDBY, STANDBY_TIP, sources, targets, scopeOf } from "../dr.js";

export const drCard       = {
  id: "dr", title: "Disaster recovery",
  render: (v) => {
    const d = v.d, D = drOf(d), R = v.r.dr, src = sources(d), tgt = targets(d);
    const sn = (id        ) => d.sites.find(s => s.id === id)?.name || "";
    // a new protection: the first workload domain, to a cluster in another VCF instance (another site first)
    const first = src[0]?.[0] || "", S = first ? scopeOf(d, first)[0] : undefined, fsite = S ? siteAt(d, S.fleet, S.inst, S.dom, S.cl) : "";
    const other = walk(d).filter(w => S && w.inst !== S.inst), away = (w                        ) => siteAt(d, w.fleet, w.inst, w.dom, w.cl) !== fsite;
    const pick = other.find(w => w.dom.kind === "wld" && away(w)) || other.find(w => w.dom.kind === "wld") || other.find(away) || other[0];
    const addOp = JSON.stringify({ op: "add", kind: "protection", from: first, to: pick?.cl.id || "" });
    const plural = (n        , w        ) => `${nf(n)} ${w}${n === 1 ? "" : "s"}`;
    // each protection a block: what and where, then its fields in the card's grid (the form pane is narrow)
    const rows = D.protections.map((p, i) => {
      const o = R.protections.find(x => x.id === p.id), nm = `Protection ${i + 1}`;
      const opt = (list                    , cur        ) => list.some(x => x[0] === cur) ? list : [[cur, "Choose again"]                    , ...list];
      const vmsIn = `<label class="f"><span>VMs${tip("How many average VMs this protection covers. Empty: all the protected clusters hold. A cluster in more than one protection splits its VMs between them; each VM goes to one recovery cluster.")}</span><input type="number" min="0" step="1" data-id="${esc(p.id)}" data-key="vms" data-t="str" value="${p.vms ?? ""}" placeholder="All${o ? ` (${nf(o.room)})` : ""}" aria-label="${nm} VMs"></label>`;
      const where = o ? `${esc(sn(o.fromSite))} to ${esc(sn(o.toSite))} · ${plural(o.vms, "VM")}` : "";
      return `<div class="hostcard drprot" data-row="${esc(p.id)}"><div class="row" style="justify-content:space-between;gap:8px"><b>${nm}</b><small>${where}</small>${button("Remove", { "data-remove": p.id, "aria-label": `Remove ${nm}` }, "link")}</div>
        <div class="grid">
          <span class="span2">${selectIn("Protect", p.id, "from", p.from, opt(src, p.from), { aria: `${nm}: protect` })}</span>
          <span class="span2">${selectIn("Recover to", p.id, "to", p.to, opt(tgt, p.to), { aria: `${nm}: recover to`, tip: "A cluster in another VCF instance, usually at another site." })}</span>
          ${selectIn("Method", p.id, "method", p.method, Object.entries(METHODS).map(([k, m]) => [k, m.label]                    ), { aria: `${nm}: method`, tip: Object.values(METHODS).map(m => `${m.label}: ${m.tip}`).join(" ") })}
          ${selectIn("Standby", p.id, "standby", p.standby, Object.entries(STANDBY)                      , { aria: `${nm}: standby`, tip: STANDBY_TIP })}
          ${vmsIn}
          ${numIn("RPO (minutes)", p.id, "rpo", p.rpo, { min: 1, max: 10080, step: 1, t: "int", tip: "How much data you can lose: how often the copy is updated. vSphere Replication: 5 minutes to 24 hours." })}
          ${numIn("RTO (minutes, 0 = not set)", p.id, "rto", p.rto, { min: 0, max: 100000, step: 1, t: "int", tip: "The recovery time you plan for, recorded in the design document." })}
        </div></div>`;
    }).join("");
    const table = D.protections.length ? `<div class="hosts drprots">${rows}</div>`
      : `<p class="hint" style="margin:0">No protections yet. ${pick ? "" : "Add a second VCF instance in Fleet design, usually at another site, to recover to."}</p>`;
    const stat = (t                            ) => t.status === "short" ? `<b style="color:var(--crit)">Not enough hosts: needs ${nf(t.need)}, has ${nf(t.hosts)}</b> ${button(`Set to ${nf(t.need)} hosts`, { "data-op": JSON.stringify({ op: "update", id: t.id, values: { hosts: t.need } }) }, "link")}`
      : t.status === "grow" ? `Has room for the replicas; add ${plural(t.needAll - t.hosts, "host")} at failover to run them all` : "Has the hosts to run them";
    const tg = R.targets.length ? `<h3 class="sub" style="margin:0">Recovery clusters${tip("Everything that lands on each recovery cluster, from every protection (fan-in). Warm standby VMs count in full; pilot light ones as replica storage, with the hosts to run them added at failover.")}</h3>
      <ul class="drlist">${R.targets.map(t => `<li><b>${esc(t.name)}</b>: ${[t.warm ? `${plural(t.warm, "VM")} warm standby` : "", t.pilot ? `${plural(t.pilot, "VM")} pilot light` : ""].filter(Boolean).join(", ")} · ${plural(t.hosts, "host")}<br><span class="hint">${stat(t)}</span></li>`).join("")}</ul>` : "";
    const vc = R.vcenters.length ? `<h3 class="sub" style="margin:0">Protection and Recovery appliances${tip("One appliance per vCenter, at the protected and the recovery site, on the management cluster with that vCenter (8 vCPU, 24 GB, about 800 GB). A scale-out appliance (4 vCPU, 8 GB, about 110 GB) for each further site pair or 5,000 VMs; up to 10 per vCenter. Protection and Recovery 9.1 system requirements.")}</h3>
      <ul class="drlist">${R.vcenters.map(x => `<li><b>${esc(x.domain)}</b>: 1 appliance${x.scaleOut ? ` + ${x.scaleOut} scale-out` : ""} on ${esc(x.cluster)} <span class="hint">· paired with ${esc(x.partners.join(", "))}</span></li>`).join("")}</ul>` : "";
    const roles = R.sites.length ? `<p class="hint" style="margin:0">${R.sites.map(s => `${esc(sn(s.id))}: ${s.role === "both" ? "production and recovery" : s.role}`).join(" · ")}</p>` : "";
    const vr = D.protections.some(p => p.method === "vr") ? `<div class="grid"><span class="span2">${selectIn("vSphere Replication traffic", "dr", "repNet", D.repNet, [["own", "A network of its own on the hosts"], ["esx", "On ESX management"]], { tip: "Its own network keeps replication off the hosts' management network: a VMkernel adapter for vSphere Replication on each host, and a network in the IP plan per domain and site. Broadcom: Isolating the Network Traffic of vSphere Replication." })}</span></div>` : "";
    const noOther = !pick && D.protections.length === 0;
    return frame("dr", "Disaster recovery", `<span class="hint">VCF Protection and Recovery${tip("Each protection sends a workload domain's or a cluster's VMs to a recovery cluster in another VCF instance. One domain can go to several clusters, and one cluster can take several. Replication and recovery plans are licensed with the VCF Advanced Cyber Compliance add-on.")}</span>`, `
      ${table}
      <div class="row" style="gap:8px;align-items:center">${noOther || !first ? "" : button("+ Protection", { "data-op": addOp })}${first ? "" : `<span class="hint">Add a workload domain to protect.</span>`}</div>
      ${vr}${tg}${vc}${roles}`);
  },
};
