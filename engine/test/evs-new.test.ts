// The rebuilt EVS Sizing page (Dec 2026, on the VMC sizer's engine with EVS limits).
// 1. At its own defaults (VCF best practice) it gives exactly the locked outputs in engine/fixtures/_rvtools/golden-evs-new/.
// 2. The old page's settings, loaded the way Load settings loads a pre-rebuild save (its own method, every host type at
//    CPU performance 1.00), give the old page's numbers, except the differences listed here and in docs/evs-sizer/CHANGELOG.md.
// 3. EVS rules: one Availability Zone, 32 hosts per environment, diskless r7i, VCF profiles, per-core licensing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitizedCases } from "../baseline/rvtools-files.mjs";
import { loadEvs, loadEvsNew, evsCases, runEvsNew, runEvsOldOnNew } from "../baseline/evs.mjs";

const san = await sanitizedCases(), oldApi = loadEvs(), api = loadEvsNew();
const page = readFileSync(new URL("../../evs-sizing/index.html", import.meta.url), "utf8");
const json = (dir: string, name: string) => JSON.parse(readFileSync(new URL(`../fixtures/_rvtools/${dir}/${name}.json`, import.meta.url), "utf8"));

for (const c of evsCases(san.files)) test(`EVS rebuilt, best-practice defaults: ${c.name}`, () => assert.deepStrictEqual(runEvsNew(api, c, san.files, oldApi), json("golden-evs-new", c.name)));

// [hosts, environments, clusters, licensed cores] where the old settings size differently on the rebuilt engine, and why
const CHANGED: Record<string, { now: number[]; why: string }> = {
  "evs-vc02-tight": { now: [371, 12, 58, 17808], why: "workload clusters per environment was a minimum; it loads as Auto" },
  "evs-vc03-tight": { now: [78, 3, 12, 3744], why: "workload clusters per environment was a minimum; it loads as Auto" },
  "evs-vc04-tight": { now: [9, 1, 2, 432], why: "workload clusters per environment was a minimum; it loads as Auto" },
  "evs-vc01+vc02+vc03+vc04+vc05-shared": { now: [320, 10, 10, 15360], why: "environments are filled to 32 hosts instead of spreading the workload evenly" },
  "evs-vc01+vc02+vc03+vc04+vc05-small-env": { now: [512, 64, 128, 24576], why: "past the 64-environment limit in both; the result is flagged incomplete" },
};
for (const c of evsCases(san.files)) test(`EVS rebuilt, old settings: ${c.name}`, () => {
  const g = json("golden-evs", c.name).result, old = [g.hosts, g.n, g.clusters, g.licCores], now = runEvsOldOnNew(api, c, san.files, oldApi);
  if (CHANGED[c.name]) { assert.notDeepStrictEqual(now, old, `${c.name} now matches the old page: drop it from CHANGED`); assert.deepStrictEqual(now, CHANGED[c.name].now, CHANGED[c.name].why); }
  else assert.deepStrictEqual(now, old);
});

const G = [{ id: 1, name: "Apps", source: "manual", include: true, opts: { place: "auto", drTo: "" }, values: { vms: 1500, vcpu: 6000, vramGiB: 24000, usedTiB: 150, allocTiB: 150, templTiB: 0 } }];
const S = (o: object = {}) => ({ ...JSON.parse(JSON.stringify(api.DEFAULTS)), tierSel: {}, azSel: {}, customer: "", region: "", notes: "", ...o });

test("EVS rebuilt: best-practice defaults", () => {
  const d = api.DEFAULTS;
  assert.deepStrictEqual([d.cpuRatio, d.cpuUtil, d.htWeight, d.cpuHeadroom, d.ramRatio, d.memOvEsa, d.memReserve, d.memFill, d.vsanOvEsa, d.vsanSlack, d.haSpare, d.hostsPerInstance, d.maxCluster, d.mgmtCluster, d.profile, d.hostType],
    [4, 100, 0, 0, 1, 56.3, 0, 90, 23.1, 10, 1, 32, 32, "dedicated", "HA Medium", "i7i.metal-24xl"]);
  assert.equal(api.HOSTS.find((h: any) => h.id === "i7i.metal-24xl").perf, 1.23);
  assert.equal(api.HOSTS.find((h: any) => h.id === "r7i.metal-24xl").perf, 1);
  assert.match(page, /return same\(best\) \? "VCF best-practice policy"/);
});

test("EVS rebuilt: one Availability Zone, no stretched clusters even from an old VMC-style setting", () => {
  const r = api.size(S({ stOn: true, azSel: { 1: "stretched" }, stSel: { 1: [1, 2] } }), G);
  assert.ok(r.sddcs.every((x: any) => !x.stretched && x.clusters.every((c: any) => !c.stretched)));
  assert.deepStrictEqual([r.hosts, r.n], [50, 2]);
});

test("EVS rebuilt: at most 32 hosts per environment, the first environment carries the fleet", () => {
  const r = api.size(S({ hostsPerInstance: 99 }), G);
  assert.ok(r.sddcs.every((x: any) => x.total <= 32));
  assert.deepStrictEqual(Array.from(r.sddcs, (x: any) => x.appliance), ["first", "add"]);
  const m1 = r.sddcs[0].mgmt, m2 = r.sddcs[1].mgmt, p = api.PROFILES["HA Medium"];
  assert.deepStrictEqual([m1.vcpu, m1.ram, m2.vcpu, m2.ram], [p.first.vcpu, p.first.ram, p.add.vcpu, p.add.ram]);
});

test("EVS rebuilt: VCF licensing is per core, 16 cores minimum per CPU", () => {
  const r = api.size(S(), G);
  assert.equal(r.licCores, r.sddcs.reduce((a: number, x: any) => a + x.clusters.reduce((q: number, c: any) => q + c.total * 48, 0), 0));
  const r4 = api.size(S({ hostType: "i4i.metal" }), G);
  assert.equal(r4.licCores, r4.hosts * 64);
});

test("EVS rebuilt: r7i has no local drives, so every datastore is external and it ranks with FSxN only", async () => {
  const r = api.size(S({ hostType: "r7i.metal-24xl" }), G);
  assert.ok(r.fsxTiB > 150, "workload and management storage go to FSx for NetApp ONTAP");
  assert.ok(r.warnings.some((w: any) => /has no local NVMe/.test(w.t)));
  const RPT = await import("../../evs-sizing/report.js");
  const rk = RPT.rankOptions(api.size, api.HOSTS, S(), G);
  assert.deepStrictEqual(Array.from(rk.filter((o: any) => o.host.startsWith("r7i")), (o: any) => o.storage), ["fsxn", "fsxn"]);
});

test("EVS rebuilt: HA profiles need a 4-host management cluster; Simple fits 3 on vSAN", () => {
  const c1 = (o: object) => api.size(S(o), G).sddcs[0].clusters[0].total;
  assert.equal(c1({}), 4);
  assert.equal(c1({ profile: "Simple" }), 3);
});

test("EVS rebuilt: the page loads a pre-rebuild save with the old method, and its own saves as they are", () => {
  assert.match(page, /const legacy = !o\.tool && \(o\.v \|\| 0\) < 2/);
  assert.match(page, /Object\.assign\(S, DEFAULTS, \{ customer: "", region: "", notes: "" \}, legacy \? CLASSIC : \{\}, keep\);/);
  assert.match(page, /S\.hostPerf = legacy \? \{ \.\.\.PERF_NEUTRAL \}/);
  assert.match(page, /JSON\.stringify\(\{ v: 2, tool: "evs", settings: S,/);
  assert.match(page, /const SESSION_KEY = "evsSizer\.session";/);
});

test("EVS rebuilt: the page names EVS, not VMC, and loads its own data and report files with matching tags", async () => {
  const { createHash } = await import("node:crypto");
  for (const f of ["regions.js", "report.js"]) {
    const tag = createHash("sha1").update(readFileSync(new URL(`../../evs-sizing/${f}`, import.meta.url))).digest("hex").slice(0, 8);
    const used = [...page.matchAll(new RegExp(`${f.replace(".", "\\.")}\\?v=([0-9a-f]{8})`, "g"))].map(m => m[1]);
    assert.ok(used.length > 0 && used.every(t => t === tag), `${f}: update its ?v= tag in evs-sizing/index.html`);
  }
  const body = page.replace(/<!-- vc:nav -->[\s\S]*?<!-- \/vc:nav -->|<!-- vc:footer -->[\s\S]*?<!-- \/vc:footer -->/g, "");
  assert.doesNotMatch(body, /VMC hosts|not yet on VMC|VMC_sizing|"VMware Cloud on AWS Advanced Sizer"/);
  assert.match(page, /<title>Amazon EVS Advanced Sizer/);
});

test("EVS rebuilt: the management cluster counts as set only when a host count is typed", () => {
  assert.equal(api.size(S(), G).sddcs[0].clusters[0].setHosts, null);
  const r = api.size(S({ mgmtHosts: 5 }), G);
  assert.deepStrictEqual([r.sddcs[0].clusters[0].setHosts, r.sddcs[0].clusters[0].total], [5, 5]);
});

test("EVS rebuilt: regions.js has everything the page calls, and the exports have no stretched or CIDR rows", () => {
  const regions = readFileSync(new URL("../../evs-sizing/regions.js", import.meta.url), "utf8");
  for (const f of ["EVS_REGIONS", "EVS_REGIONS_VERIFIED", "regionLabel"]) assert.match(regions, new RegExp(`(var|const|function) ${f}\\b`), f);
  assert.doesNotMatch(page, /\["Stretched clusters"|\["Environment types"|Management CIDR/);
  const report = readFileSync(new URL("../../evs-sizing/report.js", import.meta.url), "utf8");
  assert.doesNotMatch(report, /management CIDR|appliances, management|SDDC appliance/);
});
