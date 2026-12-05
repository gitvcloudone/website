// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Sizing policy: the global policy (fleets, domains and clusters can assign their own in Fleet design) and the average VM the capacity
// is counted in. Policies come from assets/policies.js (the built-ins shared with the EVS designer, and the user's own).
                                           
import { frame, numIn, selectIn, esc, tip } from "../ui.js";
import { POLICY_DEFAULTS } from "../design.js";

/** Each policy value: label, unit and a one-line why. */
export const POLICY_FIELDS                                                            = [
  { k: "cpuRatio", label: "vCPU per physical core", step: 0.5, tip: "Workload vCPU per physical core. 4:1 is a common general-purpose starting point; databases use 1:1 or 2:1." },
  { k: "cpuUtil", label: "CPU utilization (%)", step: 5, tip: "How busy each vCPU is on average. 100% sizes on allocated vCPU." },
  { k: "htWeight", label: "Hyper-threading credit (%)", step: 5, tip: "Extra effective CPU credited for hyper-threads. 0 counts physical cores only." },
  { k: "cpuHeadroom", label: "CPU headroom (%)", step: 5, tip: "CPU kept free on every host." },
  { k: "ramRatio", label: "Memory overcommit (vRAM : RAM)", step: 0.05, tip: "1 means no overcommit: every GiB of VM memory is backed by host memory." },
  { k: "memUtil", label: "Memory utilization (%)", step: 5, tip: "Share of VM memory that's in use. 100% sizes on allocated memory." },
  { k: "memReserve", label: "Host memory reserve (%)", step: 1, tip: "Host memory kept back for ESX, before the fill target." },
  { k: "memFill", label: "Memory fill target (%)", step: 5, tip: "How full each host's usable memory may get." },
  { k: "vmOverhead", label: "VM memory overhead (%)", step: 1, tip: "Per-VM memory overhead on top of its configured memory." },
  { k: "growth", label: "Growth (%)", step: 5, tip: "Growth over the design's term: each VM needs this much more, so fewer fit." },
  { k: "haSpare", label: "Spare hosts per cluster (HA)", step: 1, tip: "Hosts held back in every cluster for vSphere HA (N+1 is one). Their drives also hold the vSAN rebuild reserve." },
  { k: "vsanSlack", label: "vSAN free space reserve (%)", step: 5, tip: "vSAN capacity kept free for operations." },
  { k: "compression", label: "Space efficiency ratio", step: 0.05, tip: "vSAN ESA compression: 1.25 means 1.25 TiB of data per TiB stored." },
];
const PROT                     = [["auto", "Auto (RAID-5 at 3-5 hosts, RAID-6 at 6+)"], ["raid1", "RAID-1 (FTT=1)"], ["raid5", "RAID-5 (FTT=1)"], ["raid6", "RAID-6 4+2 (FTT=2)"]];

export function edited(v      ) {
  const p = v.lib.list().find(x => x.id === v.d.policy.id);
  return !!p && Object.keys(POLICY_DEFAULTS).some(k => String(p.values[k]) !== String(v.d.policy.values[k]));
}

export const policy       = {
  id: "policy", title: "Sizing policy",
  render: (v) => {
    const P = v.d.policy, list = v.lib.list(), known = list.some(p => p.id === P.id), note = list.find(p => p.id === P.id)?.note;
    const pick = `<label class="f" style="max-width:320px">Global policy<select data-id="policy" data-key="policy" data-t="policy" aria-label="Global sizing policy">
      ${known ? "" : `<option value="${esc(P.id)}" selected>${esc(P.name)} (as saved)</option>`}
      <optgroup label="Built-in">${list.filter(p => p.builtin).map(p => `<option value="${esc(p.id)}"${p.id === P.id ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</optgroup>
      ${list.some(p => !p.builtin) ? `<optgroup label="Your policies">${list.filter(p => !p.builtin).map(p => `<option value="${esc(p.id)}"${p.id === P.id ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</optgroup>` : ""}</select></label>`;
    const val = (k        ) => P.values[k]          ;
    const grid = POLICY_FIELDS.map(f => numIn(f.label, "policy", `set.${f.k}`, val(f.k), { step: f.step, tip: f.tip, t: f.k === "haSpare" ? "int" : "num" })).join("")
      + selectIn("vSAN storage policy", "policy", "set.protection", String(P.values.protection), PROT, { tip: "vSAN ESA protection. An assigned policy's RAID-6 never forces 6 hosts: a smaller cluster uses RAID-5 and the checks say so." });
    const a = v.d.avgVm;
    return frame("policy", "Sizing policy", `<span class="hint">Fleets, domains and clusters can use their own in Fleet design</span>`,
      `<div class="row" style="gap:12px;align-items:end;flex-wrap:wrap">${pick}<span class="hint" style="padding-bottom:8px">${esc(P.name)}${edited(v) ? ", edited" : ""}${note ? ` · ${esc(note)}` : ""}</span></div>
      <details class="polvals"><summary class="hint">Policy values</summary><div class="grid" style="margin-top:8px">${grid}</div></details>
      <h3 class="sub">Average VM${tip("The capacity figures count VMs of this size: how many average VMs fit after management, HA and the policy.")}</h3>
      <div class="grid">${numIn("vCPU", "avgVm", "vcpu", a.vcpu, { min: 1, max: 768, step: 1 })}${numIn("RAM (GiB)", "avgVm", "ram", a.ram, { min: 0.5, step: 1 })}${numIn("Storage (GiB)", "avgVm", "stor", a.stor, { min: 0, step: 10 })}</div>`);
  },
};
