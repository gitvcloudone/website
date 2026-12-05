// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// NSX Federation: each federation's locations (NSX Managers in different VCF instances), its Global Manager clusters (active and
// standby) and their size. It joins instances, so with one instance it says how to get a second (Fleet design).
// The engine adds the Global Managers (vcf9/src/federation.ts); the IP plan gives them addresses.
                                     
import { frame, textIn, selectIn, esc, tip, button } from "../ui.js";
import { fedsOf, nsxManagers, gmInstances, GM_SIZES } from "../federation.js";

export const federationCard       = {
  id: "federation", title: "NSX Federation",
  render: (v) => {
    const d = v.d, M = nsxManagers(d), I = gmInstances(d), F = fedsOf(d), insts = new Set(M.map(m => m.inst.id));
    const blocks = F.map((x, k) => {
      const nm = x.name?.trim() || `Federation ${k + 1}`;
      const locs = M.map(m => `<label class="toggle"><input type="checkbox" data-id="${esc(x.id)}" data-key="member.${esc(m.domId)}" data-t="bool"${x.members.includes(m.domId) ? " checked" : ""}> ${esc(m.label)}</label>`).join("");
      return `<div class="hostcard drprot" data-row="${esc(x.id)}"><div class="row" style="justify-content:space-between;gap:8px"><b>${esc(nm)}</b><span class="hint">${x.members.length} location${x.members.length === 1 ? "" : "s"}</span><button type="button" class="link" data-remove="${esc(x.id)}" aria-label="Remove ${esc(nm)}">Remove</button></div>
        <div class="grid">
          ${textIn("Name", x.id, "name", x.name || "", { placeholder: nm, max: 40 })}
          ${selectIn("Global Manager size", x.id, "size", x.size, GM_SIZES, { tip: "The Global Manager nodes are NSX Manager appliances in the Global Manager role. Pick the form factor for the federation's scale (Broadcom: check the configuration maximums; VCF-NSX-GM-RCMD-CFG-002)." })}
          ${selectIn("Global Manager (active)", x.id, "active", x.active, [...(x.active ? [] : [["", "Choose an instance"]                    ]), ...I], { tip: "Three Global Manager nodes and a cluster address on the VM management network of this instance's management domain (VCF-NSX-GM-RCMD-CFG-001, 003, 005)." })}
          ${selectIn("Standby Global Manager", x.id, "standby", x.standby || "", [["", "None"], ...I], { tip: "A second cluster of three in another VCF instance, so global management survives losing the first (VCF-NSX-GM-RCMD-CFG-008)." })}
        </div>
        <div><span class="hint">Locations (NSX Managers; workload domains sharing one are one location)</span><div class="row" style="gap:4px 14px;flex-wrap:wrap">${locs}</div></div></div>`;
    }).join("");
    const can = insts.size >= 2;
    const empty = can ? "None. Add one to stretch networks and security across VCF instances."
      : `NSX Federation joins NSX Managers in two or more VCF instances, and this design has one. Add an instance in <a href="#card-fleet" data-goto="fleet">Fleet design</a> to federate them.`;
    return frame("federation", "NSX Federation", `<span class="hint">Global Manager and locations${tip("Joins NSX Managers in different VCF instances under one Global Manager, for gateways, segments and security that span locations. Each location needs an Edge cluster with remote tunnel endpoints (RTEPs) for stretched networks. VCF 9.1: NSX Federation.")}</span>`, `
      ${blocks ? `<div class="hosts drprots">${blocks}</div>` : `<p class="hint" style="margin:0">${empty}</p>`}
      ${can ? `<div class="row">${button("+ Federation", { "data-op": JSON.stringify({ op: "add", kind: "federation" }) })}</div>` : ""}`);
  },
};
