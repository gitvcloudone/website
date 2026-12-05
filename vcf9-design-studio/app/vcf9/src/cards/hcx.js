// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Migration (HCX): site pairs into this design, each with a service mesh. A pair migrates (and extends networks) from an environment
// outside the design, or from a domain in it, to a destination domain; its Interconnect and Network Extension appliances run on a
// cluster of that domain. The engine adds the appliances (vcf9/src/hcx.ts); the IP plan gives them addresses.
                                     
import { frame, textIn, selectIn, numIn, checkIn, button, esc, tip } from "../ui.js";
import { find, clName } from "../design.js";
import { hcxOf, hcxDomains, pairName, neCount } from "../hcx.js";
import { HCX9 } from "../../../engine/src/knowledge.js";

export const hcxCard       = {
  id: "hcx", title: "Migration (HCX)",
  render: (v) => {
    const d = v.d, doms = hcxDomains(d);
    const rows = hcxOf(d).map(x => {
      const nm = pairName(d, x), w = find(d, x.target), cls                     = w?.dom ? w.dom.clusters.map((c, ci) => [c.id, clName(w.fleet, w.fi, w.ii , w.dom , ci)]) : [];
      const n = 1 + neCount(x) + (x.wanOpt ? 1 : 0);
      return `<div class="hostcard drprot" data-row="${esc(x.id)}"><div class="row" style="justify-content:space-between;gap:8px"><b>${esc(nm)}</b><span class="hint">${n} appliance${n === 1 ? "" : "s"} each side</span>${button("Remove", { "data-remove": x.id, "aria-label": `Remove ${nm}` }, "link")}</div>
        <div class="grid">
          ${textIn("Name", x.id, "name", x.name || "", { placeholder: nm, max: 40 })}
          ${selectIn("From", x.id, "source", x.source, [["", "An environment outside this design"], ...doms.filter(z => z[0] !== x.target)], { tip: "Where the VMs come from. Outside the design, its HCX Manager and service mesh run there; a domain here gets its own." })}
          ${x.source ? "" : textIn("Source environment", x.id, "sourceName", x.sourceName || "", { placeholder: "vSphere 7 at the old data center", max: 60 })}
          ${selectIn("To", x.id, "target", x.target, doms, { tip: "The destination domain: its vCenter's HCX Manager runs on its instance's management cluster." })}
          ${selectIn("Service mesh cluster", x.id, "cluster", x.cluster || "", [["", `Auto (${cls[0]?.[1] || "first cluster"})`], ...cls], { tip: "Where the Interconnect, Network Extension and WAN Optimization appliances run." })}
          ${numIn("Network Extension appliances", x.id, "ne", x.ne, { min: 0, max: 16, step: 1, t: "int", tip: "One or more per distributed switch or NSX transport zone with networks to extend. 0: migration only." })}
          <span>${checkIn("Network Extension HA", x.id, "neHa", x.neHa, { title: "Each appliance gets a standby (an HA group of two), so an extended network survives an appliance failure" })}</span>
          <span>${checkIn("WAN Optimization", x.id, "wanOpt", x.wanOpt, { title: "Deduplication and compression for migration traffic over limited links: 16 vCPU, 32 GB, 172 GB" })}</span>
          ${selectIn("Service mesh uplink", x.id, "uplink", x.uplink, [["mgmt", "On the management network"], ["own", "A network of its own"]], { tip: "Shared with management (HCX Configuration 1) is simplest inside one private network. Its own uplink network (Configuration 3) separates migration traffic, for QoS or a dedicated link." })}
        </div></div>`;
    }).join("");
    return frame("hcx", "Migration (HCX)", `<span class="hint">VCF Operations HCX${tip(`Site pairs into this design. Each side runs an HCX Manager per vCenter (${HCX9.manager[0]} vCPU, ${HCX9.manager[1]} GB) and a service mesh: an Interconnect for migration (${HCX9.ix[0]} vCPU, ${HCX9.ix[1]} GB), Network Extension appliances (${HCX9.ne[0]} vCPU, ${HCX9.ne[1]} GB each) and optional WAN Optimization. Included with VCF.`)}</span>`, `
      ${rows ? `<div class="hosts drprots">${rows}</div>` : `<p class="hint" style="margin:0">No site pairs. Add one to plan migrations into this design.</p>`}
      <div class="row">${button("+ Site pair", { "data-op": JSON.stringify({ op: "add", kind: "hcx" }) })}</div>`);
  },
};
