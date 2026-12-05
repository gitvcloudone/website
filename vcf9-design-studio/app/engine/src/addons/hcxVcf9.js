// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// VCF Operations HCX 9.x appliances on a cluster (the VCF 9.1 designer's HCX section): an HCX Manager per vCenter on its management
// cluster, and each service mesh's Interconnect and Network Extension appliances on its deployment cluster
// (vcf9/src/hcx.ts decides where). Sizes from addons.json hcxVcf9. The classic pages size HCX with the hcx add-on instead.
import { HCX9 } from "../knowledge.js";
                                        

const LABEL = { mgr: "HCX Manager", ix: "HCX Interconnect", ne: "HCX Network Extension" }         ;
export const hcxVcf9        = {
  id: "hcxVcf9", name: "HCX (VCF 9.1 designer)",
  cluster: ({ item, p }) => { for (const x of p.c.hcx || []) item(p.c, `${x.name}: ${LABEL[x.kind                      ]}`, HCX9[(x.kind === "mgr" ? "manager" : x.kind)                     ], x.n, "addon"); },
};
