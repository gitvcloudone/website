// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// vDefend: the Security Services Platform (installer, 3 controllers, workers plus one reserved) for each NSX Manager instance that
// protects a cluster with vDefend. Its licensing stays with the rest of licensing in fleet.ts.
import { ADDON } from "../knowledge.js";
                                        

export const vdefend        = {
  id: "vdefend", name: "vDefend",
  nsx: ({ s, item, set: n, mgmtCl }) => {
    if (s.vdefend === "off" || s.ssp === "off") return;
    if (!n.domains.some(d => d.clusters.some(c => c.vdefend))) return;
    const cl = mgmtCl(n.inst), w = ADDON.ssp[s.ssp] || 4;
    item(cl, `Security Services Platform for ${n.name} (${s.ssp}: installer)`, ADDON.sspInstaller, 1, "addon");
    item(cl, `SSP controller nodes`, ADDON.sspCtl, 3, "addon");
    item(cl, `SSP worker nodes (${w} + 1 reserved)`, ADDON.sspWorker, w + 1, "addon");
  },
};
