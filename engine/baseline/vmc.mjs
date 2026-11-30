// The VMC Sizing page's sizing engine (vmc-sizing/index.html, its first script block), evaluated unchanged in its
// own context, and cases that run the sanitized RVTools exports through it the way the page does (rebuildRV → size).
// Golden outputs lock the page's numbers: any change to them must be on purpose and called out.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { canonical } from "./harness.mjs";

const PAGE = fileURLToPath(new URL("../../vmc-sizing/index.html", import.meta.url));
const NAMES = ["DEFAULTS", "CLASSIC", "PERF_NEUTRAL", "HOSTS", "size", "parseRVTools", "buildGroups", "workloadTotals", "hostCapacity"];

/** The engine script block: the first inline script that defines size(). */
export function vmcEngineSource(html = readFileSync(PAGE, "utf8")) {
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const src = blocks.find(b => /\nfunction size\(s, groups, opts = \{\}\)/.test(b));
  if (!src) throw new Error("VMC engine script not found");
  return src;
}
export function loadVmc(html) {
  const ctx = vm.createContext({ console, Math, JSON, Number, String, Object, Array, Set, Map, RegExp, Date, Infinity, NaN, isFinite, parseFloat, parseInt });
  vm.runInContext(`${vmcEngineSource(html)}\n;globalThis.__api = { ${NAMES.map(n => `${n}: typeof ${n} === "undefined" ? undefined : ${n}`).join(", ")} };`, ctx, { filename: "vmc-sizing/index.html#engine" });
  return ctx.__api;
}

// what the page's UI adds (vmc-sizing/index.html: newOpts, the rvtools scope, rebuildRV)
const newOpts = () => ({ cpuPeak: 0, ramPeak: 0, cores: 0, stretch: false, tier: false, place: "auto", drTo: "", drMode: "storage" });
const SCOPE = { includeOff: true, templatesStorage: true, exVcls: true, patterns: "", groupBy: "file" };

export const VMC_SETTINGS = {
  default: {},
  i4i: { hostType: "i4i.metal" },
  stretched: { stOn: true, azDefault: "all" },   // every SDDC stretched (the default before Nov 2026)
  fsxn: { extOn: true, extPct: 60 },
  tiering: { tierOn: true, tierRatio: 100, activePct: 20 },
  addons: { hcxOn: true, hcxNe: 2, hcxNeHa: true, vlrOn: true, afwOn: true, multiEdge: true, edgePairs: 2 },
  tight: { cpuRatio: 4, growth: 20, memFill: 85, maxCluster: 8, mgmtCluster: "separate", storPct: 100 },
  "stretched-c1": { stOn: true, azDefault: "all" },
  "stretched-first": { stOn: true },   // the default since Nov 2026: SDDC 1 stretched, the rest single AZ
  // this calculator's defaults until Nov 2026 (the page's CONSERVATIVE preset); the defaults are now the Broadcom VMC Sizer's
  conservative: { cpuRatio: 3, htWeight: 0, cpuHeadroom: 0, memOvEsa: 0, memOvOsa: 0, memReserve: 8, memFill: 90, ramRatio: 1, vsanSlack: 25, compression: 1.25 },
};
// the page's presets (a test checks they match the page)
export const BROADCOM_SIZER = { cpuRatio: 4, cpuUtil: 30, memUtil: 100, htWeight: 25, cpuHeadroom: 15, memOvEsa: 56.3, memOvOsa: 78.9, vsanOvEsa: 23.1, vsanOvOsa: 9.7, haSpare: 1, acFullHost: true, maxVmsHost: 200, mgmtCpuRatio: 1, memReserve: 0, memFill: 100, ramRatio: 1.25, vmOverhead: 0, vsanSlack: 20, compression: 1.25, mgmtStorTiB: 5.92 };
// The settings that give this sizer's results from before the Broadcom method (Dec 2026): the case's own settings on top, with the one
// vSAN memory figure of that time as both host memory overheads. golden-vmc-classic holds those results.
export const classicOf = (api, settings) => { const s = { ...api.CLASSIC, ...(api.PERF_NEUTRAL ? { hostPerf: { ...api.PERF_NEUTRAL } } : {}), ...settings }; if ("vsanMemGiB" in settings) { s.memOvEsa = s.memOvOsa = settings.vsanMemGiB; delete s.vsanMemGiB; } return s; };
export const CONSERVATIVE = VMC_SETTINGS.conservative;
// workload group options per case: "stretched" ticks every group (the page's default before Nov 2026); "stretched-c1" leaves them unticked
const GROUP_OPTS = { stretched: { stretch: true } };

export function vmcCases(files) {
  const labels = Object.keys(files), sets = [...labels.map(l => [l]), labels];
  const cases = [];
  for (const set of sets) for (const [k, s] of Object.entries(VMC_SETTINGS)) if (set.length > 1 || k === "default" || k === "tight" || k === "conservative") cases.push({ name: `vmc-${set.join("+")}-${k}`, files: set, settings: s, opts: GROUP_OPTS[k] || {}, groupBy: set.length > 1 && k === "default" ? "cluster" : "file" });
  return cases;
}

export function runVmc(api, kase, files) {
  const S = { ...api.DEFAULTS, tierSel: {}, azSel: {}, customer: "", region: "", notes: "", ...kase.settings };
  const recs = kase.files.map(l => { const f = files[l], p = api.parseRVTools(f.vInfo, f.vHost, f.vDisk, f.vPartition, f.fileName, f.vCPU, f.vMemory);
    return Object.assign({ fileName: f.fileName, include: true, vms: [] }, p, { status: p.error ? "error" : "ok" }); });
  const scope = { ...SCOPE, groupBy: kase.groupBy };
  const b = api.buildGroups(recs.filter(f => f.status === "ok"), scope, scope.groupBy);
  let gid = 1;
  const groups = b.groups.map(x => { const parsed = { vms: x.vms, vcpu: x.vcpu, vramGiB: x.vramGiB, usedTiB: x.usedTiB, allocTiB: x.allocTiB, templTiB: x.templTiB };
    return { id: gid++, name: x.key, source: "rvtools", include: true, parsed, values: { ...parsed }, over: new Set(), opts: { ...newOpts(), ...(kase.opts || {}) }, meta: { big: x.big, snap: x.snap, vc: scope.groupBy === "cluster" ? x.key.split(" / ")[0] : x.key } }; });
  const r = api.size(S, groups);
  const byHost = api.HOSTS.map(h => { const rr = api.size(S, groups, { hostId: h.id }); return [h.id, rr.hosts, rr.n, rr.clusters, rr.cores, rr.limiter]; });
  return canonical({ totals: api.workloadTotals(groups), groups: groups.map(g => [g.name, g.values]), result: r, byHost });
}
