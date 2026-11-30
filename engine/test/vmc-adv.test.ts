// VMware Cloud on AWS Advanced Sizer, preview (vmc-adv-sizer/): the new app for multi-region and host type per cluster.
// It starts as a copy of /vmc-sizing/, so until a change is made on purpose its engine must give exactly the VMC Sizing
// page's locked outputs (golden-vmc). When the preview's results change on purpose, it gets its own locked outputs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { sanitizedCases } from "../baseline/rvtools-files.mjs";
import { loadVmc, vmcCases, runVmc } from "../baseline/vmc.mjs";

const html = readFileSync(new URL("../../vmc-adv-sizer/index.html", import.meta.url), "utf8");
const san = await sanitizedCases(), api = loadVmc(html);
const gold = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/_rvtools/golden-vmc/${name}.json`, import.meta.url), "utf8"));

for (const c of vmcCases(san.files)) test(`VMC Advanced Sizer preview: ${c.name}`, () => assert.deepStrictEqual(runVmc(api, c, san.files), gold(c.name)));

test("VMC Advanced Sizer preview: unlinked and not indexed; its own saved sizing; its own copies of the data and report files, loaded with matching tags", () => {
  assert.match(html, /<meta name="robots" content="noindex">/); assert.doesNotMatch(html, /rel="canonical"/);
  assert.match(html, /const SESSION_KEY = "vmcAdvSizer\.session";/);
  for (const f of ["regions.js", "report.js"]) {
    const tag = createHash("sha1").update(readFileSync(new URL(`../../vmc-adv-sizer/${f}`, import.meta.url))).digest("hex").slice(0, 8);
    const used = [...html.matchAll(new RegExp(`${f.replace(".", "\\.")}\\?v=([0-9a-f]{8})`, "g"))].map(m => m[1]);
    assert.ok(used.length > 0 && used.every(t => t === tag), `${f}: update its ?v= tag in vmc-adv-sizer/index.html`);
  }
  // not linked from anywhere on the site, and not in the sitemap or the blog build's page list
  for (const f of ["sitemap.xml", "blog/build.py", "index.html", "vmc-sizing/index.html"]) assert.doesNotMatch(readFileSync(new URL(`../../${f}`, import.meta.url), "utf8"), /vmc-adv-sizer/, f);
});
