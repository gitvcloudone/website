// HCX in VCF Design Studio: site pairs into the design, HCX Managers per vCenter, service mesh appliances on their cluster (VCF
// Operations HCX 9.x sizes), their addresses, the checks, the card, the diagrams and the design document.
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
import { DIAGRAMS } from "../../vcf9/src/pro/diagrams/index.ts";
import { buildReport, workbookSheets } from "../../vcf9/src/report.ts";
import { HCX9 } from "../../engine/src/knowledge.ts";

const lib = { list: () => [], assign: () => null };
function mk() { let d = newDesign(); const A = (o: Op[]) => { const a = apply(d, o); assert.deepEqual(a.errors, []); d = a.design; return a; };
  A([{ op: "update", id: "plan", values: { domain: "acme.com", customer: "acme" } }, { op: "update", id: "s1", values: { block: "10.10.0.0/16", code: "nyc" } }]);
  return { A, get d(): Design { return d; } }; }
const hcxItems = (r: ReturnType<typeof run>) => r.clusters.flatMap(c => c.mgmt.items.filter(i => /HCX/.test(i.name)).map(i => ({ cl: c.name, ...i })));

test("HCX: a site pair from outside adds an HCX Manager on the management cluster and the service mesh on the destination cluster", () => {
  const S = mk(); const id = S.A([{ op: "add", kind: "hcx" }]).added[0];
  const x = S.d.hcx![0], wld = S.d.fleets[0].instances[0].domains[1];
  assert.equal(x.id, id); assert.equal(x.target, wld.id); assert.equal(x.source, ""); assert.deepEqual([x.ne, x.neHa], [1, true]);
  const r = run(S.d), it = hcxItems(r);
  assert.deepEqual(HCX9.manager, [4, 12, 60], "VCF Operations HCX 9.x system requirements");
  const mgr = it.find(i => /HCX Manager/.test(i.name))!; assert.match(mgr.cl, /mgmt/); assert.deepEqual([mgr.vcpu, mgr.ram, mgr.disk], HCX9.manager);
  assert.ok(it.some(i => /Interconnect/.test(i.name) && /wld01/.test(i.cl)));
  const ne = it.find(i => /Network Extension/.test(i.name))!; assert.equal(ne.vcpu, HCX9.ne[0] * 2, "an HA pair");
  assert.ok(r.warnings.some(w => /outside this design.*alternative license source/.test(w.t)));
  assert.equal(load(JSON.parse(JSON.stringify(S.d)), newDesign).design.hcx!.length, 1);
});

test("HCX: a pair between two domains here puts a mesh at both sides; one HCX Manager per vCenter; removing the destination removes it", () => {
  const S = mk(); const f = S.d.fleets[0], i2 = S.A([{ op: "add", kind: "instance", to: f.id }]).added[0], w2 = S.A([{ op: "add", kind: "domain", to: i2, hosts: 4 }]).added[0];
  const w1 = S.d.fleets[0].instances[0].domains[1].id;
  S.A([{ op: "add", kind: "hcx", source: w1, target: w2 }, { op: "add", kind: "hcx", target: w2 }]);
  const r = run(S.d), it = hcxItems(r);
  assert.equal(it.filter(i => /HCX Manager/.test(i.name)).length, 2, "one per vCenter: the source's and the destination's");
  assert.equal(it.filter(i => /Interconnect/.test(i.name)).length, 3, "both sides of the first pair, the destination of the second");
  assert.equal(apply(S.d, [{ op: "update", id: S.d.hcx![0].id, values: { source: w2 } }]).design.hcx![0].source, w2, "kept: the check flags it");
  assert.ok(run(apply(S.d, [{ op: "update", id: S.d.hcx![0].id, values: { source: w2 } }]).design).warnings.some(w => w.lvl === "crit" && /same domain/.test(w.t)));
  const a = apply(S.d, [{ op: "remove", id: w2 }]); assert.deepEqual(a.errors, []); assert.equal(a.design.hcx, undefined); assert.match(a.notes.join(" "), /HCX site pairs went with it/);
});

test("HCX: addresses (Manager by name, mesh on management, Interconnect on vMotion, a dedicated uplink network), card, diagrams, HLD", () => {
  const S = mk(); const id = S.A([{ op: "add", kind: "hcx" }]).added[0]; S.A([{ op: "update", id, values: { uplink: "own", sourceName: "Old DC" } }]);
  const r = run(S.d), P = plan(S.d, r, layout(S.d, r));
  const mgr = P.addrs.find(a => a.comp === "hcx")!; assert.match(mgr.fqdn, /hcx.*\.acme\.com$/); assert.match(mgr.net, /:vmmgmt$/);
  assert.ok(P.addrs.some(a => a.comp === "hcxMesh" && /:vmmgmt$/.test(a.net)));
  assert.ok(P.addrs.some(a => a.comp === "hcxVmo" && /:vmotion:/.test(a.net)), "the Interconnect on vMotion");
  const up = P.nets.find(n => n.kind === "hcxup")!; assert.equal(up.need, 3, "Interconnect and two Network Extension"); assert.ok(up.vlan && up.cidr);
  const v = { d: S.d, r, lib }, card = CARDS.find(c => c.id === "hcx")!.render(v); assert.match(card, /data-key="neHa"/); assert.match(card, /Old DC/);
  const lg = DIAGRAMS.find(x => x.id === "logical")!.draw(v, { on: () => true, view: null, print: false });
  assert.match(lg, /Migration · VCF Operations HCX/); assert.match(lg, /HCX Manager/);
  assert.ok(buildReport(S.d, r, layout(S.d, r), "2026-12-04").sections.some(s => s.id === "hcx" && JSON.stringify(s).includes("Old DC")));
  assert.ok(workbookSheets(S.d, r, layout(S.d, r)).some(s => s.name === "HCX"));
  assert.equal(apply(S.d, [{ op: "update", id, values: { ne: 40 } }]).errors.length, 0, "clamped");
  assert.equal(apply(S.d, [{ op: "update", id, values: { uplink: "wifi" } }]).errors.length, 1);
});

test("HCX: WAN Optimization is gone (HCX 4.11.3 and VCF 9.0, KB 407101); a saved pair that had it loads without it and says so", () => {
  assert.equal((HCX9 as Record<string, unknown>).wan, undefined, "no WAN Optimization size in the knowledge");
  const S = mk(); S.A([{ op: "add", kind: "hcx" }]);
  const saved = JSON.parse(JSON.stringify(S.d)); saved.hcx[0].wanOpt = true;
  const l = load(saved, newDesign); assert.equal(l.note, ""); assert.match(l.info || "", /WAN Optimization was taken off/);
  assert.equal("wanOpt" in l.design.hcx![0], false);
  const r = run(l.design); assert.ok(!hcxItems(r).some(i => /WAN/.test(i.name)));
  const v = { d: l.design, r, lib }; assert.doesNotMatch(CARDS.find(c => c.id === "hcx")!.render(v), /data-key="wanOpt"/);
  assert.equal(load(JSON.parse(JSON.stringify(S.d)), newDesign).info, undefined, "nothing to say when there was none");
});
