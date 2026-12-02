// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Network: the physical fabric the hosts connect to. Topology (VCF 9.1 physical network design), hosts per rack, dedicated NSX Edge
// racks and two sites. The drawing and its checks are in the Network panel on the right (network.ts).
                                     
import { frame, selectIn, numIn, checkIn, esc, tip, textIn, button } from "../ui.js";
import { layout, PHYS } from "../network.js";

export const network       = {
  id: "network", title: "Network",
  render: (v) => {
    const N = v.d.network, L = layout(v.d, v.r), T = PHYS.topologies                                     ;
    const opts                     = [["auto", `Auto (${L.auto ? L.label : L.racks <= 1 ? T.single.label : T.l3.label})`], ...Object.entries(T).map(([k, x]) => [k, x.label]                    )];
    return frame("network", "Network", `<span class="hint">Top-of-rack switches and the fabric above them${tip("VCF 9.1 describes Layer 2 campus fabrics (the same VLANs in every rack), Layer 3 leaf/spine (VLANs unique per rack) and fabrics that present VLANs across racks (BGP-EVPN). Every host connects to two top-of-rack switches.")}</span>`,
      `<div class="grid">
        ${selectIn("Topology", "network", "topology", N.topology, opts, { tip: "Auto: one rack when everything fits, else leaf/spine with Layer 3 at the leaf." })}
        ${numIn("Hosts per rack", "network", "hostsPerRack", N.hostsPerRack, { min: 2, max: 64, step: 1, t: "int", tip: "Most hosts one rack takes (power, space and switch ports)." })}
      </div>
      <div class="row" style="gap:16px">${checkIn("Dedicated NSX Edge racks", "network", "edgeRacks", N.edgeRacks, { title: "Clusters that run NSX Edges get racks of their own" })}</div>
      <p class="hint" style="margin:0">${esc(L.label)}: ${esc(L.tradeoff)}</p>
      <h3 class="sub" style="margin:0">Sites${tip("Where fleets, instances, domains and clusters are: pick a site for each in VCF fleet design (each uses its parent's unless set). Each site's address block and VLAN range feed the IP and DNS plan. A witness site holds vSAN witness appliances only.")}</h3>
      <div class="hosts arrhosts">${v.d.sites.map(s => {
        const loc = v.d.plan.pattern.includes("{location}");
        return `<div class="hostcard arrcard" data-site="${esc(s.id)}"><div class="row" style="justify-content:space-between;gap:8px"><b>${esc(s.name)}${s.witness ? ` <span class="tag">witness site</span>` : ""}</b>${button("Remove", { "data-remove": s.id }, "link")}</div>
          <div class="grid">${textIn("Name", s.id, "name", s.name, { max: 40 })}
            ${textIn("Address block", s.id, "block", s.block, { placeholder: "10.10.0.0/16", max: 20 })}
            ${s.witness ? "" : numIn("First VLAN", s.id, "vlanStart", s.vlanStart, { min: 1, max: 4094, step: 1, t: "int" }) + numIn("Last VLAN", s.id, "vlanEnd", s.vlanEnd, { min: 1, max: 4094, step: 1, t: "int" })}
            ${loc ? textIn("DNS location code", s.id, "code", s.code, { placeholder: "nyc", max: 12 }) : ""}</div></div>`;
      }).join("")}</div>
      <div class="row" style="gap:8px;flex-wrap:wrap">${button("+ Site", { "data-add": "site" })}${v.r.witnesses.length && !v.d.sites.some(s => s.witness) ? button("+ Witness site", { "data-add": "site", "data-witness": "1" }) : ""}</div>`);
  },
};
