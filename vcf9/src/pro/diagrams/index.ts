// The diagrams the canvas can show, in tab order. A new diagram is a module with the Diagram shape (types.ts) and a line here; the
// Pro app gives it a tab, zoom, pan, detail layers and downloads.
import type { Diagram } from "./types.ts";
import { physical } from "./physical.ts";
import { logical } from "./logical.ts";
import { netlogical } from "./netlogical.ts";
import { storagemap } from "./storagemap.ts";
import { access } from "./access.ts";
import { drmap } from "./dr.ts";

export const DIAGRAMS: Diagram[] = [physical, logical, netlogical, storagemap, access, drmap];
