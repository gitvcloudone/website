// Sizing policies for the vCloudOne designers (Amazon EVS Advanced Designer, VMware Cloud on AWS Advanced Designer, and VCF Design
// Studio later). Roadmap step 3 (docs/designer-roadmap.md).
//
// A policy is a named, full set of sizing values: applying one replaces every value of the Sizing policy card. Each designer has its own
// built-in list (EVS and VCF share one; VMC matches Broadcom's VMware Cloud Sizer workload types). Built-ins are read-only and versioned:
// a design records the version it used, and an update to a built-in never changes a saved design's numbers until the user applies it.
// Custom policies live in one browser library shared by every designer on this site, and move between browsers as a file.
// Every value says where it comes from: a published source (with the date it was checked) or a vCloudOne choice.
(function () {
  "use strict";
  const CHECKED = "2026-12-01";
  const SRC = {
    sqlvcf: { text: "Broadcom: Architecting Microsoft SQL Server on VMware Cloud Foundation", url: "https://www.vmware.com/docs/architecting-mssql-vcf" },
    oracle: { text: "Broadcom: Oracle Databases on VMware Best Practices Guide", url: "https://vmware.com/docs/vmware-oracle-databases-on-vmware-best-practices-guide" },
    sizer: { text: "Broadcom VMware Cloud Sizer v5.7.1 defaults (/api/vmc-sizer/v5/defaults)", url: "https://vmc.vmware.com/sizer/home" },
    sizerVdi: { text: "Fitted to Broadcom VMware Cloud Sizer VDI results (i4i, Instant and Full Clone, measured 29 Nov 2026)", url: "https://vmc.vmware.com/sizer/home" },
    esaRaid: { text: "Broadcom: RAID-5/6 with the performance of RAID-1 on the vSAN Express Storage Architecture", url: "https://blogs.vmware.com/cloud-foundation/2022/09/02/raid-5-6-with-the-performance-of-raid-1-using-the-vsan-express-storage-architecture/" },
    esaAuto: { text: "Broadcom: auto-policy management with the vSAN ESA", url: "https://blogs.vmware.com/cloud-foundation/2023/03/20/auto-policy-management-capabilities-with-the-esa-in-vsan-8-u1/" },
    designer: { text: "This designer's defaults (VCF best practice, see its method notes)" },
  };
  // A built-in is its designer's General purpose values plus these overrides. why: one line per changed value; vc: values that are
  // vCloudOne choices rather than a published figure.
  const EVS = [
    { id: "general", name: "General purpose", version: 1, set: {}, tierMode: "allowed", src: ["designer", "esaAuto"],
      note: "The designer's defaults: 4 vCPU per physical core, RAM 1:1 filled to 90%, N+1, vSAN ESA Auto policy." },
    { id: "broadcom", name: "Broadcom sizer method", version: 1, tierMode: "allowed", src: ["sizer"],
      set: { cpuRatio: 4, cpuUtil: 30, htWeight: 25, cpuHeadroom: 15, ramRatio: 1.25, memUtil: 100, memFill: 100, vmOverhead: 0, maxVmsHost: 200, acFullHost: true, mgmtCpuRatio: 1, vsanSlack: 20 },
      note: "Broadcom VMware Cloud Sizer's method: 4 vCPU per core at 30% CPU utilization, 25% hyper-threading credit, 15% CPU headroom, 1.25:1 memory, 200 VMs per host." },
    { id: "vdi", name: "VDI", version: 1, tierMode: "allowed", src: ["sizerVdi", "esaRaid"], vc: ["haSpare", "protection"],
      set: { cpuRatio: 4.8, cpuUtil: 100, ramRatio: 1, vmOverhead: 0, memFill: 90, haSpare: 1, protection: "raid5" },
      note: "Desktops: 4.8 vCPU per core at full vCPU, no memory overcommit, N+1 (Broadcom's sizer reserves none; N+1 leaves desktops somewhere to restart), RAID-5." },
    { id: "dbprod", name: "Database production", version: 1, tierMode: "off", src: ["sqlvcf", "oracle", "esaRaid"], vc: ["cpuHeadroom", "protection"],
      set: { cpuRatio: 1, htWeight: 0, cpuHeadroom: 20, cpuUtil: 100, ramRatio: 1, memUtil: 100, memFill: 90, vmOverhead: 3, haSpare: 1, protection: "raid6" },
      note: "SQL Server and Oracle production: vCPUs no more than physical cores, CPU kept to 80% busy, memory 1:1 sized as fully reserved, N+1, RAID-6, no memory tiering." },
    { id: "dbnonprod", name: "Database non-production", version: 1, tierMode: "allowed", src: ["sqlvcf", "oracle", "esaRaid"], vc: ["protection"],
      set: { cpuRatio: 2, htWeight: 0, cpuHeadroom: 0, cpuUtil: 100, ramRatio: 1, memUtil: 100, haSpare: 1, protection: "raid5" },
      note: "Non-production databases: 2 vCPU per physical core (supported with testing and monitoring), memory 1:1, N+1, RAID-5." },
    { id: "conservative", name: "Conservative", version: 1, tierMode: "allowed", src: ["designer"], vc: ["protection"],
      set: { cpuRatio: 3, htWeight: 0, cpuHeadroom: 0, memReserve: 8, memFill: 90, ramRatio: 1, vsanSlack: 25, haSpare: 1, protection: "raid6" },
      note: "More headroom: 3 vCPU per physical core, 8% host memory reserve, 25% vSAN free space, RAID-6." },
  ];
  // VMC: Broadcom VMware Cloud Sizer's workload types. Its database types use the same CPU and memory values as General Purpose and
  // differ only in their I/O profile, which these designers don't size on, so they size the same here.
  const VMC = [
    { id: "vmc-general", name: "General Purpose", version: 1, set: {}, src: ["sizer"], note: "Broadcom VMware Cloud Sizer's defaults." },
    { id: "vmc-oracle", name: "Databases - Oracle", version: 1, set: {}, src: ["sizer"], note: "Same values as General Purpose, as in Broadcom's sizer (it differs only in I/O profile: 8 KB, 80/20)." },
    { id: "vmc-sql", name: "Databases - Microsoft SQL Server", version: 1, set: {}, src: ["sizer"], note: "Same values as General Purpose, as in Broadcom's sizer (it differs only in I/O profile)." },
    { id: "vmc-vdi-full", name: "VDI - Full Clone", version: 1, set: { cpuRatio: 4.8, cpuUtil: 100, ramRatio: 1, vmOverhead: 0, memFill: 90, haSpare: 0 }, src: ["sizerVdi"], note: "Fitted to Broadcom's sizer VDI results: 4.8 vCPU per core at full vCPU, no memory overcommit, no HA host (as Broadcom)." },
    { id: "vmc-vdi-instant", name: "VDI - Instant Clone", version: 1, set: { cpuRatio: 4.8, cpuUtil: 100, ramRatio: 1, vmOverhead: 0, memFill: 90, haSpare: 0 }, src: ["sizerVdi"], note: "As VDI - Full Clone (Broadcom's sizer gives the same hosts for both)." },
  ];
  const BUILTIN = { evs: EVS, vcf: EVS, vmc: VMC };

  // Full values of a built-in for a designer: its General purpose values (the designer's defaults) plus the policy's own
  function full(p, base, keys) {
    const v = {}; for (const k of keys) v[k] = k in p.set ? p.set[k] : base[k];
    return v;
  }
  function builtins(tool, base, keys) {
    return (BUILTIN[tool] || []).map(p => ({ ...p, builtin: true, values: full(p, base, keys), tierMode: p.tierMode || "allowed",
      sources: (p.src || []).map(id => ({ ...SRC[id], checked: CHECKED })), choices: p.vc || [] }));
  }

  // The browser library: custom policies from every designer on this site
  const KEY = "vcloudone.policies.v1";
  function load() {
    try { const a = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a.map(clean).filter(Boolean) : []; } catch (e) { return []; }
  }
  function save(list) { try { localStorage.setItem(KEY, JSON.stringify(list.map(clean).filter(Boolean))); return true; } catch (e) { return false; } }
  // a custom policy as stored: { id, name, values, tierMode, from (designer), basedOn, created }
  function clean(p) {
    if (!p || typeof p !== "object" || typeof p.name !== "string" || !p.name.trim() || !p.values || typeof p.values !== "object") return null;
    const values = {};
    for (const [k, v] of Object.entries(p.values)) if (/^[A-Za-z]\w{0,30}$/.test(k) && (typeof v === "number" ? isFinite(v) : typeof v === "boolean" || (typeof v === "string" && v.length < 40))) values[k] = v;
    return { id: typeof p.id === "string" && /^c-[\w-]{1,40}$/.test(p.id) ? p.id : "c-" + Math.random().toString(36).slice(2, 10),
      name: p.name.replace(/\s+/g, " ").trim().slice(0, 60), values, tierMode: ["off", "allowed", "on"].includes(p.tierMode) ? p.tierMode : "allowed",
      from: typeof p.from === "string" ? p.from.slice(0, 10) : "", basedOn: typeof p.basedOn === "string" ? p.basedOn.slice(0, 60) : "", created: typeof p.created === "string" ? p.created.slice(0, 10) : "" };
  }
  function add(p) { const list = load(), c = clean(p); if (!c) return null; let n = c.name, i = 2; while (list.some(q => q.name === n)) n = `${c.name} (${i++})`; c.name = n; list.push(c); save(list); return c; }
  function remove(id) { save(load().filter(p => p.id !== id)); }
  // the file format: { format: "vcloudone-policies", version: 1, policies: [...] }
  function exportText(list) { return JSON.stringify({ format: "vcloudone-policies", version: 1, exported: new Date().toISOString().slice(0, 10), policies: list.map(clean).filter(Boolean) }, null, 2); }
  function importText(text) {
    let o; try { o = JSON.parse(text); } catch (e) { return { added: [], error: "That file isn't a policy file (it isn't JSON)." }; }
    const arr = o && o.format === "vcloudone-policies" && Array.isArray(o.policies) ? o.policies : Array.isArray(o) ? o : o && o.values ? [o] : null;
    if (!arr) return { added: [], error: "No policies found in that file." };
    const added = arr.map(p => add({ ...p, id: undefined })).filter(Boolean);
    return { added, error: added.length ? "" : "No valid policies in that file." };
  }

  // ---- the policy bar on a designer's Sizing policy card ----
  // o = { tool, el, S, keys, base (the designer's defaults), apply(values, policy) (sets the card and re-sizes), download(name, text),
  //       esc }. The design records S.policyId, S.policyName, S.policyVer and S.policyTier (off | allowed | on, from the policy applied).
  function mount(o) {
    const esc = o.esc || ((t) => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]));
    const all = () => [...builtins(o.tool, o.base, o.keys), ...load().map(p => ({ ...p, builtin: false }))];
    const same = (v) => o.keys.every(k => typeof v[k] === "number" || typeof o.S[k] === "number" ? Math.abs((+o.S[k] || 0) - (+v[k] || 0)) < 1e-9 : o.S[k] === v[k]);
    const cur = () => all().find(p => p.id === o.S.policyId) || null;
    function render() {
      const list = all(), c = cur(), edited = c && !same(c.values), bi = c && c.builtin && builtins(o.tool, o.base, o.keys).find(p => p.id === c.id);
      const newer = bi && +o.S.policyVer > 0 && bi.version > +o.S.policyVer;
      const opt = (p) => `<option value="${esc(p.id)}" ${c && p.id === c.id ? "selected" : ""}>${esc(p.name)}</option>`;
      o.el.innerHTML = `<div class="polbar row" style="gap:8px;align-items:center;flex-wrap:wrap">
        <label class="f" style="min-width:220px">Policy<select data-pol="pick"><option value="" ${c ? "" : "selected"}>${c ? "" : "Custom values"}</option>
          <optgroup label="Built-in">${list.filter(p => p.builtin).map(opt).join("")}</optgroup>
          ${list.some(p => !p.builtin) ? `<optgroup label="Your policies">${list.filter(p => !p.builtin).map(opt).join("")}</optgroup>` : ""}</select></label>
        <span class="hint" data-pol="state">${c ? (edited ? `${esc(c.name)}, edited` : esc(c.name)) : "Custom values"}${newer ? ` · a newer version of ${esc(c.name)} is available <button type="button" class="link" data-pol="update">Apply it</button>` : ""}</span>
        <span class="row" style="gap:10px;margin-left:auto">
          <button type="button" class="link" data-pol="saveas">Save as policy</button>
          ${c && !c.builtin ? `<button type="button" class="link" data-pol="delete">Delete</button>` : ""}
          <button type="button" class="link" data-pol="export">Export</button>
          <button type="button" class="link" data-pol="import">Import</button><input type="file" accept=".json,application/json" data-pol="file" hidden></span></div>
        <div data-pol="saverow" class="row" style="display:none;gap:8px;margin:6px 0"><input type="text" maxlength="60" data-pol="name" placeholder="Policy name, for example SQL Server prod (customer)" style="flex:1;min-width:0"><button type="button" class="ghost" data-pol="savego">Save</button><button type="button" class="link" data-pol="savecancel">Cancel</button></div>
        <p class="hint" data-pol="msg" style="margin:4px 0 0"></p>
        ${c ? `<details class="polsrc"><summary class="hint">Where these values come from</summary><p class="hint" style="margin:4px 0">${esc(c.note || (c.builtin ? "" : `Your policy${c.basedOn ? `, based on ${c.basedOn}` : ""}${c.from && c.from !== o.tool ? ` (made in the ${c.from.toUpperCase()} designer)` : ""}.`))}</p>
          ${(c.sources || []).length ? `<ul class="hint" style="margin:0 0 4px 18px">${c.sources.map(x => `<li>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.text)}</a>` : esc(x.text)}${x.checked ? ` (checked ${esc(x.checked)})` : ""}</li>`).join("")}</ul>` : ""}
          ${(c.choices || []).length ? `<p class="hint" style="margin:0">vCloudOne choice (no published figure): ${c.choices.map(esc).join(", ")}.</p>` : ""}
          ${!c.builtin ? (() => { const extra = Object.keys(c.values).filter(k => !o.keys.includes(k)); return extra.length ? `<p class="hint" style="margin:0">Not used in this designer (kept in the policy): ${extra.map(esc).join(", ")}.</p>` : ""; })() : ""}
          <p class="hint" style="margin:0">Memory tiering: ${{ off: "off (greyed out)", allowed: "allowed per cluster", on: "on" }[c.tierMode || "allowed"]}.</p></details>` : ""}`;
    }
    function use(p) { o.S.policyId = p.id; o.S.policyName = p.name; o.S.policyVer = p.builtin ? p.version : 0; o.S.policyTier = p.tierMode || "allowed"; o.apply(p.values, p); }
    const msg = (t) => { const m = o.el.querySelector('[data-pol="msg"]'); if (m) m.textContent = t; };
    o.el.addEventListener("change", (e) => {
      const t = e.target;
      if (t.dataset.pol === "pick") { const p = all().find(q => q.id === t.value); if (p) use(p); render(); }
      if (t.dataset.pol === "file" && t.files && t.files[0]) { const f = t.files[0]; f.text().then(txt => { const r = importText(txt); render(); msg(r.error || `Imported ${r.added.length} polic${r.added.length === 1 ? "y" : "ies"}: ${r.added.map(p => p.name).join(", ")}.`); }); t.value = ""; }
    });
    o.el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-pol]"); if (!b || b.tagName === "SELECT" || b.tagName === "INPUT") return;
      const row = o.el.querySelector('[data-pol="saverow"]'), c = cur();
      if (b.dataset.pol === "saveas") { row.style.display = "flex"; const n = row.querySelector("input"); n.value = c ? `${c.name} (copy)` : ""; n.focus(); }
      if (b.dataset.pol === "savecancel") row.style.display = "none";
      if (b.dataset.pol === "savego") {
        const name = row.querySelector("input").value.trim(); if (!name) { msg("Give the policy a name."); return; }
        const values = {}; for (const k of o.keys) values[k] = o.S[k];
        const p = add({ name, values, tierMode: o.S.policyTier || (c && c.tierMode) || "allowed", from: o.tool, basedOn: c ? c.name : "", created: new Date().toISOString().slice(0, 10) });
        if (!p) { msg("Couldn't save the policy (is browser storage blocked?)."); return; }
        o.S.policyId = p.id; o.S.policyName = p.name; o.S.policyVer = 0; o.apply(null, p); render(); msg(`Saved "${p.name}". It's in every vCloudOne designer in this browser; Export to move it to another.`);
      }
      if (b.dataset.pol === "delete" && c && !c.builtin) { remove(c.id); o.S.policyId = ""; render(); msg(`Deleted "${c.name}" from this browser. The values stay on this design.`); }
      if (b.dataset.pol === "export") { const list = load(); if (!list.length) { msg("No policies of your own yet: Save as policy first."); return; } o.download("vCloudOne_policies.json", exportText(list)); msg(`Exported ${list.length} polic${list.length === 1 ? "y" : "ies"}.`); }
      if (b.dataset.pol === "import") o.el.querySelector('[data-pol="file"]').click();
      if (b.dataset.pol === "update" && c) { use(c); render(); msg(`Applied the latest ${c.name}.`); }
    });
    render();
    return { render, current: cur, edited: () => { const c = cur(); return !!c && !same(c.values); } };
  }
  window.VC_POLICIES = { mount, builtins, load, save, add, remove, exportText, importText, clean, CHECKED };
})();
