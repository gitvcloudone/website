// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Avi Load Balancer: a 3-node controller cluster per instance, and the Service Engines on the cluster picked for them (else the first
// workload cluster of the first instance), reserved 1:1.
import { ADDON } from "../knowledge.js";
                                          
                                        

export const avi        = {
  id: "avi", name: "Avi Load Balancer",
  instance: ({ s, item, cl }) => { if (s.aviOn) item(cl, `Avi Controller (${s.aviCtl})`, ADDON.aviCtl[s.aviCtl] || ADDON.aviCtl.small, 3, "addon"); },
  fleet: ({ s, item, instances, byId, mgmtCl }) => {
    if (!s.aviOn) return;
    const i0 = instances[0], fallback = i0 ? ((i0.wlds.find(d => d.clusters.length) || {}                   ).clusters || [])[0] || mgmtCl(i0) : null;
    const cl = byId.has(s.aviSeOn) ? byId.get(s.aviSeOn) .c : fallback;
    item(cl, `Avi Service Engines (${s.aviSeSize} vCPU)`, ADDON.aviSe[s.aviSeSize] || ADDON.aviSe[2], Math.max(0, Math.round(s.aviSe)), "addon", 1);
  },
};
