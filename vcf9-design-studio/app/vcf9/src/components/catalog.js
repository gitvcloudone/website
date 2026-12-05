// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Rack components: the catalogue (engine/knowledge/components.json) and each site's rack kit, the components every rack at the site
// holds besides its servers. Their units come off the rack before servers are placed and their power off the rack's power budget.
// Adding a component is an entry in the knowledge file; giving it a drawing of its own is a face in faces.ts.
import data from "../../../engine/knowledge/components.json" with { type: "json" };
                                          

                                                                                                                                                                        
/** one line of a site's rack kit: a component and how many each rack holds; u, watts and name override the catalogue's */
                                                                                                                   

export const COMPONENTS                            = Object.fromEntries(Object.entries(data.tables.rackComponents.data)
  .map(([kind, c]) => [kind, { kind, ...c }             ]));
export const DEFAULT_KIT            = data.tables.defaultKit.data.map(x => ({ ...x }));
export const KIT_SOURCE = data.tables.defaultKit.source;

/** a kit line with the catalogue filled in */
                                                                                                                                                                    
export function kitLines(kit           )            {
  return kit.filter(x => x.count > 0).map(x => { const c = COMPONENTS[x.kind] || COMPONENTS.other;
    return { kind: x.kind, count: x.count, name: x.name || c.name, short: x.name ? x.name.slice(0, 8) : c.short, u: x.u ?? c.u, watts: x.watts ?? c.watts, face: c.face, ...(c.ports ? { ports: c.ports } : {}), ...(x.auto ? { auto: true } : {}) }; });
}
/** a site's kit: its own, else the default */
export const kitOf = (s                   )            => s?.kit || DEFAULT_KIT;
/** units, watts and whether a component in it has no power figure */
export function kitTotals(kit           ) {
  let u = 0, w = 0, unknown = false;
  for (const x of kitLines(kit)) { u += x.u * x.count; if (x.watts === null) unknown = true; else w += x.watts * x.count; }
  return { u, w, unknown };
}
/** The kit that keeps `n` units, for a site saved when it said only how many units it kept: the default kit's components in order
 *  while they fit, then spare units for the rest. */
export function kitForUnits(n        )            {
  const out            = []; let left = n;
  for (const x of DEFAULT_KIT) { const u = COMPONENTS[x.kind].u, k = u ? Math.min(x.count, Math.floor(left / u)) : x.count; if (k > 0) { out.push({ kind: x.kind, count: k }); left -= k * u; } }
  if (left > 0) out.push({ kind: "blank", count: left });
  return out;
}
