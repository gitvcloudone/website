// The cards, in page order. Adding or removing a card is adding or removing it here: each card renders its part of the design and
// sends operations (ops.ts) when something changes. Panels on the right show results the same way.
import type { Card, Panel } from "../ui.ts";
import { project } from "./project.ts";
import { policy } from "./policy.ts";
import { hardware } from "./hardware.ts";
import { fleetCard } from "./fleet.ts";
import { storage } from "./storage.ts";
import { network } from "./network.ts";
import { summary, clusterTable, licensing, checksPanel, networkPanel, outputPanel } from "../panels.ts";

export const CARDS: Card[] = [project, hardware, storage, policy, fleetCard, network];
export const PANELS: Panel[] = [summary, outputPanel, networkPanel, clusterTable, licensing, checksPanel];
