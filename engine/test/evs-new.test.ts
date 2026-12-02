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
import { loadVmc } from "../baseline/vmc.mjs";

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
    [4, 100, 0, 0, 1, 56.3, 0, 90, 23.1, 10, 1, 32, 32, "auto", "Auto", "i7i.metal-24xl"]);
  assert.equal(api.HOSTS.find((h: any) => h.id === "i7i.metal-24xl").perf, 1.23);
  assert.equal(api.HOSTS.find((h: any) => h.id === "r7i.metal-24xl").perf, 1);
  assert.match(page, /return same\(best\) \? "VCF best-practice policy"/);
});

test("EVS rebuilt: one Availability Zone, no stretched clusters even from an old VMC-style setting", () => {
  const r = api.size(S({ stOn: true, azSel: { 1: "stretched" }, stSel: { 1: [1, 2] } }), G);
  assert.ok(r.sddcs.every((x: any) => !x.stretched && x.clusters.every((c: any) => !c.stretched)));
  assert.deepStrictEqual([r.hosts, r.n], [46, 2]);
});

test("EVS rebuilt: at most 32 hosts per environment; as additional instances the first carries the fleet", () => {
  const r = api.size(S({ hostsPerInstance: 99, ...api.PRE_FLEET, profile: "HA Medium" }), G);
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
  assert.match(page, /Object\.assign\(S, DEFAULTS, \{ customer: "", region: "", notes: "" \}, legacy \? CLASSIC : \{\}, \(o\.v \|\| 0\) < 3 \? PRE_FLEET : \{\}, keep\);/);
  assert.match(page, /S\.hostPerf = legacy \? \{ \.\.\.PERF_NEUTRAL \}/);
  assert.match(page, /JSON\.stringify\(\{ v: 3, tool: "evs", settings: S,/);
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
  assert.doesNotMatch(body, /VMC hosts|not yet on VMC|VMC_Advanced_Designer|"VMware Cloud on AWS Advanced Designer"/);
  assert.match(page, /<title>Amazon EVS Advanced Designer/);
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

// ---------- VCF fleet design (Dec 2026) ----------
const roles = (r: any) => Array.from(r.sddcs, (x: any) => x.appliance).join(",");
const items = (x: any) => Array.from(x.mgmt.items, (i: any) => i.name).join(" | ");

test("EVS fleet design: environments 2 and up are workload domains of the instance before; their vCenter and NSX Manager run in its management domain", () => {
  const r = api.size(S(), G);
  assert.equal(roles(r), "first,wld");
  const m1 = r.sddcs[0], w = r.sddcs[1];
  assert.match(items(m1), /Workload domain Fleet 1 · WLD-01: vCenter \(Small\)/);
  assert.match(items(m1), /Workload domain Fleet 1 · WLD-01: NSX Manager \(3 x Medium\)/);
  assert.equal(w.clusters[0].role === "mgmt", false, "a workload-domain environment has no management cluster");
  assert.deepStrictEqual([w.owner, w.fleet, m1.fleet], [1, 1, 1]);
  assert.match(items(w), /^NSX Edges \(1 active\/standby pair, Large \(Auto\)\)$/);
});

test("EVS fleet design: additional instance and new fleet roles, per environment and by default", () => {
  assert.equal(roles(api.size(S({ envRoleDefault: "instance" }), G)), "first,add");
  const f = api.size(S({ envRoleDefault: "fleet" }), G);
  assert.equal(roles(f), "first,first");
  assert.deepStrictEqual(Array.from(f.sddcs, (x: any) => x.fleet), [1, 2]);
  assert.equal(roles(api.size(S({ envRole: { 2: "instance" } }), G)), "first,add");
  assert.equal(roles(api.size(S({ adv: false, envRole: { 2: "instance" } }), G)), "first,wld", "Advanced off ignores per-environment roles");
});

test("EVS fleet design: Auto picks each instance's HA profile from the hosts and VMs it manages", () => {
  assert.deepStrictEqual([api.autoProfile(100, 1000), api.autoProfile(101, 10), api.autoProfile(128, 4000), api.autoProfile(129, 10), api.autoProfile(20, 4001)], ["HA Small", "HA Medium", "HA Medium", "HA Large", "HA Large"]);
  const Gn = (vms: number) => [{ ...G[0], values: { vms, vcpu: vms * 4, vramGiB: vms * 16, usedTiB: vms * 0.1, allocTiB: vms * 0.1, templTiB: 0 } }];
  assert.equal(api.size(S(), Gn(800)).sddcs[0].mgmt.profile, "HA Small");
  assert.equal(api.size(S(), Gn(1500)).sddcs[0].mgmt.profile, "HA Medium");
  assert.equal(api.size(S(), Gn(5000)).sddcs[0].mgmt.profile, "HA Large");
  assert.equal(api.size(S({ profile: "HA Large" }), Gn(800)).sddcs[0].mgmt.profile, "HA Large", "a chosen profile is kept");
});

test("EVS fleet design: VCF Automation off takes its nodes out of the profile; Log Management upsizes workers and adds replica disk", () => {
  const m = (o: object) => api.size(S({ profile: "HA Medium", edgePairs: 0, ...o }), G).sddcs[0].mgmt;
  const p = api.PROFILES["HA Medium"].first;
  const on = m({ vcfAutomation: true, logMgmt: false }), off = m({ vcfAutomation: false, logMgmt: false }), log = m({ vcfAutomation: false, logMgmt: true });
  assert.equal(on.items[0].vcpu, p.vcpu);
  assert.deepStrictEqual([off.items[0].vcpu, off.items[0].ram, off.items[0].disk], [p.vcpu - 72, p.ram - 288, p.disk - 1002]);
  const L = log.items.find((i: any) => /Log Management/.test(i.name));
  assert.deepStrictEqual([L.vcpu, L.ram, L.disk], [3 * 4, 3 * 8, 3 * 500]);
});

test("EVS fleet design: NSX Edges are active/standby pairs, Auto Large or Extra Large, at most 10 pairs", () => {
  const e = (o: object) => api.edgesOf(S(o), 1);
  assert.deepStrictEqual([e({}).size, e({ edgeGbps: 12 }).size, e({ edgeSvc: "vpn", edgeGbps: 4 }).size, e({ edgeSvc: "vpn", edgeGbps: 1 }).size, e({ edgeSize: "medium" }).size], ["large", "xlarge", "xlarge", "large", "medium"]);
  assert.equal(e({ edgePairs: 14 }).pairs, 10);
  assert.equal(e({ envEdges: { 1: { pairs: 3, size: "xlarge" } } }).pairs, 3);
  const r = api.size(S({ edgePairs: 2 }), G), ed = r.sddcs[0].mgmt.items.find((i: any) => /NSX Edges/.test(i.name));
  assert.deepStrictEqual([ed.vcpu, ed.ram, ed.disk], [2 * 2 * 8, 2 * 2 * 32, 2 * 2 * 200]);
  assert.ok(api.size(S({ edgePairs: 14 }), G).warnings.some((w: any) => /more than the 10/.test(w.t)));
  assert.ok(api.size(S({ edgeSize: "small" }), G).warnings.some((w: any) => /proofs of concept/.test(w.t)));
});

test("EVS fleet design: shared NSX Manager is one per instance for all its workload domains", () => {
  const Gn = [{ ...G[0], values: { vms: 3000, vcpu: 12000, vramGiB: 48000, usedTiB: 300, allocTiB: 300, templTiB: 0 } }];
  const r = api.size(S({ wldNsx: "shared" }), Gn);
  assert.ok(r.n >= 3);
  assert.equal((items(r.sddcs[0]).match(/NSX Manager/g) || []).length, 1);
  assert.match(items(r.sddcs[0]), /shared by \d+ workload domains/);
});

test("EVS fleet design: sizings saved before it keep their numbers (every environment an instance, no Log Management, no Edges)", () => {
  assert.deepStrictEqual({ ...api.PRE_FLEET }, { envRoleDefault: "instance", logMgmt: false, vcfAutomation: true, edgePairs: 0 });
  const r = api.size(S({ ...api.PRE_FLEET, profile: "HA Medium" }), G);
  assert.deepStrictEqual([r.hosts, r.n, roles(r)], [50, 2, "first,add"]);
  assert.match(page, /if \(\(o\.v \|\| 0\) < 3 && \(!src\.profile \|\| src\.profile === "Auto"\)\) S\.profile = "HA Medium";/);
});

test("EVS fleet design: host-based sizing uses the same roles and Edges", () => {
  const h = api.hostCapacity(S({ sizeBy: "hosts", hbLayout: [[4, 8], [8]] }));
  assert.deepStrictEqual(Array.from(h.sddcs, (x: any) => x.appliance), ["first", "wld"]);
  assert.ok(h.sddcs[1].clusters[0].vms > 0, "a workload-domain environment's Cluster-1 runs VMs");
  assert.match(items(h.sddcs[0]), /Workload domain Fleet 1 · WLD-01: /);
});

test("EVS fleet design: the diagram tells fleet managers, instances and workload domains apart, and the disclaimer is everywhere", () => {
  assert.match(page, /txt\(FX \+ 12, fTop \+ 21, fleetLabel\(S, f\)/);
  assert.match(page, /name = `WLD-\$\{z\}`; pre = `\$\{fp\}wld\$\{z\}`;/);
  assert.match(page, /`\$\{nm\.pre\}-ec-\$\{String\.fromCharCode\(97 \+ q\.edge\)\}`/);
  const report = readFileSync(new URL("../../evs-sizing/report.js", import.meta.url), "utf8");
  assert.match(report, /export const DISCLAIMER = "Amazon EVS Advanced Designer is an independent tool by vCloudOne\. It is not an official AWS or Broadcom tool/);
  assert.match(report, /cover: "Created with the Amazon EVS Advanced Designer on vCloudOne\.com \(vcloudone\.com\/evs-sizing\)\. " \+ DISCLAIMER/);
  assert.equal((report.match(/p\("Disclaimer\. " \+ DISCLAIMER\)/g) || []).length, 2, "both reports end with it");
  assert.match(page, /\["Disclaimer", DISCLAIMER\]/);
  assert.equal((page.match(/\+ disclaimerCard\(\)/g) || []).length, 4, "every results view shows it");
  assert.match(page, /<a href="#disclaimer">Disclaimer<\/a>/);
});

// ---------- external storage (Dec 2026) ----------
test("EVS external storage: every cluster (global) or each cluster on its own share, service and protocol", () => {
  const g = api.size(S({ extOn: true, extPct: 60, edgePairs: 0 }), G), noExt = api.size(S({ edgePairs: 0 }), G);
  assert.ok(g.fsxTiB > 0 && Array.from(g.sddcs).every((x: any) => Array.from(x.clusters).every((c: any) => c.role === "mgmt" || c.ext === 0.6)));
  assert.equal(noExt.fsxTiB, 0);
  const pc = api.size(S({ extScope: "cluster", extOn: true, extPct: 60, extCl: { 1: { 2: { pct: 50, svc: "everpure" } } } }), G);
  const c2 = pc.sddcs[0].clusters[1];
  assert.deepStrictEqual([c2.ext, c2.extSvc, c2.extProto], [0.5, "everpure", "iscsi"], "a cluster's own service, and the protocol it supports");
  assert.equal(Array.from(pc.sddcs[1].clusters).every((c: any) => c.ext === 0), true, "per cluster: clusters not set stay on vSAN even with the global switch on");
  assert.deepStrictEqual(Array.from(pc.extBy, (q: any) => q.svc), ["everpure"]);
  assert.equal(api.size(S({ extScope: "cluster", adv: false, extCl: { 1: { 2: { pct: 50 } } } }), G).fsxTiB, 0, "Advanced off ignores per-cluster settings");
});

test("EVS external storage: diskless clusters keep all storage external; a diskless management domain needs NFS v3 for the VCF Installer", () => {
  const r = api.size(S({ hostType: "r7i.metal-24xl" }), G);
  assert.ok(Array.from(r.sddcs[0].clusters).every((c: any) => c.ext === 1));
  assert.ok(!r.warnings.some((w: any) => /Converge workflow/.test(w.t)), "FSx for NetApp ONTAP over NFS v3 deploys");
  // Auto: a diskless management domain gets NFS v3 even when the other clusters use iSCSI; set iSCSI on it and the warning shows
  const ia = api.size(S({ hostType: "r7i.metal-24xl", extSvc: "fsxn", extProto: "iscsi" }), G);
  assert.equal(ia.sddcs[0].clusters[0].extProto, "nfs3"); assert.equal(ia.sddcs[0].clusters[1].extProto, "iscsi");
  assert.ok(!ia.warnings.some((w: any) => /Converge workflow/.test(w.t)));
  const ip = api.size(S({ hostType: "r7i.metal-24xl", extSvc: "fsxn", extProto: "iscsi", extScope: "cluster", extCl: { 1: { 1: { proto: "iscsi" } } } }), G);
  assert.ok(ip.warnings.some((w: any) => /Converge workflow/.test(w.t)));
  const mixed = api.size(S({ adv: true, hostSel: { 1: { 2: "r7i.metal-24xl" } } }), G);
  assert.equal(mixed.sddcs[0].clusters[1].ext, 1, "an r7i cluster in a vSAN environment keeps its storage external");
  assert.ok(api.size(S({ extOn: true, extProto: "nvmetcp" }), G).warnings.some((w: any) => /second-generation file system/.test(w.t)));
});

test("EVS external storage: host-based sizing follows each cluster's share", () => {
  const base = { sizeBy: "hosts", hbLayout: [[4, 8]], edgePairs: 0, adv: true };
  const a = api.hostCapacity(S(base)), b = api.hostCapacity(S({ ...base, extScope: "cluster", extCl: { 1: { 2: { pct: 100 } } } }));
  assert.equal(a.fsxTiB, 0);
  assert.ok(b.fsxTiB > 0 && b.sddcs[0].clusters[1].ext === 1 && b.sddcs[0].clusters[0].ext === 0);
  assert.ok(b.sddcs[0].clusters[1].by.stor >= a.sddcs[0].clusters[1].by.stor);
});

// ---------- EVS network design (Dec 2026) ----------
test("EVS network design: 10 VLAN subnets with AWS's MTUs, a /24 limit, Route Server and Transit Gateway in the diagram", () => {
  const fns = [...page.matchAll(/\{ fn: "(\w+)", name: "[^"]+", use: "[^"]+", mtu: (\d+) \}/g)].map(m => `${m[1]}:${m[2]}`);
  assert.deepStrictEqual(fns, ["vmkManagement:1500", "vmManagement:1500", "vMotion:8500", "vSan:8500", "vTep:8500", "edgeVTep:8500", "nsxUplink:1500", "hcx:1500", "expansionVlan1:1500", "expansionVlan2:1500"]);
  assert.match(page, /const VLAN_USABLE = 251;/);
  assert.match(page, /if \(over\.length\) w\.push\(\{ lvl: "warn", t: `MTU above 8500/);
  assert.match(page, /Geneve needs at least 1600/);
  // the network diagrams (1 Dec: overview and VPC detail replaced the single drawing): Route Server endpoints, the Transit Gateway,
  // on-premises, the overlay summary route, the route tables and the VLAN subnets
  for (const t of ["VPC ROUTE SERVER (SERVICE ACCESS SUBNET)", "`RS endpoint ${i + 1}`", "AWS Transit Gateway", "Direct Connect / VPN", "Transit Gateway route table", "Overlay segments → one summary route", "VLAN SUBNETS"]) assert.ok(page.includes(t), t);
  assert.equal((page.match(/\$\{vlanTable\(r\)\}/g) || []).length, 2, "both sizing modes show the network design");
  assert.match(page, /S\.vlanMtu = Object\.fromEntries/);
});

test("EVS reports and Excel: fleet design, external storage and network sections in both reports and both workbooks", () => {
  const report = readFileSync(new URL("../../evs-sizing/report.js", import.meta.url), "utf8");
  for (const s0 of ['sec("fleet", "VCF fleet design", DB.fleet)', 'sec("storage", "External storage", DB.ext)', 'sec("network", "EVS network design", DB.net)']) assert.equal(report.split(s0).length - 1, 2, s0);
  assert.match(report, /fig\("network", "EVS network overview/);
  assert.doesNotMatch(report, /Extra NSX Edge pairs/);
  assert.equal((page.match(/designSheets\(wb, r\);/g) || []).length, 2);
  assert.match(page, /"Fleet design"\);/); assert.match(page, /"Network"\);/);
  assert.equal((page.match(/design: designData\(r\)/g) || []).length, 2);
  assert.match(page, /topology: diagramSvg\(r, 680, \{ print: true \}\), network: netOverviewSvg\(r, 1000, \{ print: true \}\)/);
});

// ---------- NSX Federation (Dec 2026) ----------
test("EVS NSX Federation: management domains by default, Global Manager active in environment 1, off by default", () => {
  const G3 = [{ ...G[0], values: { vms: 3000, vcpu: 12000, vramGiB: 48000, usedTiB: 300, allocTiB: 300, templTiB: 0 } }];
  const gm = (r: any) => Array.from(r.sddcs, (x: any) => Array.from(x.mgmt.items).filter((q: any) => q.kind === "fed").map((q: any) => q.name).join("+")).join("|");
  assert.equal(api.DEFAULTS.fedOn, false); assert.equal(api.DEFAULTS.fedScope, "auto");
  assert.equal(gm(api.size(S(), G3)), "||");
  const r = api.size(S({ fedOn: true, fedScope: "mgmt", envRoleDefault: "instance" }), G3);
  assert.equal(gm(r), "NSX Global Manager for management domains (active, 3 x Medium)|NSX Global Manager for management domains (standby, 3 x Medium)|");
  const ia = r.sddcs[0].mgmt.items.find((q: any) => q.kind === "fed");
  assert.deepStrictEqual([ia.vcpu, ia.ram, ia.disk], [18, 72, 900]);
  assert.equal(gm(api.size(S({ fedOn: true, fedScope: "mgmt", envRoleDefault: "instance", fedGm: "large", fedStandby: 3 }), G3)), "NSX Global Manager for management domains (active, 3 x Large)||NSX Global Manager for management domains (standby, 3 x Large)");
  const solo = api.size(S({ fedOn: true, fedScope: "mgmt", envRoleDefault: "instance", fedStandby: -1 }), G3);
  assert.ok(!gm(solo).includes("standby"), "another site: the standby isn't sized here");
  assert.ok(r.warnings.some((w: any) => /NSX Federation of the management domains: 3 locations here/.test(w.t)));
  assert.ok(api.size(S({ fedOn: true, fedScope: "mgmt", envRoleDefault: "instance", edgePairs: 0 }), G3).warnings.some((w: any) => /needs an Edge cluster with RTEPs in every location/.test(w.t)));
});

test("EVS NSX Federation never joins a management domain with a workload domain", () => {
  const G3 = [{ ...G[0], values: { vms: 3000, vcpu: 12000, vramGiB: 48000, usedTiB: 300, allocTiB: 300, templTiB: 0 } }];
  const fed = (o: any) => api.fedOf({ ...api.DEFAULTS, fedOn: true, ...o }, 3);
  for (const envRoleDefault of ["wld", "instance", "fleet"]) for (const fedScope of ["mgmt", "wld", "both"]) for (const wldNsx of ["dedicated", "shared"]) for (const fedStandby of [0, 2, 3, -1]) {
    const o = { envRoleDefault, fedScope, wldNsx, fedStandby }, f = fed(o);
    for (const t of f.sets) {
      for (const k of t.envs) assert.equal(api.roleOf(o, k) === "wld", t.type === "wld", `${JSON.stringify(o)}: environment ${k} in the ${t.label} federation`);
      if (t.standby > 0) { assert.notEqual(api.roleOf(o, t.standby), "wld", "a standby Global Manager runs in a management domain"); assert.notEqual(t.standby, t.active); }
    }
  }
  // the default layout (environments 2 and up are workload domains of environment 1): management-domain federation has one location here
  // and the standby goes to another site, not to a workload domain
  const d = fed({ fedScope: "mgmt" }); assert.deepStrictEqual([Array.from(d.sets[0].envs), d.sets[0].active, d.sets[0].standby], [[1], 1, -1]);
  assert.equal(d.rtep(2), false);
  const r = api.size(S({ fedOn: true, fedScope: "mgmt" }), G3);
  assert.equal(r.sddcs.length, 3);
  assert.deepStrictEqual(Array.from(r.sddcs, (x: any) => x.rtep), [true, false, false], "RTEPs only on federated locations");
  // workload domains: dedicated NSX Managers are each a location; the Global Managers run in the owning management domain
  const w = api.size(S({ fedOn: true, fedScope: "wld" }), G3);
  assert.deepStrictEqual(Array.from(w.sddcs, (x: any) => x.rtep), [false, true, true]);
  assert.match(Array.from(w.sddcs[0].mgmt.items, (q: any) => q.name).join(";"), /NSX Global Manager for workload domains \(active, 3 x Medium\)/);
  assert.ok(!w.sddcs[1].mgmt.items.some((q: any) => q.kind === "fed"), "no Global Manager on a workload domain's Cluster-1");
  // shared NSX Manager: one location, and the page says why
  const sh = api.size(S({ fedOn: true, fedScope: "wld", wldNsx: "shared" }), G3);
  assert.ok(sh.warnings.some((q: any) => /share one NSX Manager, so they're one Federation location/.test(q.t)));
  assert.ok(sh.warnings.some((q: any) => /workload domains with one location here/.test(q.t)));
  // both: two Global Manager clusters in environment 1
  const b = api.size(S({ fedOn: true, fedScope: "both" }), G3);
  assert.equal(b.sddcs[0].mgmt.items.filter((q: any) => q.kind === "fed").length, 2);
  assert.deepStrictEqual(Array.from(b.sddcs, (x: any) => x.rtep), [true, true, true]);
  // no workload domain to federate
  assert.ok(api.size(S({ fedOn: true, fedScope: "wld", envRoleDefault: "instance" }), G3).warnings.some((q: any) => /no workload domain to federate/.test(q.t)));
});

test("EVS NSX Federation: RTEP on Expansion 1, the diagram, report and Excel say so", () => {
  assert.match(page, /expansionVlan1: x\.rtep \? nodes : 0/);
  assert.match(page, /<select id="fedScope" data-k="fedScope"><option value="auto">Auto<\/option><option value="mgmt">Management domains<\/option><option value="wld">Workload domains<\/option>/);
  assert.match(page, /NSX Federation remote tunnel endpoints \(RTEP\), one per Edge node/);
  assert.match(page, /RTEP on every Edge node of VPC \$\{q\.envs\.join\(", "\)\} on Expansion 1, through the Transit Gateway/);
  assert.match(page, /<input type="checkbox" id="fedOn" data-k="fedOn"> NSX Federation/);
  assert.match(page, /\["NSX Federation", ""\]/);
  const report = readFileSync(new URL("../../evs-sizing/report.js", import.meta.url), "utf8");
  assert.match(report, /NSX Federation\. Each federation joins domains of one type/);
  assert.match(report, /Design decision: NSX Federation of the \$\{q\.label\}/);
  assert.equal((report.match(/\["NSX Federation", S\.fedOn/g) || []).length, 2);
});

test("Downloads are named after the designers (Dec 2026)", () => {
  const vmcPage = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
  for (const [p, src] of [["EVS", page], ["VMC", vmcPage]] as const) {
    assert.match(src, new RegExp("`" + p + "_Advanced_Designer_\\$\\{"), `${p} Excel`);
    assert.match(src, new RegExp("`" + p + "_Advanced_Designer_host_based_\\$\\{"), `${p} host-based Excel`);
    assert.match(src, new RegExp("`" + p + "_Advanced_Designer_\\$\\{r\\.mode === \"hosts\" \\? \"host_based_\" : \"\"\\}report_"), `${p} report`);
    assert.doesNotMatch(src, new RegExp(p + "_(host_)?sizing"), `${p}: no old file names`);
  }
});

test("Average VM: 4 vCPU, 8 GiB, 60 GiB (VMC: 200 GiB, as Broadcom) by default, and the boxes are filled before any cluster exists (EVS and VMC)", () => {
  const vmcPage = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
  for (const [name, src, eng] of [["EVS", page, api], ["VMC", vmcPage, loadVmc(vmcPage) as any]] as any[]) {
    // EVS starts at 60 GiB; VMC at 200 GiB, Broadcom VMware Cloud Sizer's default (storagePerVM in its /api/vmc-sizer/v5/defaults)
    assert.deepStrictEqual({ ...eng.DEFAULTS.avg }, { vcpu: 4, ram: 8, stor: name === "VMC" ? 200 : 60 }, `${name} default VM`);
    // a new host-based sizing (no clusters yet) used to return before renderAvg, leaving the three boxes blank
    assert.match(src, /if \(hbEmpty\(\)\) \{[^\n]*\n\s*last = null; renderAvg\(null\);/, `${name}: boxes rendered with no clusters`);
    assert.match(src, /if \(r && \(\+a\[k\] \|\| 0\) > cap\[k\]\)/, `${name}: nothing is capped before there's a result`);
    // the default VM still sizes, and 60 GiB fits more than 200 GiB where storage is the limit (VMC i4i, 4 hosts)
    const fit = (stor: number) => eng.hostCapacity({ ...JSON.parse(JSON.stringify(eng.DEFAULTS)), sizeBy: "hosts", hostType: "i4i.metal", hbLayout: [[4, 8]], avg: { vcpu: 4, ram: 8, stor } }).vms;
    assert.ok(fit(60) >= fit(200), `${name}: a smaller VM never fits fewer`);
  }
  assert.match(page, /Hosts per cluster: 1 to 32\./);
  assert.doesNotMatch(page, /Hosts per cluster, 1–16/);
});

test("EVS names, not numbers (Dec 2026): Fleet 1 · Management, Fleet 1 · WLD-01, f2- clusters, renamed domains", () => {
  const N = (o: any, n: number) => Array.from(api.domainNamesOf({ ...api.DEFAULTS, ...o }, n), (q: any) => `${q.full}|${q.pre}`).join(" ; ");
  assert.equal(N({}, 3), "Fleet 1 · Management|f1-mgmt ; Fleet 1 · WLD-01|f1-wld01 ; Fleet 1 · WLD-02|f1-wld02");
  assert.equal(N({ envRole: { 2: "instance", 3: "fleet", 4: "wld" } }, 4), "Fleet 1 · Management|f1-mgmt ; Fleet 1 · Instance 2 management|f1-mgmt2 ; Fleet 2 · Management|f2-mgmt ; Fleet 2 · WLD-01|f2-wld01");
  assert.equal(N({ envName: { 2: "  Prod   WLD " } }, 2), "Fleet 1 · Management|f1-mgmt ; Fleet 1 · Prod WLD|f1-wld01", "a renamed domain keeps its cluster prefix");
  // messages name environments; no "environment 3" left in the page's or report's text
  const r = api.size(S({ edgePairs: 0 }), [{ ...G[0], values: { vms: 3000, vcpu: 12000, vramGiB: 48000, usedTiB: 300, allocTiB: 300, templTiB: 0 } }]);
  assert.ok(r.warnings.some((w: any) => /^Fleet 1 · WLD-01 has no NSX Edge pair/.test(w.t)));
  assert.ok(!r.warnings.some((w: any) => /\benvironment \d/i.test(w.t)), r.warnings.map((w: any) => w.t).filter((t: string) => /\benvironment \d/i.test(t)).join("\n"));
  const report = readFileSync(new URL("../../evs-sizing/report.js", import.meta.url), "utf8");
  for (const [n, src] of [["page", page], ["report", report]]) assert.doesNotMatch(src, /(?<!EVS )[Ee]nvironment \$\{(?!k\})/, `${n}: an environment number in text (only as "EVS environment n", AWS\'s term)`);
});

test("EVS fleet design card: a fleet's hosts fill environments to 32 or split evenly; saves with Advanced off size as before", () => {
  const L = (t: number, split: string, m?: number, o: any = {}) => JSON.stringify(Array.from(api.fleetLayout(t, { ...api.DEFAULTS, ...o }, split, m), (l: any) => Array.from(l)));
  assert.equal(L(72, "fill"), "[[4,28],[32],[8]]", "fill: 32 / 32 / 8, the management cluster inside the first 32");
  assert.equal(L(72, "even"), "[[4,20],[24],[24]]");
  assert.equal(L(72, "even", 4), "[[4,14],[18],[18],[18]]", "+ Workload domain rebalances evenly");
  assert.equal(L(8, "fill"), "[[4,4]]");
  assert.equal(L(40, "fill", 0, { mgmtCluster: "shared", maxCluster: 16 }), "[[16,16],[8]]", "consolidated Cluster-1, clusters up to Max hosts per cluster");
  assert.equal(L(60, "fill", 0, { hostsPerInstance: 16 }), "[[4,12],[16],[16],[12]]", "a lower hosts-per-environment limit");
  // the page: one card for the design; the Hosts and Environments and clusters cards and the Advanced toggle are gone
  assert.match(page, /<section class="card" id="fleetcard">/);
  assert.doesNotMatch(page, /id="hostscard"|<h2>Environments and clusters<\/h2>|id="adv"/);
  assert.match(page, /data-fhosts="\$\{f\}"/); assert.match(page, /data-addwld="\$\{f\}"/); assert.match(page, /id="addfleet"/); assert.match(page, /id="fleetundo"/); assert.match(page, /data-ename="\$\{k\}"/);
  // a save from before with Advanced off drops its per-environment settings (they weren't used), with it on keeps them
  assert.match(page, /if \(src\.adv === false && !\[S\.sgHosts, S\.hostSel, S\.sddcRegion\]\.some\(x => Object\.keys\(x \|\| \{\}\)\.length > 0\)\) for \(const k of \["sgHosts", "hostSel", "sddcRegion", "envRole", "envEdges", "extCl"\]\) S\[k\] = \{\};/);
});

test("EVS Auto defaults (Dec 2026): management domain, workload domain NSX Manager, what Federation joins", () => {
  const G3 = [{ ...G[0], values: { vms: 3000, vcpu: 12000, vramGiB: 48000, usedTiB: 300, allocTiB: 300, templTiB: 0 } }];
  assert.equal(api.DEFAULTS.mgmtCluster, "auto"); assert.equal(api.DEFAULTS.wldNsx, "auto"); assert.equal(api.DEFAULTS.fedScope, "auto");
  // management: dedicated unless one small environment fits consolidated in at most 6 hosts
  const tiny = [{ ...G[0], values: { vms: 20, vcpu: 40, vramGiB: 160, usedTiB: 2, allocTiB: 2, templTiB: 0 } }];
  const t = api.size(S(), tiny), td = api.size(S({ mgmtCluster: "dedicated" }), tiny);
  assert.equal(t.mgmtMode, "shared"); assert.ok(t.hosts <= 6 && t.hosts < td.hosts, `${t.hosts} vs ${td.hosts}`);
  assert.ok(t.warnings.some((w: any) => /^Management domain Auto: consolidated/.test(w.t)));
  const big = api.size(S(), G3); assert.equal(big.mgmtMode, "dedicated"); assert.equal(big.hosts, api.size(S({ mgmtCluster: "dedicated" }), G3).hosts);
  assert.equal(api.hostCapacity(S({ sizeBy: "hosts", hbLayout: [[5]] })).mgmtMode, "shared");
  assert.equal(api.hostCapacity(S({ sizeBy: "hosts", hbLayout: [[4, 8]] })).mgmtMode, "dedicated");
  // workload domain NSX Manager: shared for two or more small workload domains of one instance, dedicated otherwise or when federated
  const nsx = (o: any) => Array.from(api.size(S({ hostsPerInstance: 12, ...o }), G3).sddcs[0].mgmt.items, (q: any) => q.name).filter((n: string) => /NSX Manager/.test(n) && /Workload domain/.test(n)).length;
  assert.equal(nsx({}), 1, "small workload domains share one NSX Manager");
  assert.ok(nsx({ wldNsx: "dedicated" }) > 1);
  assert.ok(nsx({ fedOn: true, fedScope: "wld" }) > 1, "federated workload domains keep their own");
  assert.ok(api.size(S(), G3).sddcs[0].mgmt.items.filter((q: any) => /Workload domain .*NSX Manager/.test(q.name)).length > 1, "32-host workload domains keep their own");
  // Federation Auto: workload domains when they're the type with two or more locations here, management domains when those are
  const sc = (o: any, n: number) => api.fedOf({ ...api.DEFAULTS, fedOn: true, ...o }, n).scope;
  assert.equal(sc({}, 3), "wld"); assert.equal(sc({ envRoleDefault: "instance" }, 3), "mgmt"); assert.equal(sc({ envRole: { 3: "instance", 4: "wld" } }, 4), "both"); assert.equal(sc({}, 1), "mgmt");
});

test("EVS Place in a domain's own clusters; slots for policies and outside sites (Dec 2026)", () => {
  const G2 = [{ ...G[0], name: "Apps", values: { vms: 1500, vcpu: 6000, vramGiB: 24000, usedTiB: 150, allocTiB: 150, templTiB: 0 } },
    { ...G[0], name: "SQL", opts: { place: "own:2" }, values: { vms: 40, vcpu: 320, vramGiB: 2560, usedTiB: 40, allocTiB: 40, templTiB: 0 } }];
  const r = api.size(S({ sddcCount: 2 }), G2);
  const sqlCl = Array.from(r.sddcs[1].clusters).filter((c: any) => Array.from(c.groups || []).join(",").includes("SQL"));
  assert.ok(sqlCl.length >= 1, "SQL runs in environment 2");
  assert.ok(sqlCl.every((c: any) => Array.from(c.groups).every((g: any) => /SQL/.test(g))), "in clusters of its own");
  assert.ok(!Array.from(r.sddcs[0].clusters).some((c: any) => Array.from(c.groups || []).join(",").includes("SQL")));
  assert.match(page, /\["own:" \+ \(i \+ 1\), `\$\{sddcLabel\(i \+ 1\)\} · own clusters`\]/);
  for (const k of ["policyFleet", "policyEnv", "policyCl", "sites"]) assert.ok(k in api.DEFAULTS, k);
  assert.match(page, /"policyEnv", "policyCl"\];/, "policy slots renumber with the environments");
});

test("EVS external storage: NetApp and Everpure only, short names on the page; a save on FSx for OpenZFS loads on NetApp over NFS v3", () => {
  assert.match(page, /const EXT_SVC = \{ fsxn: \{ name: "FSx for NetApp ONTAP", short: "NetApp",[^\n]*everpure: \{ name: "Everpure Cloud Dedicated", short: "Everpure"/);
  assert.doesNotMatch(page, /<option value="openzfs"|q\.svc === "openzfs"/);
  assert.match(page, /<option value="fsxn" title="Amazon FSx for NetApp ONTAP">NetApp<\/option><option value="everpure" title="Everpure Cloud Dedicated">Everpure<\/option>/);
  assert.match(page, /if \(S\.extSvc === "openzfs"\) \{ S\.extSvc = "fsxn"; S\.extProto = "nfs3"; \}/);
  // no text shown on the page names FSx for OpenZFS: only code comments and the loader's migration do (the Storage hint did until 1 Dec)
  const shown = page.split("\n").filter(l => /OpenZFS/.test(l) && !/\/\/ FSx for OpenZFS left out/.test(l));
  assert.deepStrictEqual(shown, [], "OpenZFS named in page text");
  assert.match(page, /principal datastore must be NFS v3 on FSx for NetApp ONTAP to deploy with the VCF Installer/);
});

test("EVS: EVS environment 1, 2 on the card and topology, VPC 1, 2 in the network diagram, report and Excel; colours by role", () => {
  assert.match(page, /`\$\{nm\.name\} · EVS environment \$\{i \+ 1\} · VPC/);
  assert.match(page, /<span class="tag">EVS environment \$\{k\} · VPC \$\{k\}<\/span>/);
  // colours mean roles in every fleet, never one colour per fleet
  assert.doesNotMatch(page, /fleetCol/); assert.equal((page.match(/const roleCol = \(x\) => \(x\.appliance === "wld" \|\| x\.role === "wld" \? C\.wld : C\.accent\);/g) || []).length, 1, "topology");
  assert.match(page, /roleCol = \(v\) => \(v\.mgmt \? C\.accent : C\.wld\)/, "network diagrams: the same colours by role");
  assert.match(page, />VPC \$\{i \+ 1\} · \$\{esc\(EN\(i \+ 1\)\)\}<\/option>/, "the network card's VPC picker");
  assert.match(page, /\[\["Fleet", "Domain \(EVS environment\)", "VPC", "Role",/);
  const report = readFileSync(new URL("../../evs-sizing/report.js", import.meta.url), "utf8");
  assert.match(report, /table\(\["Fleet", "Domain", "VPC", "Region", "Role",/);
});

test("EVS fleets can be named; unnamed ones stay Fleet 1, Fleet 2", () => {
  const N = (o: any, n: number) => Array.from(api.domainNamesOf({ ...api.DEFAULTS, ...o }, n), (q: any) => q.full).join(" ; ");
  assert.equal(N({ envRole: { 3: "fleet" } }, 3), "Fleet 1 · Management ; Fleet 1 · WLD-01 ; Fleet 2 · Management");
  assert.equal(N({ envRole: { 3: "fleet" }, fleetName: { 1: " Production ", 2: "" } }, 3), "Production · Management ; Production · WLD-01 ; Fleet 2 · Management");
  assert.match(page, /data-fname="\$\{f\}"/); assert.match(page, /txt\(FX \+ 12, fTop \+ 21, fleetLabel\(S, f\)/);
});

test("EVS names and Edges (Dec 2026): f1- prefixes, Edge clusters -ec-a, Tier-0 A; Edge size Auto or a size; management load summary", () => {
  assert.match(page, /const f = fleetOf\(s, k\), fp = `f\$\{f\}-`;/);
  assert.match(page, /→ Tier-0 \$\{String\.fromCharCode\(65 \+ p\)\}`/);
  assert.doesNotMatch(page, /North-south Gbps|id="edgeSvc"/);
  // the one-line management load summary went (1 Dec, David: it clogged the page); every appliance stays under the results
  assert.doesNotMatch(page, /function mgmtSummary\(r\)|id="addonload"/); assert.match(page, /mgmtDetails\(r\) \+ disclaimerCard\(\)/);
  const r = api.size(S({ profile: "HA Large" }), G);
  const lm = Array.from(r.sddcs[0].mgmt.items).find((q: any) => /^Log Management/.test(q.name)) as any;
  assert.match(lm.name, /workers already Large in HA Large: replicas only/); assert.equal(lm.vcpu, 0); assert.ok(lm.disk > 0, "the replicas' disk still counts");
});

test("EVS host-based: an environment holds at most 32 hosts; layouts follow Max hosts per cluster and the management choice", () => {
  assert.match(page, /an EVS environment holds up to \$\{mx\} hosts, so its clusters were trimmed/);
  assert.match(page, /envHosts\(k\) < max \? `<button type="button" class="ghost" data-hbadd=/, "+ Cluster only while there's room");
  // management choices re-lay out as they change; the two limits once committed (change), so typing 32 doesn't pass through 3 (1 Dec)
  assert.match(page, /if \(\["mgmtHosts", "mgmtCluster"\]\.includes\(k\)\) relayoutHosts\(k\);/);
  assert.match(page, /const el = e\.target, k = el\.dataset && el\.dataset\.k; if \(k !== "maxCluster" && k !== "hostsPerInstance"\) return;/);
  // both directions: every environment re-split at a new cluster limit, every fleet re-laid out at a new environment limit
  assert.match(page, /if \(k === "hostsPerInstance" \|\| sums\.some\(t => t > max\)\) \{ setFleetHosts\(/);
  assert.match(page, /if \(k === "maxCluster" \|\| l\.some\(v => \+v > cap\)/);
  assert.match(page, /else S\[k\] = v;   \/\/ the committed value, however it arrived/, "a committed value is used even without a keystroke before it");
  assert.match(page, /const minClusterOf = \(s\) => \(hostById\(s\.hostType\) \|\| \{\}\)\.diskless \? 2 : 3;/, "Max hosts per cluster never below vSAN's minimum");
  assert.match(page, /id="maxCluster" data-k="maxCluster" step="1" min="3"/);
  assert.doesNotMatch(page, /single-AZ cluster in a stretched environment/, "no stretched wording on EVS");
  assert.match(page, /`\$\{nm\.name\} · EVS environment \$\{i \+ 1\} · VPC \$\{i \+ 1\}/);
  // the re-split rule: fewest clusters under the limit, spread evenly
  const L = (t: number, o: any) => JSON.stringify(Array.from(api.fleetLayout(t, { ...api.DEFAULTS, ...o }, "fill"), (l: any) => Array.from(l)));
  assert.equal(L(32, { maxCluster: 10, mgmtCluster: "shared" }), "[[8,8,8,8]]");
  assert.equal(L(33, { maxCluster: 10, mgmtCluster: "shared", hostsPerInstance: 32 }), "[[8,8,8,8],[1]]");
  // never a cluster below vSAN's minimum: 28 hosts at 3 per cluster is eight 3s and one 4, not two 2-host clusters
  assert.equal(L(28, { maxCluster: 3, mgmtCluster: "shared" }), "[[4,3,3,3,3,3,3,3,3]]");
  assert.equal(L(32, { maxCluster: 32, mgmtCluster: "shared" }), "[[32]]", "back at 32: one cluster again");
});
