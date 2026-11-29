// The VMC Sizing page (vmc-sizing/index.html): its engine, run on the five sanitized RVTools exports across settings,
// must give exactly the locked outputs (engine/fixtures/_rvtools/golden-vmc/). Any intended change is re-recorded with
// npm run golden:record and called out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitizedCases } from "../baseline/rvtools-files.mjs";
import { loadVmc, vmcCases, runVmc, BROADCOM_SIZER } from "../baseline/vmc.mjs";

const san = await sanitizedCases(), api = loadVmc();
const gold = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/_rvtools/golden-vmc/${name}.json`, import.meta.url), "utf8"));
for (const c of vmcCases(san.files)) test(`VMC Sizing page: ${c.name}`, () => assert.deepStrictEqual(runVmc(api, c, san.files), gold(c.name)));

import { rankOptions, rankSummary, vmcReport, reportPage } from "../../vmc-sizing/report.js";
import { hldDocx } from "../../studio/src/export/docx.ts";
import { hldHtml } from "../../studio/src/export/html.ts";
import { existsSync } from "node:fs";

// the page's state for a case, as runVmc builds it
function stateOf(kase: { files: string[]; settings: object; groupBy: string; opts?: object }) {
  const S = { ...api.DEFAULTS, tierSel: {}, azSel: {}, customer: "Example Corp", region: "us-east-1", notes: "", ...kase.settings };
  const recs = kase.files.map(l => { const f = san.files[l] as any, p = api.parseRVTools(f.vInfo, f.vHost, f.vDisk, f.vPartition, f.fileName, f.vCPU, f.vMemory); return Object.assign({ fileName: f.fileName, include: true }, p, { status: p.error ? "error" : "ok" }); });
  const scope = { includeOff: true, templatesStorage: true, exVcls: true, patterns: "", groupBy: kase.groupBy };
  const b = api.buildGroups(recs, scope, scope.groupBy);
  const groups = b.groups.map((x: any, i: number) => ({ id: i + 1, name: x.key, source: "rvtools", include: true, values: { vms: x.vms, vcpu: x.vcpu, vramGiB: x.vramGiB, usedTiB: x.usedTiB, allocTiB: x.allocTiB, templTiB: x.templTiB }, over: new Set(),
    opts: { cpuPeak: 0, ramPeak: 0, cores: 0, stretch: false, tier: false, place: "auto", drTo: "", drMode: "storage", ...(kase.opts || {}) }, meta: { big: x.big, snap: x.snap } }));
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
    assert.equal(sddcRows.reduce((a: number, r: string[]) => a + Number(r[2].replace(/,/g, "").split(" ")[0]), 0), st.r.hosts, `${c.name}: the clusters' hosts add up`);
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

const page = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
const manual = (vcpu: number, vramGiB: number, stretch: boolean, name = "g") => ({ id: 1, name, source: "manual", include: true, values: { vms: 10, vcpu, vramGiB, usedTiB: 1, allocTiB: 2, templTiB: 0 }, over: new Set(),
  opts: { cpuPeak: 0, ramPeak: 0, cores: 0, stretch, tier: false, place: "auto", drTo: "", drMode: "storage" }, meta: null });

test("VMC stretched: single-AZ clusters in a stretched SDDC have 3+ hosts; stretched clusters hold up to 16 (8 per AZ); Cluster-1 is stretched", () => {
  const S = { ...api.DEFAULTS, tierSel: {}, azSel: {}, stOn: true };
  const r = api.size(S, [manual(40, 200, false)]);   // a tiny workload that would fit on 2 hosts
  const c = r.sddcs[0].clusters;
  assert.ok(c[0].stretched, "Cluster-1 is stretched");
  assert.equal(c.length, 2, "Cluster-1 plus one single-AZ workload cluster");
  for (const x of c.slice(1)) { assert.ok(!x.stretched); assert.ok(x.total >= 3, `single-AZ cluster has ${x.total} hosts`); }
  const off = api.size({ ...S, stOn: false }, [manual(40, 200, false)]);
  assert.equal(off.sddcs[0].clusters[0].total, 2, "single-AZ SDDCs still allow 2-host clusters");
  for (const name of ["stretched", "stretched-c1"]) {
    const g = JSON.parse(readFileSync(new URL(`../fixtures/_rvtools/golden-vmc/vmc-vc01+vc02+vc03+vc04+vc05-${name}.json`, import.meta.url), "utf8"));
    for (const sd of g.result.sddcs) for (const x of sd.clusters) {
      if (x.stretched) { assert.ok(x.total <= 16 && x.total % 2 === 0, `${name}: stretched ${x.total}`); }
      else if (sd.stretched) assert.ok(x.total >= 3 && x.total <= 16, `${name}: single-AZ ${x.total}`);
    }
    assert.ok(g.result.sddcs.every((sd: any) => sd.clusters[0].stretched), `${name}: Cluster-1 stretched in every SDDC`);
  }
});

test("VMC stretched: workload starts single-AZ (only Cluster-1 stretched); saved settings without the tick keep the old stretched behaviour; the SDDC panel lists what runs stretched", () => {
  assert.match(page, /const newOpts = \(\) => \(\{[^}]*stretch: false/);
  assert.match(page, /\(\{ \.\.\.newOpts\(\), stretch: true, \.\.\.rest \}\)/);
  assert.match(page, /function stretchList\(r\)/); assert.match(page, /What runs stretched/); assert.match(page, /data-stbycl/);
  const S = { ...api.DEFAULTS, tierSel: {}, azSel: {}, stOn: true };
  const one = api.size(S, [manual(4000, 16000, false)]), all = api.size(S, [manual(4000, 16000, true)]);
  assert.ok(one.sddcs[0].clusters.slice(1).every((c: any) => !c.stretched) && all.sddcs[0].clusters.every((c: any) => c.stretched));
  assert.ok(all.hosts > one.hosts * 1.7, `stretching everything roughly doubles: ${one.hosts} → ${all.hosts}`);
});

test("VMC Broadcom assumptions: new settings default to no change; the page's preset matches the locked case; hosts count cores × (1 + HT) × (1 − headroom)", () => {
  for (const k of ["htWeight", "cpuHeadroom", "vsanMemGiB"]) assert.equal(api.DEFAULTS[k], 0, k);
  const m = page.match(/const BROADCOM_SIZER = (\{[^}]+\})/); assert.ok(m);
  assert.deepStrictEqual(Function(`return ${m![1]}`)(), BROADCOM_SIZER);
  assert.deepStrictEqual(Object.fromEntries(Object.entries(BROADCOM_SIZER).filter(([k]) => ["cpuRatio", "htWeight", "cpuHeadroom", "vsanMemGiB", "ramRatio", "vsanSlack", "compression"].includes(k))),
    { cpuRatio: 4, htWeight: 25, cpuHeadroom: 15, vsanMemGiB: 18, ramRatio: 1.25, vsanSlack: 20, compression: 1.25 }, "Broadcom's seven values");
  // CPU-bound: hosts = vCPU ÷ (cores × 1.25 × 0.85 × 4), RAM and storage tiny
  const S = { ...api.DEFAULTS, tierSel: {}, azSel: {}, ...BROADCOM_SIZER, mgmtCluster: "dedicated" };
  const h = api.HOSTS.find((x: any) => x.id === S.hostType), r = api.size(S, [manual(20000, 1000, false)]);
  assert.equal(r.need.cpu, Math.ceil(20000 / (h.cores * 1.25 * 0.85 * 4) - 1e-9));
  for (const k of ["htWeight", "cpuHeadroom", "vsanMemGiB"]) assert.match(page, new RegExp(`id="${k}" data-k="${k}"`));
  assert.match(page, /id="bcpol">Use Broadcom VMC Sizer assumptions/);
  assert.match(page, /new Set\(\[\.\.\.POLICY_KEYS, \.\.\.Object\.keys\(BROADCOM_SIZER\)\]\)/, "Reset to defaults undoes every value the preset set");
});

test("VMC report and Excel name the assumption set and which clusters are stretched", () => {
  const c = vmcCases(san.files).find(k => k.name.endsWith("stretched-c1"))!, st = stateOf(c);
  const rep: any = vmcReport({ ...st, ranked: rankOptions(api.size, api.HOSTS, st.S, st.groups), today: "2026-11-30", set: "vCloudOne defaults" });
  const text = JSON.stringify(rep);
  assert.match(text, /Runs stretched: Cluster-1 only/); assert.match(text, /Assumption set/); assert.match(text, /· single AZ/); assert.match(text, /\(\d+ per AZ\)/);
  assert.match(page, /\["Sizing assumptions", assumptionSet\(\)\]/);
});
