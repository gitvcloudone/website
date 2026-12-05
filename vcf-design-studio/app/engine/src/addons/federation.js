// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// NSX Federation Global Manager clusters on a cluster: three nodes each, the active cluster in one VCF instance's management domain and
// the standby in another's (the designer decides, vcf9/src/federation.ts, and lists them on the management cluster). The nodes are NSX
// Manager appliances in the Global Manager role, so their sizes are the NSX Manager sizes (management.json nsxManager).
import { NSXMGR } from "../knowledge.js";
                                        

export const federation        = {
  id: "federation", name: "NSX Federation Global Managers",
  cluster: ({ item, p }) => {
    for (const g of p.c.gm || []) { const sp = NSXMGR[g.size] || NSXMGR.large; item(p.c, `${g.name}: NSX Global Manager, ${g.role} (${g.size})`, [sp[0], sp[1], sp[2]], 3, "mgmt"); }
  },
};
