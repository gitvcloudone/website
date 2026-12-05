// Disaster recovery in VCF Design Studio (VCF Protection and Recovery 9.1): protections and their rules, the appliances each vCenter
// needs, each recovery cluster's room with fan-in, the IP plan, the diagrams, the card and the design document.
import { test } from "node:test";
import assert from "node:assert/strict";
import { newDesign } from "../../vcf9/src/design.ts";
import type { Design } from "../../vcf9/src/design.ts";
import { apply, load } from "../../vcf9/src/ops.ts";
import type { Op } from "../../vcf9/src/ops.ts";
import { design as run } from "../../vcf9/src/engine.ts";
import { plan } from "../../vcf9/src/ipplan.ts";
import { layout } from "../../vcf9/src/network.ts";
import { objectNames } from "../../vcf9/src/objects.ts";
import { drCard } from "../../vcf9/src/cards/dr.ts";
import { DIAGRAMS } from "../../vcf9/src/pro/diagrams/index.ts";
import { buildReport, workbookSheets } from "../../vcf9/src/report.ts";
import { PNR } from "../../engine/src/knowledge.ts";
import type { PolicyLib } from "../../vcf9/src/ui.ts";

const lib: PolicyLib = { list: () => [], assign: () => null };
/** two VCF instances at two sites, each with a workload domain; a third instance at a third site for fan-in */
function sites(n = 2) {
  let d = newDesign();
  const A = (ops: Op[]) => { const a = apply(d, ops); assert.deepEqual(a.errors, []); d = a.design; return a; };
  const f = d.fleets[0];
  for (let k = 1; k < n; k++) {
    const [s, i] = A([{ op: "add", kind: "site" }, { op: "add", kind: "instance", to: f.id }]).added;
    A([{ op: "update", id: i, values: { site: s } }, { op: "add", kind: "domain", to: i, hosts: 4 }]);
  }
  const wld = (ii: number) => d.fleets[0].instances[ii].domains[1];
  return { get d() { return d; }, A, wld };
}
const crit = (r: ReturnType<typeof run>) => r.warnings.filter(w => w.lvl === "crit").map(w => w.t);
const mgmtItems = (r: ReturnType<typeof run>) => r.clusters.flatMap(c => c.mgmt.items.filter(i => /Protection and Recovery/.test(i.name)).map(i => ({ cl: c.name, ...i })));

test("DR: no protections, no change: no appliances, no DR checks, no replication network", () => {
  const S = sites(2), r = run(S.d);
  assert.deepEqual(r.dr, { protections: [], targets: [], vcenters: [], sites: [] });
  assert.equal(mgmtItems(r).length, 0);
  assert.ok(!r.warnings.some(w => /Disaster recovery/.test(w.t)));
  assert.ok(!plan(S.d, r, layout(S.d, r)).nets.some(n => n.kind === "vr"));
});

test("DR: a protection adds a Protection and Recovery appliance with each vCenter, on its management cluster, at both sites", () => {
  const S = sites(2), w1 = S.wld(0), w2 = S.wld(1);
  const id = S.A([{ op: "add", kind: "protection", from: w1.id, to: w2.clusters[0].id }]).added[0];
  const r = run(S.d), items = mgmtItems(r);
  assert.equal(items.length, 2, "one appliance per vCenter");
  for (const it of items) { assert.match(it.cl, /mgmt/); assert.deepEqual([it.vcpu, it.ram, it.disk], PNR.appliance); }
  assert.deepEqual(PNR.appliance, [8, 24, 800], "Protection and Recovery 9.1 system requirements");
  const p = r.dr.protections[0];
  assert.equal(p.id, id); assert.equal(p.vms, p.room, "all the VMs the domain holds"); assert.ok(p.vms > 0);
  assert.deepEqual(r.dr.sites.map(s => s.role).sort(), ["production", "recovery"]);
  assert.deepEqual(crit(r), []);
  assert.ok(r.warnings.some(w => /Advanced Cyber Compliance/.test(w.t)), "the licensing note");
  // a warm standby on a same-size cluster: it has the hosts
  assert.equal(r.dr.targets[0].status, "ok");
});

test("DR: the recovery cluster must be in another VCF instance; the method's rules are checked", () => {
  const S = sites(2), w1 = S.wld(0), w2 = S.wld(1), mg1 = S.d.fleets[0].instances[0].domains[0].clusters[0];
  const id = S.A([{ op: "add", kind: "protection", from: w1.id, to: mg1.id }]).added[0];
  assert.ok(crit(run(S.d)).some(t => /same VCF instance/.test(t)), "Required: another instance");
  S.A([{ op: "update", id, values: { to: w2.clusters[0].id, rpo: 2 } }]);
  assert.ok(crit(run(S.d)).some(t => /RPO from 5 minutes to 24 hours/.test(t)), "vSphere Replication RPO");
  S.A([{ op: "update", id, values: { rpo: 15, method: "array" } }]);
  assert.ok(crit(run(S.d)).some(t => /array replication needs/.test(t)), "array replication needs storage systems");
  S.A([{ op: "update", id, values: { method: "vsan" } }]);
  assert.deepEqual(crit(run(S.d)), [], "vSAN ESA target: fine");
  // NFS 4.1 can't take array replication
  const [a1] = S.A([{ op: "add", kind: "array", protocol: "nfs41" }]).added;
  const [a2] = S.A([{ op: "add", kind: "array", from: a1 }]).added;
  S.A([{ op: "update", id: w1.clusters[0].id, values: { storage: a1 } }, { op: "update", id: w2.clusters[0].id, values: { storage: a2 } }]);
  assert.ok(crit(run(S.d)).some(t => /vSAN snapshots and replication need a recovery cluster on vSAN ESA/.test(t)), "vSAN replication: ESA target");
  S.A([{ op: "update", id, values: { method: "array" } }]);
  assert.ok(crit(run(S.d)).some(t => /isn't supported on NFS 4\.1/.test(t)));
  // bad values are refused
  for (const v of [{ method: "tape" }, { standby: "cold" }, { rpo: "x" }, { from: S.d.fleets[0].instances[0].domains[0].id }]) assert.equal(apply(S.d, [{ op: "update", id, values: v }]).errors.length, 1, JSON.stringify(v));
});

test("DR: fan-in sums what lands on a recovery cluster; too much is flagged, pilot light needs hosts only at failover", () => {
  const S = sites(3), w1 = S.wld(0), w2 = S.wld(1), w3 = S.wld(2), to = w3.clusters[0].id;
  S.A([{ op: "add", kind: "protection", from: w1.id, to }, { op: "add", kind: "protection", from: w2.id, to }]);
  let r = run(S.d);
  const t = r.dr.targets.find(x => x.id === to)!;
  assert.equal(t.warm, r.dr.protections[0].vms + r.dr.protections[1].vms, "both protections land on it");
  assert.equal(t.status, "short"); assert.ok(crit(r).some(x => /needs \d+ hosts to run the \d+ warm standby VMs/.test(x)));
  // the recovery vCenter pairs with two vCenters: a scale-out appliance for the second pair
  const vc = r.dr.vcenters.find(v => v.domId === w3.id)!;
  assert.equal(vc.partners.length, 2); assert.equal(vc.servers, 2); assert.equal(vc.scaleOut, 1);
  assert.ok(mgmtItems(r).some(i => /scale-out/.test(i.name) && i.vcpu === PNR.scaleOut[0]));
  // pilot light: replicas only now, so the cluster has room; the hosts to run them all come at failover
  for (const p of S.d.dr!.protections) S.A([{ op: "update", id: p.id, values: { standby: "pilot" } }]);
  r = run(S.d);
  const t2 = r.dr.targets.find(x => x.id === to)!;
  assert.equal(t2.status, "grow"); assert.ok(t2.needAll > t2.hosts && t2.need <= t2.hosts);
  assert.deepEqual(crit(r), []);
});

test("DR: past 5,000 VMs a site pair gets another Protection and Recovery server; more than 10 per vCenter is flagged", () => {
  const S = sites(2), w1 = S.wld(0), w2 = S.wld(1);
  const id = S.A([{ op: "add", kind: "protection", from: w1.id, to: w2.clusters[0].id }]).added[0];
  S.A([{ op: "update", id, values: { vms: "12000" } }]);
  let r = run(S.d);
  assert.equal(r.dr.vcenters[0].servers, 3); assert.equal(r.dr.vcenters[0].scaleOut, 2);
  assert.ok(r.warnings.some(w => /12000 VMs to protect, more than/.test(w.t)));
  S.A([{ op: "update", id, values: { vms: "60000" } }]);
  r = run(S.d);
  assert.ok(crit(r).some(t => /more than the 10 a vCenter can have/.test(t)));
  // empty: back to all the domain holds
  S.A([{ op: "update", id, values: { vms: "" } }]);
  assert.equal(S.d.dr!.protections[0].vms, undefined);
});

test("DR: a cluster in two protections that each take all its VMs is flagged; each VM goes to one recovery cluster", () => {
  const S = sites(3), w1 = S.wld(0);
  S.A([{ op: "add", kind: "protection", from: w1.id, to: S.wld(1).clusters[0].id }, { op: "add", kind: "protection", from: w1.id, to: S.wld(2).clusters[0].id }]);
  assert.ok(run(S.d).warnings.some(w => /is in 2 protections, and one covers all its VMs/.test(w.t)));
  // fan-out split by count: fine
  const [p1, p2] = S.d.dr!.protections;
  S.A([{ op: "update", id: p1.id, values: { vms: "20" } }, { op: "update", id: p2.id, values: { vms: "30" } }]);
  assert.ok(!run(S.d).warnings.some(w => /protections/.test(w.t) && /all its VMs|more than the/.test(w.t)));
});

test("DR: removing a protected domain or recovery cluster takes its protections; a saved design keeps them", () => {
  const S = sites(2), w1 = S.wld(0), w2 = S.wld(1);
  S.A([{ op: "add", kind: "protection", from: w1.id, to: w2.clusters[0].id }, { op: "update", id: "dr", values: { repNet: "esx" } }]);
  const L = load(JSON.parse(JSON.stringify(S.d)), newDesign);
  assert.equal(L.note, ""); assert.equal(L.design.dr!.protections.length, 1); assert.equal(L.design.dr!.repNet, "esx");
  const a = apply(S.d, [{ op: "remove", id: w2.id }]);
  assert.deepEqual(a.errors, []); assert.equal(a.design.dr!.protections.length, 0); assert.match(a.notes.join(" "), /protection went with it/);
  assert.equal(apply(S.d, [{ op: "remove", id: S.d.dr!.protections[0].id }]).design.dr!.protections.length, 0);
});

test("DR: the IP plan gives each appliance an address with its vCenter, and vSphere Replication its own host network", () => {
  const S = sites(3), w1 = S.wld(0), w3 = S.wld(2);
  S.A([{ op: "add", kind: "protection", from: w1.id, to: S.wld(1).clusters[0].id }, { op: "add", kind: "protection", from: w3.id, to: S.wld(1).clusters[0].id }]);
  let r = run(S.d), P = plan(S.d, r, layout(S.d, r));
  const pnr = P.addrs.filter(a => a.comp === "pnr");
  assert.equal(pnr.length, r.dr.vcenters.reduce((q, v) => q + 1 + v.scaleOut, 0), "one per appliance");
  for (const a of pnr) assert.match(a.net, /:vmmgmt$/);
  assert.ok(new Set(pnr.map(a => a.fqdn)).size === pnr.length, "names are unique");
  const vr = P.nets.filter(n => n.kind === "vr");
  assert.equal(new Set(vr.map(n => n.key.split(":")[0])).size, 3, "a replication network for each protected and recovery domain (per rack set, like its other host networks)");
  for (const n of vr) assert.ok(P.addrs.some(a => a.net === n.key && a.pool));
  assert.ok(objectNames(S.d).rows.some(o => o.kind === "Distributed port group" && /pg-replication/.test(o.name)));
  S.A([{ op: "update", id: "dr", values: { repNet: "esx" } }]);
  r = run(S.d); P = plan(S.d, r, layout(S.d, r));
  assert.equal(P.nets.filter(n => n.kind === "vr").length, 0, "on ESX management: no network of its own");
});

test("DR: the Disaster recovery card, diagrams and design document show every protection and open it", () => {
  const S = sites(2), w1 = S.wld(0), w2 = S.wld(1);
  // the card offers a first protection: the first workload domain to a cluster in another instance
  let v = { d: S.d, r: run(S.d), lib }, html = drCard.render(v);
  const op = JSON.parse((html.match(/data-op="([^"]+)"/)![1]).replace(/&quot;/g, '"'));
  assert.equal(op.from, w1.id); assert.equal(op.to, w2.clusters[0].id);
  const id = S.A([op]).added[0];
  v = { d: S.d, r: run(S.d), lib }; html = drCard.render(v);
  assert.ok(html.includes(`data-row="${id}"`)); assert.match(html, /Recovery clusters/); assert.match(html, /Protection and Recovery appliances/);
  const dg = DIAGRAMS.find(x => x.id === "dr")!, drw = (k: number) => dg.draw(v, { on: (l) => dg.layers.findIndex(x => x.id === l) <= k, view: null, print: false });
  const size = drw(0).match(/viewBox="([^"]+)"/)![1];
  for (let k = 1; k < dg.layers.length; k++) assert.equal(drw(k).match(/viewBox="([^"]+)"/)![1], size, "the same size at every layer");
  assert.ok(drw(0).includes(`data-el="pr:${id}"`), "an arrow opens the protection");
  assert.match(drw(2), /data-jump="ip" data-addr=/, "an appliance opens its addresses");
  const lg = DIAGRAMS.find(x => x.id === "logical")!.draw(v, { on: () => true, view: null, print: false });
  assert.ok(lg.includes(`data-el="pr:${id}"`)); assert.match(lg, /Protection and Recovery for WLD-01/);
  const rep = buildReport(S.d, v.r, layout(S.d, v.r), "2026-12-04"), sec = rep.sections.find(x => x.id === "dr")!;
  assert.ok(sec.blocks.some(b => b.t === "diagram" && b.id === "dr"));
  assert.ok(workbookSheets(S.d, v.r, layout(S.d, v.r)).some(s => s.name === "Disaster recovery"));
  // no protections: the section says it's to be defined
  const none = sites(2).d, r0 = run(none);
  assert.ok(buildReport(none, r0, layout(none, r0), "2026-12-04").sections.find(x => x.id === "dr")!.blocks.some(b => b.t === "tbd"));
});

test("DR: the Logical diagram's disaster recovery band covers only the sites its protections join", () => {
  const S = sites(3);
  S.A([{ op: "add", kind: "protection", from: S.wld(0).id, to: S.wld(1).clusters[0].id }]);
  const v = { d: S.d, r: run(S.d), lib }, lg = DIAGRAMS.find(x => x.id === "logical")!.draw(v, { on: () => true, view: null, print: false });
  const band = lg.match(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"[^>]*\/>(?:<text[^>]*>Disaster recovery · VCF Protection and Recovery)/)!;
  const phys = [...lg.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"[^>]*\/><text[^>]*>Physical network · /g)].map(m => [+m[1], +m[2]]);
  assert.equal(phys.length, 3);
  const [bx, bw] = [+band[1], +band[2]];
  assert.ok(bx <= phys[0][0] + 1 && bx + bw >= phys[1][0] + phys[1][1] - 1, "covers Site 1 and Site 2");
  assert.ok(bx + bw < phys[2][0], "stops before Site 3");
});

test("DR diagram: one protection between boxes at the same height is one straight line; several into one cluster spread down its side", () => {
  const S = sites(3);
  S.A([{ op: "add", kind: "protection", from: S.wld(0).id, to: S.wld(1).clusters[0].id }]);
  const dg = DIAGRAMS.find(x => x.id === "dr")!, drw = () => dg.draw({ d: S.d, r: run(S.d), lib }, { on: () => true, view: null, print: false });
  const paths = (svg: string) => [...svg.matchAll(/data-el="pr:[^"]+"[\s\S]*?<path d="([^"]+)"/g)].map(m => m[1]);
  assert.match(paths(drw())[0], /^M [\d.]+ [\d.]+ H [\d.]+$/, "straight");
  S.A([{ op: "add", kind: "protection", from: S.wld(2).id, to: S.wld(1).clusters[0].id }]);
  const ends = paths(drw()).map(p => p.trim().split(" ")).map(t => t[t.indexOf("V") + 1] || t[2]);
  assert.equal(new Set(ends).size, 2, "two arrows end at different heights");
});
