// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Network: the physical fabric the hosts connect to. Topology (VCF 9.1 physical network design), hosts per rack, dedicated NSX Edge
// racks and two sites. The drawing and its checks are in the Network panel on the right (network.ts).
                                     
import { frame, selectIn, numIn, checkIn, esc, tip } from "../ui.js";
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
        ${selectIn("Sites", "network", "twoSites", N.twoSites, [["auto", `Auto (${L.sites.length > 1 ? "two sites: a cluster is stretched" : "one site"})`], ["off", "One site"], ["on", "Two sites"]], { tip: "Two sites: stretched clusters put half their hosts in each, with a witness at a third site." })}
      </div>
      <div class="row" style="gap:16px">${checkIn("Dedicated NSX Edge racks", "network", "edgeRacks", N.edgeRacks, { title: "Clusters that run NSX Edges get racks of their own" })}</div>
      <p class="hint" style="margin:0">${esc(L.label)}: ${esc(L.tradeoff)}</p>`);
  },
};
