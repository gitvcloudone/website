// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The diagrams the canvas can show, in tab order. A new diagram is a module with the Diagram shape (types.ts) and a line here; the
// Pro app gives it a tab, zoom, pan, detail layers and downloads.
                                          
import { physical } from "./physical.js";
import { logical } from "./logical.js";
import { netlogical } from "./netlogical.js";
import { storagemap } from "./storagemap.js";
import { access } from "./access.js";
import { drmap } from "./dr.js";

export const DIAGRAMS            = [physical, logical, netlogical, storagemap, access, drmap];
