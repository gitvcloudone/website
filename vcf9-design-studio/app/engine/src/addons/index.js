// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The add-ons, in the order their appliances are listed. A new add-on is a module like these (types.ts says what it can hook into)
// and a line here; its appliance sizes go in the knowledge files, its settings in Settings (types.ts) and the pages' fields.
                                        
import { opsNetworks } from "./opsNetworks.js";
import { hcx } from "./hcx.js";
import { liveRecovery } from "./liveRecovery.js";
import { avi } from "./avi.js";
import { dsm } from "./dsm.js";
import { vdefend } from "./vdefend.js";
import { supervisor } from "./supervisor.js";
import { witness } from "./witness.js";
import { protection } from "./protection.js";
import { federation } from "./federation.js";
import { hcxVcf9 } from "./hcxVcf9.js";

export const ADDONS          = [opsNetworks, hcx, liveRecovery, avi, dsm, vdefend, supervisor, witness, protection, federation, hcxVcf9];
                                                          
