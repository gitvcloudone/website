// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The IP and DNS plan as the desktop app shows it: one full-width page. The plan's settings (DNS, NTP, naming, subnet sizes) fold away
// at the top; below, the networks, addresses and DNS names, object names and BGP as grids. Click a cell and type; Enter moves down.
// Paste a block copied from Excel into any cell: it fills down and across from there (main.ts, pasteGrid). Each bad value is
// outlined in red with the reason (the plan's issues), and listed with the plan's checks.
                                            
import { esc, nf, fold, vbody } from "../ui.js";
import { layout } from "../network.js";
import { plan, NET_LABEL } from "../ipplan.js";
                                                                        
import { ipplanSettings } from "../cards/ipplan.js";
import { newPlan } from "../design.js";

                                                        
/** what the grid shows: which table, and its filters (per viewer, not part of the design) */
export const grid = { tab: "nets"           , site: "", kind: "", q: "", only: null                                             };
/** the columns that take typing, in order, per table: what a pasted block fills across */
export const EDIT_COLS                                     = { nets: ["vlan", "cidr", "gw", "mtu"], addrs: ["name", "ip"] };

const match = (q        , ...xs          ) => !q || xs.some(x => x.toLowerCase().includes(q));
/** the rows each table shows now, filters applied, in order (paste walks these) */
export function gridRows(P         ) {
  const q = grid.q.trim().toLowerCase(), netOf = new Map(P.nets.map(n => [n.key, n]));
  // opened from a diagram: just the rows of what was clicked (its keys), until "Show all"
  const only = grid.only ? new Set(grid.only.keys) : null;
  if (only) return { nets: P.nets.filter(n => only.has(n.key)).length ? P.nets.filter(n => only.has(n.key)) : P.nets, addrs: P.addrs.filter(a => !!a.key && only.has(a.key)).length ? P.addrs.filter(a => !!a.key && only.has(a.key)) : P.addrs, netOf };
  const nets = P.nets.filter(n => (!grid.site || n.site === grid.site) && (!grid.kind || n.kind === grid.kind) && match(q, n.name, n.scope, n.rack, n.cidr, String(n.vlan ?? "")));
  const addrs = P.addrs.filter(a => { const n = netOf.get(a.net); return (!grid.site || n?.site === grid.site) && (!grid.kind || n?.kind === grid.kind) && match(q, a.component, a.fqdn, a.ip, n?.name || ""); });
  return { nets, addrs, netOf };
}

export const ipGrid        = {
  id: "ipgrid",
  render: (v      ) => {
    const { d, r } = v, P = plan(d, r, layout(d, r)), PL = { ...newPlan(), ...d.plan }, { nets, addrs, netOf } = gridRows(P);
    const bad = Object.keys(P.issues).length, crit = P.warnings.filter(w => w.lvl === "crit").length;
    const cell = (k        ) => P.issues[k] ? ` class="bad" title="${esc(P.issues[k])}" aria-invalid="true"` : "";
    // a network row: VLAN, subnet, gateway and MTU take typing; grey is planned (or the subnet's first address, for the gateway)
    const netRow = (n         ) => {
      const t = PL.nets[n.key] || {};
      const inp = (f                                , val        , place        ) => `<input type="text" inputmode="${f === "vlan" || f === "mtu" ? "numeric" : "decimal"}" data-id="plan" data-key="net" data-t="net" data-net="${esc(n.key)}" data-f="${f}" data-col="${f}" value="${esc(val)}" placeholder="${esc(place)}" aria-label="${esc(`${n.name} ${n.scope} ${f}`)}"${cell(`net:${n.key}:${f}`)}>`;
      return `<tr data-row="${esc(n.key)}"><td>${esc(n.siteName)}</td><td><b>${esc(n.name)}</b> <span class="hint">${esc(n.scope)}${n.rack ? ` · ${esc(n.rack)}` : ""}${n.stretched ? " · stretched" : ""}</span></td><td class="n">${nf(n.need)}</td>
        <td>${inp("vlan", t.vlan ? String(t.vlan) : "", n.vlan ? String(n.vlan) : "")}</td><td>${inp("cidr", t.cidr || "", n.cidr || (PL.mode === "manual" ? "type a.b.c.d/nn" : ""))}</td>
        <td>${inp("gw", t.gw || "", n.gw)}</td><td>${inp("mtu", t.mtu ? String(t.mtu) : "", String(n.mtu))}</td></tr>`;
    };
    // an address row: a component's own address can be typed; ranges VCF hands out itself can't
    const addrRow = (a          , i        ) => {
      const n = netOf.get(a.net), ip = a.pool || !a.key ? `<span class="hint">${esc(a.ip || "–")}</span>`
        : `<input type="text" inputmode="decimal" data-id="plan" data-key="ip" data-t="ip" data-ip="${esc(a.key)}" data-col="ip" value="${a.typed ? esc(a.ip) : ""}" placeholder="${esc(a.typed ? "" : a.ip)}" aria-label="${esc(`${a.component} IP address`)}"${cell(`ip:${a.key}`)}>`;
      // its DNS name: typed (a host name, or a full name with its own domain) or made from the naming pattern (grey)
      const nm = a.pool || !a.key || !a.fqdn && !a.named ? (a.fqdn ? esc(a.fqdn) : `<span class="hint">–</span>`)
        : `<input type="text" data-id="plan" data-key="host" data-t="host" data-host="${esc(a.key)}" data-col="name" value="${a.named ? esc(PL.hosts?.[a.key] || a.fqdn) : ""}" placeholder="${esc(a.named ? "" : a.fqdn)}" aria-label="${esc(`${a.component} DNS name`)}"${cell(`name:${a.key}`)}>`;
      return `<tr data-row="${esc(a.key || `a${i}`)}"><td>${esc(n?.siteName || "")}</td><td>${esc(n ? `${n.name}${n.rack ? ` · ${n.rack}` : ""}` : "")}</td><td>${esc(a.component)}</td><td>${nm}</td><td>${ip}</td></tr>`;
    };
    const kinds = [...new Set(P.nets.map(n => n.kind))]             ;
    const tabBtn = (t         , label        , n        ) => `<button type="button" class="tab${grid.tab === t ? " on" : ""}" data-grid-tab="${t}" role="tab" aria-selected="${grid.tab === t}">${label} <span class="hint">${nf(n)}</span></button>`;
    const filters = grid.tab === "nets" || grid.tab === "addrs" ? `<span class="gf"><select data-grid="site" aria-label="Site"><option value="">All sites</option>${d.sites.filter(s => !s.witness).map(s => `<option value="${esc(s.id)}"${grid.site === s.id ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select>
      <select data-grid="kind" aria-label="Network type"><option value="">All networks</option>${kinds.map(k => `<option value="${k}"${grid.kind === k ? " selected" : ""}>${esc(NET_LABEL[k])}</option>`).join("")}</select>
      <input type="search" data-grid="q" value="${esc(grid.q)}" placeholder="Find: name, rack, subnet, IP" aria-label="Find"></span>` : "";
    const onlyBar = grid.only ? `<span class="gonly">Showing ${esc(grid.only.label)} <button type="button" class="link" data-grid-clear>Show all</button></span>` : "";
    const fk = `${grid.site}|${grid.kind}|${grid.q}|${grid.only ? grid.only.keys.join(",") : ""}`;
    const body = P.skipped ? `<p class="hint">The plan is skipped: the outputs list every network, address and name with the values blank. Untick "Skip for now" in the settings to fill it in.</p>`
      : grid.tab === "nets" ? `<div class="tablewrap pgrid" data-grid-table="nets"><table><thead><tr><th>Site</th><th>Network</th><th class="n">Addresses</th><th>VLAN</th><th>Subnet</th><th>Gateway</th><th>MTU</th></tr></thead>${vbody(`pg:nets:${fk}`, nets.map(netRow), 7, 38)}</table></div>`
      : grid.tab === "addrs" ? `<div class="tablewrap pgrid" data-grid-table="addrs"><table><thead><tr><th>Site</th><th>Network</th><th>Component</th><th>${PL.domain ? "FQDN" : "Host name"}</th><th>IP address</th></tr></thead>${vbody(`pg:addrs:${fk}`, addrs.map(addrRow), 5, 36)}</table></div>`
      // object names: each one's domain and cluster, what it is and what it's for, and the full name (never cut short)
      : grid.tab === "objs" ? `<div class="tablewrap"><table class="objtbl"><colgroup><col style="width:12%"><col style="width:8%"><col style="width:15%"><col style="width:30%"><col style="width:35%"></colgroup><thead><tr><th>Domain</th><th>Cluster</th><th>Object</th><th>What it's for</th><th>Name</th></tr></thead>${vbody("pg:objs", P.objects.map((o, i) => `<tr data-row="${i}"><td>${esc(o.domain)}</td><td>${esc(o.clusterId ? (r.clusters.find(c => c.id === o.clusterId)?.name.split("-").pop() || "") : "")}</td><td><b>${esc(o.kind)}</b></td><td class="hint">${esc(o.note)}</td><td class="objname"><code>${esc(o.name)}</code></td></tr>`), 5, 34)}</table></div>`
      : `<div class="tablewrap"><table><thead><tr><th>Tier-0</th><th class="n">NSX ASN</th><th class="n">Peer ASN</th><th>ToR A</th><th>ToR B</th><th>Edge uplinks</th><th>VLANs</th></tr></thead><tbody>${P.bgp.map(b => `<tr><td>${esc(b.t0)}</td><td class="n">${b.asn}</td><td class="n">${b.peerAsn}</td><td>${esc(b.torA)}</td><td>${esc(b.torB)}</td><td>${esc(b.edges.join("; "))}</td><td>${esc(b.vlans)}</td></tr>`).join("") || `<tr><td colspan="7" class="hint">No NSX Edge clusters, so no BGP peers.</td></tr>`}</tbody></table><p class="hint">ASNs are set in NSX (NSX side) and Sites and network (top-of-rack side).</p></div>`;
    const probs = P.warnings.filter(w => w.lvl !== "info");
    return `<section class="card ipgrid" id="p-ipgrid"><header><h3>IP and DNS plan</h3><span class="hint">${P.skipped ? "skipped" : `${nf(P.nets.filter(n => n.cidr).length)} of ${nf(P.nets.length)} networks with a subnet · ${nf(P.addrs.filter(a => a.fqdn).length)} DNS names${bad ? ` · <b class="badc">${nf(bad)} value${bad === 1 ? "" : "s"} to fix</b>` : ""}`}</span></header>
      ${fold("pro:ipset", `<b>Settings</b> <span class="hint">· networks planned for you or entered by you, DNS and NTP, subnet sizes, naming${PL.mode === "manual" ? " · you enter the subnets" : ""}</span>`, () => ipplanSettings(v).replace(/^<section class="card" id="card-ipplan" data-card="ipplan"><header><h2>IP and DNS plan<\/h2>/, `<div class="ipset"><header>`).replace(/<\/section>$/, "</div>"), { def: true })}
      ${probs.length ? fold("pro:ipprobs", `<span class="${crit ? "crit" : "warn"}t">${nf(probs.length)} thing${probs.length === 1 ? "" : "s"} to check in the plan</span>`, () => `<ul class="warns">${probs.map(w => `<li class="${w.lvl}">${esc(w.t)}</li>`).join("")}</ul>`) : ""}
      <div class="gtabs" role="tablist">${tabBtn("nets", "Networks", nets.length)}${tabBtn("addrs", "Addresses and DNS names", addrs.length)}${tabBtn("objs", "Object names", P.objects.length)}${tabBtn("bgp", "BGP", P.bgp.length)}${grid.only ? onlyBar : filters}</div>
      ${grid.tab === "nets" || grid.tab === "addrs" ? `<p class="hint" style="margin:6px 0">Click a cell and type; Enter moves down. Paste a block copied from Excel into any cell: it fills down and across from there.${grid.tab === "nets" ? " Grey values are planned; the gateway follows the subnet (its first address) until you type one." : " Grey names follow the naming pattern and grey addresses are handed out in order; type one to fix it (a host name gets the DNS domain), and the rest go round it." + (PL.domain ? "" : " No DNS domain yet, so these are host names: set it in Settings above.")}</p>` : ""}
      ${body}</section>`;
  },
};
