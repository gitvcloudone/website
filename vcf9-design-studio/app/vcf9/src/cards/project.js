// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Project: who the design is for, notes, and the design file (save, open, start again).
                                     
import { frame, textIn, button, esc } from "../ui.js";

export const project       = {
  id: "project", title: "Project",
  render: (v) => frame("project", "Project", `<span class="row" style="gap:10px;align-items:center"><span class="hint" id="filemsg" role="status"></span>${button("Start new design", { "data-act": "project:new" })}</span>`,
    `<div class="grid">${textIn("Customer", "project", "customer", v.d.project.customer, { placeholder: "Customer name" })}
      <label class="f">VCF version<select disabled aria-label="VCF version"><option>VCF ${esc(v.d.project.version)}</option></select></label></div>
    <label class="f">Notes<textarea rows="2" data-id="project" data-key="notes" data-t="str" maxlength="4000" placeholder="Assumptions and requirements for this design">${esc(v.d.project.notes)}</textarea></label>
    <div class="row" style="gap:8px;flex-wrap:wrap">${button("Save design file", { "data-act": "project:save" })}${button("Open design file", { "data-act": "project:open" })}<input type="file" id="openfile" accept=".json,application/json" hidden>
      <span class="hint">The design is kept in this browser as you work. A design file moves it to another browser or person.</span></div>`),
};
