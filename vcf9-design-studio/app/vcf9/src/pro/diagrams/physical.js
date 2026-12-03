// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Physical diagram: sites, racks, switches and storage (network.ts draws it; the Pro app shows every rack).
                                          
import { layout, svg, PAGE, PRINT } from "../../network.js";

export const physical          = {
  id: "physical", title: "Physical",
  layers: [
    { id: "racks", name: "Racks", minZoom: 0, hint: "sites, racks, clusters, switches and storage" },
  ],
  draw: ({ d, r }, c) => svg(layout(d, r), c.print ? PRINT : PAGE, "Physical network", 1400, Infinity),
};
