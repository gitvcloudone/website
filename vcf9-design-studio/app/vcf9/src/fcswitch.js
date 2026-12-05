// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Fibre Channel switches when a cluster turns to Fibre Channel storage: the racks it's in need an FC switch pair. Before the change is
// kept, the page asks whether to add one to those racks; "no" keeps the racks as they are (the cluster's fcSw is false, and the checks
// flag that its hosts can't reach the storage). Pure functions; the pages draw the question.
                                          
import { walk, usesFc, storageOf, extArrays, arrayName, siteAt, kitAt } from "./design.js";
                                          
import { layout } from "./network.js";
import { STORAGE_PROTOCOLS } from "../../engine/src/knowledge.js";
import { kitTotals } from "./components/catalog.js";
import { FC_PAIR } from "./design.js";

                                                           
/** The question to ask before `after` replaces `before`, or null: a cluster that wasn't on Fibre Channel storage and now is, whose
 *  racks (where it is now) have no FC switches yet and whose site's kit has none. */
export function fcQuestion(before        , r        , after        )                    {
  const L = layout(before, r), was = new Map(walk(before).map(w => [w.cl.id, usesFc(before, w.cl)]));
  const ids           = [], lines           = [];
  for (const w of walk(after)) {
    if (!was.has(w.cl.id) || was.get(w.cl.id) || !usesFc(after, w.cl) || w.cl.fcSw === false) continue;
    const sid = siteAt(after, w.fleet, w.inst, w.dom, w.cl); if (kitAt(after, after.sites.find(s => s.id === sid)).some(k => k.kind === "fcsw")) continue;
    const name = r.clusters.find(c => c.id === w.cl.id)?.name || "", S = L.sites.find(s => s.id === sid);
    const racks = (S?.racks || []).filter(k => k.segs.some(g => g.cluster === name) && !k.fc).map(k => k.name);
    if (!racks.length) continue;
    const fc = [storageOf(after, w.cl), ...extArrays(w.cl)].map(id => after.arrays.find(a => a.id === id)).find(a => a && !STORAGE_PROTOCOLS[a.protocol].ip);
    ids.push(w.cl.id);
    lines.push(`${name}: ${fc ? arrayName(fc) : "its storage"} is Fibre Channel. Add a pair of FC switches to ${racks.join(" and ")}${S?.name ? ` at ${S.name}` : ""}?`);
  }
  if (!ids.length) return null;
  const T = kitTotals([FC_PAIR]);
  return { ids, text: `${lines.join(" ")} They take ${T.u}U and ${T.w.toLocaleString("en-US")} W in each rack.` };
}
