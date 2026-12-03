// What a diagram on the Pro canvas is. A diagram draws the whole design as one SVG at a fixed size; zooming in shows its detail layers
// (semantic zoom): each layer appears from its own zoom level, or always when pinned. The canvas tells the diagram the zoom and the
// part that's on screen, so a deep layer is drawn only where you're looking.
import type { View } from "../../ui.ts";

export interface Layer {
  id: string; name: string;
  /** the zoom (1 = 100%) from which it shows */
  minZoom: number;
  /** one line on what it adds */
  hint: string;
}
/** the part of the diagram on screen, in diagram units */
export interface Box { x: number; y: number; w: number; h: number }
export interface DrawCtx {
  /** whether a layer is drawn now */
  on(layer: string): boolean;
  /** what's on screen (null: draw everything, for a download) */
  view: Box | null;
  /** colours: CSS variables on the page, fixed colours for a download */
  print: boolean;
}
export interface Diagram {
  id: string; title: string;
  /** detail layers, the first always on */
  layers: Layer[];
  draw(v: View, c: DrawCtx): string;
}
/** Whether a box is on screen (with a margin), so deep layers can skip what can't be seen. */
export const visible = (c: DrawCtx, x: number, y: number, w: number, h: number, m = 200) =>
  !c.view || (x + w >= c.view.x - m && x <= c.view.x + c.view.w + m && y + h >= c.view.y - m && y <= c.view.y + c.view.h + m);
