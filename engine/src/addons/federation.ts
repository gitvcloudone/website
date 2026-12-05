// NSX Federation Global Manager clusters on a cluster: three nodes each, the active cluster in one VCF instance's management domain and
// the standby in another's (the designer decides, vcf9/src/federation.ts, and lists them on the management cluster). The nodes are NSX
// Manager appliances in the Global Manager role, so their sizes are the NSX Manager sizes (management.json nsxManager).
import { NSXMGR } from "../knowledge.ts";
import type { AddOn } from "./types.ts";

export const federation: AddOn = {
  id: "federation", name: "NSX Federation Global Managers",
  cluster: ({ item, p }) => {
    for (const g of p.c.gm || []) { const sp = NSXMGR[g.size] || NSXMGR.large; item(p.c, `${g.name}: NSX Global Manager, ${g.role} (${g.size})`, [sp[0], sp[1], sp[2]], 3, "mgmt"); }
  },
};
