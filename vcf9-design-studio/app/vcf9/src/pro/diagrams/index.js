// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The diagrams the canvas can show, in tab order. A new diagram is a module with the Diagram shape (types.ts) and a line here; the
// Pro app gives it a tab, zoom, pan, detail layers and downloads.
                                          
import { physical } from "./physical.js";
import { logical } from "./logical.js";

export const DIAGRAMS            = [physical, logical];
