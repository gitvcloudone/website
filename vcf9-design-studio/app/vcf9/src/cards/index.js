// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The cards, in page order. Adding or removing a card is adding or removing it here: each card renders its part of the design and
// sends operations (ops.ts) when something changes. Panels on the right show results the same way.
                                            
import { project } from "./project.js";
import { policy } from "./policy.js";
import { hardware } from "./hardware.js";
import { fleetCard } from "./fleet.js";
import { summary, clusterTable, checksPanel } from "../panels.js";

export const CARDS         = [project, hardware, policy, fleetCard];
export const PANELS          = [summary, clusterTable, checksPanel];
