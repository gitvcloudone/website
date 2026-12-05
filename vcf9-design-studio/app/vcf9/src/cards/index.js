// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The cards, in page order. Adding or removing a card is adding or removing it here: each card renders its part of the design and
// sends operations (ops.ts) when something changes. Panels on the right show results the same way.
                                            
import { project } from "./project.js";
import { policy } from "./policy.js";
import { hardware } from "./hardware.js";
import { fleetCard } from "./fleet.js";
import { storage } from "./storage.js";
import { ipplan } from "./ipplan.js";
import { identity } from "./identity.js";
import { nsx } from "./nsx.js";
import { sites } from "./sites.js";
import { drCard } from "./dr.js";
import { hcxCard } from "./hcx.js";
import { federationCard } from "./federation.js";
import { summary, clusterTable, licensing, checksPanel, networkPanel, outputPanel, planPanel } from "../panels.js";

export const CARDS         = [project, hardware, policy, sites, storage, fleetCard, nsx, federationCard, identity, drCard, hcxCard, ipplan];
export const PANELS          = [summary, outputPanel, networkPanel, planPanel, clusterTable, licensing, checksPanel];
