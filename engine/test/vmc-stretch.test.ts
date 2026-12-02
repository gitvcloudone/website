// VMC: "Always run stretched" ticks left over from the old default (every new group was ticked until 29 Nov 2026).
// Runs the page's own loader (applySettings) and SDDC type switch (setAz) on its engine, with the screen work stubbed out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { vmcEngineSource } from "../baseline/vmc.mjs";

const html = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
const fn = (name: string) => {
  const i = html.indexOf(`\nfunction ${name}(`); assert.ok(i > 0, `${name} found`);
  let d = 0;
  for (let k = html.indexOf("{", i); ; k++) { if (html[k] === "{") d++; else if (html[k] === "}" && --d === 0) return html.slice(i, k + 1); }
};
const line = (re: RegExp) => { const m = html.match(re); assert.ok(m, String(re)); return m[0]; };

function page() {
  const ctx: any = vm.createContext({ console, Math, JSON, Number, String, Object, Array, Set, Map, RegExp, Date, Infinity, NaN, isFinite, parseFloat, parseInt });
  vm.runInContext(`${vmcEngineSource(html)}
${line(/const CONSERVATIVE = .*/)}
${line(/const newOpts = .*/)}
var S = JSON.parse(JSON.stringify(DEFAULTS)), groups = [], files = [], gid = 1, last = null, scope = {}, window = {};
const noop = () => {}; var renderFiles = noop, renderHosts = noop, refreshForm = noop, renderGroups = noop, policyDetect = noop;
function recalc() { last = size(S, groups); }
${fn("applySettings")}
${fn("setAz")}
globalThis.__t = { applySettings, setAz, recalc, size, get S() { return S; }, get groups() { return groups; }, get last() { return last; } };`, ctx);
  return ctx.__t;
}
const grp = (n: number, opts: object) => ({ name: `cl${n}`, include: true, values: { vms: 300, vcpu: 1200, vramGiB: 4800, usedTiB: 60, allocTiB: 60, templTiB: 0 }, opts });
const layout = (r: any) => Array.from(r.sddcs, (x: any) => Array.from(x.clusters, (c: any) => (c.stretched ? "S" : "A")).join(""));
const ticks = (t: any) => Array.from(t.groups, (g: any) => g.opts.stretch);

test("VMC: a design saved before 29 Nov with stretching off doesn't stretch every cluster when Stretched is turned on", () => {
  const t = page();
  t.applySettings({ v: 5, tool: "vmc", settings: {}, groups: [1, 2, 3].map(n => grp(n, { stretch: true })) });
  assert.deepStrictEqual(ticks(t), [false, false, false], "leftover ticks cleared on load");
  t.S.adv = true; t.setAz(1, "stretched"); t.recalc();
  assert.deepStrictEqual(layout(t.last), ["SAA"], "only Cluster-1 is stretched; the workload runs on single-AZ clusters");
});

test("VMC: turning Stretched on clears ticks still on from the old default", () => {
  const t = page();
  t.applySettings({ v: 9, tool: "vmc", settings: { adv: true }, groups: [1, 2].map(n => grp(n, { stretch: false })) });
  for (const g of t.groups) g.opts.stretch = true;   // a design already open in the browser with the old ticks
  t.setAz(1, "stretched"); t.recalc();
  assert.deepStrictEqual(ticks(t), [false, false]);
  assert.equal(layout(t.last)[0][0], "S");
  assert.ok(!layout(t.last)[0].slice(1).includes("S"), "no workload cluster stretched");
  // a group ticked while stretching is on keeps its tick
  t.groups[0].opts.stretch = true; t.setAz(1, "stretched");
  assert.equal(t.groups[0].opts.stretch, true);
});

test("VMC: a design saved with stretching on keeps its ticks and its numbers", () => {
  const t = page();
  const gs = [grp(1, { stretch: true }), grp(2, { stretch: false })];
  t.applySettings({ v: 9, tool: "vmc", settings: { stOn: true, adv: true }, groups: gs });
  assert.deepStrictEqual(ticks(t), [true, false]);
  const direct = t.size(t.S, t.groups);
  assert.equal(t.last.hosts, direct.hosts);
  assert.ok(layout(t.last)[0].split("").filter((x: string) => x === "S").length >= 2, "the ticked group still has stretched clusters of its own");
});
