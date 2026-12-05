// The cards, in page order. Adding or removing a card is adding or removing it here: each card renders its part of the design and
// sends operations (ops.ts) when something changes. Panels on the right show results the same way.
import type { Card, Panel } from "../ui.ts";
import { project } from "./project.ts";
import { policy } from "./policy.ts";
import { hardware } from "./hardware.ts";
import { fleetCard } from "./fleet.ts";
import { storage } from "./storage.ts";
import { ipplan } from "./ipplan.ts";
import { identity } from "./identity.ts";
import { nsx } from "./nsx.ts";
import { sites } from "./sites.ts";
import { drCard } from "./dr.ts";
import { hcxCard } from "./hcx.ts";
import { federationCard } from "./federation.ts";
import { summary, clusterTable, licensing, checksPanel, networkPanel, outputPanel, planPanel } from "../panels.ts";

export const CARDS: Card[] = [project, hardware, policy, sites, storage, fleetCard, drCard, hcxCard, identity, nsx, federationCard, ipplan];
export const PANELS: Panel[] = [summary, outputPanel, networkPanel, planPanel, clusterTable, licensing, checksPanel];
