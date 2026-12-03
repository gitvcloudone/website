// Physical diagram: sites, racks, switches and storage (network.ts draws it; the Pro app shows every rack).
import type { Diagram } from "./types.ts";
import { layout, svg, PAGE, PRINT } from "../../network.ts";

export const physical: Diagram = {
  id: "physical", title: "Physical",
  layers: [
    { id: "racks", name: "Racks", minZoom: 0, hint: "sites, racks, clusters, switches and storage" },
  ],
  draw: ({ d, r }, c) => svg(layout(d, r), c.print ? PRINT : PAGE, "Physical network", 1400, Infinity),
};
