// EVS site placement (roadmap step 3b): a group placed by site gets the fleet's management domain, workload domains of its own
// (same instance or a separate instance, Auto by geography) or a fleet of its own, in its region, past the 32-host limit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { evsNewSource } from "../baseline/evs.mjs";

const html = readFileSync(new URL("../../evs-sizing/index.html", import.meta.url), "utf8");
const regions = readFileSync(new URL("../../evs-sizing/regions.js", import.meta.url), "utf8");
const ctx: any = vm.createContext({ console, Math, JSON, Number, String, Object, Array, Set, Map, RegExp, Date, Infinity, NaN, isFinite, parseFloat, parseInt });
vm.runInContext(`${regions}\n${evsNewSource(html)}\n;globalThis.__api = { size, DEFAULTS, roleOf, domainNamesOf, envMax };`, ctx);
const { size, DEFAULTS, roleOf, domainNamesOf, envMax } = ctx.__api;

const G = (name: string, vcpu: number, place: string, extra: object = {}) => ({ name, include: true, source: "rvtools",
  values: { vms: vcpu / 4, vcpu, vramGiB: vcpu * 4, usedTiB: vcpu / 40, allocTiB: vcpu / 40, templTiB: 0 }, opts: { place, ...extra }, meta: { vc: name } });
const S = () => ({ ...JSON.parse(JSON.stringify(DEFAULTS)), region: "us-east-1", adv: true });
const groupsIn = (x: any) => new Set((x.clusters || []).flatMap((c: any) => c.groups || []));
const five = () => [
  G("site1", 9000, "site:mgmt"),
  G("site2", 14000, "site:own", { siteRegion: "us-west-2" }),          // Americas: Auto = same instance
  G("site3", 5000, "site:own", { siteRegion: "ap-southeast-1" }),      // Asia Pacific: Auto = separate instance
  G("site4", 3000, "site:fleet", { siteRegion: "eu-west-1" }),
  G("other", 4000, "auto"),
];

test("EVS sites: each site runs only in its own domains, in its region, with the role its management choice gives", () => {
  const s = S(), r = size(s, five());
  const by = Object.fromEntries(Array.from(r.sites, (x: any) => [x.groups[0], x]));
  assert.deepStrictEqual(Object.keys(by).sort(), ["site1", "site2", "site3", "site4"]);
  assert.deepStrictEqual(Array.from(by.site1.envs).slice(0, 1), [1], "the management site starts in the fleet's management domain");
  assert.equal(by.site2.mgmt, "same"); assert.ok(by.site2.mgmtAuto);
  assert.equal(by.site3.mgmt, "instance"); assert.ok(by.site3.mgmtAuto && by.site3.far);
  assert.equal(by.site4.mgmt, "own fleet");
  const v = { ...s, ...r.siteS };
  for (const x of r.sites) {
    const envs = Array.from(x.envs) as number[];
    assert.ok(envs.length >= 1);
    for (let i = 1; i < envs.length; i++) assert.equal(envs[i], envs[i - 1] + 1, `${x.label}: its domains are together`);
    for (const k of envs) if (x.place !== "site:mgmt") assert.equal(r.sddcs[k - 1].region || "us-east-1", x.region, `${x.label}: domain ${k} in its region`);
    // the site's workload is only in its domains
    r.sddcs.forEach((e: any, i: number) => { if (groupsIn(e).has(x.groups[0])) assert.ok(envs.includes(i + 1), `${x.label} placed in domain ${i + 1}, not one of its own`); });
  }
  assert.equal(roleOf(v, by.site3.envs[0]), "add", "separate instance: its own management domain");
  assert.equal(roleOf(v, by.site4.envs[0]), "first", "own fleet: a new fleet");
  assert.ok(by.site2.envs.every((k: number) => roleOf(v, k) === "wld"), "same instance: workload domains");
  // nobody else in a site's own domains; no domain over the EVS limit
  for (const x of r.sites.filter((z: any) => z.place !== "site:mgmt")) for (const k of x.envs) assert.ok(!groupsIn(r.sddcs[k - 1]).has("other"), `Auto workload kept out of ${x.label}'s domains`);
  for (const e of r.sddcs) assert.ok(e.total <= envMax(s));
  // big sites continue into more domains of their own, and that isn't reported as a spill
  assert.ok(by.site2.envs.length >= 2 && by.site1.envs.length >= 2);
  assert.equal(r.spill.length, 0);
  // names follow the site
  const names = domainNamesOf(v, r.sddcs.length);
  assert.match(names[by.site2.envs[0] - 1].pre, /^f1-wld-site2-01$/);
  assert.match(names[by.site3.envs[0] - 1].pre, /^f1-mgmt-site3$/);
  assert.match(names[by.site4.envs[0] - 1].pre, /^f2-mgmt-site4$/);
  assert.equal(names[0].pre, "f1-mgmt");
});

test("EVS sites: a choice beats Auto, and a site far away managed from the fleet is a warning", () => {
  const g = five(); g[2].opts = { ...g[2].opts, siteMgmt: "same" } as any; g[1].opts = { ...g[1].opts, siteMgmt: "instance" } as any;
  const r = size(S(), g), by = Object.fromEntries(Array.from(r.sites, (x: any) => [x.groups[0], x]));
  assert.equal(by.site3.mgmt, "same"); assert.ok(!by.site3.mgmtAuto);
  assert.equal(by.site2.mgmt, "instance");
  assert.ok(r.warnings.some((w: any) => w.lvl === "warn" && /site3 is in another geography/.test(w.t)));
  assert.ok(!size(S(), five()).warnings.some((w: any) => /another geography/.test(w.t)), "no warning when Auto picks a separate instance");
});

test("EVS sites: without site placement nothing changes, and a separate instance costs its management domain", () => {
  const plain = five().map(g => ({ ...g, opts: { place: "auto" } }));
  const r = size(S(), plain);
  assert.equal(r.sites, undefined); assert.equal(r.siteS, undefined);
  const one = (m: string) => size(S(), [G("a", 3000, "auto"), G("b", 3000, "site:own", { siteRegion: "us-east-1", siteMgmt: m })]);
  assert.ok(one("instance").hosts > one("same").hosts, "the separate instance adds its management domain");
});
