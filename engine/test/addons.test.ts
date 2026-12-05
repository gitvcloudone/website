// Add-ons are modules in one list (engine/src/addons/index.ts); the engine calls their hooks where each belongs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ADDONS } from "../src/addons/index.ts";
import type { AddOn } from "../src/addons/index.ts";
import { newDesign } from "../../vcf9/src/design.ts";
import { design as run } from "../../vcf9/src/engine.ts";

test("add-ons: one module each, unique ids, in the order their appliances are listed", () => {
  assert.deepStrictEqual(ADDONS.map(a => a.id), ["opsNetworks", "hcx", "liveRecovery", "avi", "dsm", "vdefend", "supervisor", "witness", "protection", "federation", "hcxVcf9"]);
  for (const a of ADDONS) assert.ok(a.name && (a.firstInstance || a.instance || a.nsx || a.cluster || a.fleet), a.id);
});

test("add-ons: a new module in the list is sized like the others, with nothing else changed", () => {
  const d = newDesign(), before = run(d);
  const probe: AddOn = { id: "probe", name: "Probe", instance: ({ item, cl }) => item(cl, "Probe appliance", [4, 16, 100], 2, "addon") };
  ADDONS.push(probe);
  try {
    const after = run(d), m0 = before.clusters[0], m1 = after.clusters[0];
    const it = m1.mgmt.items.find(x => x.name === "Probe appliance × 2");
    assert.ok(it, "its appliances are on the management cluster");
    assert.deepStrictEqual([it!.vcpu, it!.ram, it!.disk], [8, 32, 200]);
    assert.equal(m1.mgmt.ram, m0.mgmt.ram + 32);
    assert.deepStrictEqual(after.clusters.slice(1).map(c => c.mgmt.items.length), before.clusters.slice(1).map(c => c.mgmt.items.length), "other clusters unchanged");
  } finally { ADDONS.pop(); }
});
