// The VMC Sizing page (vmc-sizing/index.html): its engine, run on the five sanitized RVTools exports across settings,
// must give exactly the locked outputs (engine/fixtures/_rvtools/golden-vmc/). Any intended change is re-recorded with
// npm run golden:record and called out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitizedCases } from "../baseline/rvtools-files.mjs";
import { loadVmc, vmcCases, runVmc, BROADCOM_SIZER, CONSERVATIVE, classicOf } from "../baseline/vmc.mjs";

const san = await sanitizedCases(), api = loadVmc();
const gold = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/_rvtools/golden-vmc/${name}.json`, import.meta.url), "utf8"));
for (const c of vmcCases(san.files)) test(`VMC Sizing page: ${c.name}`, () => assert.deepStrictEqual(runVmc(api, c, san.files), gold(c.name)));

import { rankOptions, rankSummary, vmcReport, reportPage, hostReport } from "../../vmc-sizing/report.js";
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

test("VMC recommendation: every host type with vSAN only and with FSxN; newest platform the region offers first, then fewest hosts; one recommended; the engine's own numbers", () => {
  for (const c of vmcCases(san.files)) {
    const { S, groups } = stateOf(c), rk: any[] = rankOptions(api.size, api.HOSTS, S, groups);
    assert.equal(rk.length, api.HOSTS.length * 2, c.name);
    assert.equal(rk.filter(o => o.best).length, 1); assert.ok(!rk.find(o => o.best)!.future, "never recommends a host VMC doesn't offer yet");
    assert.equal(rk.filter(o => o.current).length, 1, "the selected configuration is marked");
    for (let i = 1; i < rk.length; i++) { const a = rk[i - 1], b = rk[i]; if (a.feasible === b.feasible && a.future === b.future && a.offered === b.offered) assert.ok(a.gen > b.gen || (a.gen === b.gen && (a.hosts < b.hosts || (a.hosts === b.hosts && a.cores <= b.cores))), `${c.name}: ranked`); }
    if (rk.some(o => o.host === "i7i.metal-24xl" && o.feasible)) assert.equal(rk.find(o => o.best)!.host, "i7i.metal-24xl", `${c.name}: the current generation is recommended`);
    for (const o of rk) {
      const r = api.size({ ...S, extPct: S.extOn ? S.extPct : 100 }, groups, { hostId: o.host, extOn: o.storage === "fsxn" });
      assert.deepStrictEqual([o.hosts, o.cores, o.n, o.clusters], [r.hosts, r.cores, r.n, r.clusters], `${c.name} ${o.host} ${o.storage}`);
      if (o.storage === "fsxn") assert.equal(o.sameAsVsan, rk.find(x => x.host === o.host && x.storage === "vsan")!.hosts === o.hosts);
    }
    assert.match(rankSummary(rk), /^Recommended: [\d,]+ × \S+ with /);
  }
});

test("VMC report: every section, numbers from the engine, Word file and printable HTML; the page's buttons and modules are there", () => {
  for (const c of vmcCases(san.files).filter(k => /default|addons|stretched|fsxn/.test(k.name))) {
    const st = stateOf(c), rk: any[] = rankOptions(api.size, api.HOSTS, st.S, st.groups);
    const rep: any = vmcReport({ ...st, ranked: rk, sources: ["Host types: <b>i4i</b> &amp; i7i"], today: "2026-11-30", tool: "VMC Sizing" });
    assert.deepStrictEqual(rep.sections.map((s: any) => s.id), ["summary", "workload", "assumptions", "sddcs", "need", "capacity", "options", "mgmt", "checks", "sources"], c.name);
    assert.ok(rep.summary.startsWith(`${st.r.hosts.toLocaleString("en-US")} × ${st.r.host.id} hosts`), c.name);
    const text = JSON.stringify(rep);
    assert.doesNotMatch(text, /undefined|NaN|\[object Object\]|<b>/, `${c.name}: no blanks or markup`);
    const sddcRows = rep.sections.find((s: any) => s.id === "sddcs").blocks.find((b: any) => b.t === "table").rows;
    assert.equal(sddcRows.reduce((a: number, r: string[]) => a + Number(r[2].replace(/,/g, "").split(" ")[0]), 0), st.r.hosts, `${c.name}: the clusters' hosts add up`);
    assert.match(text, /Host types: i4i & i7i/);
    const docx = hldDocx(rep);
    assert.equal(String.fromCharCode(docx[0], docx[1]), "PK"); assert.ok(docx.length > 5000);
    const page = reportPage(hldHtml(rep), "x");
    assert.match(page, /<dt>AWS region<\/dt><dd>us-east-1<\/dd>/); assert.match(reportPage(hldHtml(vmcReport({ ...st, ranked: rk, today: "2026-11-30", region: "US East (N. Virginia), us-east-1" }) as any), "x"), /<dt>AWS region<\/dt><dd>US East \(N\. Virginia\), us-east-1<\/dd>/); assert.match(page, /Options compared/); assert.match(page, /@page/);
  }
  const html = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
  assert.match(html, /id="rptdocx">Report \(Word\)/); assert.match(html, /id="rptpdf">Report \(PDF\)/);
  for (const m of html.matchAll(/import\("(\/[^"]+)"\)/g)) assert.ok(existsSync(new URL(`../..${m[1]}`, import.meta.url)), `${m[1]} exists`);
  assert.match(html, /import\("\.\/report\.js\?v=[0-9a-f]{8}"\)/);
});

const page = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
const manual = (vcpu: number, vramGiB: number, stretch: boolean, name = "g") => ({ id: 1, name, source: "manual", include: true, values: { vms: 10, vcpu, vramGiB, usedTiB: 1, allocTiB: 2, templTiB: 0 }, over: new Set(),
  opts: { cpuPeak: 0, ramPeak: 0, cores: 0, stretch, tier: false, place: "auto", drTo: "", drMode: "storage" }, meta: null });

const S0 = (x: object = {}) => ({ ...api.DEFAULTS, tierSel: {}, azSel: {}, stSel: {}, stHosts: {}, ...x });
const shape = (r: any) => r.sddcs.map((x: any) => x.clusters.map((c: any) => `${c.total}${c.stretched ? "S" : ""}${c.setHosts ? "set" : ""}`).join(","));

test("VMC stretched: Cluster-1 stretched; single-AZ clusters in a stretched SDDC have 3+ hosts; stretched clusters hold up to 16 (8 per AZ)", () => {
  const r = api.size(S0({ stOn: true, mgmtCluster: "dedicated" }), [manual(40, 200, false)]);   // a tiny workload that would fit on 2 hosts
  const c = r.sddcs[0].clusters;
  assert.equal(c.length, 2, "management Cluster-1 plus one single-AZ workload cluster"); assert.ok(c[0].stretched); assert.ok(!c[1].stretched);
  assert.ok(c[1].total >= 3, `single-AZ cluster has ${c[1].total} hosts`);
  assert.equal(api.size(S0({ stOn: false, mgmtCluster: "dedicated" }), [manual(40, 200, false)]).sddcs[0].clusters[1].total, 2, "single-AZ SDDCs still allow 2-host clusters");
  for (const name of ["stretched", "stretched-c1"]) {
    const g = JSON.parse(readFileSync(new URL(`../fixtures/_rvtools/golden-vmc/vmc-vc01+vc02+vc03+vc04+vc05-${name}.json`, import.meta.url), "utf8"));
    for (const sd of g.result.sddcs) for (const x of sd.clusters) {
      if (x.stretched) assert.ok(x.total <= 16 && x.total % 2 === 0, `${name}: stretched ${x.total}`);
      else if (sd.stretched) assert.ok(x.total >= 3 && x.total <= 16, `${name}: single-AZ ${x.total}`);
    }
    assert.ok(g.result.sddcs.every((sd: any) => sd.clusters[0].stretched), `${name}: Cluster-1 stretched in every SDDC`);
  }
});

test("VMC stretched: with Management + workloads, Cluster-1 is a stretched workload cluster filled to the max hosts (8 | 8); Management only keeps it to management", () => {
  const g = [manual(3000, 12000, false)];
  const shared = api.size(S0({ stOn: true }), g), ded = api.size(S0({ stOn: true, mgmtCluster: "dedicated", mgmtHosts: 2 }), g);
  const c1 = shared.sddcs[0].clusters[0], d1 = ded.sddcs[0].clusters[0];
  assert.ok(c1.spare && c1.share > 0 && c1.stretched, "Cluster-1 runs workload, stretched"); assert.equal(d1.role, "mgmt");
  assert.equal(c1.total, 16, "filled to 16 hosts (8 per AZ)");
  assert.equal(api.size(S0({ stOn: true, maxCluster: 12 }), g).sddcs[0].clusters[0].total, 12, "follows max hosts per cluster");
  assert.equal(api.size(S0({ stOn: true, stHosts: { 1: { 1: 6 } } }), g).sddcs[0].clusters[0].total, 6, "a set host count keeps it smaller");
  const small = api.size(S0({ stOn: true }), [manual(40, 200, false)]);
  assert.equal(small.sddcs[0].clusters.length, 1, "a small workload all fits on Cluster-1");
  assert.ok(shared.warnings.some((w: any) => /runs management and \d+% of .*, stretched: each AZ holds all of it/.test(w.t)));
});

test("VMC stretched: pick clusters per SDDC and set their hosts; picks follow the cluster number; the page has the controls", () => {
  const g = [manual(6000, 24000, false)], base = api.size(S0({ stOn: true }), g);
  const n = base.sddcs[0].clusters.length; assert.ok(n >= 3, shape(base));
  const picked = api.size(S0({ stOn: true, stSel: { 1: [2] } }), g);
  assert.ok(picked.sddcs[0].clusters[1].stretched, "Cluster-2 is stretched"); assert.ok(!picked.sddcs[0].clusters[2].stretched, "Cluster-3 isn't");
  assert.ok(picked.hosts > base.hosts, `stretching a cluster adds hosts: ${base.hosts} → ${picked.hosts}`);
  const set = api.size(S0({ stOn: true, stSel: { 1: [2] }, stHosts: { 1: { 2: 9 } } }), g), c2 = set.sddcs[0].clusters[1];
  assert.equal(c2.total, 10, "odd counts round up to even"); assert.equal(c2.setHosts, 10); assert.ok(c2.stretched);
  const c1set = api.size(S0({ stOn: true, appliance: "large", stHosts: { 1: { 1: 4 } } }), g);
  assert.equal(c1set.sddcs[0].clusters[0].total, 6, "Large appliances need 6 in a stretched Cluster-1");
  assert.equal(api.size(S0({ stOn: false, stSel: { 1: [2] } }), g).hosts, api.size(S0({ stOn: false }), g).hosts, "picks do nothing when stretched clusters are off");
  assert.match(page, /function stretchPicks\(r, k, x, budget\)/); assert.match(page, /data-stp="\$\{k\}:\$\{c\}"/); assert.match(page, /data-sth="\$\{k\}:\$\{c\}"/);
  assert.match(page, /const newOpts = \(\) => \(\{[^}]*stretch: false/);
  assert.match(page, /\(\{ \.\.\.newOpts\(\), stretch: true, \.\.\.rest \}\)/, "settings saved before the group tick existed keep stretched groups");
});

test("VMC defaults are the Broadcom VMware Cloud Sizer's method; conservative preset = this calculator's earlier defaults; saves before v6 keep their numbers", () => {
  for (const [k, v] of Object.entries(BROADCOM_SIZER)) assert.equal(api.DEFAULTS[k], v, k);
  const pre = (name: string) => { const m = page.match(new RegExp(`const ${name} = (\\{[^}]+\\})`)); assert.ok(m, name); return Function(`return ${m![1]}`)(); };
  assert.deepStrictEqual(pre("BROADCOM_SIZER"), BROADCOM_SIZER); assert.deepStrictEqual(pre("CONSERVATIVE"), CONSERVATIVE);
  assert.deepStrictEqual(Object.fromEntries(["cpuRatio", "cpuUtil", "htWeight", "cpuHeadroom", "memOvEsa", "memOvOsa", "vsanOvEsa", "vsanOvOsa", "haSpare", "maxVmsHost", "ramRatio", "vsanSlack", "compression"].map(k => [k, (BROADCOM_SIZER as any)[k]])),
    { cpuRatio: 4, cpuUtil: 30, htWeight: 25, cpuHeadroom: 15, memOvEsa: 56.3, memOvOsa: 78.9, vsanOvEsa: 23.1, vsanOvOsa: 9.7, haSpare: 1, maxVmsHost: 200, ramRatio: 1.25, vsanSlack: 20, compression: 1.25 }, "Broadcom's values");
  assert.match(page, /\(o\.v \|\| 0\) < 6 \? CONSERVATIVE : \{\}/, "settings saved before v6 load with the conservative values they were sized with");
  assert.match(page, /JSON\.stringify\(\{ v: 9, tool: "vmc"/);
  // the conservative case reproduces the earlier default results (proved file by file when the defaults changed; locked here for vc01–vc05)
  for (const l of ["vc01", "vc02", "vc03", "vc04", "vc05"]) assert.ok(gold(`vmc-${l}-conservative`).result.hosts > gold(`vmc-${l}-default`).result.hosts, l);
  // CPU-bound: hosts = vCPU × 30% ÷ (cores × 1.25 × 0.85 × 4)
  const S = S0({ mgmtCluster: "dedicated" }), h = api.HOSTS.find((x: any) => x.id === S.hostType), r = api.size(S, [manual(20000, 1000, false)]);
  assert.equal(r.need.cpu, Math.ceil(20000 * 0.3 / (h.cores * 1.25 * 0.85 * 4 * h.perf) - 1e-9));
  for (const k of ["htWeight", "cpuHeadroom", "cpuUtil", "memUtil", "memOvEsa", "memOvOsa", "vsanOvEsa", "vsanOvOsa", "maxVmsHost", "mgmtCpuRatio", "haSpare"]) assert.match(page, new RegExp(`id="${k}" data-k="${k}"`));
  assert.match(page, /id="resetpol">Reset to defaults<\/button>/); assert.doesNotMatch(page, /id="conspol"/, "one reset button");
  assert.match(page, /new Set\(\[\.\.\.POLICY_KEYS, \.\.\.Object\.keys\(BROADCOM_SIZER\)\]\)/, "Reset to defaults restores every value the presets set");
});

test("VMC report and Excel name the assumption set and the stretched clusters", () => {
  const c = vmcCases(san.files).find(k => k.name.endsWith("stretched-c1"))!, st = stateOf(c);
  const rep: any = vmcReport({ ...st, ranked: rankOptions(api.size, api.HOSTS, st.S, st.groups), today: "2026-11-30", set: "Broadcom VMC Sizer assumptions" });
  const text = JSON.stringify(rep);
  assert.match(text, /Stretched clusters: SDDC 1 Cluster-1 \(management \+ workloads\)/); assert.match(text, /Assumption set/); assert.match(text, /· single AZ/); assert.match(text, /\(\d+ per AZ\)/);
  assert.match(page, /\["Sizing assumptions", assumptionSet\(\)\]/); assert.match(page, /\["Stretched clusters", stNow\(\) \? r\.sddcs\.map/);
});

test("VMC: every cluster in every locked case has enough vSAN at its final size (the policy changes with the host count)", () => {
  for (const c of vmcCases(san.files)) for (const sd of gold(c.name).result.sddcs) for (const x of sd.clusters)
    if (x.storOK && x.d.vsan > 0) assert.ok(x.vsanUsable >= x.d.vsan - 1e-6, `${c.name}: ${x.total} hosts, ${x.d.vsan.toFixed(1)} TiB on ${x.vsanUsable.toFixed(1)}`);
  // vCenter03 stretched with Cluster-3 set to 10: Cluster-1 (6 hosts, Large) fills its spare room; at 6 hosts the stretched policy
  // adds local RAID-1, so it holds less than at 4 – it was 125% full before storage was re-checked at the final size
  const st = stateOf({ files: ["vc03"], groupBy: "file", settings: { stOn: true, stSel: { 1: [3] }, stHosts: { 1: { 3: 10 } } } });
  for (const x of st.r.sddcs[0].clusters) assert.ok(x.vsanUsable >= x.d.vsan - 1e-6, `${x.total} hosts: ${x.d.vsan.toFixed(1)} TiB on ${x.vsanUsable.toFixed(1)}`);
});

test("VMC HA admission control: reserved hosts per cluster on top of CPU and RAM, in each AZ when stretched; one by default, as in Broadcom's sizer", () => {
  assert.equal(api.DEFAULTS.haSpare, 1);
  const g = [manual(2000, 8000, false)], d = { mgmtCluster: "dedicated", mgmtHosts: 2 };
  const n0 = api.size(S0({ ...d, haSpare: 0 }), g), n1 = api.size(S0({ ...d, haSpare: 1 }), g), n2 = api.size(S0({ ...d, haSpare: 2 }), g);
  const w0 = n0.sddcs[0].clusters.filter((c: any) => c.role === "work"), w1 = n1.sddcs[0].clusters.filter((c: any) => c.role === "work");
  assert.ok(w1.length >= w0.length && n1.hosts >= n0.hosts + w0.length, "a reserved host in every cluster");
  assert.ok(n2.hosts > n1.hosts);
  // every cluster set by CPU or RAM is compute + spare hosts (stretched: in each AZ)
  const s1 = api.size(S0({ ...d, stOn: true, stSel: { 1: [2] }, haSpare: 1 }), g);
  assert.ok(s1.sddcs[0].clusters[1].stretched);
  for (const r of [n1, s1]) for (const c of r.sddcs[0].clusters) if (c.limiter === "CPU" || c.limiter === "RAM") assert.equal(c.total, (c.stretched ? 2 : 1) * (c.compute + 1), `${c.total} hosts, compute ${c.compute}`);
  // the reserved host holds back all its memory, and every host (the reserved one too) carries the system overhead
  const one = api.size(S0({ ...d, haSpare: 1 }), g).sddcs[0].clusters.find((c: any) => c.role === "work"), hh = api.HOSTS.find((x: any) => x.id === api.DEFAULTS.hostType);
  assert.equal(one.ramH, Math.ceil((one.d.ram + hh.ramGiB) / (hh.ramGiB - api.DEFAULTS.memOvEsa) - 1e-9) - 1);
  for (const x of api.size(S0({ ...d, haSpare: 4 }), [manual(20000, 80000, false)]).sddcs[0].clusters) assert.ok(x.total <= 16, "spares count toward 16");
  assert.ok(api.size(S0({ ...d, haSpare: 2 }), g).warnings.some((w: any) => /^HA admission control reserves 2 hosts in every cluster/.test(w.t)));
  assert.ok(n0.warnings.some((w: any) => /^No host is reserved for HA admission control/.test(w.t)));
  assert.match(page, /id="haSpare" data-k="haSpare"/);
});

test("VMC regions: one data file; every entry well formed; the page loads it and offers them grouped; the label goes into Excel and the report", () => {
  const src = readFileSync(new URL("../../vmc-sizing/regions.js", import.meta.url), "utf8");
  const ctx: any = {}; Function("ctx", src + "; ctx.R = VMC_REGIONS; ctx.L = regionLabel; ctx.V = VMC_REGIONS_VERIFIED; ctx.SDDC = VMC_SDDC_VERSION;")(ctx);
  assert.match(ctx.SDDC.version, /^\d+\.\d+(v\d+)?$/); assert.match(ctx.SDDC.released, /^\d{1,2} \w{3} \d{4}$/); assert.match(page, /id="sddcver"/);
  assert.equal(ctx.R.length, 24, "Broadcom's region grid (5 Aug 2026) lists 24 regions"); assert.match(ctx.V, /^\d{1,2} \w{3} \d{4}$/);
  const codes = new Set();
  for (const r of ctx.R) {
    assert.match(r.code, /^[a-z]{2}(-gov)?-[a-z]+-\d$/, r.code); assert.ok(!codes.has(r.code), `duplicate ${r.code}`); codes.add(r.code);
    assert.ok(r.name && r.geo, r.code); for (const k of Object.keys(r)) assert.ok(["code", "name", "geo", "i7i", "noStretch", "optIn"].includes(k), `${r.code}: unknown field ${k}`);
    assert.ok(!/gov/.test(r.code), "GovCloud is a separate service");
  }
  assert.equal(ctx.L("us-east-1"), "US East (N. Virginia), us-east-1"); assert.equal(ctx.L("my-dc"), "my-dc"); assert.equal(ctx.L(""), "");
  assert.match(page, /<script src="regions\.js\?v=[0-9a-f]{8}"><\/script>/); assert.match(page, /<select id="p_region" data-k="region"><\/select>/);
  assert.match(page, /\["Region", regionLabel\(S\.region\)\]/); assert.match(page, /region: regionLabel\(S\.region\)(, cap: capBreakAll\(r\)(, topo: topoParts\(r\))?)? \}\)/);
  assert.match(page, /Other: \$\{esc\(S\.region\)\}/, "a free-text region from older saved settings is kept");
});

test("VMC stretched: single-AZ SDDCs get their share of the workload alongside stretched SDDCs; always-stretched workload stays in stretched SDDCs", () => {
  const g = [manual(8000, 32000, false)], S = S0({ stOn: true, sddcCount: 4, azSel: { 2: "stretched", 3: "single", 4: "single" } });
  const r = api.size(S, g);
  assert.equal(JSON.stringify(r.sddcs.map((x: any) => x.stretched)), "[true,true,false,false]");
  for (const x of r.sddcs.slice(2)) assert.ok(x.clusters.length > 1 || x.clusters[0].role !== "mgmt", `single-AZ SDDC runs workload: ${shape({ sddcs: [x] })}`);
  const placed = r.sddcs.map((x: any) => x.placed); assert.ok(Math.max(...placed) - Math.min(...placed) < 0.05, `spread evenly: ${placed.map((p: number) => p.toFixed(2))}`);
  const st = api.size(S, [manual(8000, 32000, true)]);
  for (const x of st.sddcs.slice(2)) assert.equal(x.placed, 0, "always-stretched workload never runs in a single-AZ SDDC");
});

test("VMC storage slider: guest used (0%) to allocated (100%); older Guest used / Allocated settings load as 0% / 100%; Start new sizing at the top", () => {
  assert.equal(api.DEFAULTS.storPct, 0); assert.ok(!("storageBasis" in api.DEFAULTS));
  const g = [{ ...manual(100, 400, false), values: { vms: 10, vcpu: 100, vramGiB: 400, usedTiB: 100, allocTiB: 300, templTiB: 0 } }];
  const at = (x: object) => api.size(S0(x), g).storWork;
  assert.equal(at({ storPct: 0 }), 100); assert.equal(at({ storPct: 100 }), 300); assert.equal(at({ storPct: 30 }), 160, "used + 30% of the gap");
  assert.equal(at({ storPct: undefined, storageBasis: "allocated" }), 300, "older engine input still works");
  assert.match(page, /<input type="range" id="storPct" data-k="storPct" min="0" max="100" step="5"/);
  assert.match(page, /if \(src\.storPct === undefined\) S\.storPct = src\.storageBasis === "allocated" \? 100 : 0;/, "saved settings keep their basis");
  assert.match(page, /<button type="button" class="ghost startnew" id="startnewtop"/); assert.match(page, /document\.querySelectorAll\("\.startnew"\)\) b\.addEventListener/);
});

test("VMC stretched: only SDDC 1 starts stretched; other SDDCs are single AZ unless set; saves before v7 keep every SDDC stretched", () => {
  const g = [manual(30000, 120000, false)];
  const r = api.size(S0({ stOn: true, sddcCount: 3 }), g);
  assert.equal(JSON.stringify(r.sddcs.map((x: any) => x.stretched)), "[true,false,false]");
  const two = api.size(S0({ stOn: true, sddcCount: 3, azSel: { 2: "stretched" } }), g);
  assert.equal(JSON.stringify(two.sddcs.map((x: any) => x.stretched)), "[true,true,false]", "SDDC 2 set to stretched");
  const one = api.size(S0({ stOn: true, sddcCount: 3, azSel: { 1: "single" } }), g);
  assert.ok(!one.sddcs[0].stretched, "SDDC 1 can be set to single AZ");
  const old = api.size(S0({ stOn: true, sddcCount: 3, azDefault: "all" }), g);
  assert.ok(old.sddcs.every((x: any) => x.stretched), "the earlier default: every SDDC stretched");
  // always-stretched workload bigger than SDDC 1: reported, no runaway SDDCs
  const big = api.size(S0({ stOn: true }), [manual(60000, 240000, true)]);
  assert.ok(big.n < 10 && big.stLeft && big.warnings.some((w: any) => /set to always run stretched but the stretched SDDCs are full/.test(w.t)), `${big.n} SDDCs`);
  assert.match(page, /S\.azDefault = \(o\.v \|\| 0\) < 7 \? "all"/); assert.match(page, /JSON\.stringify\(\{ v: 9, tool: "vmc"/);
  assert.equal(api.DEFAULTS.azDefault, "first");
});

test("VMC page: Sizing policy comes before Host type", () => {
  const order = [...page.matchAll(/<section class="card">\s*<header><h2>([^<]+)<\/h2>/g)].map(m => m[1]);
  assert.ok(order.indexOf("Sizing policy") >= 0 && order.indexOf("Sizing policy") < order.indexOf("Host type"), order.join(" > "));
});

test("VMC VDI desktops button: fitted to the Broadcom VMC Sizer's VDI results (quick sizer, Instant Clone, i4i, measured 29 Nov 2026)", () => {
  const m = page.match(/const VDI_POLICY = (\{[^}]+\})/); assert.ok(m); const VDI = Function(`return ${m![1]}`)();
  assert.deepStrictEqual(VDI, { cpuRatio: 4.8, cpuUtil: 100, ramRatio: 1, vmOverhead: 0, memFill: 90, haSpare: 0 });
  const S = S0({ ...VDI, hostType: "i4i.metal" });
  const desk = (n: number, v: number, r: number) => [{ id: 1, name: "vdi", source: "manual", include: true, values: { vms: n, vcpu: n * v, vramGiB: n * r, usedTiB: n * 20 / 1024, allocTiB: n * 20 / 1024, templTiB: 0 }, over: new Set(), opts: { cpuPeak: 0, ramPeak: 0, cores: 0, stretch: false, tier: false, place: "auto", drTo: "", drMode: "storage" }, meta: null }];
  // [desktops, vCPU, GiB, Broadcom hosts]: every case exact on the Broadcom method's other defaults
  for (const [n, v, r, bc] of [[1000, 2, 4, 7], [2000, 2, 4, 13], [3000, 2, 4, 19], [4000, 2, 4, 26], [2000, 1, 16, 38]]) {
    const h = api.size(S, desk(n, v, r)).hosts; assert.equal(h, bc, `${n} × ${v} vCPU / ${r} GiB: ${h} hosts vs Broadcom ${bc}`);
  }
  // the VDI values are VMC's built-in VDI policies (assets/policies.js), chosen on the Sizing policy card
  const pol = readFileSync(new URL("../../assets/policies.js", import.meta.url), "utf8");
  for (const id of ["vmc-vdi-full", "vmc-vdi-instant"]) assert.match(pol, new RegExp(`id: "${id}"[^\\n]*set: \\{ cpuRatio: 4\\.8, cpuUtil: 100, ramRatio: 1, vmOverhead: 0, memFill: 90, haSpare: 0 \\}`));
  assert.match(page, /<div id="polbar"><\/div>/); assert.match(page, /return "VDI sizing policy"/);
});

test("VMC host-based sizing: how many average VMs fit; agrees with workload-based sizing; every rule applies", () => {
  assert.equal(api.DEFAULTS.sizeBy, "workload"); assert.equal(JSON.stringify(api.DEFAULTS.avg), '{"vcpu":4,"ram":8,"stor":200}');
  const H = (x: object) => api.hostCapacity(S0(x));
  // forward and reverse agree: the VMs that fit on 3 × 16 hosts size back to at most 48 hosts, and 5% more need more
  for (const avg of [{ vcpu: 4, ram: 8, stor: 200 }, { vcpu: 2, ram: 32, stor: 100 }, { vcpu: 8, ram: 16, stor: 2000 }]) {
    const r = H({ avg, hbLayout: [[16, 16, 16]] }); assert.ok(r.vms > 0);
    const wl = (n: number) => api.size(S0(), [{ ...manual(avg.vcpu * n, avg.ram * n, false), values: { vms: n, vcpu: avg.vcpu * n, vramGiB: avg.ram * n, usedTiB: avg.stor * n / 1024, allocTiB: avg.stor * n / 1024, templTiB: 0 } }]).hosts;
    assert.ok(wl(r.vms) <= 48, `${JSON.stringify(avg)}: ${r.vms} VMs size to ${wl(r.vms)} hosts`);
    assert.ok(wl(Math.ceil(r.vms * 1.05)) > 48, `${JSON.stringify(avg)}: 5% more fits in 48 hosts too`);
    assert.equal(r.limiter, { cpu: "CPU", ram: "RAM", stor: "Storage" }[Object.entries(r.by).sort((p: any, q: any) => p[1] - q[1])[0][0] as "cpu"]);
  }
  const base = H({ hbLayout: [[16, 16]] });
  assert.equal(H({ hbLayout: [[16, 16]], mgmtCluster: "dedicated" }).sddcs[0].clusters[0].vms, 0, "management-only Cluster-1 runs no VMs");
  { const sm = { vcpu: 4, ram: 16, stor: 20 }; assert.ok(H({ avg: sm, hbLayout: [[16, 16]], haSpare: 0 }).vms > H({ avg: sm, hbLayout: [[16, 16]] }).vms, "HA admission control (the default) keeps a host per cluster free"); }
  const st = H({ hbLayout: [[16, 16]], stOn: true, stSel: { 1: [2] } });
  assert.ok(st.vms < base.vms * 0.6, `stretched clusters hold each VM twice: ${st.vms} vs ${base.vms}`);
  assert.ok(H({ hbLayout: [[1]] }).issues.length, "1 host is below Cluster-1's minimum");
  assert.equal(H({ hbLayout: [[16, 16]], stOn: true, stSel: { 1: [2] } }).issues.length, 0, "a valid stretched layout has no issues");
  assert.ok(H({ hbLayout: [[16, 15]], stOn: true, stSel: { 1: [2] } }).issues.some((q: any) => q.cl === 2), "a stretched cluster needs an even host count");
  assert.ok(H({ avg: { vcpu: 64, ram: 8, stor: 200 } }).tooBig.length, "a VM larger than a host is reported");
  assert.ok(H({ hostType: "i4i.metal", hbLayout: [[16, 16]] }).vms > base.vms, "i4i hosts hold more than i7i");
  // the page: toggle in Project, Average VM sliders capped by the host, workload card hidden in host mode
  assert.match(page, /<button type="button" data-sizeby="workload"/); assert.match(page, /<button type="button" data-sizeby="hosts"/);
  assert.match(page, /<section class="card hb-only" id="avgcard">/); assert.match(page, /<section class="card wl-only">\s*<header><h2>Workload<\/h2>/);
  assert.match(page, /return \{ vcpu: h\.cores, ram: h\.ramGiB, stor:/, "slider limits come from the host");
});

test("VMC host-based report and page name: Advanced Designer, client-side note, host report sections", () => {
  assert.match(page, /<h1>VMware Cloud on AWS Advanced Designer<\/h1>/); assert.match(page, /<title>VMware Cloud on AWS Advanced Designer \| vCloudOne<\/title>/);
  assert.match(page, /including RVTools files, is processed and saved in this browser only\. Nothing is uploaded or stored on a server\./);
  for (const m of page.matchAll(/<script src="([^"]+)"/g)) assert.ok(m[1].startsWith("/") || !m[1].includes("//"), `local script only: ${m[1]}`);
  const r = api.hostCapacity(S0({ hbLayout: [[16, 16]], customer: "Example" }));
  const rep: any = hostReport({ S: S0({ customer: "Example" }), r, today: "2026-11-30", notes: ["N+1: test"] } as any);
  assert.deepStrictEqual(rep.sections.map((s: any) => s.id), ["summary", "assumptions", "sddcs", "capacity", "checks", "sources"]);
  assert.doesNotMatch(JSON.stringify(rep), /undefined|NaN|\[object Object\]/);
  assert.ok(rep.summary.startsWith(`${r.vms.toLocaleString("en-US")} VMs of 4 vCPU`));
  const docx = hldDocx(rep); assert.equal(String.fromCharCode(docx[0], docx[1]), "PK");
});

test("VMC host-based Average VM: compact three-column card; RAM and storage sliders step through common sizes up to the host limit", () => {
  assert.match(page, /<div class="avg3" id="avgrows">/);
  const m = page.match(/const AVG_STEPS = (\{[\s\S]*?\});/); assert.ok(m); const st = Function(`return ${m![1]}`)();
  for (const k of ["ram", "stor"]) for (let i = 1; i < st[k].length; i++) assert.ok(st[k][i] > st[k][i - 1], `${k} steps rise`);
  assert.ok(st.ram.includes(8) && st.stor.includes(200), "the defaults are on a step");
  assert.match(page, /function avgSteps\(k, cap\) \{ const l = AVG_STEPS\[k\]\.filter\(v => v < cap\); return \[\.\.\.l, cap\]; \}/, "the last step is the host limit");
});

test("VMC host-based: a Hosts card right after Host type; SDDC design has the same fields in both modes", () => {
  const order = [...page.matchAll(/<section class="card[^"]*"(?: id="[^"]*")?>\s*<header><h2>([^<]+)<\/h2>/g)].map(m => m[1]);
  assert.equal(order[order.indexOf("Host type") + 1], "Hosts", order.join(" > "));
  assert.match(page, /<section class="card hb-only" id="hostscard">[\s\S]*?<div id="hblayout"><\/div>/);
  for (const id of ["sddcCountWrap", "mgmtHostsWrap", "wlClustersWrap"]) assert.match(page, new RegExp(`<label class="f" id="${id}">`), id);
  assert.match(page, /for \(const id of \["sddcCount", "wlClusters"\]\) \{ \$\(id\)\.disabled = hbm;/);
});

test("VMC page: regions.js is loaded with a version tag that matches the file, so browsers fetch a new list when it changes", async () => {
  const { createHash } = await import("node:crypto");
  const src = readFileSync(new URL("../../vmc-sizing/regions.js", import.meta.url));
  const tag = page.match(/<script src="regions\.js\?v=([0-9a-f]{8})">/); assert.ok(tag);
  assert.equal(tag![1], createHash("sha1").update(src).digest("hex").slice(0, 8), "update the ?v= tag in index.html after editing regions.js");
  assert.match(page, /<h2>Average VM size<\/h2>/);
});

test("VMC page header: title, subtitle and notes stacked, aligned with the content", () => {
  assert.match(page, /<header class="top"><div class="topin">\s*<h1>VMware Cloud on AWS Advanced Designer<\/h1>\s*<p>[^<]+<\/p>\s*<ul class="notes"><li><span id="sddcver"><\/span> <a href="#disclaimer">Disclaimer<\/a><\/li><li>Everything you enter/);
  assert.match(page, /header\.top \{ display: block;/, "not a flex row that splits the header into columns");
});

test("VMC host-based fixes: growth applied per VM; future host flagged; host counts corrected out loud; storage basis not used; region-specific check; management line", () => {
  const base = api.hostCapacity(S0({ hbLayout: [[16, 16, 16]] })), grown = api.hostCapacity(S0({ hbLayout: [[16, 16, 16]], growth: 20 }));
  assert.equal(base.vmsToday, null); assert.equal(grown.vmsToday, base.vms, "VMs today = the no-growth result");
  assert.ok(grown.vms < base.vms && grown.vms >= Math.floor(base.vms / 1.2) - 2, `20% growth: ${base.vms} → ${grown.vms}`);
  assert.equal(api.hostCapacity(S0({ hbLayout: [[16]], storPct: 100 })).vms, api.hostCapacity(S0({ hbLayout: [[16]], storPct: 0 })).vms, "the storage-basis slider doesn't touch host-based sizing");
  assert.ok(api.hostCapacity(S0({ hostType: "i7ie.metal-24xl" })).host.future);
  assert.match(page, /if \(r\.host\.future\) notes\.push\(`\$\{r\.host\.id\} isn't offered on VMC yet/);
  assert.match(page, /isn't possible \(1–16 hosts\), so it's \$\{v\}/); assert.match(page, /\$\{q\.set\} host\$\{q\.set === 1 \? "" : "s"\}/);
  assert.match(page, /\$\("storPct"\)\.disabled = hbm;/);
  assert.match(page, /function regionWarnings\(list\)/); assert.match(page, /\$\{regionWarnings\(r\.warnings\)\.map/);
  assert.match(page, /<p class="deduct">\$\{esc\(hostDeducted\(r\)\)\}<\/p>/); assert.match(page, /After management and overheads: Cluster-1 in each SDDC reserves/);
  const rep: any = hostReport({ S: S0({ growth: 20 }), r: grown, today: "2026-11-30", deducted: "After management and overheads: test." } as any);
  const txt = JSON.stringify(rep); assert.match(txt, /fit today/); assert.match(txt, /After management and overheads: test\./);
});

test("VMC capacity breakdown: segments in order (headroom first) add up to capacity; NVMe tier marked; per-cluster rows; both modes", async () => {
  const vm = await import("node:vm");
  const { vmcEngineSource } = await import("../baseline/vmc.mjs");
  const fn = page.match(/function capBreak\(c, m, arch\) \{[\s\S]*?\n\}\n/); assert.ok(fn, "capBreak in the page");
  const ctx: any = {}; vm.createContext(ctx);
  vm.runInContext(`${vmcEngineSource()}\n${fn![0]}\nglobalThis.__t = { DEFAULTS, hostCapacity, capBreak, setS: (x) => { globalThis.S = x; } };`, ctx);
  const t = ctx.__t;
  for (const x of [{}, { stOn: true, stSel: { 1: [2] } }, { tierOn: true, tierSel: { 1: [2, 3] } }, { haSpare: 1, extOn: true, extPct: 50 }]) {
    const S = { ...JSON.parse(JSON.stringify(t.DEFAULTS)), tierSel: {}, azSel: {}, stSel: {}, stHosts: {}, hbLayout: [[16, 16, 16]], ...x };
    t.setS(S); const r = t.hostCapacity(S);
    for (const [ii, sd] of r.sddcs.entries()) sd.clusters.forEach((c: any, i: number) => {
      const b = t.capBreak(c, i === 0 && c.role !== "work" ? sd.mgmt : null, sd.arch);
      for (const k of ["cpu", "ram", "stor"]) {
        const sum = b[k].segs.reduce((q: number, sg: any) => q + sg.v, 0);
        assert.ok(Math.abs(sum - b[k].cap) < 1e-6 * Math.max(1, b[k].cap) || b[k].segs.at(-1).v === 0, `${JSON.stringify(x)} SDDC ${ii + 1} C${i + 1} ${k}: ${sum} vs ${b[k].cap}`);
        assert.equal(b[k].segs[0].k, k === "stor" && t.DEFAULTS.vsanOvEsa > 0 ? "vo" : "hd", "overheads and headroom first"); assert.equal(b[k].segs.at(-1).k, "fr", "free last");
        // Broadcom's lines: HA admission control in CPU and RAM, system overheads in RAM, vSAN overheads in storage
        if (S.haSpare > 0 && c.total > 1) for (const q of ["cpu", "ram"]) assert.ok(b[q].segs.some((sg: any) => sg.k === "ac" && sg.v > 0), q);
        assert.ok(b.ram.segs.some((sg: any) => sg.k === "ov" && sg.v > 0));
      }
      if (c.tier) assert.ok(b.ram.tier > 0 && b.ram.tier < b.ram.cap, "tiered cluster: NVMe tier is part of RAM");
    });
  }
  assert.equal((page.match(/\$\{breakdownCard\(r\)\}/g) || []).length, 2, "the card is in both modes");
  assert.match(page, /<summary>Per cluster \(\$\{t\.per\.length\}\)<\/summary>/); assert.match(page, /class="tierzone"/);
});

test("VMC page: text, controls and chart colours stay visible in light and dark mode", () => {
  const html = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
  const theme = readFileSync(new URL("../../assets/theme-sizer.css", import.meta.url), "utf8");
  // the shared sizer theme gives every button dark text in dark mode; buttons that sit on the panel must get the normal text colour back
  assert.match(theme, /\[data-theme="dark"\] button:not\(/, "the shared rule this guards against is still there (update this test if it changes)");
  assert.match(html, /\[data-theme="dark"\] #form \.tdd, \[data-theme="dark"\] #form \.seg button\[aria-pressed="false"\] \{ color: var\(--ink\); \}/);
  assert.match(html, /\[data-theme="dark"\] #form \.seg button\[aria-pressed="true"\] \.hint \{/);
  // chart colours: 3:1 against the bar track (--bg) in both themes
  const hex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const lum = (c: number[]) => { const f = (v: number) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const cr = (a: string, b: string) => { const x = lum(hex(a)), y = lum(hex(b)); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const light = { bg: /--bg: (#[0-9a-f]{6}); --panel: #ffffff;/.exec(html)![1], mg: /--seg-mg: (#[0-9a-f]{6}); --seg-pol: (#[0-9a-f]{6}); --tier: (#[0-9a-f]{6});   \/\*/.exec(html)!, muted: /--muted: (#[0-9a-f]{6}); --line/.exec(html)![1] };
  const dark = { bg: /--bg: (#[0-9a-f]{6}); --panel: (#[0-9a-f]{6}); --ink/.exec(theme)!, seg: /\[data-theme="dark"\] \{ --seg-mg: (#[0-9a-f]{6}); --seg-pol: (#[0-9a-f]{6}); --tier: (#[0-9a-f]{6}); \}/.exec(html)! };
  for (const c of [light.mg[1], light.mg[2], light.mg[3]]) assert.ok(cr(c, light.bg) >= 3, `light chart colour ${c}: ${cr(c, light.bg).toFixed(2)}:1`);
  for (const c of [dark.seg[1], dark.seg[2], dark.seg[3]]) assert.ok(cr(c, dark.bg[1]) >= 3, `dark chart colour ${c}: ${cr(c, dark.bg[1]).toFixed(2)}:1`);
  assert.ok(cr(light.muted, "#ffffff") >= 4.5 && cr(light.muted, light.bg) >= 4.5, "light muted text 4.5:1");
  // the diagram uses the same chart colours and reads them from the theme
  assert.match(html, /const SC = \{ hd: "url\(#hatch\)", pol: C\.segPol, ov: C\.segOv, vo: C\.segOv, ac: C\.segAc, mg: C\.segMg, wl: C\.accent, fr: C\.bg \};/);
  const ov = { light: /--seg-ov: (#[0-9a-f]{6}); --seg-ac: (#[0-9a-f]{6});   \/\*/.exec(html)!, dark: /\[data-theme="dark"\] \{ --seg-ov: (#[0-9a-f]{6}); --seg-ac: (#[0-9a-f]{6}); \}/.exec(html)! };
  for (const c of [ov.light[1], ov.light[2]]) assert.ok(cr(c, light.bg) >= 3, `light ${c}`);
  for (const c of [ov.dark[1], ov.dark[2]]) assert.ok(cr(c, dark.bg[1]) >= 3, `dark ${c}`);
  assert.ok(!/#7c3aed" stroke-width/.test(html) && !/\.sg-mg\{background:var\(--orange\)\}/.test(html));
  // greyed-out fields are dimmed to at least 70%, never 50%
  const dim = +/const DIM = ([\d.]+);/.exec(html)![1];
  assert.ok(dim >= .7, `DIM ${dim}`);
  assert.ok(!/style\.opacity = [^;]*\.5\b/.test(html), "no field dimmed to 50%");
});

test("VMC report pictures: topology, limited-by and capacity breakdown in both reports, drawn in the light theme; the diagram's numbers match its bars", async () => {
  const vm = await import("node:vm");
  const { vmcEngineSource } = await import("../baseline/vmc.mjs");
  const grab = (re: RegExp, what: string) => { const m = page.match(re); assert.ok(m, what); return m![0]; };
  const src = [
    grab(/function capBreak\(c, m, arch\) \{[\s\S]*?\n\}\n/, "capBreak"), grab(/function capBreakAll\(r\) \{[\s\S]*?\n\}\n/, "capBreakAll"), grab(/function capUse\(b\) .*\n/, "capUse"),
    grab(/const SEG = .*\n/, "SEG"), grab(/const HD_TXT = .*\n/, "HD_TXT"), grab(/const LEG = .*\n/, "LEG"), grab(/function legendKeys\(t\) .*\n/, "legendKeys"), grab(/const PRINT_COLORS = \{[\s\S]*?\};\n/, "PRINT_COLORS"), grab(/function chartColors\(print\) \{[\s\S]*?\n\}\n/, "chartColors"), grab(/const HATCH = .*\n/, "HATCH"),
    grab(/const svgText = .*\n/, "svgText"), grab(/function wrapText\(t, n\) .*\n/, "wrapText"), grab(/function stackBar\([\s\S]*?\n\}\n/, "stackBar"),
    grab(/function breakdownSvg\([\s\S]*?\n\}\n/, "breakdownSvg"), grab(/function limitSvg\([\s\S]*?\n\}\n/, "limitSvg"),
  ].join("\n");
  const ctx: any = {}; vm.createContext(ctx);
  vm.runInContext(`${vmcEngineSource()}\nconst esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const nf = (n, d = 0) => (Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
    const document = { documentElement: {} }, getComputedStyle = () => ({ getPropertyValue: () => "" });   // the page's theme: empty, so its colours fall back to the print set\n${src}
    globalThis.__t = { DEFAULTS, hostCapacity, breakdownSvg, limitSvg, capBreakAll, capUse, PRINT_COLORS, setS: (x) => { globalThis.S = x; } };`, ctx);
  const t = ctx.__t;
  // print colours are the light theme's: a report made from dark mode looks the same
  const theme = readFileSync(new URL("../../assets/theme-sizer.css", import.meta.url), "utf8");
  assert.equal(t.PRINT_COLORS.accent, /--accent: (#[0-9a-f]{6}); --accent-soft: (#[0-9a-f]{6}); --bg: (#[0-9a-f]{6})/.exec(theme)![1]);
  assert.equal(t.PRINT_COLORS.bg, /--accent: #[0-9a-f]{6}; --accent-soft: #[0-9a-f]{6}; --bg: (#[0-9a-f]{6})/.exec(theme)![1]);
  for (const [k, v] of [["segMg", "--seg-mg"], ["segPol", "--seg-pol"], ["segOv", "--seg-ov"], ["segAc", "--seg-ac"], ["tier", "--tier"], ["muted", "--muted"]]) assert.equal(t.PRINT_COLORS[k], new RegExp(`${v}: (#[0-9a-f]{6})`).exec(page)![1], k);
  for (const x of [{}, { stOn: true, stSel: { 1: [2] } }, { tierOn: true, tierSel: { 1: [2] } }]) {
    const S = { ...JSON.parse(JSON.stringify(t.DEFAULTS)), tierSel: {}, azSel: {}, stSel: {}, stHosts: {}, hbLayout: [[16, 16]], ...x };
    t.setS(S); const r = t.hostCapacity(S);
    const cb = t.breakdownSvg(r, 680, { print: true }), lim = t.limitSvg(r, 680, { print: true });
    for (const svg of [cb, lim]) { assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[-\d. ]+"/); assert.ok(!/NaN|undefined|Infinity/.test(svg), JSON.stringify(x)); assert.ok(!/#131c27|#0a1017/.test(svg), "no dark colours"); }
    assert.match(cb, /Per cluster/); assert.match(cb, /Headroom and slack/); assert.match(cb, /HA admission control/); assert.match(cb, /System and vSAN overheads/); assert.equal((cb.match(/>SDDC 1 · Cluster-\d</g) || []).length, 2);
    if (x.tierOn) assert.match(cb, /NVMe memory tier/);
    assert.match(lim, / · limit</); assert.ok(!/VMs each resource would allow/.test(lim), "the report's caption carries the title");
    assert.match(t.limitSvg(r, 680, {}), /VMs each resource would allow/);
    // the per-cluster text is the same use as the bars
    const q = t.capBreakAll(r).per[1], u = t.capUse(q.b.cpu);
    assert.ok(cb.includes(`${Math.round(u.r * 100)}% · ${Math.round(u.u).toLocaleString("en-US")} of ${Math.round(u.avail).toLocaleString("en-US")} cores`));
  }
  // the diagram's text under each bar uses the same numbers (capUse), not a different utilisation
  assert.match(page, /\["CPU", "RAM", "vSAN"\]\[j\]\} \$\{Math\.round\(use\.r \* 100\)\}%/);
  // the reports carry the pictures; the PDF gets SVG, Word gets PNG
  const st = stateOf({ files: ["vc03"], settings: {}, groupBy: "file" });
  const ranked = rankOptions(api.size, api.HOSTS, st.S, st.groups);
  const rep: any = vmcReport({ ...st, ranked, today: "2026-11-29" } as any);
  const ids = rep.sections.flatMap((s: any) => s.blocks.filter((b: any) => b.t === "diagram").map((b: any) => b.id));
  assert.deepStrictEqual(ids, ["topology", "limits", "capacity"]);
  const hr: any = hostReport({ S: { ...st.S, hbLayout: [[4]] }, r: api.hostCapacity({ ...st.S, hbLayout: [[4]] }), today: "2026-11-29" } as any);
  assert.deepStrictEqual(hr.sections.flatMap((s: any) => s.blocks.filter((b: any) => b.t === "diagram").map((b: any) => b.id)), ["topology", "limits", "capacity"]);
  const svgs = { topology: "<svg id='T'></svg>", limits: "<svg id='L'></svg>", capacity: "<svg id='C'></svg>" };
  const html = reportPage(hldHtml(rep, svgs), "x");
  for (const k of ["T", "L", "C"]) assert.ok(html.includes(`<svg id='${k}'></svg>`), k);
  assert.match(html, /\.hld-fig svg \{ width: 100%/);
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const docx = Buffer.from(hldDocx(rep, { topology: { png, w: 680, h: 300 }, limits: { png, w: 680, h: 120 }, capacity: { png, w: 680, h: 500 } }));
  for (const k of ["topology", "limits", "capacity"]) assert.ok(docx.includes(Buffer.from(`word/media/${k}.png`)), k);
  // the page passes the pictures to both writers
  assert.match(page, /hldDocx\(rep, images\)/); assert.match(page, /hldHtml\(rep, charts\)/); assert.match(page, /const charts = reportCharts\(r\);/);
});

test("VMC page: report.js is loaded with a version tag that matches the file, so browsers fetch new report code when it changes", async () => {
  const { createHash } = await import("node:crypto");
  const src = readFileSync(new URL("../../vmc-sizing/report.js", import.meta.url));
  const tags = [...page.matchAll(/import\("\.\/report\.js(?:\?v=([0-9a-f]{8}))?"\)/g)].map(m => m[1]);
  assert.equal(tags.length, 2, "both imports of report.js");
  for (const t of tags) assert.equal(t, createHash("sha1").update(src).digest("hex").slice(0, 8), "update the ?v= tag on report.js in index.html after editing report.js");
});

test("VMC reports are branded: header with the vCloudOne wordmark and 'Created with VMware Cloud on AWS Advanced Designer on vCloudOne.com', footer with Page X of Y; Design Studio documents unchanged", async () => {
  const { BRAND } = await import("../../vmc-sizing/report.js");
  const st = stateOf({ files: ["vc03"], settings: {}, groupBy: "file" });
  const rep: any = vmcReport({ ...st, ranked: rankOptions(api.size, api.HOSTS, st.S, st.groups), today: "2026-11-29" } as any);
  const hr: any = hostReport({ S: { ...st.S, hbLayout: [[4]] }, r: api.hostCapacity({ ...st.S, hbLayout: [[4]] }), today: "2026-11-29" } as any);
  for (const x of [rep, hr]) assert.equal(x.brand, BRAND);
  assert.equal(BRAND.credit + " " + BRAND.link.text, "Created with VMware Cloud on AWS Advanced Designer on vCloudOne.com");
  assert.deepStrictEqual(BRAND.mark.map((m: any) => m.text).join(""), "vCloudOne");
  // Word: header part with the wordmark, credit and a working link; footer with PAGE of NUMPAGES; cover line
  // the package is stored uncompressed (studio/src/export/zip.ts): read its parts
  const parts = (u: Uint8Array) => { const v = new DataView(u.buffer, u.byteOffset, u.byteLength), dec = new TextDecoder(), out: Record<string, string> = {}; let q = 0;
    while (v.getUint32(q, true) === 0x04034b50) { const size = v.getUint32(q + 18, true), n = v.getUint16(q + 26, true), x = v.getUint16(q + 28, true);
      out[dec.decode(u.subarray(q + 30, q + 30 + n))] = dec.decode(u.subarray(q + 30 + n + x, q + 30 + n + x + size)); q += 30 + n + x + size; } return out; };
  const P = parts(hldDocx(rep));
  assert.match(P["word/header1.xml"], /vCloud<\/w:t>.*One<\/w:t>.*Created with VMware Cloud on AWS Advanced Designer on <\/w:t>.*<w:hyperlink r:id="rIdBrandLink"[^>]*>.*vCloudOne\.com/s);
  assert.match(P["word/_rels/header1.xml.rels"], /Id="rIdBrandLink"[^>]*Target="https:\/\/vcloudone\.com\/vmc-sizing\/" TargetMode="External"/);
  assert.match(P["word/_rels/document.xml.rels"], /Id="rIdHeader"[^>]*Target="header1\.xml"/);
  assert.match(P["[Content_Types].xml"], /\/word\/header1\.xml/);
  assert.match(P["word/document.xml"], /<w:headerReference w:type="default" r:id="rIdHeader"\/>/);
  assert.match(P["word/footer1.xml"], / PAGE .* of .* NUMPAGES /s);
  assert.ok(P["word/document.xml"].includes("Created with the VMware Cloud on AWS Advanced Designer on vCloudOne.com"));
  assert.ok(parts(hldDocx(hr))["word/header1.xml"], "host-based report too");
  // Design Studio documents (no brand): no header, footer without "of N", the original cover line
  const plain = parts(hldDocx({ ...rep, brand: undefined }));
  assert.ok(!plain["word/header1.xml"] && !/headerReference/.test(plain["word/document.xml"]) && !/NUMPAGES/.test(plain["word/footer1.xml"]));
  assert.ok(plain["word/document.xml"].includes("Prepared with VMware Cloud on AWS Advanced Designer by vCloudOne"), "Design Studio's cover line");
  // PDF: page margin boxes with the wordmark, credit and Page X of Y; none without a brand
  const page2 = reportPage(hldHtml(rep), "T", { brand: rep.brand, footer: "Example Corp: VMware Cloud on AWS sizing report" });
  assert.match(page2, /@top-left \{ content: url\("data:image\/svg\+xml,/);
  assert.match(page2, /@top-right \{ content: "Created with VMware Cloud on AWS Advanced Designer on vCloudOne\.com"/);
  assert.match(page2, /@bottom-left \{ content: "Example Corp: VMware Cloud on AWS sizing report"/);
  assert.match(page2, /@bottom-right \{ content: "Page " counter\(page\) " of " counter\(pages\)/);
  assert.ok(page2.includes("Created with the VMware Cloud on AWS Advanced Designer on vCloudOne.com"), "cover line");
  assert.ok(!/@top-left/.test(reportPage("<p></p>", "T")), "no header without a brand");
  // a customer name can't break out of the CSS string or the style element
  const evil = reportPage("", "T", { brand: BRAND, footer: 'A"; } </style><script>x</script>' });
  assert.ok(!evil.includes("</style><script>") && evil.includes('A\\"; } \\3C /style>'));
  assert.match(page, /RPT\.reportPage\(hldHtml\(rep, charts\), `\$\{rep\.customer\}: \$\{rep\.title\}`, \{ brand: rep\.brand, footer: `\$\{rep\.customer\}: \$\{rep\.title\}` \}\)/);
});

// ----- The Broadcom VMware Cloud Sizer's method (Dec 2026) -----
test("VMC method calibration: the inputs of a Broadcom VMware Cloud Sizer report (v5.7.1, Apr 2026, i7i.metal-24xl) give its result", () => {
  // the report: 137 VMs, 319 vCPU at 2 vCPU per core, 752 GiB, 15.403 TiB; CPU utilization 30%, memory 100%; single AZ (vSAN ESA)
  // → 3 × i7i-24xl, driven by CPU; cores: workloads 47.85 + SDDC appliances 34 = 81.85 consumed, headroom 27, admission control 51;
  // memory: workloads 601 + appliances 116 = 717 GiB, system overheads 169 GiB, admission control 768 GiB; storage: workloads
  // 18.48 + appliances 7.1 = 25.59 TiB consumed, vSAN overheads 14.18 TiB, slack 9.44 TiB, of 61.38 TiB raw
  const S = S0({ hostType: "i7i.metal-24xl", cpuRatio: 2, hostPerf: { "i7i.metal-24xl": 1 } });   // Broadcom counts every generation's cores the same
  const g = [{ ...manual(319, 752, false, "LO"), values: { vms: 137, vcpu: 319, vramGiB: 752, usedTiB: 15.403, allocTiB: 15.403, templTiB: 0 } }];
  const r = api.size(S, g), c = r.sddcs[0].clusters[0], h = api.HOSTS.find((x: any) => x.id === "i7i.metal-24xl");
  assert.deepStrictEqual([r.hosts, r.n, r.clusters, r.limiter, c.arch ?? r.sddcs[0].arch], [3, 1, 1, "CPU", "esa"]);
  assert.ok(Math.abs(c.d.cores - 81.85) < 1e-9, `cores ${c.d.cores}`);
  assert.ok(Math.abs(c.d.ram - 717.6) < 1e-9, `memory ${c.d.ram} (Broadcom rounds the workload to 601 GiB: 717)`);
  const comp = 1.25, raid = 1.5, raw = 3 * h.drives * h.driveTiB;
  assert.ok(Math.abs(raw - 61.38) < 0.02, `raw ${raw} (the report rounds each host to 20.46 TiB)`);
  assert.ok(Math.abs(c.d.vsan / comp * raid - 25.59) < 0.01, `consumed ${c.d.vsan / comp * raid}`);
  assert.ok(Math.abs(raw * 0.231 - 14.18) < 0.01, "vSAN overheads"); assert.ok(Math.abs(raw * (1 - 0.231) * 0.2 - 9.44) < 0.01, "slack");
  assert.ok(Math.abs(c.vsanUsable - raw * (1 - 0.231) * 0.8 * comp / raid) < 1e-9, "usable = raw − vSAN overhead − slack, after compression and the policy");
  // admission control: one host's cores after headroom (48 × 1.25 × 0.85 = 51) and all its memory
  assert.equal(c.total - c.compute, 1); assert.ok(Math.abs(48 * 1.25 * 0.85 - 51) < 1e-9);
  assert.ok(Math.abs(3 * api.DEFAULTS.memOvEsa - 169) < 0.2, "system overheads: 169 GiB on 3 hosts");
});

test("VMC method: the values of this sizer's method before Dec 2026 still give its locked results, file by file (golden-vmc-classic)", () => {
  // warning text and the host types' descriptive data (performance factor, platform) aside: every number must be the same
  const strip = (o: any) => JSON.stringify(o, (k, v) => ["warnings", "perf", "perfSrc", "platform", "rank", "ext", "extTiB"].includes(k) ? undefined : v);   // ext, extTiB: per-cluster FSxN fields added Dec 2026 (no number changed)
  for (const c of vmcCases(san.files)) {
    const old = JSON.parse(readFileSync(new URL(`../fixtures/_rvtools/golden-vmc-classic/${c.name}.json`, import.meta.url), "utf8"));
    assert.equal(strip(runVmc(api, { ...c, settings: classicOf(api, c.settings) }, san.files)), strip(old), c.name);
  }
  assert.deepStrictEqual(JSON.parse(JSON.stringify(api.CLASSIC)), { clBalance: false, cpuUtil: 100, memUtil: 100, memOvEsa: 18, memOvOsa: 18, vsanOvEsa: 0, vsanOvOsa: 0, haSpare: 0, acFullHost: false, mgmtCpuRatio: 0, maxVmsHost: 0, vmOverhead: 3, mgmtStorTiB: 10.1 });
  // saved sizings from before v8 load with those values; their one vSAN memory figure becomes both host memory overheads
  assert.match(page, /\(o\.v \|\| 0\) < 8 \? CLASSIC : \{\}, \(o\.v \|\| 0\) < 6 \? CONSERVATIVE : \{\}, keep\);/);
  assert.match(page, /if \(\(o\.v \|\| 0\) < 8 && src\.vsanMemGiB !== undefined\) S\.memOvEsa = S\.memOvOsa = /);
});

test("VMC method: CPU and memory utilization scale demand (a group's peak replaces them); at most 200 VMs per host; vSAN overhead before slack", () => {
  const one = (o: object, v: object = {}) => api.size(S0({ mgmtCluster: "dedicated", ...o }), [{ ...manual(4000, 4000, false), values: { vms: 10, vcpu: 4000, vramGiB: 4000, usedTiB: 1, allocTiB: 1, templTiB: 0, ...v } }]);
  const pool = (r: any) => r.pools[0];
  assert.ok(Math.abs(pool(one({ hostPerf: { "i7i.metal-24xl": 1 } })).cores - 4000 * 0.3 / 4) < 1e-9); assert.ok(Math.abs(pool(one({ cpuUtil: 100, hostPerf: { "i7i.metal-24xl": 1 } })).cores - 1000) < 1e-9);
  assert.ok(Math.abs(pool(one({ memUtil: 50 })).ram - 4000 * 0.5 / 1.25) < 1e-9);
  const peak = api.size(S0({ mgmtCluster: "dedicated" }), [{ ...manual(4000, 4000, false), opts: { cpuPeak: 40, ramPeak: 0, cores: 0, stretch: false, tier: false, place: "auto", drTo: "", drMode: "storage" } }]);
  assert.ok(Math.abs(pool(peak).cores - 4000 * 0.4 / 0.8 / 1.23) < 1e-9, "Peak CPU % replaces the utilization (and gets the host's CPU performance factor)");
  // 3,000 small VMs: the VMs-per-host limit decides
  const many = one({}, { vms: 3000, vcpu: 3000, vramGiB: 3000 });
  assert.equal(many.limiter, "VMs");
  // 200 per host across every host, the HA admission-control host too (Broadcom's sizer: 3,000 VMs -> 15 hosts, 3,001 -> 16)
  const wl = (r: any) => r.sddcs[0].clusters.filter((c: any) => c.role === "work").reduce((a: number, c: any) => a + c.total, 0);
  assert.equal(wl(many), 15, "3,000 VMs: 15 hosts with N+1, not 16");
  assert.equal(wl(one({}, { vms: 3001, vcpu: 3001, vramGiB: 3001 })), 16, "3,001 VMs: 16");
  assert.notEqual(one({ maxVmsHost: 0 }, { vms: 3000, vcpu: 3000, vramGiB: 3000 }).limiter, "VMs", "0 = no limit");
  // the vSAN overhead comes off raw before the free-space reserve, by vSAN architecture
  const c = one({}).sddcs[0].clusters[1], h = api.HOSTS.find((x: any) => x.id === api.DEFAULTS.hostType);
  assert.ok(Math.abs(c.vsanUsable / c.total - h.drives * h.driveTiB * (1 - 0.231) * 0.8 * 1.25 / (c.total >= 6 ? 1.5 : 1.5)) < 1e-9);
  // sources and labels on the page
  assert.match(page, /blogs\.vmware\.com\/cloud-foundation\/2022\/11\/02\/capacity-overheads-for-the-esa-in-vsan-8/);
  assert.match(page, /Capacity Overheads for the ESA in vSAN 8/);
  assert.match(page, /VMs: "VMs per host"/);
});

test("VMC report: Broadcom's 'Total resources and usage' lines, from the capacity chart's numbers; the calibration case line by line", async () => {
  const vm = await import("node:vm");
  const { vmcEngineSource } = await import("../baseline/vmc.mjs");
  const grab = (re: RegExp) => { const m = page.match(re); assert.ok(m, String(re)); return m![0]; };
  const ctx: any = {}; vm.createContext(ctx);
  vm.runInContext(`${vmcEngineSource()}\n${grab(/function capBreak\(c, m, arch\) \{[\s\S]*?\n\}\n/)}\n${grab(/function capBreakAll\(r\) \{[\s\S]*?\n\}\n/)}\nglobalThis.__t = { capBreakAll, setS: (x) => { globalThis.S = x; } };`, ctx);
  const S = S0({ hostType: "i7i.metal-24xl", cpuRatio: 2, customer: "Calibration", hostPerf: { "i7i.metal-24xl": 1 } });
  const g = [{ ...manual(319, 752, false, "LO"), values: { vms: 137, vcpu: 319, vramGiB: 752, usedTiB: 15.403, allocTiB: 15.403, templTiB: 0 } }];
  const r = api.size(S, g); ctx.__t.setS(S);
  const rep: any = vmcReport({ S, groups: g, r, ranked: rankOptions(api.size, api.HOSTS, S, g), today: "2026-11-30", cap: ctx.__t.capBreakAll(r) });
  const tab = rep.sections.find((x: any) => x.id === "capacity").blocks.find((b: any) => b.t === "table");
  const row = (name: string) => tab.rows.find((x: string[]) => x[0].replace(/^(· |Reserved: )/, "").startsWith(name));
  const num = (x: string) => Number(x.split(" ")[0].replace(/,/g, ""));
  // Broadcom's report: cores 81.85 consumed (47.85 + 34), headroom 27, admission control 51; memory 717 consumed (601 + 116),
  // system overheads 169, admission control 768; storage 25.59 consumed (18.48 + 7.1), slack 9.44, vSAN overheads 14.18
  const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
  near(num(row("Consumed")[1]), 81.85, 0.01, "cores consumed"); near(num(row("Workloads")[1]), 47.85, 0.01, "workload cores"); near(num(row("SDDC appliances")[1]), 34, 0.01, "appliance cores");
  near(num(row("headroom")[1]), 27, 0.01, "headroom"); near(num(row("HA admission control")[1]), 51, 0.01, "CPU admission control");
  near(num(row("Consumed")[2]), 717, 1, "memory consumed"); near(num(row("SDDC appliances")[2]), 116, 0.5, "appliance memory");
  near(num(row("system overheads")[2]), 169, 0.5, "system overheads"); near(num(row("HA admission control")[2]), 768, 0.5, "memory admission control");
  near(num(row("Consumed")[3]), 25.59, 0.01, "storage consumed"); near(num(row("Workloads")[3]), 18.48, 0.01, "workload storage"); near(num(row("SDDC appliances")[3]), 7.1, 0.01, "appliance storage");
  near(num(row("headroom")[3]), 9.44, 0.01, "slack"); near(num(row("vSAN overheads")[3]), 14.18, 0.01, "vSAN overheads");
  near(num(row("Total")[1]), 180, 0.01, "total cores"); near(num(row("Total")[2]), 2304, 0.5, "total memory");
  const summary = rep.sections.find((x: any) => x.id === "summary"), text = JSON.stringify(summary);
  assert.match(text, /Driven by CPU\./); assert.match(text, /plus one host per cluster reserved for HA admission control/); assert.match(text, /48 physical cores, 768 GiB, 20\.46 TiB raw each/);
  assert.match(JSON.stringify(rep.sections.find((x: any) => x.id === "need")), /81\.85 cores \(vCPU × 30% ÷ 2 per core; SDDC appliances at 1 vCPU per core\)/);
  assert.doesNotMatch(JSON.stringify(rep), /reserved headroom, vSAN policy copies, management/);
  // the page passes the chart's numbers to both reports
  assert.equal((page.match(/cap: capBreakAll\(r\)/g) || []).length, 2);
});

test("VMC CPU performance per host type: i7i counts 1.23 × an i4i core (AWS), set on the host card, workload only; 1.00 is Broadcom's method; 1.23 for every sizing, saved ones too", () => {
  const i4i = api.HOSTS.find((x: any) => x.id === "i4i.metal"), i7i = api.HOSTS.find((x: any) => x.id === "i7i.metal-24xl"), i7ie = api.HOSTS.find((x: any) => x.id === "i7ie.metal-24xl");
  assert.deepStrictEqual([i4i.perf, i7i.perf, i7ie.perf], [1, 1.23, 1.23]); assert.match(i7i.perfSrc, /23% improved compute performance over I4i/);
  assert.match(i7i.platform, /DDR5/); assert.match(i4i.platform, /DDR4/); assert.ok(i7i.rank > i4i.rank, "i7i is the newer platform");
  // CPU-bound: workload cores ÷ 1.23 on i7i; i4i untouched; the appliances stay at 1 vCPU per core
  const g = [manual(20000, 1000, false)], d = { mgmtCluster: "dedicated" };
  const on = api.size(S0(d), g), off = api.size(S0({ ...d, hostPerf: { "i7i.metal-24xl": 1 } }), g);
  assert.ok(Math.abs(on.pools[0].cores * 1.23 - off.pools[0].cores) < 1e-9); assert.ok(on.hosts < off.hosts, `${on.hosts} vs ${off.hosts}`);
  for (const r of [on, off]) assert.equal(r.sddcs[0].clusters[0].d.cores, r.sddcs[0].mgmt.vcpu, "management at 1 vCPU per core, whatever the host's factor");
  const a4 = api.size(S0({ ...d, hostType: "i4i.metal" }), g), b4 = api.size(S0({ ...d, hostType: "i4i.metal", hostPerf: { "i7i.metal-24xl": 1 } }), g);
  assert.equal(a4.hosts, b4.hosts, "a factor on i7i doesn't touch i4i");
  // a host card's value: only that host type
  const custom = api.size(S0({ ...d, hostPerf: { "i7i.metal-24xl": 1.5 } }), g);
  assert.ok(Math.abs(custom.pools[0].cores * 1.5 - off.pools[0].cores) < 1e-9);
  // the page: on the host cards, not in Sizing policy; saves before v9 load at 1.00 for every host type
  assert.match(page, /class="perfin" data-host="\$\{h\.id\}"/); assert.doesNotMatch(page, /data-k="hostPerf"/);
  // the published factor is the default for every sizing, saved ones too; only a factor set by hand is kept from a save
  assert.match(page, /S\.hostPerf = Object\.fromEntries\(Object\.entries\(src\.hostPerf/); assert.doesNotMatch(page, /\? \{ \.\.\.PERF_NEUTRAL \}/);
  assert.equal(JSON.stringify(api.DEFAULTS.hostPerf), "{}");
  assert.deepStrictEqual(JSON.parse(JSON.stringify(api.PERF_NEUTRAL)), { "i4i.metal": 1, "i7i.metal-24xl": 1, "i7ie.metal-24xl": 1 });
  // the recommendation: i7i where the region offers it, i4i where it doesn't (with the reason)
  const rk: any[] = rankOptions(api.size, api.HOSTS, S0(), g), best: any = rk.find((o: any) => o.best);
  assert.equal(best.host, "i7i.metal-24xl"); assert.match(rankSummary(rk), /the current platform generation/);
  const hk: any[] = (rankOptions as any)(api.size, api.HOSTS, S0(), g, (id: string) => id !== "i7i.metal-24xl");
  assert.equal(hk.find((o: any) => o.best)!.host, "i4i.metal"); assert.ok(hk.some((o: any) => !o.offered));
  assert.match(page, /function offeredHere\(id\)/); assert.equal((page.match(/RPT\.rankOptions\(size, HOSTS, S, groups, offeredHere\)/g) || []).length, 2);
});

test("VMC report topology: one figure per SDDC, split between cluster rows when taller than a page; 2-host cluster checks", async () => {
  const vm = await import("node:vm");
  const { vmcEngineSource } = await import("../baseline/vmc.mjs");
  const grab = (re: RegExp) => { const m = page.match(re); assert.ok(m, String(re)); return m![0]; };
  const ctx: any = { groups: [] }; vm.createContext(ctx);
  vm.runInContext(`${vmcEngineSource()}\nvar groups = [];\n${grab(/const TOPO_ROWS = \d+;\n/)}${grab(/function topoParts\(r\) \{[\s\S]*?\n\}\n/)}\nglobalThis.__t = { topoParts };`, ctx);
  // a big estate: SDDCs with many clusters
  const c = vmcCases(san.files).find(k => k.name.endsWith("-tight") && k.files.length > 1)!, st = stateOf(c);
  const parts = ctx.__t.topoParts(st.r);
  assert.equal(new Set(parts.map((q: any) => q.sddc)).size, st.r.n, "every SDDC has a figure");
  for (const q of parts) assert.ok(q.rows[1] - q.rows[0] <= 6, "at most 6 rows of cluster boxes per figure");
  for (const [i, x] of st.r.sddcs.entries()) { const n = parts.filter((q: any) => q.sddc === i).length; assert.equal(n, Math.ceil(Math.ceil(x.clusters.length / 3) / 6), `SDDC ${i + 1}`); }
  const rep: any = vmcReport({ ...st, ranked: [], today: "2026-11-30", topo: parts });
  const figs = rep.sections.find((s: any) => s.id === "sddcs").blocks.filter((b: any) => b.t === "diagram");
  assert.equal(JSON.stringify(figs.map((b: any) => b.id)), JSON.stringify(parts.map((q: any) => q.id)));
  assert.match(figs[0].caption, /^SDDC 1 \([^)]+\): [\d,]+ hosts, \d+ clusters?, (Large|Medium) appliances/, "every SDDC names its region, the project region too");
  assert.match(page, /diagramSvg\(r, 680, \{ print: true, only: q\.sddc, rows: q\.rows \}\)/); assert.match(page, /if \(opts\.only !== undefined && ii !== opts\.only\) return;/);
  assert.equal((page.match(/topo: topoParts\(r\)/g) || []).length, 2, "both reports");
  // 2-host clusters: HCX best-effort, Live Recovery reservation, Elastic DRS Baseline only
  const small = api.size(S0({ hcxOn: true, vlrOn: true, haSpare: 0 }), [manual(40, 100, false)]);
  assert.equal(small.sddcs[0].clusters[0].total, 2);
  const t = small.warnings.map((w: any) => w.t).join(" ");
  assert.match(t, /HCX on a 2-host Cluster-1 \(SDDC 1\) is supported best-effort only/); assert.match(t, /at least 64 MHz of CPU reservation must be free/); assert.match(t, /only the Baseline policy is available/);
  assert.doesNotMatch(api.size(S0({ hcxOn: true }), [manual(20000, 80000, false)]).warnings.map((w: any) => w.t).join(" "), /best-effort/);
});

test("VMC Advanced: host type per cluster and region per SDDC; settings inherit the top-level choices; off sizes on those; no settings = identical", async () => {
  const vm = await import("node:vm");
  const { vmcEngineSource } = await import("../baseline/vmc.mjs");
  const ctx: any = {}; vm.createContext(ctx);
  vm.runInContext(`${readFileSync(new URL("../../vmc-sizing/regions.js", import.meta.url), "utf8")}\n${vmcEngineSource()}\nglobalThis.A = { size, DEFAULTS, hostCapacity };`, ctx);
  const A = ctx.A, J = (x: any) => JSON.parse(JSON.stringify(x));
  const S = (o: object = {}) => ({ ...J(A.DEFAULTS), tierSel: {}, azSel: {}, stSel: {}, stHosts: {}, region: "us-east-1", adv: true, ...o });
  const G = (n: string, vcpu: number, ram: number, tib: number, opts: object = {}) => ({ id: n, name: n, include: true, values: { vms: Math.round(vcpu / 4), vcpu, vramGiB: ram, usedTiB: tib, allocTiB: tib, templTiB: 0 }, opts: { place: "auto", drTo: "", ...opts } });
  const g = [G("app", 20000, 60000, 300), G("db", 4000, 30000, 100, { place: "own" })];
  const base = A.size(S(), g);
  // no Advanced settings: the same result as without Advanced at all
  assert.equal(JSON.stringify(base), JSON.stringify(A.size(S({ adv: undefined }), g)));
  // a cluster on another host type: that cluster on i4i, everything after it re-sized, totals by type
  const pick = A.size(S({ hostSel: { 1: { 3: "i4i.metal" } } }), g), c3 = pick.sddcs[0].clusters[2];
  assert.equal(c3.hostId, "i4i.metal"); assert.equal(c3.hostCores, 64); assert.ok(pick.sddcs[0].clusters.every((c: any, i: number) => i === 2 ? true : !c.hostId));
  assert.ok(pick.bom && pick.bom.length === 2 && pick.bom.reduce((a: number, b: any) => a + b.hosts, 0) === pick.hosts);
  assert.equal(pick.cores, pick.sddcs.flatMap((x: any) => x.clusters).reduce((a: number, c: any) => a + c.total * c.hostCores, 0));
  // i4i's cores count 1.00, i7i's 1.23: the workload on the i4i cluster is scaled by 1.23 / 1.00
  const share = c3.share, pool = pick.pools.find((q: any) => q.key === c3.pool);
  assert.ok(Math.abs(c3.d.cores - pool.cores * share * 1.23) < 1e-6, "an i4i cluster needs 1.23 × the i7i cores for the same workload");
  // Cluster-1 on another host type sizes the appliances on it
  assert.equal(A.size(S({ hostSel: { 1: { 1: "i4i.metal" } } }), g).sddcs[0].clusters[0].hostId, "i4i.metal");
  // Advanced off: settings kept but not used
  assert.equal(A.size(S({ adv: false, hostSel: { 1: { 3: "i4i.metal" } }, sddcRegion: { 2: "eu-west-2" } }), g).hosts, base.hosts);
  // an SDDC in another region takes only the workload placed in it
  const g2 = [G("app", 20000, 60000, 300), G("uk", 4000, 16000, 50, { place: "sddc:2" })];
  const uk = A.size(S({ sddcRegion: { 2: "eu-west-2" } }), g2);
  assert.equal(uk.sddcs[1].region, "eu-west-2"); assert.ok(!uk.sddcs[0].region);
  assert.ok(uk.sddcs[1].clusters.every((c: any) => c.groups.every((n: string) => n === "uk")), "only the placed group");
  // a region without i7i: that SDDC's clusters default to i4i, with the reason
  const hk = A.size(S({ sddcRegion: { 2: "ap-east-1" } }), g2);
  assert.ok(hk.sddcs[1].clusters.every((c: any) => c.hostId === "i4i.metal")); assert.ok(hk.warnings.some((w: any) => /SDDC 2 is in Asia Pacific \(Hong Kong\), which isn't on Broadcom's i7i/.test(w.t)));
  // a region without stretched clusters: that SDDC is single AZ
  const nc = A.size(S({ stOn: true, azDefault: "all", sddcRegion: { 2: "us-west-1" } }), g2);
  assert.ok(nc.sddcs[0].stretched && !nc.sddcs[1].stretched);
  // an SDDC in another region with nothing placed: reported
  assert.ok(A.size(S({ sddcRegion: { 2: "eu-west-2" }, sddcCount: 2 }), [G("app", 20000, 60000, 300)]).warnings.some((w: any) => /SDDC 2 \(Europe \(London\)\) has no workload placed/.test(w.t)));
  // a pick on a cluster this plan doesn't have: kept and reported
  assert.ok(A.size(S({ hostSel: { 1: { 40: "i4i.metal" } } }), g).pickMiss.some((q: any) => q.cl === 40));
  // comparing host types puts every cluster on that type
  assert.equal(A.size(S({ hostSel: { 1: { 3: "i4i.metal" } } }), g, { hostId: "i7i.metal-24xl" }).hosts, base.hosts);
  // host-based sizing: a cluster's host type applies
  const hb = A.hostCapacity(S({ sizeBy: "hosts", hbLayout: [[4, 8]], hostSel: { 1: { 2: "i4i.metal" } } }));
  assert.equal(hb.sddcs[0].clusters[1].hostId, "i4i.metal");
  // the page: the switch, the list's controls, inheritance labels, saved settings
  assert.match(page, /<input type="checkbox" id="adv" data-k="adv"> Advanced: set each SDDC and cluster/);
  for (const a of ["data-reg=", "data-hsel=", "data-az=", "data-stp=", "data-sth=", "data-advreset"]) assert.ok(page.includes(a), a);
  assert.match(page, /Default \(\$\{esc\(dh\.id\)\}\)/); assert.match(page, /Project region\$\{proj \? ` \(\$\{esc\(proj\.name\)\}\)` : ""\}/);
  assert.match(page, /S\.adv = \(src\.adv !== undefined && !!src\.adv\) \|\| !!S\.stOn \|\| \[S\.azSel, S\.stSel, S\.stHosts, S\.sgHosts, S\.hostSel, S\.sddcRegion\]/);
});

test("VMC Advanced follow-ups: stretching set in the Advanced list (no checkbox); every SDDC names its region; host-based sizing records regions, host mix and notes", async () => {
  const vm = await import("node:vm");
  const { vmcEngineSource } = await import("../baseline/vmc.mjs");
  const ctx: any = {}; vm.createContext(ctx);
  vm.runInContext(`${readFileSync(new URL("../../vmc-sizing/regions.js", import.meta.url), "utf8")}\n${vmcEngineSource()}\nglobalThis.A = { size, DEFAULTS, hostCapacity };`, ctx);
  const A = ctx.A, J = (x: any) => JSON.parse(JSON.stringify(x));
  const page = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
  const S = (o: object = {}) => ({ ...J(A.DEFAULTS), tierSel: {}, azSel: {}, stSel: {}, stHosts: {}, region: "us-east-1", adv: true, ...o });
  const G = (n: string, vcpu: number, ram: number, tib: number) => ({ id: n, name: n, include: true, values: { vms: Math.round(vcpu / 4), vcpu, vramGiB: ram, usedTiB: tib, allocTiB: tib, templTiB: 0 }, opts: { place: "auto", drTo: "" } });
  const g = [G("app", 6000, 24000, 100)];
  // the checkbox is gone; stretching comes from the Advanced list (SDDC type), and Advanced off is single AZ everywhere
  assert.ok(!page.includes('id="stOn"'), "no Use stretched clusters checkbox");
  const st = A.size(S({ stOn: true }), g), off = A.size(S({ stOn: true, adv: false }), g), single = A.size(S({ stOn: false }), g);
  assert.ok(st.sddcs[0].stretched); assert.ok(!off.sddcs.some((x: any) => x.stretched), "Advanced off: single AZ");
  assert.equal(off.hosts, single.hosts);
  assert.equal(A.size(S({ stOn: true, adv: undefined }), g).hosts, st.hosts, "settings without the Advanced flag (old saves, tests) size as before");
  assert.match(page, /function stNow\(\) \{ return !!S\.stOn && S\.adv !== false; \}/);
  assert.ok(!/[^.\w]S\.stOn \?|S\.stOn &&/.test(page.replace(/function stNow[^\n]*/, "")), "labels follow what's sized (stNow), not a hidden setting");
  // a save with stretched clusters opens with Advanced on, so it sizes the same
  assert.match(page, /S\.adv = \(src\.adv !== undefined && !!src\.adv\) \|\| !!S\.stOn/);
  assert.match(page, /data-advreset\]"\)\) \{ const was = !!S\.stOn; S\.stOn = false;/, "Reset all is single AZ again");
  // every SDDC names its region: tables, diagram, Excel and reports fall back to the project region
  assert.match(page, /function sddcRegName\(x\) \{ const c = \(x && x\.region\) \|\| S\.region \|\| "";/);
  assert.ok((page.match(/sddcRegName\(x\)/g) || []).length >= 6, "workload and host tables, both Excel sheets");
  assert.match(page, /const rn = sddcRegName\(sd0\)/, "diagram header");
  assert.match(page, /if \(rn && title\.length \* 7\.6 > SW - 20\) \{ title = `SDDC \$\{ii \+ 1\}\$\{tail\}`; line2 = `\$\{rn\} · \$\{info\}`; \}/, "a long region moves to the line under the title");
  const rs = readFileSync(new URL("../../vmc-sizing/report.js", import.meta.url), "utf8");
  assert.ok(!rs.includes("S.stOn"), "the report follows the result (r.stAny)");
  const hbS = S({ sizeBy: "hosts", avg: { vcpu: 4, ram: 16, stor: 100 }, hbLayout: [[4, 6], [4]] });
  const hb0 = A.hostCapacity(hbS);
  const rep = hostReport({ S: hbS, r: hb0, today: "2026-11-30" });
  assert.ok(JSON.stringify(rep).includes("SDDC 1 (us-east-1)"), "host report names the project region");
  // host-based: an SDDC in another region records it; a region without i7i gets i4i with the note; mix by host type
  const uk = A.hostCapacity({ ...hbS, sddcRegion: { 2: "eu-west-2" } });
  assert.equal(uk.sddcs[1].region, "eu-west-2"); assert.ok(!uk.sddcs[0].region); assert.equal(uk.vms, hb0.vms);
  assert.ok(!uk.adv.some((w: any) => /no workload placed/.test(w.t)), "no placement note in host-based sizing");
  const hk = A.hostCapacity({ ...hbS, sddcRegion: { 2: "ap-east-1" } });
  assert.ok(hk.sddcs[1].clusters.every((c: any) => c.hostId === "i4i.metal"));
  assert.ok(hk.adv.some((w: any) => /SDDC 2 is in Asia Pacific \(Hong Kong\)/.test(w.t)));
  assert.ok(hk.bom && hk.bom.reduce((a: number, b: any) => a + b.hosts, 0) === hk.hosts, "host mix");
  assert.ok(JSON.stringify(hostReport({ S: hbS, r: hk, today: "2026-11-30" })).includes("Host types:"), "host report lists the mix");
  const nc = A.hostCapacity({ ...hbS, stOn: true, azSel: { 2: "stretched" }, sddcRegion: { 2: "us-west-1" }, hbLayout: [[6, 4], [6]] });
  assert.ok(!nc.sddcs[1].stretched); assert.ok(nc.adv.some((w: any) => /doesn't support stretched clusters, so SDDC 2 is single AZ/.test(w.t)));
  const miss = A.hostCapacity({ ...hbS, hostSel: { 3: { 1: "i4i.metal" } } });
  assert.ok(miss.pickMiss && miss.adv.some((w: any) => /kept for when they come back/.test(w.t)));
  assert.match(page, /for \(const w of r\.adv \|\| \[\]\) notes\.push\(w\.t\);/, "host-based checks list the Advanced notes");
  assert.match(page, /hb \? `<span class="hint">\$\{nf\(cl\.set\)\} \(layout\)<\/span>`/, "host counts from the layout, not Auto");
  assert.match(page, /S\.sizeBy === "hosts" \? "Host counts come from the layout above;/);
  // Advanced off in host-based sizing: single AZ, project region, one host type
  const hoff = A.hostCapacity({ ...hbS, adv: false, stOn: true, sddcRegion: { 2: "ap-east-1" }, hostSel: { 1: { 2: "i4i.metal" } } });
  assert.equal(hoff.vms, hb0.vms); assert.ok(!hoff.bom && !hoff.stAny);
});

test("VMC Advanced: a single-AZ cluster's host count can be set (2-16); raised to a minimum with a check; workload past it moves on; none set = identical", async () => {
  const vm = await import("node:vm");
  const { vmcEngineSource } = await import("../baseline/vmc.mjs");
  const ctx: any = {}; vm.createContext(ctx);
  vm.runInContext(`${readFileSync(new URL("../../vmc-sizing/regions.js", import.meta.url), "utf8")}\n${vmcEngineSource()}\nglobalThis.A = { size, DEFAULTS, hostCapacity };`, ctx);
  const A = ctx.A, J = (x: any) => JSON.parse(JSON.stringify(x));
  const page = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
  const S = (o: object = {}) => ({ ...J(A.DEFAULTS), tierSel: {}, azSel: {}, stSel: {}, stHosts: {}, region: "us-east-1", adv: true, ...o });
  const G = (n: string, vcpu: number, ram: number, tib: number) => ({ id: n, name: n, include: true, values: { vms: Math.round(vcpu / 4), vcpu, vramGiB: ram, usedTiB: tib, allocTiB: tib, templTiB: 0 }, opts: { place: "auto", drTo: "" } });
  const g = [G("app", 16000, 64000, 200)];
  const base = A.size(S(), g), tot = (r: any) => r.sddcs[0].clusters.map((c: any) => c.total);
  assert.equal(JSON.stringify(A.size(S({ sgHosts: {} }), g)), JSON.stringify(base), "none set: identical");
  assert.ok(base.sddcs[0].clusters.length >= 2 && base.sddcs[0].clusters[1].total > 5, `workload cluster big enough to test (${tot(base)})`);
  // Cluster-2 set to 5: it's 5 (odd counts allowed), the rest of the workload moves to more clusters, same or more hosts
  const five = A.size(S({ sgHosts: { 1: { 2: 5 } } }), g), c2 = five.sddcs[0].clusters[1];
  assert.equal(c2.total, 5); assert.equal(c2.setHosts, 5);
  assert.ok(five.clusters > base.clusters || five.n > base.n, `the workload moved on (${tot(base)} -> ${tot(five)})`);
  assert.ok(five.hosts >= base.hosts);
  // below a minimum: Cluster-1 with Large appliances needs 3; raised and said
  const low = A.size(S({ appliance: "large", sgHosts: { 1: { 1: 2 } } }), g), l1 = low.sddcs[0].clusters[0];
  assert.equal(l1.total >= 3, true); assert.ok(low.warnings.some((w: any) => /SDDC 1 Cluster-1 is set to 2 hosts, but/.test(w.t)), "the check says so");
  // a single-AZ count never applies to a stretched cluster (and the stretched count never to a single-AZ one)
  assert.equal(A.size(S({ stOn: true, sgHosts: { 1: { 1: 5 } } }), g).sddcs[0].clusters[0].total, A.size(S({ stOn: true }), g).sddcs[0].clusters[0].total);
  assert.equal(A.size(S({ stHosts: { 1: { 2: 6 } } }), g).hosts, base.hosts, "old stretched count on a single-AZ cluster stays inert");
  // capped at the max hosts per cluster; Advanced off: not used; kept for clusters the sizing doesn't have
  assert.ok(A.size(S({ maxCluster: 8, sgHosts: { 1: { 2: 12 } } }), g).sddcs[0].clusters[1].total <= 8);
  assert.equal(A.size(S({ adv: false, sgHosts: { 1: { 2: 5 } } }), g).hosts, A.size(S({ adv: false }), g).hosts);
  const miss = A.size(S({ sgHosts: { 1: { 40: 4 } } }), g);
  assert.ok(miss.pickMiss.some((q: any) => q.cl === 40 && q.hosts === 4) && miss.warnings.some((w: any) => /Cluster-40 \(4 hosts\)/.test(w.t)));
  // host-based sizing: counts come from the layout
  const hbS = S({ sizeBy: "hosts", avg: { vcpu: 4, ram: 16, stor: 100 }, hbLayout: [[4, 6]] });
  assert.equal(A.hostCapacity({ ...hbS, sgHosts: { 1: { 2: 3 } } }).vms, A.hostCapacity(hbS).vms);
  // the page: the field, the setter, loading and clearing
  assert.match(page, /data-sgh="\$\{k\}:\$\{c\}" min="2" max="\$\{Math\.min\(16, S\.maxCluster\)\}" step="1"/);
  assert.match(page, /: on && x\.stretched \? field\(c\) : sgField\(c\)\}/);
  assert.match(page, /S\.sgHosts = Object\.fromEntries\(/); assert.match(page, /\[S\.azSel, S\.stSel, S\.stHosts, S\.sgHosts, S\.hostSel, S\.sddcRegion\]\.some\(/);
  assert.match(page, /S\.stHosts = \{\}; S\.sgHosts = \{\}; S\.hostSel = \{\};/, "Reset all clears them");
});

test("VMC Sources and assumptions: collapsed card (› to expand, remembered); reports still get every source", () => {
  const page = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
  assert.match(page, /<details id="srcbox"><summary class="srcsum"><h3>Sources and assumptions/, "collapsed by default (no open attribute)");
  const list = page.slice(page.indexOf('<ul id="sources"'), page.indexOf("</details>", page.indexOf('<ul id="sources"')));
  assert.ok((list.match(/<li>/g) || []).length >= 10, "the list sits inside the card");
  assert.match(page, /const sources = \[\.\.\.document\.querySelectorAll\("#sources li"\)\]\.map\(li => li\.textContent\);/, "reports read the list whether it's open or not");
  assert.match(page, /#srcbox\[open\] > \.srcsum::before \{ transform: rotate\(90deg\); \}/);
  assert.match(page, /localStorage\.getItem\("vmcSizer\.srcOpen"\) === "1"/);
});

test("VMC CPU ratio shown as Broadcom does: the policy (on vCPU in use) beside the allocated vCPU per physical core, explained", () => {
  const page = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
  const rs = readFileSync(new URL("../../vmc-sizing/report.js", import.meta.url), "utf8");
  assert.match(page, /allocated vCPU per core \$\{tip\(`\$\{allocNote\(h\)\} Policy: \$\{cpuPolicyText\(h\)\}\.`\)\}<br>policy \$\{\+S\.cpuRatio\}:1 on \$\{nf\(S\.cpuUtil \?\? 100\)\}% in use/, "host-based tile");
  assert.match(page, /<tr><td>CPU policy<\/td>/); assert.match(page, /Allocated vCPU per physical core \(all hosts\) \$\{tip\(allocNote\(h\)\)\}/, "workload table");
  assert.match(page, /\["CPU policy", cpuPolicyText\(r\.host\)\], \["Allocated vCPU per physical core \(all hosts\)"/, "Excel");
  assert.ok(!/vCPU per core at that count|>vCPU per physical core \(all hosts\)|"vCPU per core \(all hosts\)"/.test(page), "no bare ratio that reads like the policy");
  assert.match(rs, /allocated per physical core; the CPU policy's/); assert.match(rs, /allocated vCPU per physical core\. The CPU policy's/);
  // the explanation's estimate: 4 × 1.23 ÷ 30% ≈ 16.4 allocated per core before HT, headroom, HA and management
  assert.match(page, /nf\(S\.cpuRatio \* pf \* 100 \/ Math\.max\(1, cu\), 1\)/);
});

test("VMC host card: workload vCPU per core follows the CPU ratio (redrawn with the policy, not only with the host cards)", () => {
  const page = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
  assert.match(page, /<small class="hint" data-wlcpu="\$\{h\.id\}">\$\{wlCpuText\(h\)\}<\/small>/);
  const rf = page.slice(page.indexOf("function refreshForm() {"), page.indexOf("function refreshForm() {") + 300);
  assert.match(rf, /querySelectorAll\("\[data-wlcpu\]"\)\) \{ const h = hostById\(el\.dataset\.wlcpu\); if \(h\) el\.textContent = wlCpuText\(h\); \}/, "refreshForm updates it");
});

test("VMC host-based Hosts card: no Set n clusters × m hosts row; + Cluster copies the last cluster's hosts", () => {
  const page = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
  assert.ok(!/data-hbfill|data-hbn=|data-hbh=|clusters × <input/.test(page), "the Set … Apply row is gone");
  assert.match(page, /else if \(t\.dataset\.hbadd\) \{ const l = L\[\+t\.dataset\.hbadd\]; l\.push\(l\.length \? l\[l\.length - 1\] : 4\); \}/);
  assert.match(page, /A new cluster starts with the last cluster's hosts\./);
});

test("VMC matches Broadcom's VMware Cloud Sizer (v5.7.1, run 30 Nov 2026 at its defaults, vSAN only): hosts and cluster split", () => {
  // Broadcom Advanced Sizer (Non-VDI), every default (4 vCPU/core, 30% CPU, 100% memory, 1.25 RAM ratio, 1.25 compression,
  // FTT auto, N+1), host type fixed, vSAN Only. Workload: VMs × vCPU / GiB RAM / GiB storage per VM. i7i at Broadcom's own 1.00.
  const G = (n: number, v: number, r: number, st: number) => [{ id: 1, name: "w", source: "manual", include: true, values: { vms: n, vcpu: n * v, vramGiB: n * r, usedTiB: n * st / 1024, allocTiB: n * st / 1024, templTiB: 0 }, opts: { place: "auto", drTo: "" } }];
  const run = (host: string, w: number[]) => api.size(S0({ hostType: host, hostPerf: { [host]: 1 } }), G(w[0], w[1], w[2], w[3])).sddcs.flatMap((x: any) => x.clusters.map((c: any) => c.total)).join("+");
  const BROADCOM: [string, number[], string][] = [
    ["i4i.metal", [500, 2, 4, 200], "8"], ["i4i.metal", [2000, 2, 4, 50], "10"], ["i4i.metal", [3000, 1, 1, 10], "15"],
    ["i4i.metal", [1000, 8, 16, 50], "15"], ["i4i.metal", [800, 2, 32, 50], "12+12"], ["i4i.metal", [3000, 4, 16, 100], "15+15+14"],
    ["i4i.metal", [50, 2, 4, 100], "2"], ["i4i.metal", [137, 2, 6, 115], "3"], ["i4i.metal", [1500, 4, 8, 300], "16+16"],
    ["i7i.metal-24xl", [500, 2, 4, 200], "10"], ["i7i.metal-24xl", [2000, 2, 4, 50], "11"], ["i7i.metal-24xl", [1000, 8, 16, 50], "11+10"],
    ["i7i.metal-24xl", [800, 2, 32, 50], "16+16"], ["i7i.metal-24xl", [2000, 8, 8, 30], "14+13"], ["i7i.metal-24xl", [3000, 4, 16, 100], "15+15+15+14"],
    ["i7i.metal-24xl", [300, 4, 8, 100], "4"], ["i7i.metal-24xl", [3001, 1, 1, 10], "16"],
  ];
  for (const [h, w, want] of BROADCOM) assert.equal(run(h, w), want, `${h} ${w.join("/")}`);
});

test("VMC host-based Hosts card: a new sizing has no clusters (only + Cluster); the first cluster is 4 hosts; nothing sized or exported while empty", () => {
  const page = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
  assert.match(page, /const S = \{ \.\.\.DEFAULTS, extCl: \{\}, hbLayout: \[\[\]\],/, "first visit");
  assert.match(page, /\{ customer: "", region: "", notes: "", hbLayout: \[\[\]\],/, "Start new");
  assert.match(page, /l\.push\(l\.length \? l\[l\.length - 1\] : 4\);/, "first + Cluster: 4 hosts, then copies the last");
  assert.match(page, /if \(t\.id === "hbaddsddc"\) L\.push\(\[4\]\);/);
  assert.match(page, /\$\{hbEmpty\(\) \? "<span><\/span>" : `<button type="button" class="ghost" id="hbaddsddc">\+ SDDC<\/button>`\}/, "+ SDDC once there's a cluster");
  assert.match(page, /\$\{list\.length > 1 \|\| L\.length === 1 \? `<button type="button" class="link" data-hbrm=/, "the last cluster can go with one SDDC");
  const rh = page.slice(page.indexOf("function recalcHosts() {"), page.indexOf("function recalcHosts() {") + 900);
  assert.match(rh, /if \(hbEmpty\(\)\) \{/); assert.match(rh, /Add a cluster to see how many VMs fit\./); assert.match(rh, /<button type="button" disabled>Report \(Word\)<\/button>/);
  assert.match(page, /if \(!S\.hbLayout\.length\) S\.hbLayout = \[\[\]\];   \/\/ saved with no clusters/, "a saved empty layout stays empty");
  assert.match(page, /\(Array\.isArray\(src\.hbLayout\) \? src\.hbLayout : DEFAULTS\.hbLayout\)/, "old saves without a layout keep 4 hosts");
});

test("VMC host-based average VM: vCPU slider stops stay inside one socket (NUMA node), then go on in 8s; a note past one socket", () => {
  const page = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
  const src = page.slice(page.indexOf("const perSocket = "), page.indexOf("function renderAvg"));
  const f = new Function(src + "; return { vcpuSteps, perSocket };")();
  assert.deepEqual(f.vcpuSteps({ cores: 48, sockets: 2 }, 48), [1, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48], "i7i: 24 per socket");
  assert.deepEqual(f.vcpuSteps({ cores: 64, sockets: 2 }, 64), [1, 2, 4, 6, 8, 12, 16, 20, 24, 28, 32, 40, 48, 56, 64], "i4i: 32 per socket");
  assert.match(page, /const stp = k === "vcpu" \? vcpuSteps\(hostById\(S\.hostType\), cap\[k\]\)/);
  assert.match(page, /cores per socket on \$\{h\.id\}: a VM above \$\{perSocket\(h\)\} vCPU spans both NUMA nodes\./);
});

// ---------- FSx for NetApp ONTAP per cluster, and the disclaimer (Dec 2026) ----------
test("VMC FSxN: every cluster (global) or each cluster on its own share; global results unchanged", () => {
  const G = [{ id: 1, name: "Apps", source: "manual", include: true, opts: { place: "auto", drTo: "" }, values: { vms: 3000, vcpu: 12000, vramGiB: 48000, usedTiB: 900, allocTiB: 900, templTiB: 0 } }];
  const Sx = (o: object = {}) => ({ ...JSON.parse(JSON.stringify(api.DEFAULTS)), tierSel: {}, azSel: {}, customer: "", region: "", notes: "", ...o });
  const g = api.size(Sx({ extOn: true, extPct: 60 }), G);
  assert.ok(g.fsxTiB > 0 && Array.from(g.sddcs[0].clusters).every((c: any) => c.ext === 0.6));
  const pc = api.size(Sx({ adv: true, extScope: "cluster", extOn: true, extPct: 60, extCl: { 1: { 2: { pct: 100 } } } }), G);
  const cl = Array.from(pc.sddcs[0].clusters) as any[];
  assert.deepStrictEqual([cl[0].ext, cl[1].ext], [undefined, 1], "only the cluster set uses FSxN; the global switch doesn't apply per cluster");
  assert.ok(Math.abs(pc.fsxTiB - cl[1].extTiB) < 1e-9);
  assert.equal(api.size(Sx({ adv: false, extScope: "cluster", extCl: { 1: { 2: { pct: 100 } } } }), G).fsxTiB, 0, "Advanced off ignores per-cluster settings");
  const rk = rankOptions(api.size, api.HOSTS, Sx({ adv: true, extScope: "cluster", extCl: {} }), G);
  assert.ok(rk.some((o: any) => o.storage === "fsxn" && o.fsxTiB > 0), "the ranking's FSxN option still compares a global share");
  const h = api.hostCapacity(Sx({ sizeBy: "hosts", hbLayout: [[4, 8]], adv: true, extScope: "cluster", extCl: { 1: { 2: { pct: 100 } } } }));
  assert.ok(h.fsxTiB > 0 && h.sddcs[0].clusters[1].ext === 1 && h.sddcs[0].clusters[0].ext === undefined);
});

test("VMC disclaimer: on the page, in both reports and in Excel", () => {
  const html = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8"), rep = readFileSync(new URL("../../vmc-sizing/report.js", import.meta.url), "utf8");
  assert.match(rep, /export const DISCLAIMER = "VMware Cloud on AWS Advanced Designer is an independent tool by vCloudOne\. It is not an official AWS or Broadcom tool/);
  assert.match(rep, /cover: "Created with the VMware Cloud on AWS Advanced Designer on vCloudOne\.com \(vcloudone\.com\/vmc-sizing\)\. " \+ DISCLAIMER/);
  assert.equal((rep.match(/p\("Disclaimer\. " \+ DISCLAIMER\)/g) || []).length, 2);
  assert.equal((html.match(/\["Disclaimer", DISCLAIMER\]/g) || []).length, 2);
  assert.equal((html.match(/\+ disclaimerCard\(\)/g) || []).length, 4);
  assert.match(html, /<a href="#disclaimer">Disclaimer<\/a>/);
  assert.match(html, /<select id="extScope" data-k="extScope">/);
});
