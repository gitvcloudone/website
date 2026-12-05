// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// How each kind of rack component looks in a rack elevation (the Pro Physical diagram): a plain labelled box when zoomed out, its
// front panel (ports, drive bays) when zoomed in. A component in the catalogue (engine/knowledge/components.json) names its face; a
// new face is a function here.
import { esc } from "../ui.js";
                                             

                          
                                             
                                                               
                
                                                                      
                  
                           
 
const txt = (g         , x        , y        , s        , size        , fill        , o                                  = {}) =>
  `<text x="${x}" y="${y}" font-family='${g.font}' font-size="${size}"${o.w ? ` font-weight="${o.w}"` : ""}${o.anchor ? ` text-anchor="${o.anchor}"` : ""} fill="${fill}">${esc(s)}</text>`;
const box = (g         , stroke        , fill = g.C.panel, fo = 1, dash = "") =>
  `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="1.5" fill="${fill}" fill-opacity="${fo}" stroke="${stroke}" stroke-width=".8"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
const label = (g         , fill        ) => txt(g, g.x + 5, g.y + g.h / 2 + 2.6, g.label, Math.min(7.5, g.h * 0.62), fill, { w: 600 });

export const FACES                                         = {
  /** a switch: its name, and two rows of ports with uplinks at the right */
  switch: (g) => {
    let s = box(g, g.C.net, g.C.net, 0.1) + label(g, g.C.net);
    if (g.detail) {
      const x0 = g.x + g.w * 0.42, n = 24, pw = (g.w * 0.46) / n, py = g.y + g.h * 0.22, ph = g.h * 0.24;
      for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) s += `<rect x="${(x0 + i * pw).toFixed(2)}" y="${(py + r * (ph + 1)).toFixed(2)}" width="${(pw * 0.72).toFixed(2)}" height="${ph.toFixed(2)}" fill="${g.C.net}" fill-opacity=".45"/>`;
      for (let i = 0; i < 4; i++) s += `<rect x="${(g.x + g.w * 0.9 + i * g.w * 0.022).toFixed(2)}" y="${py.toFixed(2)}" width="${(g.w * 0.016).toFixed(2)}" height="${(ph * 2 + 1).toFixed(2)}" fill="${g.C.net}" fill-opacity=".75"/>`;
    }
    return s;
  },
  /** a patch panel: a row of ports */
  patch: (g) => {
    let s = box(g, g.C.line, g.C.bg) + label(g, g.C.muted);
    if (g.detail) for (let i = 0; i < 24; i++) s += `<circle cx="${(g.x + g.w * 0.42 + i * g.w * 0.023).toFixed(2)}" cy="${g.y + g.h / 2}" r="${Math.min(1.6, g.h * 0.15)}" fill="${g.C.muted}" fill-opacity=".6"/>`;
    return s;
  },
  /** spare units: blank panels */
  blank: (g) => box(g, g.C.line, "none", 1, "2 2") + (g.detail ? label(g, g.C.muted) : ""),
  /** anything else: a labelled box */
  box: (g) => box(g, g.C.ink, g.C.bg) + label(g, g.C.ink),
  /** a vertical PDU takes no units: a strip down the rack's side (drawn by the rack, not as a unit) */
  pdu: (g) => `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="1" fill="${g.C.muted}" fill-opacity=".25" stroke="${g.C.muted}" stroke-width=".5"/>`,
};
/** a server: drive bays on the left, its name and address when zoomed in */
export function serverFace(g                                                                                   )         {
  let s = `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="1.5" fill="${g.fill}" fill-opacity=".13" stroke="${g.fill}" stroke-width=".8"/>`;
  if (g.detail) {
    const bays = Math.max(4, Math.round(g.h / 2.2)), bw = 2.2;
    for (let i = 0; i < Math.min(bays, 12); i++) s += `<rect x="${(g.x + 3 + i * (bw + 0.8)).toFixed(2)}" y="${g.y + 2}" width="${bw}" height="${g.h - 4}" rx=".4" fill="${g.fill}" fill-opacity=".35"/>`;
    const tx = g.x + 3 + Math.min(bays, 12) * (bw + 0.8) + 4;
    s += txt(g, tx, g.y + Math.min(g.h, 12) / 2 + 2.4, g.name, Math.min(6.5, g.h * 0.55), g.C.ink, { w: 600 }) + txt(g, g.x + g.w - 3, g.y + Math.min(g.h, 12) / 2 + 2.4, g.ip, Math.min(6, g.h * 0.5), g.C.muted, { anchor: "end" });
    if (g.h >= 18 && g.sub) s += txt(g, tx, g.y + g.h - 4, g.sub, 5.2, g.C.muted);
  } else if (g.first) s += txt(g, g.x + 5, g.y + Math.min(g.h, 12) / 2 + 2.6, g.label, Math.min(7.5, Math.max(5.5, g.h * 0.6)), g.fill, { w: 600 });
  return s;
}
