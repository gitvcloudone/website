// Fixes from the 4 Dec review of VCF Design Studio Pro: names across fleets, Auto over fault domains, recovery room in the headline,
// storage without capacity, typed DNS names and the DNS domain note.
import { test } from "node:test";
import assert from "node:assert/strict";
import { newDesign } from "../../vcf9/src/design.ts";
import type { Design } from "../../vcf9/src/design.ts";
import { apply } from "../../vcf9/src/ops.ts";
import type { Op } from "../../vcf9/src/ops.ts";
import { design as run } from "../../vcf9/src/engine.ts";
import { plan } from "../../vcf9/src/ipplan.ts";
import { layout } from "../../vcf9/src/network.ts";
import { DIAGRAMS } from "../../vcf9/src/pro/diagrams/index.ts";

const lib = { list: () => [], assign: () => null };
function mk() { let d = newDesign(); const A = (o: Op[]) => { const a = apply(d, o); assert.deepEqual(a.errors, []); d = a.design; return a; };
  A([{ op: "update", id: "plan", values: { domain: "acme.com", customer: "acme" } }, { op: "update", id: "s1", values: { block: "10.10.0.0/16", code: "nyc" } }]);
  return { A, get d(): Design { return d; } }; }

test("Review: a second fleet at the same site gets names of its own (f2-), for objects and DNS names alike", () => {
  const S = mk(); S.A([{ op: "add", kind: "fleet" }, { op: "update", id: "plan", values: { pattern: "{location}-{domain}-{component}{n}", sep: "" } }]);
  const r = run(S.d), P = plan(S.d, r, layout(S.d, r));
  const on = P.objects.map(o => o.name); assert.equal(new Set(on).size, on.length, "object names are unique");
  assert.ok(on.some(n => /-f2-m01/.test(n)));
  const fq = P.addrs.filter(a => a.fqdn && !a.pool).map(a => a.fqdn); assert.equal(new Set(fq).size, fq.length, "DNS names are unique");
});

test("Review: Auto over fault domains keeps a fault domain spare: RAID-5 on 6, RAID-6 from 7; the default design passes its own checks", () => {
  const S = mk(), c = S.d.fleets[0].instances[0].domains[1].clusters[0].id;
  for (const [hosts, want] of [[6, /RAID-5/], [7, /RAID-6/]] as const) {
    S.A([{ op: "update", id: c, values: { hosts } }]);
    const r = run(S.d), o = r.clusters.find(x => x.id === c)!;
    assert.match(o.protection, want, `${hosts} hosts: ${o.protection}`);
    assert.ok(!r.warnings.some(w => w.lvl !== "info" && w.t.includes(o.name)), `${hosts} hosts: ${r.warnings.filter(w => w.t.includes(o.name)).map(w => w.t).join(" | ")}`);
  }
});

test("Review: VMs that fit leaves out the room a warm standby recovery cluster keeps", () => {
  const S = mk(); const f = S.d.fleets[0], s2 = S.A([{ op: "add", kind: "site" }]).added[0], i2 = S.A([{ op: "add", kind: "instance", to: f.id }]).added[0];
  S.A([{ op: "update", id: i2, values: { site: s2 } }, { op: "add", kind: "domain", to: i2, hosts: 4 }]);
  const before = run(S.d);
  const to = S.d.fleets[0].instances[1].domains[1].clusters[0].id;
  S.A([{ op: "add", kind: "protection", from: S.d.fleets[0].instances[0].domains[1].id, to }]);
  const r = run(S.d), kept = r.dr.targets[0].warm;
  assert.equal(r.vmsKept, Math.min(kept, r.clusters.find(c => c.id === to)!.vms));
  assert.ok(r.vmsWld < before.vmsWld && r.vmsWld === before.vmsWld - r.vmsKept, `${before.vmsWld} → ${r.vmsWld} (${r.vmsKept} kept)`);
  assert.equal(r.fleets[0].vms, before.fleets[0].vms, "the fleet sizing model still counts them");
});

test("Review: a storage system without capacity says so in the diagrams instead of 0 TiB", () => {
  const S = mk(); S.A([{ op: "add", kind: "array", name: "PS", protocol: "nfs3" }]);
  const v = { d: S.d, r: run(S.d), lib }, all = DIAGRAMS.map(dg => dg.draw(v, { on: () => true, view: null, print: false })).join("");
  assert.ok(!/0 TiB effective/.test(all)); assert.match(all, /capacity not entered/i);
});

test("Review: DNS names can be typed per component (host name or full name); repeats and bad names are caught", () => {
  const S = mk(); let r = run(S.d), P = plan(S.d, r, layout(S.d, r));
  const vc = P.addrs.find(a => a.comp === "vcenter" && a.key)!, sd = P.addrs.find(a => a.comp === "sddc" && a.key)!;
  S.A([{ op: "update", id: "plan", values: { host: { key: vc.key, name: "vcsa-mgmt" } } }]);
  r = run(S.d); P = plan(S.d, r, layout(S.d, r));
  assert.equal(P.addrs.find(a => a.key === vc.key)!.fqdn, "vcsa-mgmt.acme.com"); assert.ok(P.addrs.find(a => a.key === vc.key)!.named);
  S.A([{ op: "update", id: "plan", values: { host: { key: sd.key, name: "vcsa-mgmt.acme.com" } } }]);
  r = run(S.d); P = plan(S.d, r, layout(S.d, r));
  assert.ok(P.issues[`name:${sd.key}`], "the repeat is flagged on its cell");
  assert.equal(apply(S.d, [{ op: "update", id: "plan", values: { host: { key: sd.key, name: "-bad_name" } } }]).errors.length, 1);
  S.A([{ op: "update", id: "plan", values: { host: { key: vc.key, name: "" } } }]);
  r = run(S.d); P = plan(S.d, r, layout(S.d, r)); assert.notEqual(P.addrs.find(a => a.key === vc.key)!.fqdn, "vcsa-mgmt.acme.com", "empty goes back to the pattern");
  // no DNS domain: a note in Checks
  const n = newDesign(); assert.ok(run(n).warnings.some(w => /No DNS domain yet/.test(w.t)));
});
