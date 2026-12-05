// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Results panels on the right: what the design holds, cluster by cluster, and every check. Each panel reads the result only.
                                     
import { esc, nf, fold, vbody } from "./ui.js";
import { layout, svg, PAGE } from "./network.js";
import { plan } from "./ipplan.js";
import { walk, domName, domLabel } from "./design.js";

export const summary        = {
  id: "summary",
  render: ({ r }) => {
    const a = r.avgVm, wld = r.clusters.filter(c => c.kind === "wld"), crit = r.warnings.filter(w => w.lvl === "crit").length;
    return `<section class="card" id="p-summary"><header><h2>Results</h2><span class="hint">VCF 9.1 · design from hardware</span></header>
    <div class="headline">
      <div class="tile main"><span class="k">VMs that fit</span><span class="big">${nf(r.vmsWld)}</span><span class="d">in workload domains, each ${a.vcpu} vCPU, ${nf(a.ram)} GiB RAM, ${nf(a.stor)} GiB disk${r.vmsMgmt ? `<br>+ ${nf(r.vmsMgmt)} of room in management domains` : ""}${r.vmsKept ? `<br>${nf(r.vmsKept)} more kept for disaster recovery` : ""}</span></div>
      <div class="tile"><span class="k">Limited by</span><span class="big" style="font-size:22px">${esc(r.limiter)}</span><span class="d">across workload clusters</span></div>
      <div class="tile"><span class="k">Hosts</span><span class="big">${nf(r.hosts)}</span><span class="d">${r.fleets.length} fleet${r.fleets.length === 1 ? "" : "s"} · ${nf(r.clusters.length)} clusters · ${nf(wld.length)} for workloads</span></div>
      <div class="tile"><span class="k">Physical cores</span><span class="big">${nf(r.cores)}</span><span class="d">${nf(r.lic.licCores)} VCF licensed cores (16 per CPU minimum)</span></div>
      <div class="tile${r.lic.addOnTiB ? " warntile" : ""}"><span class="k">vSAN raw</span><span class="big">${nf(r.lic.rawVsan)} TiB</span><span class="d">${nf(r.lic.entitled)} TiB included (1 TiB per VCF core)${r.lic.addOnTiB ? ` · ${nf(r.lic.addOnTiB)} TiB more to license` : ""}</span></div>
      <div class="tile${crit ? " warntile" : ""}"><span class="k">Checks</span><span class="big">${crit ? nf(crit) : "OK"}</span><span class="d">${crit ? `must fix · ` : ""}${r.warnings.filter(w => w.lvl === "warn").length} to review</span></div>
    </div></section>`;
  },
};

export const clusterTable        = {
  id: "clusters",
  render: ({ r }) => `<section class="card" id="p-clusters"><header><h3>Clusters</h3><span class="hint">usable figures are after HA spares, memory reserve and vSAN policy</span></header>
    <div class="tablewrap"><table><thead><tr><th>Cluster</th><th class="n">Hosts</th><th>Host type</th><th>Storage</th><th class="n">Management vCPU</th><th class="n">vSAN usable TiB</th><th class="n">VMs</th><th>Limited by</th></tr></thead><tbody>
    ${r.fleets.map(f => `<tr class="tot"><td colspan="8"><b>${esc(f.name)}</b> · ${nf(f.hosts)} hosts · ${esc(f.profile)}</td></tr>`
      + r.clusters.filter(c => r.fleets[c.fleet].id === f.id).map(c => `<tr data-row="${esc(c.id)}"><td><b>${esc(c.name)}</b><br><span class="hint">${esc(c.domain)}</span></td>
        <td class="n">${nf(c.hosts)}${c.short ? `<br><span class="pill crit" title="This cluster needs ${c.need} hosts">needs ${nf(c.need)}</span>` : ""}</td><td>${esc(c.hostType)}</td>
        <td>${esc(c.storage)}<br><span class="hint">${esc(c.protection)}${c.protBelow ? " (below policy)" : ""}</span></td>
        <td class="n">${nf(c.mgmt.vcpu)}</td><td class="n">${c.vsan ? nf(c.usableTiB, 1) : "–"}</td><td class="n">${nf(c.vms)}</td>
        <td>${esc(c.limiter)}<br><span class="hint">CPU ${nf(c.by.cpu)} · RAM ${nf(c.by.ram)}${c.vsan ? ` · storage ${nf(c.by.stor)}` : ""}${c.tier && c.tier.drives ? `<br>memory per host ${nf(c.tier.dramGB)} GB + ${nf(Math.round(c.tier.tierGiB))} GB tier` : ""}</span></td></tr>`).join("")).join("")}
    </tbody></table></div>
    ${fold("pc:mgmt", `<span class="hint">Management appliances by cluster</span>`, () => `${r.clusters.filter(c => c.mgmt.items.length).map(c => `<h3 class="sub">${esc(c.name)}</h3><div class="tablewrap"><table><thead><tr><th>Appliance</th><th class="n">vCPU</th><th class="n">RAM GB</th><th class="n">Disk GB</th></tr></thead><tbody>${c.mgmt.items.map(i => `<tr><td>${esc(i.name)}</td><td class="n">${nf(i.vcpu)}</td><td class="n">${nf(i.ram)}</td><td class="n">${nf(i.disk)}</td></tr>`).join("")}</tbody></table></div>`).join("")}`)}
  </section>`,
};

export const checksPanel        = {
  id: "checks",
  render: ({ r }) => `<section class="card" id="p-checks"><header><h3>Checks</h3><span class="hint">VCF 9.1 limits and Broadcom guidance</span></header>
    <ul class="warns">${r.warnings.map(w => `<li class="${w.lvl}">${esc(w.t)}</li>`).join("") || "<li>No issues found.</li>"}</ul></section>`,
};

// Licensing: VCF per-core subscription. Every CPU counts at least 16 cores (Broadcom KB 313548); each licensed VCF core includes 1 TiB
// of vSAN raw capacity, and raw TiB past that is licensed as vSAN capacity.
export const licensing        = {
  id: "licensing",
  render: ({ d, r }) => {
    const L = r.lic, rows = r.fleets.map((f, fi) => {
      const cs = r.clusters.filter(c => c.fleet === fi), lic = cs.reduce((a, c) => a + c.licCores, 0), raw = cs.reduce((a, c) => a + (c.vsan ? c.rawTiB : 0), 0);
      return `<tr><td>${esc(f.name)}</td><td class="n">${nf(f.hosts)}</td><td class="n">${nf(cs.reduce((a, c) => a + c.cores, 0))}</td><td class="n">${nf(lic)}</td><td class="n">${nf(raw, 1)}</td></tr>`;
    }).join("");
    const used = new Set(r.clusters.map(c => c.hostTypeId));
    const types = d.hostTypes.filter(h => used.has(h.id)).map(h => {
      const per = h.sockets * Math.max(16, h.cores);
      return `<tr><td>${esc(h.name)}</td><td>${h.sockets} × ${h.cores} cores</td><td class="n">${nf(per)}${h.cores < 16 ? ` <span class="pill warn" title="Each CPU counts 16 cores at least">16 per CPU</span>` : ""}</td><td class="n">${nf(r.clusters.filter(c => c.hostTypeId === h.id).reduce((a, c) => a + c.hosts, 0))}</td></tr>`;
    }).join("");
    return `<section class="card" id="p-licensing"><header><h3>Licensing</h3><span class="hint">VCF per-core subscription</span></header>
      <div class="headline">
        <div class="tile"><span class="k">VCF cores</span><span class="big">${nf(L.licCores)}</span><span class="d">${L.licCores > L.physCores ? `${nf(L.physCores)} physical, raised to 16 per CPU` : "16 cores per CPU minimum"}</span></div>
        <div class="tile"><span class="k">vSAN included</span><span class="big">${nf(L.entitled)} TiB</span><span class="d">1 TiB per VCF core</span></div>
        <div class="tile${L.addOnTiB ? " warntile" : ""}"><span class="k">vSAN to add</span><span class="big">${nf(L.addOnTiB)} TiB</span><span class="d">${L.addOnTiB ? `raw ${nf(L.rawVsan, 1)} TiB, past the ${nf(L.entitled)} TiB included` : `raw ${nf(L.rawVsan, 1)} TiB, within the ${nf(L.entitled)} TiB included`}</span></div>
      </div>
      <div class="tablewrap"><table><thead><tr><th>Fleet</th><th class="n">Hosts</th><th class="n">Physical cores</th><th class="n">VCF cores</th><th class="n">vSAN raw TiB</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="tablewrap"><table><thead><tr><th>Host type</th><th>CPUs</th><th class="n">VCF cores per host</th><th class="n">Hosts</th></tr></thead><tbody>${types}</tbody></table></div>
      <p class="hint" style="margin:0">Raw vSAN TiB is every vSAN capacity drive in every vSAN host (vSAN OSA cache devices aren't counted here). Broadcom's License Counting tool gives the figure to order. Source: Broadcom KB 313548.</p>
      ${r.dr.protections.length ? `<p class="hint" style="margin:0">Disaster recovery: VCF Protection and Recovery (replication and recovery plans for ${nf(r.dr.protections.reduce((q, p) => q + p.vms, 0))} VMs) is licensed with the VCF Advanced Cyber Compliance add-on, not counted above. Ask Broadcom how it's counted for this design. Source: VMware Advanced Cyber Compliance FAQ.</p>` : ""}
    </section>`;
  },
};

// Network: the drawing (page colours follow the theme), the racks and switch ports, downloads.
export const networkPanel        = {
  id: "network",
  render: ({ d, r }) => {
    const L = layout(d, r);
    return `<section class="card" id="p-network"><header><h3>Physical network</h3><span class="row" style="gap:6px"><button type="button" class="ghost" data-act="net:svg">Download SVG</button><button type="button" class="ghost" data-act="net:png">Download PNG</button></span></header>
      <div id="netdiagram">${svg(L, PAGE, "Physical network", 640)}</div>
      <p class="hint" style="margin:0">${esc(L.label)} · ${L.racks} rack${L.racks === 1 ? "" : "s"}${L.sites.length > 1 ? " over two sites" : ""} · each ToR switch at the busiest rack: ${L.torPorts.map(x => `${x.ports} × ${x.gbps} GbE host ports`).join(", ") || "none"}, plus uplinks.</p>
      <ul class="warns">${L.warnings.map(w => `<li class="${w.lvl}">${esc(w.t)}</li>`).join("")}</ul></section>`;
  },
};

// Design output: the design document (Word, PDF), the workbook and the design file.
export const outputPanel        = {
  id: "output",
  render: ({ d, r }) => `<section class="card" id="p-output"><header><h3>Design output</h3><span class="hint" id="outmsg" role="status"></span></header>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" data-act="out:docx">Design document (Word)</button><button type="button" data-act="out:pdf">Design document (PDF)</button><button type="button" class="ghost" data-act="out:xlsx">Excel workbook</button><button type="button" class="ghost" data-act="project:save">Design file</button></div>
    <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><button type="button" class="ghost" data-act="out:installer" title="The VCF Installer deployment spec (JSON) for the first instance's management domain: names, addresses, VLANs, switches, NSX and management components, no passwords.">VCF Installer spec (JSON)</button><button type="button" class="ghost" data-act="out:ppw" title="Pick your copy of Broadcom's VCF Planning and Preparation Workbook (9.1.x). The design's names, addresses, VLANs and BGP go into its input cells; a filled copy downloads. The file stays on this computer.">Fill my Planning and Preparation Workbook</button><input type="file" id="ppwfile" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>
      ${(() => { const w = walk(d).filter(x => x.ci === 0 && x.dom.kind === "wld"); return w.length > 1 ? `<label class="cc"><span class="hint">Workload domain sheets</span><select data-id="plan" data-key="ppwWld" data-t="str" aria-label="Workload domain for the workbook">${w.map(x => `<option value="${esc(x.dom.id)}"${(d.plan?.ppwWld || w[0].dom.id) === x.dom.id ? " selected" : ""}>${esc(domLabel(d, x.fleet, x.ii, x.dom))}</option>`).join("")}</select></label>` : ""; })()}
      <span class="hint">Your own copy from Broadcom; it never leaves this computer.</span></div>
    <div id="ppwlog"></div>
    ${r.warnings.some(w => w.lvl === "crit") ? `<p class="hint" style="margin:0">The document lists the checks still to fix.</p>` : ""}</section>`,
};

// IP and DNS plan: networks, every address and name, BGP, and the plan's checks.
export const planPanel        = {
  id: "ipplan",
  render: ({ d, r }) => {
    const L = layout(d, r), P = plan(d, r, L), named = P.addrs.filter(a => a.fqdn);
    const blank = (t        ) => t || `<span class="hint">–</span>`;
    return `<section class="card" id="p-ipplan"><header><h3>IP and DNS plan</h3><span class="hint">${P.skipped ? "skipped: outputs list every row blank" : `${P.nets.filter(n => n.cidr).length} of ${P.nets.length} networks · ${named.length} DNS names`}</span></header>
      ${P.skipped ? "" : `${fold("pip:nets", `<span class="hint">Networks</span>`, () => `<div class="tablewrap"><table><thead><tr><th>Site</th><th>Network</th><th>VLAN</th><th>Subnet</th><th>Gateway</th><th class="n">MTU</th></tr></thead>${vbody("pip:nets", P.nets.map(n => `<tr data-row="${esc(n.key)}"><td>${esc(n.siteName)}</td><td>${esc(n.name)}<br><span class="hint">${esc(n.scope)}${n.rack ? ` · ${esc(n.rack)}` : ""}</span></td><td class="n">${blank(n.vlan ? String(n.vlan) : "")}</td><td>${blank(esc(n.cidr))}</td><td>${blank(esc(n.gw))}</td><td class="n">${n.mtu}</td></tr>`), 6, 44)}</table></div>`)}
      ${fold("pip:addrs", `<span class="hint">Addresses and DNS names</span>`, () => `<div class="tablewrap"><table><thead><tr><th>Component</th><th>FQDN</th><th>IP</th></tr></thead>${vbody("pip:addrs", P.addrs.map((a, i) => `<tr data-row="${i}"><td>${esc(a.component)}</td><td>${blank(esc(a.fqdn))}</td><td>${blank(esc(a.ip))}</td></tr>`), 3, 33)}</table></div>`)}
      ${fold("pip:objs", `<span class="hint">Object names</span>`, () => `<div class="tablewrap"><table><thead><tr><th>Domain</th><th>Object</th><th>Name</th></tr></thead>${vbody("pip:objs", P.objects.map((o, i) => `<tr data-row="${i}"><td>${esc(o.domain)}</td><td>${esc(o.kind)}${o.note ? `<br><span class="hint">${esc(o.note)}</span>` : ""}</td><td>${blank(esc(o.name))}</td></tr>`), 3, 44)}</table></div>`)}
      ${P.bgp.length ? `${fold("pip:bgp", `<span class="hint">BGP</span>`, () => `<div class="tablewrap"><table><thead><tr><th>Tier-0</th><th class="n">NSX ASN</th><th class="n">Peer ASN</th><th>ToR A</th><th>ToR B</th><th>Edge uplinks</th><th>VLANs</th></tr></thead><tbody>${P.bgp.map(b => `<tr><td>${esc(b.t0)}</td><td class="n">${b.asn}</td><td class="n">${b.peerAsn}</td><td>${blank(esc(b.torA))}</td><td>${blank(esc(b.torB))}</td><td>${blank(esc(b.edges.filter(Boolean).join("; ")))}</td><td>${blank(esc(b.vlans))}</td></tr>`).join("")}</tbody></table></div><p class="hint" style="margin:4px 0 0">eBGP with BFD to both top-of-rack switches, one uplink VLAN to each; each ToR peers at .10 of its uplink subnet, the Edges at .2 and .3. The BGP password is left for the deployment workbook: this tool never stores passwords.</p>`)}` : ""}
      <ul class="warns">${P.warnings.map(w => `<li class="${w.lvl}">${esc(w.t)}</li>`).join("") || "<li>No issues found.</li>"}</ul>`}</section>`;
  },
};
