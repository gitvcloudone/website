// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Storage: the external storage systems clusters can use, as principal storage or external datastores. Each is named by the user
// ("External storage" when not) on one protocol; the protocol decides how VCF builds it. Each cluster picks its principal storage (vSAN
// ESA, vSAN OSA or one of these), stretched or fault domains, and external datastores in VCF fleet design.
import { witnessText } from "../witness.js";
                                     
import { frame, textIn, selectIn, numIn, button, esc, nf, tip } from "../ui.js";
import { STORAGE_PROTOCOLS } from "../../../engine/src/knowledge.js";
import { arrayName, arraySite, arrayPorts, hostSites, CONTROLLERS } from "../design.js";

export const storage       = {
  id: "storage", title: "Storage",
  render: (v) => {
    const hs = hostSites(v.d), sn = (id        ) => hs.find(s => s.id === id)?.name || "";
    const rows = v.d.arrays.map(a => {
      const u = v.r.arrays.find(x => x.id === a.id), p = STORAGE_PROTOCOLS[a.protocol], at = arraySite(v.d, a);
      // effective capacity: usable × data reduction; principal clusters and external datastores take from it
      const eff = u ? u.effectiveTiB : 0, left = u ? u.leftTiB : 0;
      const cap = a.usableTiB > 0 ? `<p class="effcap"><b>${nf(eff, 1)} TiB effective</b> <span class="hint">(${nf(a.usableTiB)} TiB usable × ${a.reduction}:1)</span>${u && u.usedTiB ? ` · ${nf(u.usedTiB, 1)} TiB taken · ${left >= 0 ? `<b>${nf(left, 1)} TiB left</b>` : `<b style="color:var(--crit)">${nf(-left, 1)} TiB short</b>`}` : " · all of it left"}</p>` : `<p class="effcap hint">Enter its usable TiB to see its effective capacity and what clusters take from it.</p>`;
      const used = u && u.clusters.length ? `${u.clusters.map(esc).join(", ")}${u.principalTiB ? ` · principal ${nf(u.principalTiB, 1)} TiB` : ""}${u.dsTiB ? ` · external datastores ${nf(u.dsTiB, 1)} TiB` : ""}` : "not used yet";
      return `<div class="hostcard arrcard" data-array="${esc(a.id)}"><div class="row" style="justify-content:space-between;gap:8px"><b>${esc(arrayName(a))}</b>${u && u.clusters.length ? "" : button("Remove", { "data-remove": a.id }, "link")}</div>
        <div class="grid">${textIn("Name", a.id, "name", a.name, { placeholder: "External storage", max: 60 })}
          ${hs.length > 1 ? selectIn("Site", a.id, "site", at, hs.map(s => [s.id, s.name]                    ), { tip: "Where the system is. Its usable capacity serves clusters at this site; clusters elsewhere pick a system at their own site." }) : ""}
          ${selectIn("Protocol", a.id, "protocol", a.protocol, Object.entries(STORAGE_PROTOCOLS).map(([k, x]) => [k, x.label]), { tip: "NFS v3 and VMFS on Fibre Channel: VCF builds domains and clusters on them. The others are principal storage when the cluster is built in vSphere and then converged (management domain) or imported (workload domain); any of them can hold an external datastore." })}
          ${numIn("Usable TiB", a.id, "usableTiB", a.usableTiB, { min: 0, step: 10, tip: "What the system presents before data reduction. 0: not entered, so no capacity check." })}
          ${numIn("Data reduction", a.id, "reduction", a.reduction, { min: 1, max: 10, step: 0.1, tip: "Data stored per TiB used, for example 2 for 2:1. 1 assumes none. Usable TiB times this is the effective capacity the clusters' datastores are taken from." })}
          ${selectIn("Controllers", a.id, "controllers", a.controllers || "", [["", "Not decided yet"], ...Object.entries(CONTROLLERS)], { tip: "Active/active: both controllers serve every volume, so every path carries I/O. Active/standby (ALUA): one controller owns each volume and the other takes over if it fails; hosts prefer the owner's paths. It sets the multipathing in the design document. Either way, plan each controller's load so one can carry both after a failure." })}
          ${numIn(p.ip ? "Data interfaces" : "FC ports", a.id, "ports", arrayPorts(a), { min: 1, max: 32, step: 1, t: "int", tip: p.ip ? "The system's data interfaces in each IP storage network it serves (for example 2 controllers × 2 ports). The IP plan gives each an address there. 4 assumed until set." : "The system's Fibre Channel ports, half on each SAN fabric. 4 assumed until set." })}</div>
        ${cap}<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><small>${hs.length > 1 ? `At ${esc(sn(at))} · ` : ""}${p.ip ? "Over the Ethernet fabric" : "On a Fibre Channel SAN (fabrics A and B)"} · ${p.vcfCreates ? "principal storage: VCF builds it" : "principal storage: build in vSphere, then converge or import"} · ${used}</small>
          ${hs.length > 1 ? `<span style="margin-left:auto">${button("Copy to another site", { "data-add": "array", "data-from": a.id, title: "The same system at the next site, with the same settings" }, "link")}</span>` : ""}</div></div>`;
    }).join("");
    const wit = v.r.witnesses.length ? `<p class="hint" style="margin:0">vSAN witness appliances: ${v.r.witnesses.map(w => esc(witnessText(v.d, w))).join("; ")}.</p>` : "";
    return frame("storage", "Storage", `<span class="hint">vSAN ESA, vSAN OSA or external storage, per cluster in Fleet design${tip("Each cluster picks its principal storage. vSAN clusters can be stretched across two sites (with a witness) or use fault domains, for example one per rack. A cluster can also have external datastores on a system at its site, sized in TiB and taken from that system's effective capacity.")}</span>`,
      `<h3 class="sub" style="margin:0">External storage systems</h3>${rows ? `<div class="hosts arrhosts">${rows}</div>` : `<p class="hint" style="margin:0">None yet. Hosts without local drives need one, and any cluster can use one.</p>`}
      <div class="row" style="gap:8px;align-items:center">${button("+ External storage", { "data-add": "array" })}<span class="hint">a storage system by name and protocol</span></div>${wit}`);
  },
};
