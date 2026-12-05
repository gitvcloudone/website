// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// HCX (included in VCF): Manager, Interconnect and Network Extension appliances in each instance's management cluster.
import { ADDON } from "../knowledge.js";
                                        

export const hcx        = {
  id: "hcx", name: "HCX",
  instance: ({ s, item, cl }) => {
    if (!s.hcxOn) return;
    item(cl, "HCX Manager", ADDON.hcxMgr, 1, "addon");
    item(cl, "HCX Interconnect (IX)", ADDON.hcxIx, 1, "addon");
    item(cl, `HCX Network Extension${s.hcxNeHa ? " (HA pairs)" : ""}`, ADDON.hcxNe, Math.max(0, Math.round(s.hcxNe)) * (s.hcxNeHa ? 2 : 1), "addon");
  },
};
