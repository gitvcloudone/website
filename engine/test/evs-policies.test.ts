// Sizing policies by fleet, domain and cluster in the Amazon EVS Advanced Designer (roadmap step 3, part 2, Dec 2026).
// The lowest level wins: cluster, domain, fleet, then the global values; workload placed automatically keeps the global values;
// an assigned policy's RAID-6 never forces 6 hosts (a smaller cluster uses RAID-5 and says "Below policy").
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadEvsNew } from "../baseline/evs.mjs";

const page = readFileSync(new URL("../../evs-sizing/index.html", import.meta.url), "utf8");
const report = readFileSync(new URL("../../evs-sizing/report.js", import.meta.url), "utf8");
const evs: any = loadEvsNew(page);
const ctx: any = { localStorage: { getItem: () => null, setItem: () => {} } }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(readFileSync(new URL("../../assets/policies.js", import.meta.url), "utf8"), ctx);
const KEYS = [...new Set([...Object.keys(evs.CLASSIC), "growth", "protection"])];
const BUILTIN = Array.from(ctx.VC_POLICIES.builtins("evs", Object.fromEntries(KEYS.map(k => [k, evs.DEFAULTS[k]])), KEYS)) as any[];
// an assignment as the page stores it: the policy's full values
const pol = (id: string) => { const p = BUILTIN.find(q => q.id === id); return JSON.parse(JSON.stringify({ id: p.id, name: p.name, ver: p.version, tier: p.tierMode, values: p.values })); };
const S = (o: any = {}) => ({ ...JSON.parse(JSON.stringify(evs.DEFAULTS)), ...o });
const grp = (id: number, name: string, place: string, vcpu: number, vram: number, tib: number) =>
  ({ id, name, include: true, source: "manual", opts: { place }, values: { vms: vcpu / 4, vcpu, vramGiB: vram, usedTiB: tib, allocTiB: tib, templTiB: 0 } });
const G = [grp(1, "Apps", "auto", 3200, 12800, 80), grp(2, "SQL", "sddc:2", 320, 2560, 20)];
const pf = evs.HOSTS.find((h: any) => h.id === evs.DEFAULTS.hostType).perf || 1;
const clustersOf = (r: any) => r.sddcs.flatMap((x: any) => x.clusters);
const sqlCl = (r: any) => clustersOf(r).filter((c: any) => c.groups.includes("SQL"));

test("Policies by domain: nothing assigned sizes exactly as before; General purpose on a domain moves nothing", () => {
  const base = evs.size(S(), G);
  assert.ok(!clustersOf(base).some((c: any) => c.policy) && !base.sddcs.some((x: any) => x.policy), "no policy recorded");
  const gp = evs.size(S({ policyEnv: { "2": pol("general") } }), G);
  assert.equal(gp.hosts, base.hosts);
  assert.deepStrictEqual(gp.sddcs.map((x: any) => x.clusters.map((c: any) => c.total)), base.sddcs.map((x: any) => x.clusters.map((c: any) => c.total)));
  const hb = { sizeBy: "hosts", hbLayout: [[4, 8], [8]] };
  assert.equal(evs.hostCapacity(S({ ...hb, policyEnv: { "2": pol("general") } })).vms, evs.hostCapacity(S(hb)).vms);
});

test("Policies by domain: a Database production domain sizes its pinned workload at 1:1; workload placed automatically stays at 4:1", () => {
  const base = evs.size(S(), G), r = evs.size(S({ policyEnv: { "2": pol("dbprod") } }), G);
  const pool = (x: any, name: string) => x.pools.find((p: any) => p.groups.includes(name));
  // 320 vCPU at 1:1 (Database production) is 320 cores of demand; at the global 4:1 it was 80
  assert.ok(Math.abs(pool(r, "SQL").cores * pf - 320) < 1e-6, "SQL at 1 vCPU per core");
  assert.ok(Math.abs(pool(base, "SQL").cores * pf - 80) < 1e-6, "before: SQL at 4:1");
  assert.equal(pool(r, "SQL").pol.name, "Database production");
  assert.ok(Math.abs(pool(r, "Apps").cores - pool(base, "Apps").cores) < 1e-9 && !pool(r, "Apps").pol, "Apps keeps the global policy");
  for (const c of sqlCl(r)) {
    assert.deepStrictEqual({ name: c.policy.name, from: c.policy.from }, { name: "Database production", from: "domain" });
    // CPU kept to 80% busy: 20% headroom on each host's cores
    assert.ok(c.d.cores / (c.total - c.ha) <= c.hostCores * 0.8 + 1e-9, "SQL clusters hold cores at 80%");
  }
  assert.equal(r.sddcs[1].policy.name, "Database production");
  assert.ok(r.hosts > base.hosts, "more hosts at 1:1");
  assert.ok(r.warnings.some((w: any) => /Database production on f1-wld01-cl\d+.*placed automatically.*global General purpose/.test(w.t)), "the checks say which clusters use it");
});

test("Policies: clusters never mix policies; replicas use the target domain's policy", () => {
  const groups = [...G, grp(3, "Web", "sddc:1", 800, 3200, 10), grp(4, "Batch", "own:2", 400, 1600, 10)];
  groups[2].opts = { place: "sddc:1", drTo: "sddc:2", drMode: "full" } as any;
  const r = evs.size(S({ policyEnv: { "2": pol("dbprod") }, policyFleet: { "1": pol("conservative") } }), groups);
  for (const c of clustersOf(r)) {
    const pools = r.pools.filter((p: any) => p.key === c.pool);
    assert.equal(pools.length, 1, "one pool per cluster");
  }
  const by = (n: string) => r.pools.filter((p: any) => p.groups.some((g: string) => g.startsWith(n)));
  assert.equal(by("Apps")[0].pol, undefined, "auto-spread: global");
  assert.equal(by("Web").find((p: any) => !p.dr).pol.name, "Conservative", "domain 1 has none: its fleet's");
  assert.equal(by("Web").find((p: any) => p.dr).pol.name, "Database production", "the replica is sized by its target domain");
  assert.equal(by("Batch")[0].pol.name, "Database production", "own clusters in domain 2 take the domain's");
  // cluster beats domain: Batch's own clusters on VDI
  const r2 = evs.size(S({ policyEnv: { "2": pol("dbprod") }, policyCl: { "2": { "g:Batch": pol("vdi") } } }), groups);
  const b = clustersOf(r2).filter((c: any) => c.groups.includes("Batch"));
  assert.ok(b.length && b.every((c: any) => c.policy.name === "VDI" && c.policy.from === "cluster"));
});

test("Policies by cluster: Cluster-1 (management) and host-based clusters; the order is cluster, domain, fleet, global", () => {
  const r = evs.size(S({ policyFleet: { "1": pol("conservative") }, policyCl: { "1": { "1": pol("dbprod") } } }), G);
  const c1 = r.sddcs[0].clusters[0];
  assert.deepStrictEqual({ name: c1.policy.name, from: c1.policy.from }, { name: "Database production", from: "cluster" });
  assert.deepStrictEqual({ name: r.sddcs[1].clusters[0].policy.name, from: r.sddcs[1].clusters[0].policy.from }, { name: "Conservative", from: "fleet" });
  // management at 1:1 needs more of the management cluster than at the global 4:1
  assert.ok(c1.total >= evs.size(S(), G).sddcs[0].clusters[0].total);
  const hb = { sizeBy: "hosts", hbLayout: [[4, 8], [8]] }, h0 = evs.hostCapacity(S(hb));
  const h1 = evs.hostCapacity(S({ ...hb, policyEnv: { "2": pol("dbprod") }, policyCl: { "1": { "2": pol("vdi") } } }));
  const vms = (x: any) => x.sddcs.map((e: any) => e.clusters.map((c: any) => c.vms));
  assert.ok(vms(h1)[0][1] > vms(h0)[0][1], "VDI (4.8:1) fits more on its cluster");
  assert.ok(vms(h1)[1][0] < vms(h0)[1][0], "Database production (1:1) fits fewer in its domain");
  assert.equal(h1.sddcs[1].clusters[0].policy.from, "domain"); assert.equal(h1.sddcs[0].clusters[1].policy.from, "cluster");
  assert.equal(h1.sddcs[0].clusters[0].policy, undefined, "the management cluster keeps the global policy");
});

test("Policies: an assigned policy's RAID-6 doesn't force 6 hosts; a smaller cluster uses RAID-5 and is flagged Below policy", () => {
  const small = [grp(1, "Apps", "auto", 400, 1600, 10), grp(2, "SQL", "sddc:2", 32, 256, 2)];
  const r = evs.size(S({ policyEnv: { "2": pol("dbprod") } }), small);
  const c = sqlCl(r)[0];
  assert.ok(c.total < 6, `SQL's cluster stays small (${c.total} hosts)`);
  assert.equal(c.prot, "RAID-5 2+1 (FTT=1)"); assert.equal(c.protBelow, "RAID-6 4+2 (FTT=2)");
  assert.ok(r.warnings.some((w: any) => w.lvl === "warn" && /Below policy.*Database production.*RAID-6 4\+2/.test(w.t)));
  // the global RAID-6 choice still keeps its 6-host minimum (saved sizings keep their numbers)
  assert.ok(sqlCl(evs.size(S({ protection: "raid6" }), small)).every((q: any) => q.total >= 6));
});

test("Policies: memory tiering off in a policy turns a picked cluster's tiering off, and says so", () => {
  const r0 = evs.size(S({ tierOn: true, tierSel: { "2": [1, 2] } }), G);
  const r = evs.size(S({ tierOn: true, tierSel: { "2": [1, 2] }, policyEnv: { "2": pol("dbprod") } }), G);
  assert.ok(r0.sddcs[1].clusters.some((c: any) => c.tier), "tiered without the policy");
  for (const c of sqlCl(r)) { assert.ok(!c.tier && c.tierOff); }
  assert.ok(r.warnings.some((w: any) => /memory tiering is off in the Database production policy/.test(w.t)));
});

test("Policies: the fleet card, design file, report and Excel", () => {
  // a Policy select on every fleet, domain and cluster row, "Inherit" by default
  for (const a of ["data-polfleet", "data-poldom", "data-polcl"]) assert.ok(page.includes(a), a);
  assert.match(page, /<option value="" \$\{c \? "" : "selected"\}>Inherit \(/);
  // each assignment stores the policy's full values; saved ids from before load as full values
  assert.match(page, /const polAssign = \(p\) => \(\{ id: p\.id, name: p\.name, ver: [^,]+, tier: [^,]+, values: \{ \.\.\.p\.values \} \}\)/);
  assert.match(page, /S\.policyEnv = pmap\(src\.policyEnv/);
  // renumbering domains keeps their assignments
  assert.match(page, /const ENV_MAPS = \[[^\]]*"policyEnv", "policyCl"\]/);
  // the report and Excel name each domain's policy
  assert.match(page, /"Region", "Sizing policy"\],/); assert.match(page, /policy: domPolicyText\(r, i\)/);
  assert.match(page, /"Groups", "Sizing policy"\]/); assert.match(page, /"External TiB", "Sizing policy"\]/);
  assert.match(report, /table\(\["Domain", "Sizing policy"\]/);
  assert.match(report, /table\(\["Sizing policy", "Applied to", "CPU", "Memory", "HA", "vSAN ESA", "Memory tiering", "Growth"\]/);
});
