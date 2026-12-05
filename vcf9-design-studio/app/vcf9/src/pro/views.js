// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The tabs over the right-hand side, in order: the diagrams (diagrams/index.ts) on the zoom and pan canvas, then pages of results
// panels (panels.ts); the outputs are in the header's Export menu (main.ts). A new tab is a line here: a diagram, or the panels a page shows, and an optional badge.
                                            
import { nf } from "../ui.js";
import { clusterTable, licensing, checksPanel } from "../panels.js";
import { ipGrid } from "./ipgrid.js";
import { DIAGRAMS } from "./diagrams/index.js";
                                                   

                      
                            
                                      
                                                              
                                                        
 
export const TABS        = [
  ...DIAGRAMS.map(diagram => ({ id: diagram.id, title: diagram.title, diagram })),
  { id: "clusters", title: "Clusters", panels: [clusterTable] },
  { id: "licensing", title: "Licensing", panels: [licensing] },
  { id: "ipplan", title: "IP and DNS plan", panels: [ipGrid] },
  { id: "checks", title: "Checks", panels: [checksPanel], badge: ({ r }) => {
    const crit = r.warnings.filter(w => w.lvl === "crit").length, warn = r.warnings.filter(w => w.lvl === "warn").length;
    return crit ? { t: nf(crit) } : warn ? { t: nf(warn), warn: true } : null;
  } },
];

/** The summary strip over the tabs: what the design holds, at a glance. */
export function strip({ r }      )         {
  const crit = r.warnings.filter(w => w.lvl === "crit").length, warn = r.warnings.filter(w => w.lvl === "warn").length, wld = r.clusters.filter(c => c.kind === "wld").length;
  const st = (cls        , k        , big        , sub        , tip = "") => `<div class="st ${cls}"${tip ? ` title="${tip}"` : ""}><small>${k}</small><b>${big}</b><span>${sub}</span></div>`;
  return st("hi", "VMs that fit", nf(r.vmsWld), r.vmsKept ? `${nf(r.vmsKept)} more kept for recovery` : `${r.avgVm.vcpu} vCPU · ${nf(r.avgVm.ram)} GiB each`, r.vmsKept ? `${r.avgVm.vcpu} vCPU, ${nf(r.avgVm.ram)} GiB each; recovery clusters keep room for their warm standby VMs` : "")
    + st("", "Limited by", r.limiter, "across workload clusters")
    + st("", "Hosts", nf(r.hosts), `${nf(r.clusters.length)} clusters · ${nf(wld)} for workloads`)
    + st("", "VCF cores", nf(r.lic.licCores), `${nf(r.cores)} physical · 16 per CPU minimum`)
    + st(r.lic.addOnTiB ? "bad" : "", "vSAN raw", `${nf(r.lic.rawVsan)} TiB`, r.lic.addOnTiB ? `${nf(r.lic.addOnTiB)} TiB more to license` : `${nf(r.lic.entitled)} TiB included`)
    // nothing to check before the first fleet: no "OK" on an empty design
    + (r.clusters.length ? st(crit ? "bad" : "ok", "Checks", crit ? nf(crit) : "OK", crit ? `must fix · ${warn} to review` : `${warn} to review`) : st("", "Checks", "–", "after your first fleet"));
}
