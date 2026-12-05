// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// IP and DNS plan: the prerequisites only the customer has (DNS and NTP servers, the DNS domain), the naming pattern, and every
// network's subnet, VLAN and gateway: planned from each site's block ("Plan it for me") or typed ("I'll enter it"); typed values
// always stay. It can be skipped: the outputs then list every row blank for the customer to fill in.
                                           
import { frame, textIn, selectIn, checkIn, button, esc, nf, tip, fold, vbody } from "../ui.js";
import { walk, domName, domLabel, newPlan, hostSites } from "../design.js";
import { layout } from "../network.js";
import { plan, NAME_DEFAULTS, NAME_INFO, namingOf } from "../ipplan.js";
                                             

export const ipplan       = {
  id: "ipplan", title: "IP and DNS plan",
  /** grid: the desktop app shows the networks and BGP in its full-width grid (pro/ipgrid.ts), so the card leaves them out */
  render: (v, o                     = {}) => {
    const P = { ...newPlan(), ...v.d.plan }, L = layout(v.d, v.r), out = plan(v.d, v.r, L);
    const head = `<span class="row" style="gap:10px;align-items:center">${checkIn("Skip for now", "plan", "skip", P.skip, { title: "Leave the plan for later: the design document and workbook list every network, address and name with blank values" })}</span>`;
    if (P.skip) return frame("ipplan", "IP and DNS plan", head, `<p class="hint" style="margin:0">Skipped. The design document and the Excel workbook still list every network, address, DNS name and BGP peer this design needs, with the values blank for the customer to fill in.</p>`);
    const pv = out.addrs.filter(a => a.fqdn).slice(0, 3).map(a => a.fqdn);
    const esx = out.addrs.find(a => a.component.startsWith("ESX host") && a.fqdn);
    const doms = walk(v.d).filter(w => w.ci === 0).map(w => ({ f: w.fleet, ii: w.ii, dm: w.dom }));
    const netRow = (n                         ) => {
      const t = P.nets[n.key] || {}, ph = { vlan: n.vlan || undefined, cidr: n.cidr, gw: n.gw, mtu: n.mtu };   // what the plan has: typed, kept or planned
      const inp = (f                                , val        , place        , w        ) => `<input type="${f === "vlan" || f === "mtu" ? "number" : "text"}" data-id="plan" data-key="net" data-t="net" data-net="${esc(n.key)}" data-f="${f}" value="${esc(val)}" placeholder="${esc(place)}" style="width:${w}px"${t[f] !== undefined ? ` class="ovr"` : ""} aria-label="${esc(`${n.name} ${n.scope} ${f}`)}">`;
      return `<tr data-row="${esc(n.key)}"><td>${esc(n.siteName)}</td><td><b>${esc(n.name)}</b><br><span class="hint">${esc(n.scope)}${n.rack ? ` · ${esc(n.rack)}` : ""}${n.stretched ? " · stretched" : ""}</span></td><td class="n">${nf(n.need)}<br><span class="hint">/${n.prefix}</span></td>
        <td>${inp("vlan", t.vlan ? String(t.vlan) : "", ph.vlan ? String(ph.vlan) : "", 76)}</td><td>${inp("cidr", t.cidr || "", ph.cidr || "a.b.c.d/nn", 130)}</td><td>${inp("gw", t.gw || "", ph.gw || "", 110)}</td><td>${inp("mtu", t.mtu ? String(t.mtu) : "", String(ph.mtu), 70)}</td></tr>`;
    };
    const edges = out.bgp;
    // each site's own DNS and NTP servers (also on the Sites card), shown here when there's more than one site
    const hs = hostSites(v.d), many = hs.length > 1, allOwn = (k               ) => hs.every(st => st[k]);
    return frame("ipplan", "IP and DNS plan", head, `
      <div class="grid">
        ${selectIn("Networks", "plan", "mode", P.mode, [["auto", "Plan it for me"], ["manual", "I'll enter it"]], { tip: "Plan it for me: every subnet, VLAN and gateway you don't type is carved from the site's address block. Values you type always stay." })}
        ${many ? textIn("Default DNS servers", "plan", "dns", P.dns, { placeholder: allOwn("dns") ? "Each site has its own" : "10.0.0.10, 10.0.0.11", max: 120, tip: "For sites without their own (below). VCF takes at most two; the first is the primary." })
          : textIn("DNS servers", "plan", "dns", P.dns, { placeholder: "10.0.0.10, 10.0.0.11", max: 120, tip: "At most two; the first is the primary. Two are recommended." })}
        ${many ? textIn("Default NTP servers", "plan", "ntp", P.ntp, { placeholder: allOwn("ntp") ? "Each site has its own" : "10.0.0.20 or ntp.acme.com", max: 160, tip: "For sites without their own (below). Two are recommended." })
          : textIn("NTP servers", "plan", "ntp", P.ntp, { placeholder: "10.0.0.20 or ntp.acme.com", max: 160, tip: "Two are recommended." })}
        ${textIn("DNS domain", "plan", "domain", P.domain, { placeholder: "acme.com", max: 120 })}
        ${(() => { const SZ = { ...newPlan().sizes, ...(P.sizes || {}) }, sz = (lo        , hi        ) => Array.from({ length: hi - lo + 1 }, (_, i) => [lo + i, `/${lo + i} (${(2 ** (32 - lo - i) - 2).toLocaleString("en-US")} addresses)`]                    );
          return selectIn("Smallest subnet", "plan", "sizes.smallest", SZ.smallest, sz(SZ.largest, 29), { t: "int", tip: "No planned network gets less than this. Each subnet gets room for twice today's addresses, because VCF can't change an infrastructure subnet's mask later (VCF-NET-RCMD-IPA-001)." })
            + selectIn("Largest subnet", "plan", "sizes.largest", SZ.largest, sz(16, SZ.smallest), { t: "int", tip: "No planned network gets more than this, unless it needs more today. Host networks are one per domain at each site (per rack with Layer 3 at the leaf), so they're sized for every host in the domain. Uplinks stay /28 and the distributed transit gateway /24." }); })()}
        ${selectIn("VCF management network", "plan", "vcfNet", P.vcfNet, [["separate", "Its own network"], ["vm", "On VM management"]], { tip: "VCF Operations, the fleet and instance management services, Identity Broker and VCF Automation sit on the VCF management network. Its own network is what the Planning and Preparation Workbook lays out; sharing VM management saves a VLAN." })}
      </div>
      ${many ? `<div class="grid">${hs.map(st => textIn(`${st.name}: DNS servers`, st.id, "dns", st.dns || "", { placeholder: P.dns ? `Default: ${P.dns}` : "10.0.0.10, 10.0.0.11", max: 120, aria: `${st.name} DNS servers` })
        + textIn(`${st.name}: NTP servers`, st.id, "ntp", st.ntp || "", { placeholder: P.ntp ? `Default: ${P.ntp}` : "10.0.0.20 or ntp.acme.com", max: 160, aria: `${st.name} NTP servers` })).join("")}</div>` : ""}
      ${out.missing.length ? `<p class="hint" style="margin:0;color:var(--warn)">Still needed before deployment: ${esc(out.missing.join(", "))}.</p>` : ""}
      <h3 class="sub" style="margin:0">DNS names${tip("Tokens: {customer} {env} {component} {location} {domain} {rack} {n} {node}. The separator goes between tokens that sit next to each other. {env} comes from each domain, {location} from each site's DNS code (the fleet code for fleet-wide components), {domain} is m01 for a management domain and w01, w02 for workload domains, {rack} is r01, r02 for ESX hosts, and {node} is a, b, c for appliances with several nodes.")}</h3>
      <div class="grid">
        <span class="span2">${textIn("Naming pattern", "plan", "pattern", P.pattern, { max: 120 })}</span>
        ${selectIn("Separator", "plan", "sep", P.sep, [["", "None"], ["-", "Hyphen"]])}
        ${selectIn("Number digits", "plan", "digits", P.digits, [[1, "1, 2, 3"], [2, "01, 02"], [3, "001, 002"]], { t: "int" })}
        ${P.pattern.includes("{customer}") ? textIn("Customer", "plan", "customer", P.customer, { placeholder: "acme", max: 20 }) : ""}
        ${P.pattern.includes("{location}") ? textIn("Fleet code", "plan", "fleetCode", P.fleetCode, { placeholder: "flt", max: 12, tip: "Stands in for {location} on fleet-wide components (VCF Operations, fleet management services, Identity Broker, License Server), which serve every site." }) : ""}
      </div>
      ${(() => { const cur = namingOf(P);
        // switch conventions either way; Custom is what any edit to the pattern or a short name makes (switching away asks first)
        const opt = (id        , label        , title        ) => `<button type="button" data-act="plan:naming" data-preset="${id}" aria-pressed="${cur === id}" title="${esc(title)}">${esc(label)}</button>`;
        return `<div class="seg" role="group" aria-label="Naming"><span class="k">Naming</span>${opt("simple", "Simple", "The starting convention: {customer}{env}{component}{n}, for example acmevcenter1")}${opt("broadcom", "Broadcom's", "The convention in Broadcom's Planning and Preparation Workbook: sfo-m01-vc01, sfo-m01-nsx01a, flt-ops01a, sfo01-m01-r01-esx01")}<button type="button" disabled aria-pressed="${cur === "custom"}" title="Any edit to the pattern or a short name">Custom</button></div>
          <p class="hint" style="margin:-6px 0 0">${cur === "broadcom" ? "As in the Planning and Preparation Workbook. Set each site's DNS code (sfo, sfo01) to match." : cur === "custom" ? "Your own pattern or short names. Pick Simple or Broadcom's to switch back (it asks first)." : "Edit the pattern or a short name to make your own."}</p>`; })()}
      <p class="hint" style="margin:0">For example: ${pv.map(esc).join(", ")}${esx ? `, ${esc(esx.fqdn)}` : ""}.</p>
      <div class="grid"><span class="span2">${textIn("Object name prefix", "plan", "objPattern", P.objPattern, { placeholder: "{location}-{domain}", max: 80, tip: "Starts the names of the objects VCF builds: domain, datacenter, cluster, datastores, distributed switches and distributed port groups, Edge clusters and Tier-0 gateways. Tokens: {customer} {env} {location} {domain}, joined with hyphens." })}</span></div>
      ${(() => { const o = out.objects, pick = (k        ) => o.find(x => x.kind === k)?.name; const ex = [pick("Cluster"), pick("Datastore (principal)"), o.find(x => x.kind === "Distributed port group")?.name].filter(Boolean); return ex.length ? `<p class="hint" style="margin:0">Objects: ${ex.map(x => esc(x )).join(", ")}. The IP and DNS plan panel lists them all.</p>` : ""; })()}
      ${P.pattern.includes("{env}") ? `<div class="grid">${doms.map(x => textIn(`${domLabel(v.d, x.f, x.ii, x.dm)}: environment`, x.dm.id, "env", x.dm.env || "", { placeholder: x.dm.kind === "mgmt" ? "mgmt" : "prod", max: 12, tip: `What {env} becomes in this domain's DNS names, for example prod, dev or mgmt.` })).join("")}</div>` : ""}
      ${fold("ipplan:names", `<span class="hint">Component short names</span>`, () => shortNames(P.names, out.addrs), { cls: "plannames" })}
      ${L.topology === "l3" ? `<div class="grid">${selectIn("VLAN IDs per rack", "plan", "vlanPerRack", P.vlanPerRack, [["same", "The same IDs in every rack"], ["unique", "Unique IDs for each rack"]], { tip: "With Layer 3 at the leaf a VLAN only matters inside its rack: the same IDs keep switch configurations alike; unique IDs make a VLAN traceable to its rack." })}<p class="hint span2" style="margin:0;align-self:end">For one VLAN and subnet shared by every rack, set Host networks to "The same VLANs and subnets in every rack" for the site in Sites and network, or tick "Same networks across its racks" on a cluster in Fleet design.</p></div>` : ""}
      ${o.grid ? "" : edges.length ? `<h3 class="sub" style="margin:0">BGP${tip("Each Edge cluster's Tier-0 peers with both top-of-rack switches over its two uplink VLANs, with BFD. Set the ASNs in the NSX card (NSX side) and Sites and network (top-of-rack side).")}</h3>
        <div class="tablewrap"><table><thead><tr><th>Tier-0</th><th class="n">NSX ASN</th><th class="n">Peer ASN</th><th>Peers</th></tr></thead><tbody>${edges.map(b => `<tr><td>${esc(b.t0)}</td><td class="n">${b.asn}</td><td class="n">${b.peerAsn}</td>
          <td class="hint">${esc([b.torA, b.torB].filter(Boolean).join(", ") || "from the uplink subnets")}</td></tr>`).join("")}</tbody></table></div>` : ""}
      ${o.grid ? "" : fold("ipplan:nets", `<b>Networks</b> <span class="hint">· ${out.nets.length} · ${out.nets.filter(n => n.cidr).length} with a subnet${Object.keys(P.nets).length ? ` · ${Object.keys(P.nets).length} typed` : ""}${Object.keys(P.kept).length ? " · planned values kept" : ""}</span>`, () => `
        <div class="tablewrap"><table><thead><tr><th>Site</th><th>Network</th><th class="n">IPs</th><th>VLAN</th><th>Subnet</th><th>Gateway</th><th>MTU</th></tr></thead>${vbody("ipplan:nets", out.nets.map(netRow), 7, 62)}</table></div>
        <p class="hint" style="margin:4px 0 0">Grey values are planned; type over any of them. The gateway is the first address; the next two are kept for the top-of-rack pair.</p>`, { cls: "plannets" })}
      <div class="row" style="gap:8px;flex-wrap:wrap">${P.mode === "auto" ? button(Object.keys(P.kept).length ? "Keep these values (again)" : "Keep these values", { "data-act": "plan:keep", title: "Fix today's planned values, so later design changes don't move them" }) : ""}${Object.keys(P.kept).length ? button("Let the planner update them", { "data-act": "plan:release" }, "link") : ""}
        <span class="hint">Planned values follow the design until you keep them.</span></div>`);
  },
};
/** The card without its networks and BGP tables: the settings, naming and "keep" row, for the desktop app's grid page. */
export const ipplanSettings = (v      ) => (ipplan.render                                               )(v, { grid: true });

/** The component short names: a field each, the first name it makes in this design under it, and a note where two components share a
 *  short name (Broadcom's convention gives the NSX Manager cluster and its nodes the same one: nsx01, then nsx01a, nsx01b, nsx01c). */
function shortNames(names                        , addrs            )         {
  const eff = (k        ) => (names[k] || NAME_DEFAULTS[k]).toLowerCase(), first = new Map                ();
  for (const a of addrs) if (a.comp && a.fqdn && !first.has(a.comp)) first.set(a.comp, a.fqdn.split(".")[0]);
  const word = (k        ) => (NAME_INFO[k] || [k])[0];
  return `<div class="grid" style="margin-top:8px">${Object.entries(NAME_DEFAULTS).map(([k, dflt]) => {
    const same = Object.keys(NAME_DEFAULTS).filter(o => o !== k && eff(o) === eff(k)), ex = first.get(k);
    const pair = same.length && [k, ...same].every(x => x === "nsxNode" || x === "nsxVip") ? `Broadcom's convention gives the NSX Manager cluster and its nodes one short name: the cluster address takes ${eff("nsxVip")}01, and each node adds a letter (${eff("nsxNode")}01a, ${eff("nsxNode")}01b, ${eff("nsxNode")}01c).`
      : same.length && [k, ...same].every(x => x === "gm" || x === "gmVip") ? `The Global Manager cluster and its nodes share a short name: the cluster address has none, and each node adds a letter.`
      : same.length ? `Shares the short name ${eff(k)} with ${same.map(word).join(", ")}. The IP and DNS plan flags any name the two end up sharing.` : "";
    const note = [ex ? `For example: ${esc(ex)}` : "Not in this design yet", same.length ? `same as ${esc(same.map(word).join(", "))}${tip(pair)}` : ""].filter(Boolean).join(" · ");
    return `<div>${textIn(word(k), "plan", `names.${k}`, names[k] || "", { placeholder: dflt, max: 20, tip: `${(NAME_INFO[k] || ["", ""])[1]} Its short name is what {component} becomes in its DNS name (empty: ${dflt}).` })}<span class="hint" style="display:block;margin-top:2px">${note}</span></div>`;
  }).join("")}</div>`;
}
