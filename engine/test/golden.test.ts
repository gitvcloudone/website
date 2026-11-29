// Golden tests: every engine listed here must reproduce the locked outputs in engine/golden/
// (recorded from the live page's engine by engine/baseline/record.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { loadLegacy } from "../baseline/legacy.mjs";
import { runCase, units } from "../baseline/harness.mjs";
import { CASES } from "../fixtures/cases.mjs";
import { fakeFiles, privateCases, sanitizedCases } from "../baseline/rvtools-files.mjs";
import * as engine from "../src/index.ts";
const built = await import("../../vcf-design-studio/app/engine/src/index.js");

const gold = (dir: string, name: string) => JSON.parse(readFileSync(new URL(`../${dir}/${name}.json`, import.meta.url), "utf8"));

const ENGINES: Record<string, () => any> = {
  "live page engine (vcf-sizing/index.html)": loadLegacy,
  "TypeScript engine (engine/src)": () => engine,
  "browser build (vcf-design-studio/app)": () => built,
};

const fake = fakeFiles();
for (const [label, load] of Object.entries(ENGINES)) {
  const api = load();
  test(`${label}: units`, () => assert.deepStrictEqual(units(api), gold("golden", "_units")));
  for (const c of CASES) test(`${label}: ${c.name}`, () => assert.deepStrictEqual(runCase(api, c, fake), gold("golden", c.name)));
}

// Real RVTools exports, sanitized and committed (engine/fixtures/_rvtools/): read through a real .xlsm with SheetJS,
// each file alone and all together, through each test design; every engine must match the live page's outputs
const san = await sanitizedCases();
for (const [label, load] of Object.entries(ENGINES)) {
  const api = load();
  for (const c of san.cases) test(`${label}: ${c.name}`, () => assert.deepStrictEqual(runCase(api, c, san.files), gold("fixtures/_rvtools/golden", c.name)));
}
test("sanitized RVTools files: all five read, with VMs and hosts in each", () => {
  const labels = Object.keys(san.files);
  assert.deepStrictEqual(labels, ["vc01", "vc02", "vc03", "vc04", "vc05"]);
  for (const l of labels) { const f = san.files[l] as Record<string, unknown[] | null>; assert.ok(f.vInfo?.length && f.vHost?.length, `${l}: vInfo and vHost read`); }
});

// Real RVTools exports: only where engine/test/private.local.json and SheetJS are present
test("private RVTools cases", async (t) => {
  let priv;
  try { priv = await privateCases(); } catch (e) { t.skip((e as Error).message); return; }
  if (!priv) { t.skip("no engine/test/private.local.json"); return; }
  for (const [label, load] of Object.entries(ENGINES)) {
    const api = load();
    for (const c of priv.cases) await t.test(`${label}: ${c.name}`, () => {
      assert.ok(existsSync(new URL(`../golden-private/${c.name}.json`, import.meta.url)), "run npm run golden:record first");
      assert.deepStrictEqual(runCase(api, c, priv.files), gold("golden-private", c.name));
    });
  }
});
