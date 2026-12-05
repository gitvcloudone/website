// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// VCF Protection and Recovery 9.1 appliances on a cluster: the designer decides how many each vCenter needs (vcf9/src/engine.ts, from
// the design's protections) and lists them on the management cluster that runs that vCenter. One appliance per vCenter, plus a
// scale-out appliance per further site pair or 5,000 VMs. Sizes from addons.json (protectionRecovery). The classic pages don't set it.
import { PNR } from "../knowledge.js";
                                        

export const protection        = {
  id: "protection", name: "VCF Protection and Recovery",
  cluster: ({ item, p }) => {
    for (const x of p.c.pnr || []) {
      item(p.c, `${x.name}: Protection and Recovery appliance`, PNR.appliance, 1, "addon");
      if (x.scaleOut > 0) item(p.c, `${x.name}: Protection and Recovery scale-out appliance`, PNR.scaleOut, x.scaleOut, "addon");
    }
  },
};
