// The VMC Sizing page (vmc-sizing/index.html): its engine, run on the five sanitized RVTools exports across settings,
// must give exactly the locked outputs (engine/fixtures/_rvtools/golden-vmc/). Any intended change is re-recorded with
// npm run golden:record and called out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitizedCases } from "../baseline/rvtools-files.mjs";
import { loadVmc, vmcCases, runVmc } from "../baseline/vmc.mjs";

const san = await sanitizedCases(), api = loadVmc();
const gold = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/_rvtools/golden-vmc/${name}.json`, import.meta.url), "utf8"));
for (const c of vmcCases(san.files)) test(`VMC Sizing page: ${c.name}`, () => assert.deepStrictEqual(runVmc(api, c, san.files), gold(c.name)));

import { rankOptions, rankSummary, vmcReport, reportPage } from "../../vmc-sizing/report.js";
import { hldDocx } from "../../studio/src/export/docx.ts";
import { hldHtml } from "../../studio/src/export/html.ts";
import { existsSync } from "node:fs";

// the page's state for a case, as runVmc builds it
function stateOf(kase: { files: string[]; settings: object; groupBy: string }) {
  const S = { ...api.DEFAULTS, tierSel: {}, azSel: {}, customer: "Example Corp", region: "us-east-1", notes: "", ...kase.settings };
  const recs = kase.files.map(l => { const f = san.files[l] as any, p = api.parseRVTools(f.vInfo, f.vHost, f.vDisk, f.vPartition, f.fileName, f.vCPU, f.vMemory); return Object.assign({ fileName: f.fileName, include: true }, p, { status: p.error ? "error" : "ok" }); });
  const scope = { includeOff: true, templatesStorage: true, exVcls: true, patterns: "", groupBy: kase.groupBy };
  const b = api.buildGroups(recs, scope, scope.groupBy);
  const groups = b.groups.map((x: any, i: number) => ({ id: i + 1, name: x.key, source: "rvtools", include: true, values: { vms: x.vms, vcpu: x.vcpu, vramGiB: x.vramGiB, usedTiB: x.usedTiB, allocTiB: x.allocTiB, templTiB: x.templTiB }, over: new Set(),
    opts: { cpuPeak: 0, ramPeak: 0, cores: 0, stretch: true, tier: false, place: "auto", drTo: "", drMode: "storage" }, meta: { big: x.big, snap: x.snap } }));
  return { S, groups, scope, files: recs, r: api.size(S, groups) };
}

test("VMC recommendation: every host type with vSAN only and with FSxN, ranked by fewest hosts; one recommended; the engine's own numbers", () => {
  for (const c of vmcCases(san.files)) {
    const { S, groups } = stateOf(c), rk: any[] = rankOptions(api.size, api.HOSTS, S, groups);
    assert.equal(rk.length, api.HOSTS.length * 2, c.name);
    assert.equal(rk.filter(o => o.best).length, 1); assert.ok(!rk.find(o => o.best)!.future, "never recommends a host VMC doesn't offer yet");
    assert.equal(rk.filter(o => o.current).length, 1, "the selected configuration is marked");
    for (let i = 1; i < rk.length; i++) { const a = rk[i - 1], b = rk[i]; if (a.feasible === b.feasible && a.future === b.future) assert.ok(a.hosts < b.hosts || (a.hosts === b.hosts && a.cores <= b.cores), `${c.name}: ranked`); }
    for (const o of rk) {
      const r = api.size({ ...S, extPct: S.extOn ? S.extPct : 100 }, groups, { hostId: o.host, extOn: o.storage === "fsxn" });
      assert.deepStrictEqual([o.hosts, o.cores, o.n, o.clusters], [r.hosts, r.cores, r.n, r.clusters], `${c.name} ${o.host} ${o.storage}`);
      if (o.storage === "fsxn") assert.equal(o.sameAsVsan, rk.find(x => x.host === o.host && x.storage === "vsan")!.hosts === o.hosts);
    }
    assert.match(rankSummary(rk), /^Fewest hosts: [\d,]+ × \S+ with /);
  }
});

test("VMC report: every section, numbers from the engine, Word file and printable HTML; the page's buttons and modules are there", () => {
  for (const c of vmcCases(san.files).filter(k => /default|addons|stretched|fsxn/.test(k.name))) {
    const st = stateOf(c), rk: any[] = rankOptions(api.size, api.HOSTS, st.S, st.groups);
    const rep: any = vmcReport({ ...st, ranked: rk, sources: ["Host types: <b>i4i</b> &amp; i7i"], today: "2026-11-30", tool: "VMC Sizing" });
    assert.deepStrictEqual(rep.sections.map((s: any) => s.id), ["summary", "workload", "assumptions", "sddcs", "need", "options", "mgmt", "checks", "sources"], c.name);
    assert.ok(rep.summary.startsWith(`${st.r.hosts.toLocaleString("en-US")} × ${st.r.host.id} hosts`), c.name);
    const text = JSON.stringify(rep);
    assert.doesNotMatch(text, /undefined|NaN|\[object Object\]|<b>/, `${c.name}: no blanks or markup`);
    const sddcRows = rep.sections.find((s: any) => s.id === "sddcs").blocks.find((b: any) => b.t === "table").rows;
    assert.equal(sddcRows.reduce((a: number, r: string[]) => a + Number(r[2].replace(/,/g, "")), 0), st.r.hosts, `${c.name}: the clusters' hosts add up`);
    assert.match(text, /Host types: i4i & i7i/);
    const docx = hldDocx(rep);
    assert.equal(String.fromCharCode(docx[0], docx[1]), "PK"); assert.ok(docx.length > 5000);
    const page = reportPage(hldHtml(rep), "x");
    assert.match(page, /<dt>AWS region<\/dt><dd>us-east-1<\/dd>/); assert.match(page, /Options compared/); assert.match(page, /@page/);
  }
  const html = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
  assert.match(html, /id="rptdocx">Report \(Word\)/); assert.match(html, /id="rptpdf">Report \(PDF\)/);
  for (const m of html.matchAll(/import\("(\/[^"]+)"\)/g)) assert.ok(existsSync(new URL(`../..${m[1]}`, import.meta.url)), `${m[1]} exists`);
  assert.match(html, /import\("\.\/report\.js"\)/);
});
