// VCF Design Studio Pro (the desktop app): its page, its registries (themes, side menu, tabs, diagrams) and the diagrams' detail layers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { newDesign, walk } from "../../vcf9/src/design.ts";
import type { Design } from "../../vcf9/src/design.ts";
import { apply } from "../../vcf9/src/ops.ts";
import type { Op } from "../../vcf9/src/ops.ts";
import { design as run } from "../../vcf9/src/engine.ts";
import { CARDS } from "../../vcf9/src/cards/index.ts";
import type { PolicyLib } from "../../vcf9/src/ui.ts";
import { NAV } from "../../vcf9/src/pro/nav.ts";
import { TABS, strip } from "../../vcf9/src/pro/views.ts";
import { THEMES } from "../../vcf9/src/pro/themes.ts";
import { DIAGRAMS } from "../../vcf9/src/pro/diagrams/index.ts";
import type { Diagram, DrawCtx } from "../../vcf9/src/pro/diagrams/types.ts";
import { local } from "../../vcf9/src/pro/adapter.ts";
import { objectNames } from "../../vcf9/src/objects.ts";
import { buildReport } from "../../vcf9/src/report.ts";
import { layout } from "../../vcf9/src/network.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const lib: PolicyLib = { list: () => [], assign: () => null };
function big(): Design {
  let d = newDesign();
  const A = (ops: Op[]) => { const a = apply(d, ops); assert.deepEqual(a.errors, []); d = a.design; return a; };
  A([{ op: "add", kind: "site", name: "Boston" }, { op: "update", id: "plan", values: { dns: "10.0.0.10", ntp: "10.0.0.20", domain: "acme.com", customer: "acme" } }]);
  A([{ op: "update", id: "s1", values: { block: "10.10.0.0/16", code: "nyc" } }, { op: "add", kind: "array", name: "PowerStore", protocol: "nfs3" }]);
  A([{ op: "add", kind: "instance", to: d.fleets[0].id }, { op: "add", kind: "fleet" }]);
  for (const inst of d.fleets.flatMap(f => f.instances)) for (let k = 0; k < 2; k++) {
    const id = A([{ op: "add", kind: "domain", to: inst.id, hosts: 8 }]).added[0];
    A([{ op: "add", kind: "cluster", to: id, hosts: 6 }]);
  }
  return d;
}
/** draw a diagram with the layers up to `upto` on, over `view` (null: all) */
const draw = (dg: Diagram, d: Design, upto: number, view: DrawCtx["view"] = null) =>
  dg.draw({ d, r: run(d), lib }, { on: (id) => dg.layers.findIndex(l => l.id === id) <= upto, view, print: false });
const texts = (s: string) => (s.match(/<text /g) || []).length;

test("Pro page: its own address, noindex, the shared build, the font with its licence, a stylesheet for every theme", () => {
  const page = readFileSync(join(ROOT, "vcf-design-studio-pro/index.html"), "utf8");
  assert.match(page, /<meta name="robots" content="noindex">/);
  assert.match(page, /Independent tool, not affiliated with or endorsed by Broadcom/);
  const src = page.match(/<script type="module" src="([^"]+)"/)![1];
  assert.equal(src, "/vcf9-design-studio/app/vcf9/src/pro/main.js");
  assert.ok(existsSync(join(ROOT, src)), "the Pro app is in the committed build");
  assert.ok(existsSync(join(ROOT, "vcf-design-studio-pro/fonts/OFL.txt")));
  for (const w of ["Regular", "Medium", "SemiBold", "Bold"]) assert.ok(existsSync(join(ROOT, `vcf-design-studio-pro/fonts/ClarityCity-${w}.woff2`)), w);
  assert.equal(THEMES[0].id, "light", "light is the default, like the VMware consoles");
  for (const t of THEMES) {
    assert.match(page, new RegExp(`<link rel="stylesheet" href="themes/${t.id}\\.css">`), t.id);
    assert.match(readFileSync(join(ROOT, `vcf-design-studio-pro/themes/${t.id}.css`), "utf8"), new RegExp(`:root\\[data-theme="${t.id}"\\]`), t.id);
  }
});

test("Pro registries: every card is in the side menu in order; tabs and diagrams have unique ids; layers go deeper as you zoom in", () => {
  assert.deepEqual(NAV.map(n => n.card.id), ["ai", ...CARDS.map(c => c.id).filter(id => id !== "ipplan")], "the AI assistant first, then every card but the IP and DNS plan, which is a tab");
  assert.ok(TABS.some(t => t.id === "ipplan"));
  assert.equal(new Set(TABS.map(t => t.id)).size, TABS.length);
  for (const t of TABS) assert.ok(!!t.diagram !== !!t.panels, `${t.id}: a diagram or panels`);
  for (const dg of DIAGRAMS) {
    assert.ok(TABS.some(t => t.diagram === dg), `${dg.id} has a tab`);
    assert.equal(dg.layers[0].minZoom, 0, `${dg.id}: the first layer is always on`);
    for (let i = 1; i < dg.layers.length; i++) assert.ok(dg.layers[i].minZoom > dg.layers[i - 1].minZoom, `${dg.id}: ${dg.layers[i].id}`);
  }
  assert.equal(local.evaluate(newDesign()) instanceof Promise, false);
  const d = newDesign(), v = { d, r: run(d), lib };
  assert.match(strip(v), /VMs that fit/);
  for (const n of NAV) n.count(v);
});

test("Pro diagrams: every one draws a sized SVG for a new and a large design; deeper layers add detail, only where you look", () => {
  for (const d of [newDesign(), big()]) for (const dg of DIAGRAMS) {
    const s = draw(dg, d, 0);
    assert.match(s, /^<svg [^>]*viewBox="0 0 \d+(\.\d+)? \d+(\.\d+)?"/, dg.id);
    // the layout doesn't move as layers appear: the same size at every level of detail
    const size = s.match(/viewBox="([^"]+)"/)![1];
    for (let i = 1; i < dg.layers.length; i++) assert.equal(draw(dg, d, i).match(/viewBox="([^"]+)"/)![1], size, `${dg.id} ${dg.layers[i].id}`);
  }
  const d = big(), lg = DIAGRAMS.find(x => x.id === "logical")!;
  const all = draw(lg, d, 2), over = draw(lg, d, 0), corner = draw(lg, d, 2, { x: 0, y: 0, w: 500, h: 400 });
  // every component gets a line of detail as you zoom in (its size, then its name and address), only where you're looking
  const chips = (all.match(/height="58" rx="3"/g) || []).length / 2;
  assert.ok(texts(all) - texts(over) >= chips * 0.9, `a detail line per component: ${texts(all) - texts(over)} for ${chips}`);
  assert.ok(texts(corner) - texts(over) < (texts(all) - texts(over)) * 0.5, `only what's on screen gets the deep layers: ${texts(corner)} of ${texts(all)}`);
  // clicking a domain or cluster goes to it in the form
  for (const w of walk(d)) assert.ok(all.includes(`data-el="cl:${w.cl.id}"`), w.cl.id);
  // drawing every layer of the large design stays quick
  const t = performance.now(); for (let i = 0; i < 5; i++) for (const dg of DIAGRAMS) draw(dg, d, dg.layers.length - 1);
  assert.ok((performance.now() - t) / 5 < 300, "diagrams draw well within budget");
});

test("Pro physical diagram: rack elevations from the rack kit and the servers, with names and addresses when zoomed in", () => {
  const d0 = big(), ph = DIAGRAMS.find(x => x.id === "physical")!;
  const a = apply(d0, [{ op: "update", id: d0.sites[0].id, values: { kit: { add: "fw" } } }]); assert.deepEqual(a.errors, []);
  const d = a.design, over = draw(ph, d, 0), near = draw(ph, d, 1);
  for (const s of ["ToR A", "ToR B", "Mgmt switch", "Patch panel", "Firewall"]) assert.ok(over.includes(`>${s}<`), s);
  // every server is drawn at its height, and zoomed in shows its name and address from the IP plan
  const r = run(d), hosts = r.clusters.reduce((x, c) => x + c.hosts, 0);
  assert.ok((near.match(/fill-opacity="\.13"/g) || []).length >= hosts, "a box for every server");
  assert.ok(/>10\.10\.\d+\.\d+</.test(near), "addresses when zoomed in");
  assert.ok(!/>10\.10\.\d+\.\d+</.test(over), "not when zoomed out");
});

import { wheelZooms } from "../../vcf9/src/pro/canvas.ts";
test("Pro canvas: the mouse wheel zooms; a trackpad swipe moves the diagram, a pinch zooms", () => {
  const w = (o: Partial<Parameters<typeof wheelZooms>[0]>) => wheelZooms({ deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, ...o });
  assert.equal(w({ deltaY: 100, wheelDeltaY: -120 }), true, "mouse wheel click (Chrome, Edge, Safari)");
  assert.equal(w({ deltaY: 3, deltaMode: 1 }), true, "mouse wheel in lines (Firefox)");
  assert.equal(w({ deltaY: 120 }), true, "mouse wheel without wheelDelta");
  assert.equal(w({ deltaY: 4, wheelDeltaY: -12 }), false, "trackpad swipe");
  assert.equal(w({ deltaX: 6, deltaY: 2 }), false, "trackpad swipe with a sideways part");
  assert.equal(w({ deltaY: 2.5, ctrlKey: true }), true, "trackpad pinch");
});

import { DOM_PRINT } from "../../vcf9/src/pro/diagrams/physical.ts";
test("Pro physical diagram: each workload domain its own colour; each cluster one labelled block; a domain's clusters outlined in a rack", () => {
  let d = newDesign();
  const A = (ops: Op[]) => { const a = apply(d, ops); assert.deepEqual(a.errors, []); d = a.design; return a; };
  const inst = d.fleets[0].instances[0], w1 = inst.domains[1];
  A([{ op: "add", kind: "cluster", to: w1.id, hosts: 4 }, { op: "add", kind: "domain", to: inst.id, hosts: 4 }]);
  const ph = DIAGRAMS.find(x => x.id === "physical")!, s = draw(ph, d, 0).replace(/var\(--dom(\d)\)/g, (_, n) => DOM_PRINT[+n - 1]);
  const page = draw(ph, d, 0);
  assert.ok(page.includes("var(--dom1)") && page.includes("var(--dom2)"), "two workload domains, two colours from the theme");
  assert.ok(!page.includes("var(--dom3)"));
  for (const t of ["WLD-01 · cl01", "WLD-01 · cl02", "WLD-02 · cl01", "Management · cl01"]) assert.ok(page.includes(`>${t}<`), t);
  assert.ok(/stroke-dasharray="4 2.5"/.test(page), "WLD-01's two clusters outlined together");
  assert.ok(s.includes(`fill="${DOM_PRINT[1]}"`));
  // the legend names each domain; zoomed in, every server says its domain and cluster
  for (const n of ["Management", "WLD-01", "WLD-02"]) assert.ok(page.includes(`>${n}<`), `legend: ${n}`);
  assert.ok(/WLD-02 · cl01 · M/.test(draw(ph, d, 1)));
});

test("Pro canvas: clicks never zoom (no double-click zoom: quick separate clicks reach the page as double-clicks)", () => {
  const src = readFileSync(join(ROOT, "vcf9/src/pro/canvas.ts"), "utf8");
  assert.ok(!/addEventListener\("dblclick"/.test(src));
});

import { rackOf, kitAt } from "../../vcf9/src/design.ts";
import { layout as layoutFc } from "../../vcf9/src/network.ts";
import { fcQuestion } from "../../vcf9/src/fcswitch.ts";
test("Storage cabling: FC switches only in racks with an FC cluster, asked first; FC storage cables to them, IP storage to the ToRs", () => {
  let d = newDesign();
  const A = (ops: Op[]) => { const a = apply(d, ops); assert.deepEqual(a.errors, []); d = a.design; return a; };
  A([{ op: "update", id: d.sites[0].id, values: { fdRacks: 0, hostsPerRack: 4 } }]);
  const w = d.fleets[0].instances[0].domains[1];
  const nfs = A([{ op: "add", kind: "array", name: "PowerStore", protocol: "nfs3" }]).added[0];
  A([{ op: "update", id: w.clusters[0].id, values: { ext: { add: nfs } } }]);
  assert.equal(rackOf(d.sites[0], d).kept, 4, "the site's kit: no FC switches in it");
  const fc = A([{ op: "add", kind: "array", name: "PureFA", protocol: "fc" }]).added[0];
  const c2 = A([{ op: "add", kind: "cluster", to: w.id, hosts: 4 }]).added[0];
  // picking FC storage asks first: the cluster's racks have no FC switches yet
  const before = d, rb = run(d), next = apply(d, [{ op: "update", id: c2, values: { storage: fc } }]).design, q = fcQuestion(before, rb, next)!;
  assert.ok(q && q.ids.includes(c2)); assert.match(q.text, /PureFA is Fibre Channel\. Add a pair of FC switches to .*Rack \d/); assert.match(q.text, /2U and 310 W/);
  // yes (the default): the pair goes in the racks holding that cluster, and only those
  d = next;
  const L = layoutFc(d, run(d)), name = run(d).clusters.find(c => c.id === c2)!.name;
  const withFc = L.sites[0].racks.filter(k => k.fc), mine = L.sites[0].racks.filter(k => k.segs.some(g => g.cluster === name));
  assert.ok(withFc.length >= 1 && withFc.every(k => mine.includes(k)) && mine.every(k => k.fc), "FC switches exactly in that cluster's racks");
  assert.ok(L.sites[0].racks.some(k => !k.fc), "racks without FC clusters keep their units");
  assert.deepStrictEqual(kitAt(d, d.sites[0]).filter(k => k.kind === "fcsw"), [], "not in the site's kit");
  const ph = DIAGRAMS.find(x => x.id === "physical")!, s = draw(ph, d, 0);
  for (const t of [">FC switch A<", ">FC switch B<", ">NFS 10 TiB<", ">FC principal<", ">External storage<", ">PowerStore<", ">PureFA<", 'data-net="san"']) assert.ok(s.includes(t), t);
  // the storage column: one line per system labelled with its ports, the IP system on the fabric, the FC one on the FC bus
  assert.ok(s.indexOf(">PowerStore<") < s.indexOf(">PureFA<"), "IP systems first, then FC");
  const deep = draw(ph, d, 1); for (const t of ["ports to ToR A", "on fabric B"]) assert.ok(deep.includes(t), `zoomed in: ${t}`);
  assert.ok(!s.includes("ports to ToR A"), "port detail only when zoomed in");
  assert.ok(!s.includes(">SAN A<"), "no SAN lines across the top: FC storage cables straight to the FC switches");
  assert.ok(/FC HBA to FC switch A and B/.test(draw(ph, d, 2)), "zoomed in, an FC cluster's servers say how they reach the switches");
  assert.equal(fcQuestion(d, run(d), d), null, "nothing to ask once they're there");
  // no: nothing added, a Required check, a red line on the diagram; ticking it again puts them back
  A([{ op: "update", id: c2, values: { fcSw: false } }]);
  assert.ok(!layoutFc(d, run(d)).sites[0].racks.some(k => k.fc));
  assert.ok(layoutFc(d, run(d)).warnings.some(x => x.lvl === "crit" && /uses Fibre Channel storage, but .* no FC switches/.test(x.t)));
  assert.match(draw(ph, d, 0), /No FC switches in Rack/);
  A([{ op: "update", id: c2, values: { fcSw: true } }]); assert.equal(walk(d).find(x => x.cl.id === c2)!.cl.fcSw, undefined);
  // a kit with FC switches of its own: every rack has them, nothing is added per rack and nothing asked
  A([{ op: "update", id: d.sites[0].id, values: { kit: { add: "fcsw" } } }]);
  assert.equal(kitAt(d, d.sites[0]).filter(k => k.kind === "fcsw").length, 1); assert.ok(!layoutFc(d, run(d)).sites[0].racks.some(k => k.fc));
});

test("Pro physical diagram: the spines drop onto the bus, the bus reaches every rack, and rows below hang off a trunk", () => {
  const ph = DIAGRAMS.find(x => x.id === "physical")!;
  type L = { x1: number; y1: number; x2: number; y2: number };
  const lines = (g: string): L[] => [...g.matchAll(/<line x1="([\d.-]+)" y1="([\d.-]+)" x2="([\d.-]+)" y2="([\d.-]+)"/g)].map(m => ({ x1: +m[1], y1: +m[2], x2: +m[3], y2: +m[4] }));
  const seen = new Set<number>();
  for (const [base, hpr, fd] of [[newDesign(), 16, 0], [newDesign(), 2, 0], [newDesign(), 1, "auto"], [big(), 4, "auto"], [big(), 1, "auto"]] as [Design, number, number | string][]) {
    const a = apply(base, base.sites.map(x => ({ op: "update", id: x.id, values: { hostsPerRack: hpr, fdRacks: fd } }) as Op)); assert.deepEqual(a.errors, []);
    const d = a.design, racks = (draw(ph, d, 0).match(/>Rack \d+</g) || []).length; seen.add(racks);
    const s = draw(ph, d, 0), fab = [...s.matchAll(/<g data-net="fabric">(.*?)<\/g>/g)].map(m => lines(m[1]));
    if (racks === 1 && !/>Spine 1</.test(s)) { assert.equal(fab.length, 0, "a single rack with no spines: no wires to nowhere"); continue; }
    assert.ok(fab.length >= 1, `${racks} racks: a fabric`);
    const buses = fab.map(g => g[0]), onBus = (x: number, y: number) => buses.some(b => Math.abs(b.y1 - y) < 0.01 && x >= Math.min(b.x1, b.x2) - 0.01 && x <= Math.max(b.x1, b.x2) + 0.01);
    for (const g of fab) for (const v of g.slice(1)) {
      assert.equal(v.x1, v.x2, "drops and trunks are vertical");
      assert.ok(onBus(v.x2, Math.max(v.y1, v.y2)), `${racks} racks: a drop ends on a bus`);
    }
    // the spine drops sit under the spine boxes
    const spines = [...s.matchAll(/<text x="([\d.-]+)"[^>]*>Spine \d</g)].map(m => +m[1]);
    for (const x of spines) assert.ok(fab[0].slice(1).some(v => Math.abs(v.x1 - x) < 0.01), `${racks} racks: spine at ${x} is wired`);
    // every rack's drop starts on its row's bus
    const tops = [...s.matchAll(/<line x1="([\d.-]+)" y1="([\d.-]+)" x2="\1" y2="[\d.-]+" stroke="[^"]+" stroke-width="1.2"\/>/g)].map(m => ({ x: +m[1], y: +m[2] }));
    for (const t of tops.filter(t => buses.some(b => Math.abs(b.y1 - t.y) < 0.01))) assert.ok(onBus(t.x, t.y), `${racks} racks: rack drop on the bus`);
  }
  assert.ok(seen.has(1) && [...seen].some(n => n > 8), `one rack and more than one row: ${[...seen]}`);
});

test("Pro Logical diagram: sites as columns, every component deployed in the cluster that runs it, stretched clusters with their witness", () => {
  const lg = DIAGRAMS.find(x => x.id === "logical")!;
  // one site: the management cluster runs the fleet's and the instance's components and each workload domain's vCenter (and its own NSX)
  let d = big(); const w = walk(d).find(x => x.dom.kind === "wld")!;
  d = apply(d, [{ op: "update", id: w.dom.id, values: { nsxCfg: { mgr: "own" } } }]).design;
  const s = draw(lg, d, 0);
  for (const n of ["Management vCenter", "Management NSX Manager ×3", "SDDC Manager", "VCF management services", "VCF Operations ×3", "VCF Identity Broker", "VCF License Server", "Fleet management services", "VCF Operations collector", "WLD-01 vCenter", "WLD-01 NSX Manager ×3", "NSX Edge ec01 ×2"]) assert.ok(s.includes(`<title>${n}`), n);
  assert.ok(s.includes(">VCF Operations</text>"), "the fleet's VCF Operations band");
  for (const n of ["Storage · ", "Virtual networking (NSX)", "Physical network · "]) assert.ok(s.includes(n), n);
  // the sizes layer: the management vCenter's size from the fleet sizing model
  assert.match(draw(lg, d, 1), /small · 4 vCPU · 21 GB|medium · \d+ vCPU/);
  // the product-family colours are theme tokens on the page and fixed colours in a download
  assert.match(s, /var\(--fam-infra, #[0-9a-f]{6}\)/); assert.doesNotMatch(lg.draw({ d, r: run(d), lib }, { on: () => true, view: null, print: true }), /var\(--/);
  // two sites, a stretched workload cluster and a witness site: both columns, site affinity and failover capacity, the witness
  let t = newDesign();
  t = apply(t, [{ op: "add", kind: "site", name: "B" }, { op: "add", kind: "site", witness: true }]).design;
  t = apply(t, [{ op: "update", id: walk(t)[1].cl.id, values: { hosts: 8, stretched: true } }]).design;
  const st = draw(lg, t, 0);
  for (const n of [">Site 1<", ">B<", "Witness site", "Site affinity · Site 1", "Failover capacity · B", "vSphere HA", "vSAN witness", "Layer 2 and 3", "Synchronous"]) assert.ok(st.includes(n), n);
  for (const x of walk(t)) assert.ok(st.includes(`data-el="cl:${x.cl.id}"`), x.cl.id);
});

import { plan as planOf } from "../../vcf9/src/ipplan.ts";
import { layout as layoutOf } from "../../vcf9/src/network.ts";
import { grid, gridRows } from "../../vcf9/src/pro/ipgrid.ts";
test("Pro Logical diagram: a component opens its own rows in the IP and DNS plan; one without addresses opens its cluster", () => {
  const d = big(), r = run(d), P = planOf(d, r, layoutOf(d, r)), lg = DIAGRAMS.find(x => x.id === "logical")!;
  const s = draw(lg, d, 0), keys = new Set(P.addrs.map(a => a.key).filter(Boolean));
  const hits = [...s.matchAll(/data-jump="ip" data-addr="([^"]+)" data-label="([^"]+)"/g)].map(m => ({ keys: JSON.parse(m[1].replace(/&quot;/g, '"')) as string[], label: m[2] }));
  assert.ok(hits.length >= 10, `components that open the plan: ${hits.length}`);
  for (const h of hits) { assert.ok(h.keys.length, h.label); for (const k of h.keys) assert.ok(keys.has(k), `${h.label}: ${k} is a row in the plan`); }
  // the management NSX Manager opens the VIP and every node; a vCenter opens its one row
  const nsx = hits.find(h => h.label.startsWith("Management NSX Manager"))!, vc = hits.find(h => h.label === "Management vCenter")!;
  assert.ok(nsx.keys.length >= 2 && vc.keys.length === 1);
  // the grid then shows just those rows, and every row again once cleared
  grid.only = { keys: nsx.keys, label: nsx.label };
  try { assert.deepEqual(gridRows(P).addrs.map(a => a.key).sort(), [...nsx.keys].sort()); } finally { grid.only = null; }
  assert.equal(gridRows(P).addrs.length, P.addrs.length);
  // the VMs box has no address: it isn't a link of its own, so a click opens its cluster
  assert.match(s, /<g><title>\d[\d,]* VMs/);
});

test("Pro Network, Storage and Identity diagrams: every network, storage system and sign-in component is drawn and opens its place", () => {
  let d = big();
  const A = (ops: Op[]) => { const a = apply(d, ops); assert.deepEqual(a.errors, []); d = a.design; return a; };
  const wl = walk(d).find(x => x.dom.kind === "wld")!;
  A([{ op: "update", id: wl.dom.id, values: { nsxCfg: { conn: "distributed" } } }, { op: "update", id: "identity", values: { idp: "entra" } }, { op: "add", kind: "role", starter: true }]);
  const r = run(d), P = planOf(d, r, layoutOf(d, r)), links = (s: string) => [...s.matchAll(/data-jump="ip" data-gt="(\w+)" data-addr="([^"]*)"/g)].map(m => ({ gt: m[1], keys: JSON.parse(m[2].replace(/&quot;/g, '"')) as string[] }));
  const netKeys = new Set(P.nets.map(n => n.key)), adrKeys = new Set(P.addrs.map(a => a.key).filter(Boolean));
  const dg = (id: string) => DIAGRAMS.find(x => x.id === id)!;
  // Network: the management networks, Edge uplinks, the distributed external VLAN, a Tier-0 per Edge cluster; each link a real row
  const ns = draw(dg("network"), d, 0), nl = links(ns);
  for (const l of nl) for (const k of l.keys) assert.ok(l.gt === "nets" ? netKeys.has(k) : adrKeys.has(k), `${l.gt} ${k}`);
  for (const n of P.nets.filter(x => ["vmmgmt", "vcfmgmt", "up1", "up2", "dtgw", "witness"].includes(x.kind))) assert.ok(nl.some(l => l.keys.includes(n.key)), `network ${n.key} on the diagram`);
  assert.ok(nl.filter(l => l.gt === "bgp").length >= P.bgp.length && P.bgp.length > 0, "each centralized domain's Tier-0 opens BGP");
  assert.match(ns, /Distributed/); assert.match(ns, /External VLAN/);
  for (const c of r.clusters) assert.ok(ns.includes(`data-el="cl:${c.id}"`), `host networking for ${c.name}`);
  // Storage: every cluster and every storage system, the systems opening Storage
  const ss = draw(dg("storage"), d, 0);
  for (const c of r.clusters) assert.ok(ss.includes(`data-el="cl:${c.id}"`), c.name);
  for (const a of d.arrays) assert.ok(ss.includes(`data-jump="storage" data-el="arr:${a.id}"`), a.name);
  // Identity: each domain's vCenter opens its address; the provider and the roles open Identity and access
  const is = draw(dg("identity"), d, 0), il = links(is);
  for (const x of walk(d)) if (x.ci === 0) { const a = P.addrs.find(z => z.owner === x.dom.id && z.comp === "vcenter"); if (a?.key) assert.ok(il.some(l => l.keys.includes(a.key!)), `vCenter of ${x.dom.id}`); }
  assert.match(is, /Microsoft Entra ID/); assert.match(is, /data-jump="identity" data-el="sec:identity"/); assert.match(is, />vcf-admins</);
  assert.doesNotMatch(is, /password:/i, "never a password");
});

test("Pro Logical and Storage diagrams: a fleet or cluster at a site of its own starts at the top of its column", () => {
  let d = newDesign();
  const A = (ops: Op[]) => { const a = apply(d, ops); assert.deepEqual(a.errors, []); d = a.design; return a; };
  A([{ op: "add", kind: "site", name: "Site 2" }, { op: "add", kind: "site", name: "Site 3" }, { op: "add", kind: "fleet" }]);
  A([{ op: "update", id: walk(d)[0].cl.id, values: { hosts: 8, stretched: true } }, { op: "update", id: d.fleets[1].id, values: { site: d.sites[2].id } }]);
  const lg = draw(DIAGRAMS.find(x => x.id === "logical")!, d, 0), y = (s: string, t: string) => +(s.match(new RegExp(`<text x="[\\d.]+" y="([\\d.]+)"[^>]*>${t}<`)) || [])[1];
  assert.equal(y(lg, "Fleet 2"), y(lg, "Fleet 1"), "Fleet 2 at Site 3 is level with Fleet 1, not under it");
  const st = draw(DIAGRAMS.find(x => x.id === "storage")!, d, 0), tops = [...st.matchAll(/<g data-jump="fleet" data-el="cl:[^"]+"><title>[^<]*<\/title><rect x="[\d.]+" y="([\d.]+)"/g)].map(m => +m[1]);
  assert.equal(Math.min(...tops), tops[tops.length - 1], "Site 3's cluster starts at the top, level with the stretched one");
});

import { ipGrid } from "../../vcf9/src/pro/ipgrid.ts";
test("Pro object names: each row says its cluster and what it's for, and the full name is never cut short", () => {
  const d = big(), r = run(d), P = planOf(d, r, layoutOf(d, r));
  for (const o of P.objects.filter(x => x.kind === "Distributed port group")) assert.ok(/^(ESX management|VM management|VCF management|vMotion|vSAN|NFS storage|IP storage|NSX Edge uplink [12], to ToR [AB])/.test(o.note), `${o.name}: ${o.note}`);
  for (const o of P.objects) assert.ok(o.note, `${o.kind} ${o.name} says what it's for`);
  grid.tab = "objs"; grid.only = null;
  try {
    const h = ipGrid.render({ d, r, lib });
    assert.match(h, /<th>Cluster<\/th><th>Object<\/th><th>What it's for<\/th><th>Name<\/th>/);
    assert.match(h, /<td class="objname"><code>[^<]+-pg-vmotion<\/code>/);
  } finally { grid.tab = "nets"; }
});

test("Pro diagrams: component boxes list every node's DNS name when zoomed in, and its address one layer deeper", () => {
  let d = newDesign();
  d = apply(d, [{ op: "update", id: "plan", values: { domain: "acme.com", customer: "acme" } }, { op: "update", id: "s1", values: { block: "10.10.0.0/16", code: "nyc" } }]).design;
  const v = { d, r: run(d), lib };
  for (const id of ["logical", "network"]) {
    const dg = DIAGRAMS.find(x => x.id === id)!, s = dg.draw(v, { on: () => true, view: null, print: false });
    const nsx = (s.match(/>([^<]*nsx[^<]*\.acme\.com[^<]*)</g) || []).length;
    assert.ok(nsx >= 4, `${id}: the NSX Manager VIP and its three nodes by name (${nsx})`);
    assert.match(s.replace(/<title>[\s\S]*?<\/title>/g, ""), /\.acme\.com · 10\.10\.\d+\.\d+</, `${id}: the deepest layer adds each address`);
  }
  // the logical diagram's DNS names layer: names only; the Addresses layer adds them, and the layout stays put
  const lg = DIAGRAMS.find(x => x.id === "logical")!;
  assert.deepEqual(lg.layers.map(l => l.name), ["Components", "Sizes", "DNS names", "Addresses"]);
  const names = lg.draw(v, { on: (l: string) => l !== "ips", view: null, print: false }), adr = lg.draw(v, { on: () => true, view: null, print: false });
  assert.ok(!/<text[^>]*>[^<]*\b10\.10\.\d+\.\d+[^<]*<\/text>/.test(names.replace(/<title>[\s\S]*?<\/title>/g, "")), "no addresses at DNS names");
  assert.equal(names.match(/viewBox="[^"]*"/)![0], adr.match(/viewBox="[^"]*"/)![0], "same size at every layer");
  assert.equal(DIAGRAMS.find(x => x.id === "network")!.layers.at(-1)!.name, "Gateways, BGP and addresses");
});

test("Distributed switches: shared in a domain is one switch with its port groups listed once; LAG and sharing are checked", () => {
  let d = newDesign();
  const wld = d.fleets[0].instances[0].domains[1], A = (o: Op[]) => { const a = apply(d, o); assert.deepEqual(a.errors, []); d = a.design; return a; };
  const c2 = A([{ op: "add", kind: "cluster", to: wld.id, hosts: 4 }]).added[0];
  A([{ op: "update", id: wld.clusters[0].id, values: { vds: "shared" } }, { op: "update", id: c2, values: { vds: "shared", lag: "lag" } }]);
  const rows = objectNames(d).rows.filter(o => o.domain === "WLD-01");
  const sw = rows.filter(o => o.kind === "Distributed switch").map(o => o.name);
  assert.equal(new Set(sw).size, sw.length, "listed once"); assert.ok(sw.every(n => !/-cl\d\d-vds/.test(n)), "named for the domain");
  const r = run(d);
  assert.ok(r.warnings.some(w => /share a distributed switch\. That's supported from VCF 9\.1\.1/.test(w.t)));
  assert.ok(r.warnings.some(w => w.lvl === "warn" && /LAG \(LACP\) uplinks/.test(w.t)));
  const h = A([{ op: "add", kind: "hostType", template: "L" }]).added[0];
  A([{ op: "update", id: c2, values: { hostType: h } }]);
  assert.ok(run(d).warnings.some(w => w.lvl === "crit" && /sharing a distributed switch have different NICs/.test(w.t)));
});

test("External storage controllers: active/active or ALUA, in the design document with the multipathing", () => {
  let d = newDesign();
  const A = (o: Op[]) => { const a = apply(d, o); assert.deepEqual(a.errors, []); d = a.design; return a; };
  const a = A([{ op: "add", kind: "array", name: "PowerStore", protocol: "fc" }]).added[0];
  A([{ op: "update", id: d.fleets[0].instances[0].domains[1].clusters[0].id, values: { storage: a } }]);
  assert.equal(apply(d, [{ op: "update", id: a, values: { controllers: "both" } }]).errors.length, 1);
  const hld = () => { const r = run(d); return JSON.stringify(buildReport(d, r, layout(d, r), "2026-12-04").sections.find(s => s.id === "storage")); };
  assert.match(hld(), /To be defined/);
  A([{ op: "update", id: a, values: { controllers: "alua" } }]);
  assert.match(hld(), /Active\/standby \(ALUA\)/); assert.match(hld(), /Multipathing: PowerStore: one controller owns each volume/);
});

test("Naming: switch between Simple and Broadcom's either way; any edit makes it Custom", async () => {
  const { namingOf, NAMING_PRESETS } = await import("../../vcf9/src/ipplan.ts");
  const { newPlan } = await import("../../vcf9/src/design.ts");
  let d = newDesign(); const P = () => ({ ...newPlan(), ...d.plan });
  assert.equal(namingOf(P()), "simple");
  d = apply(d, [{ op: "update", id: "plan", values: { ...NAMING_PRESETS.broadcom, namesReplace: true } }]).design;
  assert.equal(namingOf(P()), "broadcom");
  d = apply(d, [{ op: "update", id: "plan", values: { names: { vcenter: "vcsa" } } }]).design;
  assert.equal(namingOf(P()), "custom");
  d = apply(d, [{ op: "update", id: "plan", values: { ...NAMING_PRESETS.simple, namesReplace: true } }]).design;
  assert.equal(namingOf(P()), "simple", "back to where it started");
  const card = CARDS.find(c => c.id === "ipplan")!.render({ d, r: run(d), lib });
  assert.match(card, /data-act="plan:naming" data-preset="simple" aria-pressed="true"/);
  assert.match(card, /data-act="plan:naming" data-preset="broadcom" aria-pressed="false"/);
});

test("Short names: each field shows the first name it makes here; Broadcom's shared nsx short name says how cluster and nodes differ", async () => {
  const { NAMING_PRESETS, plan } = await import("../../vcf9/src/ipplan.ts");
  const { setFold } = await import("../../vcf9/src/ui.ts");
  let d = newDesign(); d = apply(d, [{ op: "update", id: "plan", values: { domain: "acme.com" } }, { op: "update", id: "s1", values: { block: "10.10.0.0/16", code: "sfo" } }]).design;
  d = apply(d, [{ op: "update", id: "plan", values: { ...NAMING_PRESETS.broadcom, namesReplace: true } }]).design;
  const r = run(d), P = plan(d, r, layout(d, r)), host = (c: string) => P.addrs.filter(a => a.comp === c).map(a => a.fqdn.split(".")[0]);
  assert.match(host("nsxVip")[0], /nsx01$/); assert.deepEqual(host("nsxNode").slice(0, 3).map(h => h.slice(-1)), ["a", "b", "c"], "the nodes add a letter");
  setFold("ipplan:names", true); const card = CARDS.find(c => c.id === "ipplan")!.render({ d, r, lib }); setFold("ipplan:names", false);
  assert.ok(card.includes(`For example: ${host("vcenter")[0]}`)); assert.ok(card.includes(`For example: ${host("nsxVip")[0]}`));
  assert.match(card, /same as NSX Manager cluster address/); assert.match(card, /the cluster address takes nsx01, and each node adds a letter \(nsx01a/);
  assert.match(card, /Not in this design yet/, "HCX Manager and the like, until there is one");
});

test("Physical: one line for the same VLANs in every rack (opens that site's networks); Layer 3 racks keep their own lists", () => {
  const ph = DIAGRAMS.find(x => x.id === "physical")!;
  let d = newDesign(); d = apply(d, [{ op: "update", id: d.sites[0].id, values: { topology: "l2", hostsPerRack: 4 } }]).design;
  const s = draw(ph, d, 2);
  assert.match(s, /Same VLANs and subnets in every rack \(Layer 2 or BGP-EVPN\)/); assert.match(s, new RegExp(`data-jump="ip" data-gt="nets" data-site="${d.sites[0].id}"`));
  assert.doesNotMatch(s, /Networks in Rack|Networks in every rack/);
  d = apply(d, [{ op: "update", id: d.sites[0].id, values: { topology: "l3" } }]).design;
  const t = draw(ph, d, 2); assert.match(t, /Networks in Rack 1/); assert.doesNotMatch(t, /Same VLANs and subnets in every rack/);
});

test("Logical: each fleet's Operations band spans all its instances; instances fill each site from the top; clusters show their sizing policy", () => {
  let d = newDesign(); d = apply(d, [{ op: "add", kind: "site", name: "Site B" }, { op: "add", kind: "site", name: "Site C" }, { op: "add", kind: "fleet" }, { op: "add", kind: "instance", to: d.fleets[0].id }]).design;
  const sb = d.sites.find(s => s.name === "Site B")!.id, sc = d.sites.find(s => s.name === "Site C")!.id;
  d = apply(d, [{ op: "update", id: d.fleets[0].instances[1].id, values: { site: sb } }, { op: "update", id: d.fleets[1].id, values: { site: sc } }]).design;
  const lg = DIAGRAMS.find(x => x.id === "logical")!, s = lg.draw({ d, r: run(d), lib }, { on: () => true, view: null, print: false });
  const yOf = (t: string) => { const m = s.match(new RegExp(`<text x="[\\d.]+" y="([\\d.]+)"[^>]*>${t}<`)); assert.ok(m, t); return +m![1]; };
  // Fleet 1's band covers Site 1 and Site B (both its instances); its instances sit under it, level with each other
  const band = s.match(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="38"[^>]*fam-ops/)!; assert.ok(+band[2] > 900, "across two site columns");
  assert.match(s, /Fleet 1 · VCF Operations</); assert.match(s, /licensing for Instance 1 and Instance 2 · runs in Instance 1&#39;s management domain/);
  assert.equal(yOf("Fleet 1 · VCF Instance 1"), yOf("Fleet 1 · VCF Instance 2"));
  assert.ok(yOf("Fleet 1 · VCF Instance 1") > yOf("Fleet 1 · VCF Operations"));
  // Fleet 2 at Site C starts at the top of its column, level with Fleet 1
  assert.equal(yOf("Fleet 2 · VCF Operations"), yOf("Fleet 1 · VCF Operations"));
  assert.equal((s.match(/· VCF Operations</g) || []).length, 2, "one band per fleet");
  assert.match(s, /Sizing: General purpose/); assert.match(s, /<title>Sizing policy [^<]*from the design/);
});

test("Blank start (desktop app): no fleets, every card, diagram, panel and output works; Create fleet adds one management domain and cluster", async () => {
  const { blankDesign } = await import("../../vcf9/src/design.ts");
  const { load } = await import("../../vcf9/src/ops.ts");
  const { plan } = await import("../../vcf9/src/ipplan.ts");
  const { workbookSheets } = await import("../../vcf9/src/report.ts");
  const { PANELS } = await import("../../vcf9/src/cards/index.ts");
  let d = blankDesign(); const r = run(d), v = { d, r, lib };
  assert.deepEqual([d.fleets.length, r.hosts, r.clusters.length], [0, 0, 0]); assert.ok(d.sites.length && d.hostTypes.length, "a site and the host types to start from");
  plan(d, r, layout(d, r));
  for (const c of CARDS) assert.equal(typeof c.render(v), "string", c.id);
  for (const p of PANELS) assert.equal(typeof p.render(v), "string", p.id);
  for (const t of TABS) for (const p of t.panels || []) p.render(v);
  for (const dg of DIAGRAMS) assert.match(dg.draw(v, { on: () => true, view: null, print: false }), /^<svg/, dg.id);
  for (const n of NAV) n.count(v); assert.doesNotMatch(strip(v), />OK</, "no OK before there's anything to check");
  buildReport(d, r, layout(d, r), "2026-12-04"); workbookSheets(d, r, layout(d, r));
  assert.match(CARDS.find(c => c.id === "fleet")!.render(v), /Start with your first fleet[\s\S]*data-add="fleet"/);
  // a saved blank design opens blank in the desktop app (the one-page designer puts its starting fleet back)
  assert.equal(load(JSON.parse(JSON.stringify(d)), blankDesign).design.fleets.length, 0);
  assert.equal(load(JSON.parse(JSON.stringify(d)), newDesign).design.fleets.length, 1);
  // Create fleet: one instance, its management domain, one management cluster
  const a = apply(d, [{ op: "add", kind: "fleet" }]); assert.deepEqual(a.errors, []); d = a.design;
  const f = d.fleets[0]; assert.deepEqual([d.fleets.length, f.instances.length, f.instances[0].domains.map(x => x.kind), f.instances[0].domains[0].clusters.length], [1, 1, ["mgmt"], 1]);
  assert.ok(run(d).hosts > 0);
  // the desktop app starts from the blank design and the draw-in respects reduced motion
  const main = readFileSync(join(ROOT, "vcf9/src/pro/main.ts"), "utf8"); assert.match(main, /setFresh\(blankDesign\)/); assert.match(main, /prefers-reduced-motion/);
});

test("dropdowns open on the first click: redraws keep controls and leave an open list alone", () => {
  const main = readFileSync(join(ROOT, "vcf9/src/pro/main.ts"), "utf8"), patch = readFileSync(join(ROOT, "vcf9/src/patch.ts"), "utf8");
  // the menu, header buttons, tabs, diagram toolbar and summary strip are patched, not rebuilt (a rebuilt dropdown or button loses
  // the click that was on it; the toolbar's "Detail by zoom" list used to shut on every redraw)
  for (const id of ["side", "tabs", "hdrbtns", "strip", "proj"]) assert.doesNotMatch(main, new RegExp(`\\$\\("${id}"\\)\\.innerHTML\\s*=`), id);
  assert.doesNotMatch(main, /toolsEl\.innerHTML\s*=\s*diagramTools\(t\);\s*\n\s*host\.replaceChildren[\s\S]*toolsEl\.innerHTML/);
  assert.match(main, /patchInner\(toolsEl, diagramTools\(t\)\)/);
  // the right side waits while a click is under way or a list is open (a busy page shows the list late), for 3 seconds at most
  assert.match(main, /select:open/); assert.match(main, /< 3000/); assert.match(main, /addEventListener\("pointerdown", \(e\) => \{ pressed =/);
  // the patcher leaves an open dropdown as it is and brings it up to date once its list closes
  assert.match(patch, /if \(listOpen\(a\)\) \{ hold\(a, b\); return; \}/); assert.match(patch, /matches\(":open"\)/);
  assert.match(patch, /export function patchInner/);
});

test("Copyright: the LICENSE, a notice on every VCF Design Studio page and in the help, and a header on every built file and style", () => {
  const C = "© 2026 David Chung (vCloudOne). All rights reserved.", LIC = readFileSync(join(ROOT, "LICENSE"), "utf8");
  assert.match(LIC, /^Copyright \(c\) 2026 David Chung \(vCloudOne\)\. All rights reserved\./); assert.match(LIC, /may not:/); assert.match(LIC, /SheetJS .*Apache License 2\.0/); assert.match(LIC, /Clarity City font/);
  for (const p of ["vcf-design-studio/index.html", "vcf-design-studio-ai/index.html", "vcf9-design-studio/index.html", "vcf-design-studio-pro/index.html"]) assert.ok(readFileSync(join(ROOT, p), "utf8").includes(C), p);
  assert.ok(readFileSync(join(ROOT, "vcf9/src/pro/main.ts"), "utf8").includes(C), "the help dialog");
  for (const p of ["vcf-design-studio-pro/pro.css", "vcf9-design-studio/designer.css", "vcf9-design-studio/vcf9.css", "vcf-design-studio/studio.css"]) assert.match(readFileSync(join(ROOT, p), "utf8"), /^\/\* Copyright \(c\) 2026 David Chung/, p);
  for (const p of ["vcf9-design-studio/app/vcf9/src/pro/main.js", "vcf9-design-studio/app/vcf9/src/engine.js", "vcf-design-studio/app/studio/src/main.js"]) assert.match(readFileSync(join(ROOT, p), "utf8"), /^\/\/ Copyright \(c\) 2026 David Chung \(vCloudOne\)\. All rights reserved\./, p);
});
