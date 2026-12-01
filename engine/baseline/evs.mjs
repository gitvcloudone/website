// The EVS Sizing page as it was before the Dec 2026 rebuild (a copy in engine/baseline/evs-legacy.html): its sizing engine and RVTools
// reader, evaluated unchanged in their own context, run on the sanitized RVTools exports the way the page does
// (rebuildRV → size). Golden outputs in engine/fixtures/_rvtools/golden-evs/ lock those numbers, so the rebuilt page
// can be checked against them and every difference called out.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { canonical } from "./harness.mjs";

// the page as it was before the rebuild, kept here so its locked numbers stay reproducible
const PAGE = fileURLToPath(new URL("./evs-legacy.html", import.meta.url));
const NEW_PAGE = fileURLToPath(new URL("../../evs-sizing/index.html", import.meta.url));
const NAMES = ["DEFAULTS", "HOSTS", "PROFILES", "size", "breakEven", "parseRVTools", "buildGroups", "workloadTotals"];

/** The script blocks that hold the engine (size) and the RVTools reader (parseRVTools, buildGroups). */
export function evsEngineSource(html = readFileSync(PAGE, "utf8")) {
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const eng = blocks.find(b => /\nfunction size\(s, groups, opts = \{\}\)/.test(b));
  if (!eng) throw new Error("EVS engine script not found");
  const rv = /function parseRVTools\(/.test(eng) ? "" : blocks.find(b => /function parseRVTools\(/.test(b));
  // the reader block also runs page code (DOM); keep only its pure functions, up to the page state
  const pure = rv ? rv.slice(0, rv.search(/\nconst S = \{/) > 0 ? rv.search(/\nconst S = \{/) : rv.length) : "";
  return eng.replace(/\nif \(typeof module[^\n]*\n/, "\n") + "\n" + pure;
}
export function loadEvs(html) {
  const ctx = vm.createContext({ console, Math, JSON, Number, String, Object, Array, Set, Map, RegExp, Date, Infinity, NaN, isFinite, parseFloat, parseInt });
  vm.runInContext(`${evsEngineSource(html)}\n;globalThis.__api = { ${NAMES.join(", ")} };`, ctx, { filename: "evs-sizing/index.html#engine" });
  return ctx.__api;
}

const SCOPE = { includeOff: true, templatesStorage: true, exVcls: true, patterns: "", groupBy: "file" };

export const EVS_SETTINGS = {
  default: {},
  i4i: { hostType: "i4i.metal" },
  "i7i-48xl": { hostType: "i7i.metal-48xl" },
  r7i: { hostType: "r7i.metal-24xl" },
  simple: { profile: "Simple" },
  shared: { mgmtCluster: "shared" },
  fsxn: { extOn: true, extPct: 60 },
  tiering: { tierOn: true, tierRatio: 100, activePct: 20 },
  tight: { cpuRatio: 4, growth: 20, memFill: 85, maxCluster: 8, spares: 2, protection: "raid1", storageBasis: "allocated", wlClusters: 2 },
  "small-env": { hostsPerInstance: 8, profile: "HA Small" },
};

export function evsCases(files) {
  const labels = Object.keys(files), sets = [...labels.map(l => [l]), labels];
  const cases = [];
  for (const set of sets) for (const [k, s] of Object.entries(EVS_SETTINGS))
    if (set.length > 1 || k === "default" || k === "tight") cases.push({ name: `evs-${set.join("+")}-${k}`, files: set, settings: s, groupBy: set.length > 1 && k === "default" ? "cluster" : "file" });
  return cases;
}

export function evsGroups(api, kase, files) {
  const recs = kase.files.map(l => { const f = files[l], p = api.parseRVTools(f.vInfo, f.vHost, f.vDisk, f.vPartition, f.fileName, f.vCPU, f.vMemory);
    return Object.assign({ fileName: f.fileName, include: true, vms: [] }, p, { status: p.error ? "error" : "ok" }); });
  const scope = { ...SCOPE, groupBy: kase.groupBy };
  const b = api.buildGroups(recs.filter(f => f.status === "ok"), scope, scope.groupBy);
  return b.groups.map((x, i) => ({ id: i + 1, name: x.key, source: "rvtools", include: true,
    values: { vms: x.vms, vcpu: x.vcpu, vramGiB: x.vramGiB, usedTiB: x.usedTiB, allocTiB: x.allocTiB, templTiB: x.templTiB } }));
}

export function runEvs(api, kase, files) {
  const S = { ...api.DEFAULTS, customer: "", region: "", notes: "", ...kase.settings };
  const groups = evsGroups(api, kase, files);
  const r = api.size(S, groups);
  const byHost = api.HOSTS.map(h => { const rr = api.size(S, groups, { hostId: h.id }); return [h.id, rr.hosts, rr.n, rr.clusters, rr.cores, rr.licCores, rr.limiter]; });
  const be = api.breakEven(S, groups, S.hostType);
  return canonical({ totals: api.workloadTotals(groups), groups: groups.map(g => [g.name, g.values]), result: r, byHost, breakEven: be });
}

// ----- The rebuilt page (evs-sizing/index.html, built on the VMC sizer's engine) -----
const NEW_NAMES = ["DEFAULTS", "CLASSIC", "PRE_FLEET", "autoProfile", "edgesOf", "fedOf", "roleOf", "domainNamesOf", "fleetLayout", "PERF_NEUTRAL", "HOSTS", "PROFILES", "size", "breakEven", "hostCapacity", "parseRVTools", "buildGroups", "workloadTotals"];
export function evsNewSource(html = readFileSync(NEW_PAGE, "utf8")) {
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const src = blocks.find(b => /\nfunction size\(s, groups, opts = \{\}\)/.test(b));
  if (!src) throw new Error("EVS engine script not found");
  return src;
}
export function loadEvsNew(html) {
  const ctx = vm.createContext({ console, Math, JSON, Number, String, Object, Array, Set, Map, RegExp, Date, Infinity, NaN, isFinite, parseFloat, parseInt });
  vm.runInContext(`${evsNewSource(html)}\n;globalThis.__api = { ${NEW_NAMES.map(n => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(", ")} };`, ctx, { filename: "evs-sizing/index.html#engine" });
  return ctx.__api;
}
// the old page's settings in the new engine: its own values (CLASSIC) and every host type at 1.00, as the old page sized
export function oldToNew(api, old) {
  const o = { ...old };
  if (o.spares !== undefined) { o.haSpare = o.spares; delete o.spares; }
  if (o.storageBasis !== undefined) { o.storPct = o.storageBasis === "allocated" ? 100 : 0; delete o.storageBasis; }
  // the old "workload clusters per instance" was a minimum; the new "clusters per environment" is a maximum, so it loads as Auto
  // (as the page's Load settings does)
  o.wlClusters = 0;
  return { ...api.DEFAULTS, ...api.CLASSIC, ...api.PRE_FLEET, hostPerf: { ...api.PERF_NEUTRAL }, tierSel: {}, azSel: {}, envRole: {}, envEdges: {}, customer: "", region: "", notes: "", ...o };
}

// the case settings in today's names (the cases were written for the old page)
function newNames(set) {
  const o = { ...set };
  if (o.spares !== undefined) { o.haSpare = o.spares; delete o.spares; }
  if (o.storageBasis !== undefined) { o.storPct = o.storageBasis === "allocated" ? 100 : 0; delete o.storageBasis; }
  if (o.wlClusters !== undefined) o.wlClusters = 0;   // the old minimum loads as Auto
  if (o.tierOn) o.tierSel = { 1: [2] };                  // tiering: the first workload cluster of environment 1
  return o;
}
/** The rebuilt page at its own defaults (VCF best practice), on the same cases: locked in golden-evs-new/. */
export function runEvsNew(api, kase, files, oldApi) {
  const S = { ...JSON.parse(JSON.stringify(api.DEFAULTS)), tierSel: {}, azSel: {}, customer: "", region: "", notes: "", ...newNames(kase.settings) };
  const groups = evsGroups(oldApi, kase, files).map(x => ({ ...x, opts: { place: "auto", drTo: "" } }));
  const r = api.size(S, groups);
  const byHost = api.HOSTS.map(h => { const rr = api.size(S, groups, { hostId: h.id }); return [h.id, rr.hosts, rr.n, rr.clusters, rr.cores, rr.licCores, rr.limiter]; });
  const pick = (x) => ({ hosts: x.hosts, n: x.n, clusters: x.clusters, cores: x.cores, licCores: x.licCores, limiter: x.limiter, feasible: x.feasible,
    envs: x.sddcs.map(e => ({ total: e.total, role: e.appliance, clusters: e.clusters.map(c => [c.role, c.total, c.hostId || "", c.prot, c.limiter]) })),
    warnings: x.warnings.map(w => w.lvl + ": " + w.t) });
  return canonical({ result: pick(r), byHost });
}
/** The old page's settings in the rebuilt engine (what Load settings does with a pre-rebuild save): hosts, environments, clusters, licensed cores. */
export function runEvsOldOnNew(api, kase, files, oldApi) {
  const groups = evsGroups(oldApi, kase, files).map(x => ({ ...x, opts: { place: "auto", drTo: "" } }));
  const r = api.size(oldToNew(api, { ...oldApi.DEFAULTS, ...kase.settings }), groups);
  return [r.hosts, r.n, r.clusters, r.licCores];
}
