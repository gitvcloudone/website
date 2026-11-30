// VMware Cloud on AWS Advanced Sizer, preview (vmc-adv-sizer/): the new app for multi-region and host type per cluster.
// It starts as a copy of /vmc-sizing/, so until a change is made on purpose its engine must give exactly the VMC Sizing
// page's locked outputs from before the Broadcom method (Dec 2026), kept in golden-vmc-classic: the preview still sizes that way.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { sanitizedCases } from "../baseline/rvtools-files.mjs";
import { loadVmc, vmcCases, runVmc } from "../baseline/vmc.mjs";

const html = readFileSync(new URL("../../vmc-adv-sizer/index.html", import.meta.url), "utf8");
const san = await sanitizedCases(), api = loadVmc(html);
const gold = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/_rvtools/golden-vmc-classic/${name}.json`, import.meta.url), "utf8"));

// the preview predates the Broadcom method: its one vSAN memory field is the cases' host memory overhead
const asPreview = (st: any) => { const { memOvEsa, memOvOsa, ...rest } = st; return memOvEsa !== undefined ? { ...rest, vsanMemGiB: memOvEsa } : st; };
for (const c of vmcCases(san.files)) test(`VMC Advanced Sizer preview: ${c.name}`, () => assert.deepStrictEqual(runVmc(api, { ...c, settings: asPreview(c.settings) }, san.files), gold(c.name)));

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

// ----- Multiple regions and host type per cluster -----
// The engine with the preview's regions.js (the page loads regions.js before the engine)
const vmA: any = await import("node:vm");
const { vmcEngineSource } = await import("../baseline/vmc.mjs");
const R: any = (() => { const ctx: any = {}; vmA.createContext(ctx);
  vmA.runInContext(`${readFileSync(new URL("../../vmc-adv-sizer/regions.js", import.meta.url), "utf8")}\n${vmcEngineSource(html)}\nglobalThis.__x = { size, sizeRegion, hostBom, hostCapacity, DEFAULTS, HOSTS, VMC_REGIONS };`, ctx); return ctx.__x; })();
const S1 = (o: any = {}) => ({ ...JSON.parse(JSON.stringify(R.DEFAULTS)), customer: "", region: "us-east-1", notes: "", adv: true, ...o });
const grp = (name: string, vms: number, vcpu: number, ram: number, used: number, opts: any = {}) => ({ id: name, name, source: "manual", include: true,
  values: { vms, vcpu, vramGiB: ram, usedTiB: used, allocTiB: used * 2, templTiB: 0 }, opts: { cpuPeak: 0, ramPeak: 0, cores: 0, stretch: true, tier: false, place: "auto", drTo: "", drMode: "storage", ...opts }, meta: null });
// an estate across four sites, like the ACME sizing (US East, London, Sydney, Hong Kong)
const estate = () => [grp("om", 5953, 27535, 112025, 762), grp("uk", 1541, 8023, 34251, 207, { region: "eu-west-2" }),
  grp("sy", 67, 360, 1432, 9, { region: "ap-southeast-2" }), grp("hk", 423, 2080, 8418, 54, { region: "ap-east-1" })];

test("Regions: each region is sized on its own and the results add up; SDDCs are numbered across regions and tagged", () => {
  const S = S1(), r = R.size(S, estate());
  assert.ok(r.multi); assert.equal(JSON.stringify(r.regions.map((x: any) => x.code)), JSON.stringify(["us-east-1", "eu-west-2", "ap-southeast-2", "ap-east-1"]));
  for (const x of r.regions) {
    const alone = R.size({ ...S, region: x.code, hostType: x.code === "ap-east-1" ? "i4i.metal" : S.hostType }, estate().filter((g: any) => (g.opts.region || "us-east-1") === x.code).map((g: any) => ({ ...g, opts: { ...g.opts, region: "" } })));
    assert.equal(JSON.stringify([x.hosts, x.n, x.clusters]), JSON.stringify([alone.hosts, alone.n, alone.clusters]), x.code);
  }
  assert.equal(r.hosts, r.regions.reduce((a: number, x: any) => a + x.hosts, 0));
  assert.equal(r.n, r.sddcs.length); assert.equal(r.clusters, r.sddcs.reduce((a: number, x: any) => a + x.clusters.length, 0));
  r.sddcs.forEach((x: any, i: number) => { assert.ok(x.region); for (const c of x.clusters) assert.equal(c.sddc, i + 1); });
  assert.equal(r.cores, r.sddcs.flatMap((x: any) => x.clusters).reduce((a: number, c: any) => a + c.total * c.hostCores, 0));
  const bom = R.hostBom(r); assert.equal(bom.reduce((a: number, x: any) => a + x.hosts, 0), r.hosts); assert.equal(bom.reduce((a: number, x: any) => a + x.cores, 0), r.cores);
  // the host type comparison sizes every region on one host type
  const all4 = R.size(S, estate(), { hostId: "i4i.metal" }); assert.ok(all4.sddcs.every((x: any) => x.hostDefault === "i4i.metal"));
});

test("Regions: a host type the region doesn't offer falls back to i4i.metal, flagged; a region without stretched clusters runs single AZ; opt-in regions are noted", () => {
  const r = R.size(S1(), estate());
  const hk = r.regions.find((x: any) => x.code === "ap-east-1");
  assert.equal(R.VMC_REGIONS.find((x: any) => x.code === "ap-east-1").i7i, undefined, "Hong Kong isn't on the i7i list");
  assert.equal(JSON.stringify([hk.host, hk.fallback, hk.wanted]), JSON.stringify(["i4i.metal", true, "i7i.metal-24xl"]));
  assert.ok(r.sddcs.filter((x: any) => x.region === "ap-east-1").every((x: any) => x.hostDefault === "i4i.metal" && x.clusters.every((c: any) => c.hostCores === 64)));
  assert.ok(r.warnings.some((w: any) => /Hong Kong.*i7i\.metal-24xl isn't offered in this region.*i4i\.metal/.test(w.t)));
  assert.ok(r.warnings.some((w: any) => /Hong Kong.*opt-in region/.test(w.t)));
  // a project in US West (N. California) with stretched clusters on: single AZ, flagged
  const w1 = R.size(S1({ region: "us-west-1", stOn: true }), [grp("a", 500, 2000, 8000, 50)]);
  assert.ok(!w1.stAny); assert.ok(w1.warnings.some((w: any) => /doesn't support stretched clusters/.test(w.t)));
  // other regions: stretched only when set for that region
  const st = R.size(S1({ stOn: true, regionCfg: { "eu-west-2": { stOn: true } } }), estate());
  assert.ok(st.sddcs.find((x: any) => x.region === "eu-west-2").stretched); assert.ok(!st.sddcs.find((x: any) => x.region === "ap-southeast-2").stretched);
  // a region's own host type
  const i4uk = R.size(S1({ regionCfg: { "eu-west-2": { hostType: "i4i.metal" } } }), estate());
  assert.ok(i4uk.sddcs.filter((x: any) => x.region === "eu-west-2").every((x: any) => x.hostDefault === "i4i.metal"));
});

test("Host type per cluster: a group on its own host type gets clusters of that type; Cluster-1 keeps the region's type; no cluster mixes types", () => {
  const g = [grp("app", 3000, 12000, 48000, 300), grp("sql", 400, 3200, 25600, 80, { host: "i4i.metal" })];
  const r = R.size(S1(), g), cl = r.sddcs.flatMap((x: any) => x.clusters);
  assert.ok(!cl[0].host, "Cluster-1 runs the region's host type");
  const sql = cl.filter((c: any) => c.groups.includes("sql")), app = cl.filter((c: any) => c.groups.includes("app"));
  assert.ok(sql.length > 0 && sql.every((c: any) => c.host === "i4i.metal" && c.hostCores === 64 && !c.groups.includes("app")));
  assert.ok(app.every((c: any) => !c.host && c.hostCores === 48));
  const bom = R.hostBom(r); assert.equal(bom.map((x: any) => x.id).sort().join(","), "i4i.metal,i7i.metal-24xl");
  assert.equal(bom.reduce((a: number, x: any) => a + x.hosts, 0), r.hosts);
  // the same host type as the region's is no override; the comparison (hostId) ignores group host types
  assert.deepStrictEqual(R.size(S1(), [g[0], { ...g[1], opts: { ...g[1].opts, host: "i7i.metal-24xl" } }]).hosts, R.size(S1(), [g[0], { ...g[1], opts: { ...g[1].opts, host: "" } }]).hosts);
  assert.ok(R.size(S1(), g, { hostId: "i7i.metal-24xl" }).sddcs.flatMap((x: any) => x.clusters).every((c: any) => !c.host));
  // a group's host type the region doesn't offer: i4i.metal, flagged
  const hk = R.size(S1({ region: "ap-east-1", hostType: "i4i.metal" }), [grp("a", 1000, 4000, 16000, 100), grp("b", 200, 800, 3200, 20, { host: "i7i.metal-24xl" })]);
  assert.ok(hk.warnings.some((w: any) => /b: i7i\.metal-24xl isn't offered in Asia Pacific \(Hong Kong\).*i4i\.metal/.test(w.t)));
  assert.ok(hk.sddcs.flatMap((x: any) => x.clusters).every((c: any) => !c.host || c.host === "i4i.metal"));
});

test("Regions: a project region that changes nothing gives exactly the VMC sizer's result (no new fields)", () => {
  const g = estate().slice(0, 1);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(R.size(S1({ region: "us-east-1" }), g))), JSON.parse(JSON.stringify(R.size(S1({ region: "" }), g))));
  assert.equal(R.size(S1(), g).regions, undefined);
});

// ----- Advanced: Regions, SDDCs and clusters -----
test("Advanced off sizes like the VMC sizer: one region and one host type; groups' own regions and host types are kept but not used", () => {
  const off = (g: any[]) => R.size(S1({ adv: false }), g);
  const plain = estate().map((g: any) => ({ ...g, opts: { ...g.opts, region: "" } }));
  assert.equal(JSON.stringify(off(estate())), JSON.stringify(off(plain)));
  assert.equal(off(estate()).regions, undefined);
  const g = [grp("app", 3000, 12000, 48000, 300), grp("sql", 400, 3200, 25600, 80, { host: "i4i.metal" })];
  assert.equal(JSON.stringify(off(g)), JSON.stringify(off([g[0], { ...g[1], opts: { ...g[1].opts, host: "" } }])));
  assert.ok(R.DEFAULTS.adv === false, "Advanced is off by default");
});

test("A region gets SDDCs only when a workload group runs there, the project region included", () => {
  // the project in Paris, every group in London: no SDDC in Paris
  const g = [grp("a", 600, 2400, 9600, 60, { region: "eu-west-2" }), grp("b", 300, 1200, 4800, 30, { region: "eu-west-2" })];
  const r = R.size(S1({ region: "eu-west-3" }), g);
  assert.ok(r.sddcs.length > 0 && r.sddcs.every((x: any) => x.region === "eu-west-2"));
  assert.equal(JSON.stringify(r.regions.map((x: any) => x.code)), JSON.stringify(["eu-west-2"]));
  const london = R.size(S1({ region: "eu-west-2" }), g.map((x: any) => ({ ...x, opts: { ...x.opts, region: "" } })));
  assert.equal(r.hosts, london.hosts, "the same hosts as a London project");
  // a region set up with no groups isn't sized
  const r2 = R.size(S1({ regionCfg: { "ap-southeast-2": { stOn: true } } }), [grp("a", 600, 2400, 9600, 60)]);
  assert.ok(r2.sddcs.every((x: any) => !x.region || x.region === "us-east-1"));
});

test("Every region keeps its own SDDC types, stretched clusters and set hosts", () => {
  const est = estate().map((g: any) => ({ ...g, opts: { ...g.opts, stretch: false } }));   // groups that don't ask to always run stretched
  const base = R.size(S1({ regionCfg: { "eu-west-2": { stOn: true } } }), est);
  const uk = (r: any) => r.sddcs.filter((x: any) => x.region === "eu-west-2");
  assert.ok(uk(base)[0].stretched && uk(base)[0].clusters[0].stretched && !uk(base)[0].clusters[1].stretched);
  // Cluster-2 picked to be stretched in London's SDDC 1
  const pick = R.size(S1({ regionCfg: { "eu-west-2": { stOn: true, stSel: { 1: [2] } } } }), est);
  assert.ok(uk(pick)[0].clusters[1].stretched); assert.ok(pick.hosts > base.hosts);
  // a set host count for a stretched cluster is a minimum: raised when the workload needs more
  const set = R.size(S1({ regionCfg: { "eu-west-2": { stOn: true, stHosts: { 1: { 1: 10 } } } } }), est);
  assert.ok(uk(set)[0].clusters[0].total >= 10 && uk(set)[0].clusters[0].setHosts === 10);
  // London's SDDC 1 set to single AZ: no stretched clusters there
  const single = R.size(S1({ regionCfg: { "eu-west-2": { stOn: true, azSel: { 1: "single" } } } }), est);
  assert.ok(!uk(single)[0].stretched && uk(single)[0].clusters.every((c: any) => !c.stretched));
  // single-AZ clusters in a stretched SDDC have 3 or more hosts (VMC, SDDC 1.24v5+)
  for (const r of [base, pick, set]) for (const x of r.sddcs) if (x.stretched) for (const c of x.clusters) if (!c.stretched && c.role !== "mgmt") assert.ok(c.total >= 3, `${x.region} ${c.total}`);
});

test("Host-based sizing: a single-AZ cluster in a stretched SDDC below 3 hosts is flagged, not sized", () => {
  const r = R.hostCapacity(S1({ sizeBy: "hosts", stOn: true, hbLayout: [[6, 2, 4]] }));
  const q = r.issues.find((x: any) => x.cl === 2);
  assert.ok(q && q.floor === 3 && q.set === 2 && !q.stretched);
  assert.equal(r.issues.filter((x: any) => x.cl === 3).length, 0);
});

test("Page: the Regions, SDDCs and clusters card with its Advanced switch; the region note on its own line; older multi-region sizings open in Advanced", () => {
  assert.match(html, /<section class="card wl-only" id="regcard"><\/section>/);
  assert.match(html, /<h2>Regions, SDDCs and clusters<\/h2><label class="toggle"><input type="checkbox" data-k="adv"/);
  assert.match(html, /<label class="f" style="grid-column: span 2">AWS region <select id="p_region" data-k="region"><\/select><\/label>\s*<\/div>\s*<p class="regnote" id="regionhint"/);
  assert.match(html, /input\[type=text\], textarea, select \{ font-family: var\(--body\); \}/);
  assert.match(html, /S\.adv = src\.adv !== undefined \? !!src\.adv : \(Object\.keys\(S\.regionCfg\)\.length > 0 \|\| groups\.some\(g => g\.opts\.region \|\| g\.opts\.host\)\);/);
  // the group's Region and Host type only in Advanced
  assert.match(html, /\$\{S\.adv \? `<label>Region <select class="g-o" data-o="region"/);
  // no 2-host policy is listed for single-AZ clusters in a stretched SDDC
  assert.doesNotMatch(html, /Their single-AZ clusters: 2 hosts/);
});
