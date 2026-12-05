// VCF Operations HCX 9.x appliances on a cluster (the VCF 9.1 designer's HCX section): an HCX Manager per vCenter on its management
// cluster, and each service mesh's Interconnect, Network Extension and WAN Optimization appliances on its deployment cluster
// (vcf9/src/hcx.ts decides where). Sizes from addons.json hcxVcf9. The classic pages size HCX with the hcx add-on instead.
import { HCX9 } from "../knowledge.ts";
import type { AddOn } from "./types.ts";

const LABEL = { mgr: "HCX Manager", ix: "HCX Interconnect", ne: "HCX Network Extension", wan: "HCX WAN Optimization" } as const;
export const hcxVcf9: AddOn = {
  id: "hcxVcf9", name: "HCX (VCF 9.1 designer)",
  cluster: ({ item, p }) => { for (const x of p.c.hcx || []) item(p.c, `${x.name}: ${LABEL[x.kind as keyof typeof LABEL]}`, HCX9[(x.kind === "mgr" ? "manager" : x.kind) as keyof typeof HCX9], x.n, "addon"); },
};
