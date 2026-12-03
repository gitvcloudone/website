// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Storage: the external storage systems clusters can use, as principal storage or supplemental datastores. Each is named by the user
// ("External storage" when not) on one protocol; the protocol decides how VCF builds it. Each cluster picks its principal storage (vSAN
// ESA, vSAN OSA or one of these), stretched or fault domains, and a supplemental datastore in VCF fleet design.
                                     
import { frame, textIn, selectIn, numIn, button, esc, nf, tip } from "../ui.js";
import { STORAGE_PROTOCOLS } from "../../../engine/src/knowledge.js";
import { arrayName, arraySite, arrayPorts, hostSites } from "../design.js";

export const storage       = {
  id: "storage", title: "Storage",
  render: (v) => {
    const hs = hostSites(v.d), sn = (id        ) => hs.find(s => s.id === id)?.name || "";
    const rows = v.d.arrays.map(a => {
      const u = v.r.arrays.find(x => x.id === a.id), p = STORAGE_PROTOCOLS[a.protocol], at = arraySite(v.d, a);
      const left = a.usableTiB > 0 && u ? a.usableTiB - u.needTiB : null;
      const used = u && u.clusters.length ? `${u.clusters.map(esc).join(", ")} · ${nf(u.needTiB, 1)} TiB usable needed${a.usableTiB > 0 ? ` of ${nf(a.usableTiB)}, ${left  >= 0 ? `${nf(left , 1)} TiB left` : `<span style="color:var(--crit)">${nf(-left , 1)} TiB short</span>`}` : ""}` : "not used yet";
      return `<div class="hostcard arrcard" data-array="${esc(a.id)}"><div class="row" style="justify-content:space-between;gap:8px"><b>${esc(arrayName(a))}</b>${u && u.clusters.length ? "" : button("Remove", { "data-remove": a.id }, "link")}</div>
        <div class="grid">${textIn("Name", a.id, "name", a.name, { placeholder: "External storage", max: 60 })}
          ${hs.length > 1 ? selectIn("Site", a.id, "site", at, hs.map(s => [s.id, s.name]                    ), { tip: "Where the system is. Its usable capacity serves clusters at this site; clusters elsewhere pick a system at their own site." }) : ""}
          ${selectIn("Protocol", a.id, "protocol", a.protocol, Object.entries(STORAGE_PROTOCOLS).map(([k, x]) => [k, x.label]), { tip: "NFS v3 and VMFS on Fibre Channel: VCF builds domains and clusters on them. The others are principal storage when the cluster is built in vSphere and then converged (management domain) or imported (workload domain); any of them can be a supplemental datastore." })}
          ${numIn("Usable TiB", a.id, "usableTiB", a.usableTiB, { min: 0, step: 10, tip: "What the system presents to these clusters. 0: not entered, so no capacity check." })}
          ${numIn("Data reduction", a.id, "reduction", a.reduction, { min: 1, max: 10, step: 0.1, tip: "Data stored per TiB used, for example 2 for 2:1. 1 assumes none." })}
          ${numIn(p.ip ? "Data interfaces" : "FC ports", a.id, "ports", arrayPorts(a), { min: 1, max: 32, step: 1, t: "int", tip: p.ip ? "The system's data interfaces in each IP storage network it serves (for example 2 controllers × 2 ports). The IP plan gives each an address there. 4 assumed until set." : "The system's Fibre Channel ports, half on each SAN fabric. 4 assumed until set." })}</div>
        <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><small>${hs.length > 1 ? `At ${esc(sn(at))} · ` : ""}${p.ip ? "Over the Ethernet fabric" : "On a Fibre Channel SAN (fabrics A and B)"} · ${p.vcfCreates ? "principal storage: VCF builds it" : "principal storage: build in vSphere, then converge or import"} · ${used}</small>
          ${hs.length > 1 ? `<span style="margin-left:auto">${button("Copy to another site", { "data-add": "array", "data-from": a.id, title: "The same system at the next site, with the same settings" }, "link")}</span>` : ""}</div></div>`;
    }).join("");
    const wit = v.r.witnesses.length ? `<p class="hint" style="margin:0">vSAN witness appliances at a third site: ${v.r.witnesses.map(w => `${esc(w.cluster)} (${esc(w.size)})`).join(", ")}.</p>` : "";
    return frame("storage", "Storage", `<span class="hint">vSAN ESA, vSAN OSA or external storage, per cluster in VCF fleet design${tip("Each cluster picks its principal storage. vSAN clusters can be stretched across two sites (with a witness) or use fault domains, for example one per rack. A cluster can also put a share of its VMs on a supplemental datastore.")}</span>`,
      `<h3 class="sub" style="margin:0">External storage systems</h3>${rows ? `<div class="hosts arrhosts">${rows}</div>` : `<p class="hint" style="margin:0">None yet. Hosts without local drives need one, and any cluster can use one.</p>`}
      <div class="row" style="gap:8px;align-items:center">${button("+ External storage", { "data-add": "array" })}<span class="hint">a storage system by name and protocol</span></div>${wit}`);
  },
};
