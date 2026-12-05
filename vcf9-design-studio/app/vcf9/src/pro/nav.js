// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The side menu: the design's cards (cards/index.ts, in their order), each with an icon and an optional count beside it. A new card
// appears here on its own (with the document icon); give it an icon or a count by adding a line to ICON or COUNT.
import { CARDS } from "../cards/index.js";
                                           
import { nf } from "../ui.js";
import { fedsOf, federationChecks } from "../federation.js";
import { assistantHtml, aiState } from "../ai/panel.js";

const ICON                         = { project: "doc", hardware: "server", policy: "gauge", sites: "site", storage: "storage", fleet: "fleet",
  identity: "key", nsx: "network", ipplan: "ip", dr: "shield", hcx: "migrate", federation: "globe" };
const COUNT                                                                   = {
  hardware: ({ d }) => ({ t: nf(d.hostTypes.length) }),
  sites: ({ d }) => ({ t: nf(d.sites.filter(s => !s.witness).length) }),
  storage: ({ d }) => d.arrays.length ? { t: nf(d.arrays.length) } : null,
  fleet: ({ r }) => ({ t: `${nf(r.hosts)} hosts`, bad: r.clusters.some(c => c.short) }),
  hcx: ({ d }) => d.hcx?.length ? { t: nf(d.hcx.length) } : null,
  federation: ({ d }) => fedsOf(d).length ? { t: nf(fedsOf(d).length), bad: federationChecks(d).some(w => w.lvl === "crit") } : null,
  dr: ({ d, r }) => d.dr?.protections.length ? { t: nf(d.dr.protections.length), bad: r.dr.targets.some(t => t.status === "short") } : null,
};
                                                                                                          
/** cards the desktop app shows in a tab instead (the IP and DNS plan: a full-width grid, views.ts) */
export const IN_TABS = new Set(["ipplan"]);
/** the desktop app's AI assistant: first in the menu (pro/ai.ts handles its events); a count of proposed changes waiting */
export const AI_CARD       = { id: "ai", title: "AI assistant", render: () => assistantHtml() };
const aiItem          = { card: AI_CARD, icon: "spark", count: () => aiState.ctx?.batches.length ? { t: `${aiState.ctx.batches.length} proposed` } : aiState.question ? { t: "asks", bad: true } : null };
export const NAV            = [aiItem, ...CARDS.filter(c => !IN_TABS.has(c.id)).map(card => ({ card, icon: ICON[card.id] || "doc", count: COUNT[card.id] || (() => null) }))];
