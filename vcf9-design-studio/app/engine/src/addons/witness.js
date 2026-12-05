// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// vSAN witness appliances on a cluster: a stretched cluster's witness that runs at a third site with hosts, on that site's management
// cluster (the designer decides where, vcf9/src/witness.ts, and lists them on the cluster). Sizes from management.json (vCPU and RAM;
// Broadcom states no disk size for the VCF 9.1 appliance, so none is counted). A witness at a witness site runs on someone else's
// vSphere and adds nothing here.
import { WITNESS } from "../knowledge.js";
                                        

export const witness        = {
  id: "witness", name: "vSAN witness appliances",
  cluster: ({ item, p }) => { for (const w of p.c.witnesses || []) { const sp = WITNESS[w.size] || WITNESS.large; item(p.c, `vSAN witness for ${w.name} (${w.size})`, [sp[0], sp[1], 0], 1, "mgmt"); } },
};
