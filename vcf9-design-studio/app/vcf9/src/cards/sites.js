// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Sites and network: dedicated NSX Edge racks and one ToR ASN per rack for the design, then each site with its own fabric and racks
// (topology, rack size, rack kit, power, hosts per rack, racks as fault domains: VCF 9.1 physical network design; the drawing and
// its checks are in the Network panel, network.ts). Sites: the data centers or locations the design uses, defined before Fleet design picks a site for each fleet, instance, domain
// and cluster (each uses its parent's unless set). Each site has its own address block and VLAN range (the IP and DNS plan), its own
// network fabric in the drawing, and optionally its own DNS and NTP servers and first top-of-rack ASN. A witness site holds vSAN
// witness appliances only.
                                     
import { frame, numIn, esc, tip, textIn, button, selectIn, checkIn } from "../ui.js";
import { newPlan, hostSites, rackOf, hostU, walk, siteAt, hostTypeOf, kitAt, usesFc, FC_PAIR } from "../design.js";
                                                  
import { COMPONENTS, KIT_SOURCE, kitOf } from "../components/catalog.js";
import { fdSites } from "../racks.js";
import { layout, PHYS } from "../network.js";

export const sites       = {
  id: "sites", title: "Sites and network",
  render: (v) => {
    const N = v.d.network, L = layout(v.d, v.r), T = PHYS.topologies                                     , FS = fdSites(v.d);
    const P = { ...newPlan(), ...v.d.plan }, loc = P.pattern.includes("{location}") || P.objPattern.includes("{location}"), hs = hostSites(v.d);
    // host types placed at each site, for the "what fits a rack" line
    const typesAt = new Map                     (); for (const w of walk(v.d)) { const sid = siteAt(v.d, w.fleet, w.inst, w.dom, w.cl), set = typesAt.get(sid) || new Set(); set.add(hostTypeOf(v.d, w.cl).id); typesAt.set(sid, set); }
    const tiles = v.d.sites.map(s => {
      const i = hs.findIndex(x => x.id === s.id), asn = P.asn.tor + 100 * Math.max(0, i), LS = L.sites.find(x => x.id === s.id), R = rackOf(s, v.d), F = FS.get(s.id);
      const topo = selectIn("Topology", s.id, "topology", s.topology || "auto", [["auto", `Auto (${LS ? LS.label : T.single.label})`], ...Object.entries(T).map(([k, x]) => [k, x.label]                    )],
        { aria: `${s.name} topology`, cls: s.topology ? "ovr" : "", tip: "Auto: one rack is just its top-of-rack pair; more racks get leaf/spine with Layer 3 at the leaf." });
      const fdOpts                     = [["auto", `Auto (${F?.auto && F.racks ? `${F.racks} racks` : "none needed"})`], ["0", "Off"], ...Array.from({ length: 15 }, (_, k) => [String(k + 2), `${k + 2} racks`]                    )];
      const fdSel = selectIn("Racks as fault domains", s.id, "fdRacks", s.fdRacks === undefined || s.fdRacks === "auto" ? "auto" : String(s.fdRacks), fdOpts,
        { aria: `${s.name} racks as fault domains`, cls: s.fdRacks === "auto" || s.fdRacks === undefined ? "" : "ovr", tip: "Each cluster spreads its hosts evenly over these racks, and each rack is a vSAN fault domain, so losing a rack loses one fault domain. Auto: what the site's vSAN clusters need to keep their protection, with one fault domain to spare (RAID-1 or RAID-5 2+1: 4 racks; RAID-5 4+1 or RAID-6: 7). vSAN keeps one fault domain's capacity free to rebuild." });
      const fit = [...(typesAt.get(s.id) || [])].map(id => v.d.hostTypes.find(h => h.id === id) ).filter(Boolean).map(h => { const u = hostU(h), byU = Math.floor(R.free / u), byW = R.powerW && h.watts ? Math.floor(R.powerW / h.watts) : Infinity, n = Math.min(byU, byW, R.hosts || Infinity);
        return `${n} × ${h.name} (${u}U${n === byW && byW < byU ? ", power" : ""})`; });
      return `<div class="hostcard arrcard" data-site="${esc(s.id)}"><div class="row" style="justify-content:space-between;gap:8px"><b>${esc(s.name)}${s.witness ? ` <span class="tag">witness site</span>` : ""}</b>${button("Remove", { "data-remove": s.id }, "link")}</div>
        <div class="grid">${textIn("Name", s.id, "name", s.name, { max: 40 })}
          ${textIn("Address block", s.id, "block", s.block, { placeholder: "10.10.0.0/16", max: 20 })}
          ${s.witness ? "" : numIn("First VLAN", s.id, "vlanStart", s.vlanStart, { min: 1, max: 4094, step: 1, t: "int" }) + numIn("Last VLAN", s.id, "vlanEnd", s.vlanEnd, { min: 1, max: 4094, step: 1, t: "int" })}
          ${loc ? textIn("Location in DNS names", s.id, "code", s.code, { placeholder: "nyc", max: 12, tip: "A short code for this site that the naming pattern puts where it has {location}: with {customer}{location}{component}{n}, nyc gives acmenycvcenter1." }) : ""}
          ${textIn("DNS servers", s.id, "dns", s.dns || "", { placeholder: P.dns ? `As the plan: ${P.dns}` : "As the IP and DNS plan", max: 120, aria: `${s.name} DNS servers`, tip: "This site's own DNS servers. Left empty, the IP and DNS plan's servers are used." })}
          ${textIn("NTP servers", s.id, "ntp", s.ntp || "", { placeholder: P.ntp ? `As the plan: ${P.ntp}` : "As the IP and DNS plan", max: 160, aria: `${s.name} NTP servers` })}
          ${s.witness ? "" : `<label class="f"><span>First ToR ASN${tip("The top-of-rack switches' AS number at this site, counting up per rack with one ToR ASN per rack. Empty: 65000, plus 100 for each site after the first.")}</span><input type="number" data-id="${esc(s.id)}" data-key="torAsn" data-t="str" value="${s.torAsn ?? ""}" placeholder="${asn}" min="1" step="1" aria-label="${esc(s.name)} first ToR ASN"></label>`}</div>
        ${s.witness ? "" : `<h3 class="sub" style="margin:4px 0 0">Network and racks</h3><div class="grid">${topo}${hostNets(s, LS)}
          ${optNum("Rack size (U)", s.id, "rackU", s.rackU, R.u, 4, 60, `${s.name} rack size`, "Rack units per rack. Empty: 42U.")}
          ${optNum("Power per rack (kW)", s.id, "powerKw", s.powerKw, "", 1, 100, `${s.name} power per rack`, "Optional. With it set, a rack takes no more hosts than its power allows, from each host type's power figure (Hardware). Real racks often stop at power and cooling before space.")}
          ${optNum("Hosts per rack", s.id, "hostsPerRack", s.hostsPerRack, "Auto", 1, 64, `${s.name} hosts per rack`, "Empty: Auto, what fits the rack's units (and power, when set). A number caps every rack at this site.")}
          ${fdSel}</div>
          ${kitEditor(s, v.d)}
          <p class="hint" style="margin:0">${R.free}U for servers${R.budgetW ? `, ${fmtKw(R.powerW)} kW` : ""}${fit.length ? `: ${esc(fit.join(", "))} per rack` : ""}${R.hosts ? ` (capped at ${R.hosts} hosts)` : ""}. ${LS ? `${LS.racks.length} rack${LS.racks.length === 1 ? "" : "s"} here.` : ""}</p>`}</div>`;
    }).join("");
    return frame("sites", "Sites and network", `<span class="hint">Data centers and their fabric${tip("Pick a site for each fleet, instance, domain and cluster in Fleet design: each uses its parent's unless set. A workload domain can be at another site than its management domain (within 100 ms round trip). Each site gets its own network fabric and racks in the drawing. VCF 9.1 describes Layer 2 campus fabrics, Layer 3 leaf/spine and fabrics that present VLANs across racks (BGP-EVPN); every host connects to two top-of-rack switches.")}</span>`,
      `<div class="row" style="gap:16px;flex-wrap:wrap">${checkIn("Dedicated NSX Edge racks", "network", "edgeRacks", N.edgeRacks, { title: "Clusters that run NSX Edges get racks of their own" })}${L.sites.some(x => x.topology === "l3") ? checkIn("One ToR ASN per rack", "plan", "asn.perRack", P.asn.perRack, { title: "With Layer 3 at the leaf, each rack's top-of-rack pair gets its own AS number, counting up from the site's first ToR ASN" }) : ""}</div>
      <div class="hosts arrhosts">${tiles}</div>
      <div class="row" style="gap:8px;flex-wrap:wrap">${button("+ Site", { "data-add": "site" })}${v.r.witnesses.length && !v.d.sites.some(s => s.witness) ? button("+ Witness site", { "data-add": "site", "data-witness": "1" }) : ""}
        <span class="hint">${hs.length > 1 ? "Pick each fleet's site (and override it lower down) in Fleet design." : "One site: everything is there. Add a site to place fleets, domains or clusters elsewhere."}</span></div>`);
  },
};

const fmtKw = (w        ) => (Math.round(w / 100) / 10).toLocaleString("en-US");
/** A site's rack kit: what each rack holds besides servers (components/catalog.ts), one line per component, with its units and power
 *  from the catalogue unless typed. */
function kitEditor(s       , d        ) {
  const kit = kitOf(s), R = rackOf(s, d), own = !!s.kit;
  // an FC switch pair goes in each rack holding a cluster on Fibre Channel storage (unless the kit has FC switches of its own)
  const auto = !kitAt(d, s).some(k => k.kind === "fcsw") && walk(d).some(w => siteAt(d, w.fleet, w.inst, w.dom, w.cl) === s.id && usesFc(d, w.cl) && w.cl.fcSw !== false) ? [FC_PAIR] : [];
  const opts = (cur        ) => Object.values(COMPONENTS).map(c => `<option value="${c.kind}"${c.kind === cur ? " selected" : ""}>${esc(c.name)}</option>`).join("");
  const rows = kit.map((k, i) => { const c = COMPONENTS[k.kind] || COMPONENTS.other, key = `kit.${i}`;
    return `<tr data-row="kit:${esc(s.id)}:${i}"><td><select data-id="${esc(s.id)}" data-key="${key}.kind" aria-label="${esc(s.name)} rack component ${i + 1}">${opts(k.kind)}</select></td>
      <td><input type="number" data-id="${esc(s.id)}" data-key="${key}.count" data-t="int" value="${k.count}" min="0" max="20" step="1" aria-label="${esc(c.name)} per rack"></td>
      <td><input type="number" data-id="${esc(s.id)}" data-key="${key}.u" data-t="str" value="${k.u ?? ""}" placeholder="${c.u}" min="0" max="10" step="1" aria-label="${esc(c.name)} height (U)"${k.u !== undefined ? ' class="ovr"' : ""}></td>
      <td><input type="number" data-id="${esc(s.id)}" data-key="${key}.watts" data-t="str" value="${k.watts ?? ""}" placeholder="${c.watts ?? "?"}" min="0" max="20000" step="10" aria-label="${esc(c.name)} power (W)"${k.watts !== undefined ? ' class="ovr"' : ""}></td>
      <td>${button("✕", { "data-op": JSON.stringify({ op: "update", id: s.id, values: { kit: { remove: i } } }), title: `Take the ${c.name.toLowerCase()} out of the kit`, "aria-label": `Remove the ${c.name.toLowerCase()}` }, "link")}</td></tr>`; }).join("");
  return `<h3 class="sub" style="margin:4px 0 0">Rack kit${tip(`What every rack at this site holds besides its servers. Their units come off the rack before servers are placed, and their power off the rack's power budget. U and W empty: the catalogue's figures (${KIT_SOURCE})`)}</h3>
    <table class="tbl kit"><thead><tr><th>Component</th><th>Per rack</th><th>U</th><th>W</th><th></th></tr></thead><tbody>${auto.map(k => { const c = COMPONENTS[k.kind];
      return `<tr class="autokit" title="Added to each rack that holds a cluster on Fibre Channel storage, not to every rack. Add a Fibre Channel switch line of your own to put them in every rack, or to set their height, power or count."><td>${esc(c.name)} <span class="hint">(only racks with FC storage clusters)</span></td><td>${k.count}</td><td>${c.u}</td><td>${c.watts ?? "?"}</td><td></td></tr>`; }).join("")}${rows}</tbody></table>
    <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center"><select data-id="${esc(s.id)}" data-key="kit.add" aria-label="${esc(s.name)}: add a rack component" style="width:auto"><option value="" selected>+ Add a component</option>${opts("")}</select>
      ${own ? button("Default kit", { "data-op": JSON.stringify({ op: "update", id: s.id, values: { kit: { reset: true } } }), title: "Back to a ToR pair, a management switch and a patch panel" }, "link") : ""}
      <span class="hint">The rack kit takes ${R.kept}U${R.kitW ? ` and ${R.kitW.toLocaleString("en-US")} W` : ""} in each rack${R.kitUnknown ? " (a component has no power figure)" : ""}.</span></div>`;
}

/** Host networks at a site: a set per rack (Layer 3 at the leaf) or the same VLANs and subnets in every rack; a plain view of the topology */
function hostNets(s       , LS                                                    ) {
  if (!LS || LS.racks.length < 2) return "";
  const cur = LS.topology === "l3" ? "rack" : "site";
  return selectIn("Host networks", s.id, "hostNets", cur, [["rack", "A set per rack (Layer 3 at the leaf)"], ["site", "The same VLANs and subnets in every rack"]], { aria: `${s.name} host networks`,
    tip: "ESX management, vMotion, vSAN, host TEP and IP storage. A set per rack keeps each rack its own broadcast domain, with more subnets, and traffic between racks routed over the spine. The same VLANs and subnets in every rack gives fewer, larger subnets and a cluster keeps one set however its hosts spread; the fabric then carries those VLANs across racks (Layer 2, or BGP-EVPN on a Layer 3 fabric) and gateways need to be highly available across racks. Fleet design can also keep one cluster's networks shared across its racks." });
}

/** an optional number: empty clears it (the placeholder shows what applies then) */
function optNum(label        , id        , key        , val                    , ph                 , min        , max        , aria        , t        ) {
  return `<label class="f"><span>${esc(label)}${tip(t)}</span><input type="number" data-id="${esc(id)}" data-key="${key}" data-t="str" value="${val ?? ""}" placeholder="${esc(String(ph))}" min="${min}" max="${max}" step="1" aria-label="${esc(aria)}"${val !== undefined ? ' class="ovr"' : ""}></label>`;
}
