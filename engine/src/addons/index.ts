// The add-ons, in the order their appliances are listed. A new add-on is a module like these (types.ts says what it can hook into)
// and a line here; its appliance sizes go in the knowledge files, its settings in Settings (types.ts) and the pages' fields.
import type { AddOn } from "./types.ts";
import { opsNetworks } from "./opsNetworks.ts";
import { hcx } from "./hcx.ts";
import { liveRecovery } from "./liveRecovery.ts";
import { avi } from "./avi.ts";
import { dsm } from "./dsm.ts";
import { vdefend } from "./vdefend.ts";
import { supervisor } from "./supervisor.ts";
import { witness } from "./witness.ts";
import { protection } from "./protection.ts";
import { federation } from "./federation.ts";
import { hcxVcf9 } from "./hcxVcf9.ts";

export const ADDONS: AddOn[] = [opsNetworks, hcx, liveRecovery, avi, dsm, vdefend, supervisor, witness, protection, federation, hcxVcf9];
export type { AddOn, AddOnCtx, NsxSet } from "./types.ts";
