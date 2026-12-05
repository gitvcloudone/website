// NSX Federation in VCF Design Studio: locations across VCF instances, Global Manager clusters (active and standby) on the management
// clusters, their addresses, RTEP networks, the checks, the card, the diagrams and the design document.
import { test } from "node:test";
import assert from "node:assert/strict";
import { newDesign } from "../../vcf9/src/design.ts";
import type { Design } from "../../vcf9/src/design.ts";
import { apply, load } from "../../vcf9/src/ops.ts";
import type { Op } from "../../vcf9/src/ops.ts";
import { design as run } from "../../vcf9/src/engine.ts";
import { plan } from "../../vcf9/src/ipplan.ts";
import { layout } from "../../vcf9/src/network.ts";
import { CARDS } from "../../vcf9/src/cards/index.ts";
import { NAV } from "../../vcf9/src/pro/nav.ts";
import { DIAGRAMS } from "../../vcf9/src/pro/diagrams/index.ts";
import { buildReport, workbookSheets } from "../../vcf9/src/report.ts";
import { NSXMGR } from "../../engine/src/knowledge.ts";

const lib = { list: () => [], assign: () => null };
function two() {
  let d = newDesign(); const A = (o: Op[]) => { const a = apply(d, o); assert.deepEqual(a.errors, []); d = a.design; return a; };
  A([{ op: "update", id: "plan", values: { domain: "acme.com", customer: "acme" } }, { op: "update", id: "s1", values: { block: "10.10.0.0/16", code: "nyc" } }]);
  const s2 = A([{ op: "add", kind: "site", name: "Boston" }]).added[0]; A([{ op: "update", id: s2, values: { block: "10.20.0.0/16", code: "bos" } }]);
  const i2 = A([{ op: "add", kind: "instance", to: d.fleets[0].id }]).added[0]; A([{ op: "update", id: i2, values: { site: s2 } }]);
  return { A, get d(): Design { return d; }, i1: d.fleets[0].instances[0].id, i2 };
}
const gmItems = (r: ReturnType<typeof run>) => r.clusters.flatMap(c => c.mgmt.items.filter(i => /Global Manager/.test(i.name)).map(i => ({ cl: c.name, ...i })));

test("Federation: Auto joins every management domain's NSX Manager, the Global Manager in the first instance and the standby in the second", () => {
  const S = two(); const id = S.A([{ op: "add", kind: "federation" }]).added[0];
  const F = S.d.federations![0];
  assert.equal(F.id, id); assert.equal(F.members.length, 2); assert.equal(F.active, S.i1); assert.equal(F.standby, S.i2);
  const r = run(S.d), g = gmItems(r);
  assert.equal(g.length, 2, "an active and a standby cluster"); for (const x of g) assert.deepEqual([x.vcpu, x.ram], [NSXMGR.medium[0] * 3, NSXMGR.medium[1] * 3]);
  assert.ok(g.some(x => /active/.test(x.name) && /i1-mgmt/.test(x.cl)) && g.some(x => /standby/.test(x.name) && /i2-mgmt/.test(x.cl)));
  // each location needs an Edge cluster: the management domains have one, so only the info about latency, NAT and RTEPs
  assert.deepEqual(r.warnings.filter(w => /Federation/.test(w.t) && w.lvl !== "info").map(w => w.t), []);
  const L = load(JSON.parse(JSON.stringify(S.d)), newDesign); assert.equal(L.design.federations!.length, 1);
});

test("Federation: the checks (two instances, one federation per NSX Manager, standby apart, Edge clusters, four hosts)", () => {
  const S = two(); const id = S.A([{ op: "add", kind: "federation" }]).added[0], [m1, m2] = S.d.federations![0].members;
  const t = () => run(S.d).warnings.filter(w => /Federation/.test(w.t)).map(w => `${w.lvl} ${w.t}`).join("\n");
  S.A([{ op: "update", id, values: { member: { [m2]: false } } }]); assert.match(t(), /crit .*two or more VCF instances/);
  S.A([{ op: "update", id, values: { member: { [m2]: true } } }, { op: "update", id, values: { standby: S.i1 } }]); assert.match(t(), /crit .*standby Global Manager cluster is in the same instance/);
  S.A([{ op: "update", id, values: { standby: "" } }]); assert.match(t(), /warn .*no standby Global Manager cluster.*VCF-NSX-GM-RCMD-CFG-008/);
  S.A([{ op: "update", id, values: { standby: S.i2 } }, { op: "add", kind: "federation", members: [m1, m2] }]); assert.match(t(), /crit .*already in NSX Federation 1/);
  S.A([{ op: "remove", id: S.d.federations![1].id }]);
  const mc = S.d.fleets[0].instances[1].domains[0].clusters[0].id; S.A([{ op: "update", id: mc, values: { edge: false, hosts: 3 } }]);
  assert.match(t(), /warn .*has no Edge cluster/); assert.match(t(), /warn .*need four hosts/);
  assert.equal(apply(S.d, [{ op: "update", id, values: { size: "huge" } }]).errors.length, 1);
  // removing the second instance takes its location and standby
  const a = apply(S.d, [{ op: "remove", id: S.i2 }]); assert.deepEqual(a.errors, []); assert.equal(a.design.federations![0].members.length, 1); assert.equal(a.design.federations![0].standby, undefined);
});

test("Federation: Global Manager addresses on VM management, an RTEP network on each Edge cluster, the card, diagrams and HLD", () => {
  const S = two(); S.A([{ op: "add", kind: "federation", }, { op: "update", id: "plan", values: { pattern: "{location}-{domain}-{component}{n}{node}", sep: "" } }]);
  const r = run(S.d), P = plan(S.d, r, layout(S.d, r));
  const gm = P.addrs.filter(a => a.comp === "gm" || a.comp === "gmVip");
  assert.equal(gm.length, 8, "a VIP and three nodes, active and standby"); for (const a of gm) assert.match(a.net, /:vmmgmt$/);
  assert.equal(new Set(gm.map(a => a.fqdn)).size, 8);
  const rt = P.nets.filter(n => n.kind === "rtep"); assert.equal(rt.length, 2, "one per Edge cluster at a location"); for (const n of rt) assert.ok(n.vlan && n.cidr);
  const tep = P.nets.filter(n => n.kind === "etep"); assert.ok(rt.every(n => !tep.some(e => e.vlan === n.vlan)), "RTEP and TEP on separate VLANs");
  const v = { d: S.d, r, lib }, card = CARDS.find(c => c.id === "federation")!.render(v);
  assert.match(card, /NSX Federation/); assert.match(card, /data-key="member\./);
  assert.doesNotMatch(CARDS.find(c => c.id === "nsx")!.render(v), /data-key="member\./, "federation has its own card now");
  const nav = NAV.find(n => n.card.id === "federation")!; assert.deepEqual(nav.count(v), { t: "1", bad: false });
  const lg = DIAGRAMS.find(x => x.id === "logical")!.draw(v, { on: () => true, view: null, print: false });
  assert.match(lg, /NSX Federation · Global Manager/); assert.match(lg, /data-jump="federation" data-el="fed:/); assert.match(lg, /NSX Global Manager \(active\)/);
  assert.match(DIAGRAMS.find(x => x.id === "network")!.draw(v, { on: () => true, view: null, print: false }), /Edge RTEP \(Federation\)/);
  const rep = JSON.stringify(buildReport(S.d, r, layout(S.d, r), "2026-12-04").sections.find(s => s.id === "nsx"));
  assert.match(rep, /Global Manager cluster of three nodes/); assert.ok(workbookSheets(S.d, r, layout(S.d, r)).some(s => s.name === "NSX Federation"));
});

test("NSX Federation: its own menu entry, shown with one instance (how to get a second), red when it has a problem", () => {
  let d = newDesign(); const r = run(d), v = { d, r, lib };
  const card = CARDS.find(c => c.id === "federation")!.render(v);
  assert.match(card, /this design has one/); assert.match(card, /data-goto="fleet"/); assert.doesNotMatch(card, /\+ Federation/);
  assert.equal(NAV.find(n => n.card.id === "federation")!.count(v), null);
  const S = two(); S.A([{ op: "add", kind: "federation" }]); d = S.d; const id = d.federations![0].id;
  const a = apply(d, [{ op: "update", id, values: { standby: d.federations![0].active } }]); assert.deepEqual(a.errors, []);
  assert.deepEqual(NAV.find(n => n.card.id === "federation")!.count({ d: a.design, r: run(a.design), lib }), { t: "1", bad: true });
});
