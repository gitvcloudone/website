// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// VCF Operations for Networks: platform and collector nodes in the first instance's management cluster.
import { OPSNET } from "../knowledge.js";
                                        

export const opsNetworks        = {
  id: "opsNetworks", name: "VCF Operations for Networks",
  firstInstance: ({ s, item, cl }) => {
    if (s.opsNet === "off") return;
    item(cl, `VCF Operations for Networks platform (${s.opsNet})`, OPSNET.platform[s.opsNet], Math.max(1, s.opsNetNodes));
    item(cl, `VCF Operations for Networks collector (${s.opsNet})`, OPSNET.collector[s.opsNet], Math.max(1, s.opsNetCollectors));
  },
};
