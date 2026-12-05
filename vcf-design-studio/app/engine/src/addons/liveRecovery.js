// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// VMware Live Recovery: Site Recovery (light below 1,000 protected VMs, standard from 1,000), vSphere Replication, and one more
// replication server per 400 VMs beyond the first, up to 9 (addons.json liveRecovery).
import { ADDON } from "../knowledge.js";
                                        

export const liveRecovery        = {
  id: "liveRecovery", name: "VMware Live Recovery",
  instance: ({ s, item, cl, vlrVms }) => {
    if (!s.vlrOn) return;
    const n = Math.max(0, vlrVms);
    item(cl, `VMware Live Recovery: Site Recovery (${n >= 1000 ? "standard" : "light"})`, n >= 1000 ? ADDON.srmStd : ADDON.srmLight, 1, "addon");
    item(cl, "VMware Live Recovery: vSphere Replication", ADDON.vr, 1, "addon");
    item(cl, "Additional vSphere Replication servers", ADDON.vrServer, Math.min(9, Math.max(0, Math.ceil(n / 400) - 1)), "addon");
  },
};
