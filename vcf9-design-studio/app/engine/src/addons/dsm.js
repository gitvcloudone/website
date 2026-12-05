// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Data Services Manager: the provider appliance, once, in the first instance's management cluster.
import { ADDON } from "../knowledge.js";
                                        

export const dsm        = {
  id: "dsm", name: "Data Services Manager",
  instance: ({ s, item, cl, ii }) => { if (s.dsmOn && ii === 0) item(cl, "Data Services Manager provider", ADDON.dsm, 1, "addon"); },
};
