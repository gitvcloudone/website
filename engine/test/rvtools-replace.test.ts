// EVS and VMC: a newer RVTools export of a vCenter replaces the older one, and updates a group restored from a saved sizing.
// Runs each page's own upload (handleFiles, rebuildRV), save (settingsJSON) and load (applySettings) code on its engine;
// anything that only draws the page is stubbed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { sanitizedCases } from "../baseline/rvtools-files.mjs";
import { evsNewSource } from "../baseline/evs.mjs";
import { vmcEngineSource } from "../baseline/vmc.mjs";

const san: any = await sanitizedCases();
const PAGES = { evs: ["evs-sizing", evsNewSource], vmc: ["vmc-sizing", vmcEngineSource] } as const;

// a stub for whatever draws the page: any property, any call, any assignment
const stub: any = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : stub), apply: () => stub, set: () => true });

function page(tool: keyof typeof PAGES) {
  const [dir, engineOf] = PAGES[tool];
  const html = readFileSync(new URL(`../../${dir}/index.html`, import.meta.url), "utf8");
  const fn = (name: string) => {
    const i = html.search(new RegExp(`\\n(async )?function ${name}\\(`)); assert.ok(i > 0, `${name} found`);
    let d = 0;
    for (let k = html.indexOf("{", html.indexOf(`function ${name}(`, i)); ; k++) { if (html[k] === "{") d++; else if (html[k] === "}" && --d === 0) return html.slice(i + 1, k + 1); }
  };
  const line = (re: RegExp) => (html.match(re) || [""])[0];
  const sheets: Record<string, any> = {};
  const XLSX = { read: (buf: string) => ({ Sheets: sheets[buf] }), utils: { sheet_to_json: (rows: any) => rows } };
  const ctx: any = vm.createContext({ console, Math, JSON, Number, String, Object, Array, Set, Map, RegExp, Date, Infinity, NaN, isFinite, parseFloat, parseInt, Promise, setTimeout, XLSX });
  vm.runInContext(`${engineOf(html)}
${line(/\nconst S = \{ \.\.\.DEFAULTS.*/)}
${line(/\nconst CONSERVATIVE = .*/)}
${line(/\nconst newOpts = .*/)}
${line(/\nconst scope = .*/)}
let groups = [], files = [], gid = 1, last = null;
function recalc() { last = size(S, groups); }`, ctx);
  // the page's functions, with every name the engine doesn't define pointing at the stub
  const known = (k: string) => { try { return vm.runInContext(`typeof ${k}`, ctx) !== "undefined"; } catch { return true; } };
  ctx.__stubs = new Proxy({}, { has: (_t, k) => typeof k === "string" && !known(k), get: (_t, k) => (k === Symbol.unscopables ? undefined : stub) });
  vm.runInContext(`with (__stubs) { globalThis.__t = (() => { ${["handleFiles", "rebuildRV", "settingsJSON", "applySettings"].map(fn).join("\n")}
    return { handleFiles, settingsJSON, applySettings, get groups() { return groups; }, get files() { return files; }, get last() { return last; }, S }; })(); }`, ctx);
  const t = ctx.__t;
  // upload exports: [label, sheets]; a file's sheets are the parsed rows the spreadsheet reader would give
  t.upload = async (...list: [string, any][]) => { for (const [name, sh] of list) sheets[name] = sh; await t.handleFiles(list.map(([name]) => ({ name, arrayBuffer: async () => name }))); recalc(); };
  const recalc = () => vm.runInContext("recalc()", ctx);
  t.recalc = recalc;
  return t;
}
// cpuX multiplies every VM's CPU and memory (a newer export of the same vCenter)
const rows = (label: string, cpuX = 1) => {
  const f = san.files[label];
  return { vInfo: f.vInfo.map((r: any) => ({ ...r, CPUs: typeof r.CPUs === "number" ? r.CPUs * cpuX : r.CPUs, Memory: typeof r.Memory === "number" ? r.Memory * cpuX : r.Memory })), vHost: f.vHost, vDisk: f.vDisk, vPartition: f.vPartition, vCPU: f.vCPU, vMemory: f.vMemory };
};
const vcpu = (t: any) => Array.from(t.groups, (g: any) => [g.name, Math.round(g.values.vcpu), g.source]);

for (const tool of ["evs", "vmc"] as const) {
  test(`${tool.toUpperCase()}: a newer export of the same vCenter replaces the older file`, async () => {
    const t = page(tool), alone = page(tool);
    await alone.upload(["new.xlsm", rows("vc01", 2)]);
    await t.upload(["old.xlsm", rows("vc01")]);
    const before = t.last.hosts;
    await t.upload(["new.xlsm", rows("vc01", 2)]);
    assert.deepStrictEqual(Array.from(t.files, (f: any) => f.fileName), ["new.xlsm"], "the older file is replaced");
    assert.deepStrictEqual(Array.from(t.files[0].replaced), ["old.xlsm"]);
    assert.deepStrictEqual(vcpu(t), vcpu(alone));
    assert.equal(t.last.hosts, alone.last.hosts, "sizes as the newer export on its own");
    assert.ok(t.last.hosts > before);
  });

  test(`${tool.toUpperCase()}: different vCenters still add up, and the file list keeps both`, async () => {
    const t = page(tool);
    await t.upload(["a.xlsm", rows("vc01")], ["b.xlsm", rows("vc02")]);
    assert.equal(t.files.length, 2); assert.equal(t.groups.length, 2);
    assert.ok(!t.files.some((f: any) => f.replaced));
  });

  test(`${tool.toUpperCase()}: after a reload, a newer export updates the restored group and keeps its settings and typed values`, async () => {
    const t = page(tool);
    await t.upload(["old.xlsm", rows("vc01")]);
    const g = t.groups[0]; g.opts.place = "own"; g.values.usedTiB = 123; g.over.add("usedTiB");
    const saved = JSON.parse(t.settingsJSON());
    const r = page(tool); r.applySettings(saved);
    assert.equal(r.groups.length, 1); assert.equal(r.groups[0].source, "manual"); assert.equal(r.groups[0].fromRv, true);
    assert.equal(JSON.parse(r.settingsJSON()).groups[0].source, "rvtools", "saving again keeps where it came from");
    await r.upload(["new.xlsm", rows("vc01", 2)]);
    assert.equal(r.groups.length, 1, "updated, not added beside it");
    const n = r.groups[0];
    assert.equal(n.source, "rvtools"); assert.equal(n.opts.place, "own"); assert.equal(n.values.usedTiB, 123);
    assert.equal(Math.round(n.values.vcpu), Math.round(saved.groups[0].values.vcpu) * 2);
    // a manual group with another name is left alone
    const m = page(tool); m.applySettings({ ...saved, groups: [...saved.groups, { name: "Extra", source: "manual", include: true, values: { vms: 10, vcpu: 40, vramGiB: 160, usedTiB: 1, allocTiB: 1, templTiB: 0 }, opts: {} }] });
    await m.upload(["new.xlsm", rows("vc01", 2)]);
    assert.deepStrictEqual(Array.from(m.groups, (x: any) => x.name).sort(), [n.name, "Extra"].sort());
  });
}
