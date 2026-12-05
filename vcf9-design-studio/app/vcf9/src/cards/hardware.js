// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Hardware: the host types clusters are built from. Four templates to start (S, M, L and M without local storage), each editable, and
// any number of your own. Values come from the hardware catalogue (engine/knowledge/hardware.json): balanced memory only.
                                     
import { frame, textIn, selectIn, numIn, checkIn, button, esc, nf, tip } from "../ui.js";
import { VENDORS, NVME_TB } from "../../../engine/src/knowledge.js";
import { ramOptions, hwText } from "../../../engine/src/hardware.js";
import { TEMPLATES, ETHERNET, VSAN_NET, walk, hostTypeOf, diskless, hostU } from "../design.js";

export const hardware       = {
  id: "hardware", title: "Hardware",
  render: (v) => {
    const d = v.d, used = new Map                ();
    for (const w of walk(d)) { const h = hostTypeOf(d, w.cl); used.set(h.id, (used.get(h.id) || 0) + 1); }
    const tiles = d.hostTypes.map(h => {
      const f = VENDORS[h.vendor], n = used.get(h.id) || 0, def = h.id === d.defaultHost;
      return `<div class="hostcard hwcard" data-host="${esc(h.id)}">
        <div class="row" style="gap:8px;align-items:center;justify-content:space-between"><b>${esc(h.name)}</b>
          <label class="toggle" title="Clusters use the default host type unless they pick another"><input type="radio" name="defhost" data-id="settings" data-key="defaultHost" data-t="str" value="${esc(h.id)}"${def ? " checked" : ""}> ${def ? "Default" : "Make default"}</label></div>
        <small>${esc(hwText(h))} · ${h.nics} × ${h.nicGbps} GbE · ${hostU(h)}U${h.watts ? ` · ${nf(h.watts)} W` : ""}${diskless(h) ? " · needs external storage" : ""}</small>
        <details class="hwedit" data-host="${esc(h.id)}"><summary class="hint">Edit</summary><div class="grid hwgrid">
          ${textIn("Name", h.id, "name", h.name, { max: 60 })}
          ${selectIn("CPU", h.id, "vendor", h.vendor, Object.entries(VENDORS).map(([k, x]) => [k, x.label]))}
          ${selectIn("Sockets", h.id, "sockets", h.sockets, f.sockets.map(x => [x, String(x)]), { t: "int" })}
          ${selectIn("Cores per socket", h.id, "cores", h.cores, f.cores.map(x => [x, String(x)]), { t: "int" })}
          ${selectIn("Memory", h.id, "ramGB", h.ramGB, ramOptions(h.vendor, h.sockets).map(o => [o.gb, o.label]), { t: "int" })}
          ${numIn("NVMe drives", h.id, "nvme", h.nvme, { min: 0, max: 24, step: 1, t: "int", tip: "Data drives for vSAN ESA (and the memory tier). 0: boot devices only, so clusters of this type need external storage." })}
          ${selectIn("Drive size", h.id, "nvmeTB", h.nvmeTB, NVME_TB.map(x => [x, `${x} TB`]), { t: "num" })}
          ${selectIn("Ethernet", h.id, "nic", `${h.nics}x${h.nicGbps}`, ETHERNET.map(([a, b]) => [`${a}x${b}`, `${a} × ${b} GbE${b < VSAN_NET.esaRecommendedGbps ? " (below vSAN ESA's recommended 25 GbE)" : ""}`]), { t: "nic", tip: "Data NICs per host. Broadcom highly recommends 25 GbE or faster for vSAN ESA; 10 GbE meets its minimum." })}
          ${numIn("Height (U)", h.id, "u", hostU(h), { min: 1, max: 8, step: 1, t: "int", tip: "Rack units per server, for how many fit a rack (Sites and network). Templates: S 1U; M and L 2U; M without local storage 1U." })}
          <label class="f"><span>FC HBA ports${tip("Fibre Channel HBA ports per server, one or more to each SAN fabric. Only for clusters on Fibre Channel storage; 2 assumed there until set.")}</span><input type="number" data-id="${esc(h.id)}" data-key="hba" data-t="str" value="${h.hba ?? ""}" placeholder="2 on FC" min="0" max="8" step="1" aria-label="${esc(h.name)} FC HBA ports"></label>
          <label class="f"><span>Power (W)${tip("Optional: typical draw per server, for a rack's power budget (Sites and network). Use the vendor's power calculator for your configuration.")}</span><input type="number" data-id="${esc(h.id)}" data-key="watts" data-t="str" value="${h.watts ?? ""}" placeholder="Not set" min="50" max="5000" step="10" aria-label="${esc(h.name)} power"></label>
        </div>${checkIn("Hyper-threading", h.id, "ht", h.ht)}</details>
        <div class="row" style="gap:12px;align-items:center;flex-wrap:wrap">
          <span class="hint">${nf(h.sockets * h.cores)} cores${h.cores < 16 ? `, licensed as ${nf(h.sockets * 16)} (16 per CPU minimum)` : ""} · ${n ? `${n} cluster${n === 1 ? "" : "s"}` : "not used"}</span>
          <span class="row" style="gap:10px;margin-left:auto">${button("Copy", { "data-add": "hostType", "data-from": h.id }, "link")}${n || d.hostTypes.length === 1 ? "" : button("Remove", { "data-remove": h.id }, "link")}</span></div>
      </div>`;
    }).join("");
    const add = `<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><select id="addtmpl" style="width:auto;max-width:200px" aria-label="Template for a new host type">${Object.entries(TEMPLATES).map(([k, t]) => `<option value="${esc(k)}">${esc(t.name)}</option>`).join("")}</select>${button("+ Host type", { "data-add": "hostType", "data-template-from": "addtmpl" })}<span class="hint">Starts from the template; change anything to match your servers.</span></div>`;
    return frame("hardware", "Hardware", `<span class="hint">Every host in a cluster is one type</span>`, `<div class="hosts hwhosts">${tiles}</div>${add}`);
  },
};
