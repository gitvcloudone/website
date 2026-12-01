// The EVS Sizing page (evs-sizing/index.html): its engine, run on the five sanitized RVTools exports across settings,
// must give exactly the locked outputs (engine/fixtures/_rvtools/golden-evs/). Recorded before the Dec 2026 rebuild
// so the rebuilt page can be checked against today's numbers. Any intended change is re-recorded and called out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitizedCases } from "../baseline/rvtools-files.mjs";
import { loadEvs, evsCases, runEvs } from "../baseline/evs.mjs";

const san = await sanitizedCases(), api = loadEvs();
const gold = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/_rvtools/golden-evs/${name}.json`, import.meta.url), "utf8"));
for (const c of evsCases(san.files)) test(`EVS Sizing page: ${c.name}`, () => assert.deepStrictEqual(runEvs(api, c, san.files), gold(c.name)));
