// Sizing policies (assets/policies.js, roadmap step 3): built-in lists per designer, full values, sources, the shared browser library,
// import and export, and the pages that use them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { loadEvsNew } from "../baseline/evs.mjs";
import { loadVmc } from "../baseline/vmc.mjs";

const src = readFileSync(new URL("../../assets/policies.js", import.meta.url), "utf8");
function load() {
  const store: Record<string, string> = {};
  const ctx: any = { localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } } };
  ctx.window = ctx; vm.createContext(ctx); vm.runInContext(src, ctx);
  return { P: ctx.VC_POLICIES, store };
}
const evsPage = readFileSync(new URL("../../evs-sizing/index.html", import.meta.url), "utf8");
const vmcPage = readFileSync(new URL("../../vmc-sizing/index.html", import.meta.url), "utf8");
const evs: any = loadEvsNew(evsPage), vmc: any = loadVmc(vmcPage);
const EVS_KEYS = [...new Set([...Object.keys(evs.CLASSIC), "growth", "protection"])];
const VMC_KEYS = [...new Set(["cpuRatio", "cpuUtil", "memUtil", "htWeight", "cpuHeadroom", "memOvEsa", "memOvOsa", "vsanOvEsa", "vsanOvOsa", "haSpare", "acFullHost", "maxVmsHost", "mgmtCpuRatio", "memReserve", "memFill", "ramRatio", "vmOverhead", "vsanSlack", "compression", "mgmtStorTiB", "growth"])];
const base = (api: any, keys: string[]) => Object.fromEntries(keys.map(k => [k, api.DEFAULTS[k]]));

test("Policies: EVS and VCF share six built-ins, each with full values, a version and its sources", () => {
  const { P } = load();
  const b = Array.from(P.builtins("evs", base(evs, EVS_KEYS), EVS_KEYS)) as any[];
  assert.deepStrictEqual(b.map(p => p.name), ["General purpose", "Broadcom sizer method", "VDI", "Database production", "Database non-production", "Conservative"]);
  assert.deepStrictEqual(Array.from(P.builtins("vcf", base(evs, EVS_KEYS), EVS_KEYS), (p: any) => p.id), b.map(p => p.id), "VCF uses the same list");
  for (const p of b) {
    assert.deepStrictEqual(Object.keys(p.values).sort(), [...EVS_KEYS].sort(), `${p.name}: every value`);
    assert.ok(p.version >= 1 && p.sources.length && p.sources.every((x: any) => x.text && x.checked), `${p.name}: version and sources`);
    assert.ok(["off", "allowed", "on"].includes(p.tierMode));
  }
  const by = Object.fromEntries(b.map(p => [p.id, p]));
  assert.deepStrictEqual({ ...by.general.values }, base(evs, EVS_KEYS), "General purpose is today's defaults: nothing moves");
  assert.equal(by.dbprod.values.cpuRatio, 1); assert.equal(by.dbprod.values.cpuHeadroom, 20); assert.equal(by.dbprod.values.protection, "raid6"); assert.equal(by.dbprod.tierMode, "off");
  assert.equal(by.dbnonprod.values.cpuRatio, 2); assert.equal(by.vdi.values.haSpare, 1, "VDI keeps N+1 on EVS and VCF");
  assert.deepStrictEqual(Array.from(by.dbprod.choices), ["cpuHeadroom", "protection"], "vCloudOne choices are labelled");
  // sizing with them: General purpose sizes exactly as the defaults; Database production needs more hosts
  const G = [{ id: 1, name: "Apps", include: true, source: "manual", opts: {}, values: { vms: 800, vcpu: 3200, vramGiB: 12800, usedTiB: 80, allocTiB: 80, templTiB: 0 } }];
  const S = (v: any) => ({ ...JSON.parse(JSON.stringify(evs.DEFAULTS)), ...v });
  assert.equal(evs.size(S(by.general.values), G).hosts, evs.size(S({}), G).hosts);
  assert.ok(evs.size(S(by.dbprod.values), G).hosts > evs.size(S({}), G).hosts);
});

test("Policies: VMC's list matches Broadcom's VMware Cloud Sizer workload types", () => {
  const { P } = load();
  const b = Array.from(P.builtins("vmc", base(vmc, VMC_KEYS), VMC_KEYS)) as any[];
  assert.deepStrictEqual(b.map(p => p.name), ["General Purpose", "Databases - Oracle", "Databases - Microsoft SQL Server", "VDI - Full Clone", "VDI - Instant Clone"]);
  const gp = b[0].values;
  for (const p of b.slice(1, 3)) assert.deepStrictEqual({ ...p.values }, { ...gp }, `${p.name}: same values as General Purpose, as in Broadcom's sizer`);
  assert.deepStrictEqual({ ...gp }, base(vmc, VMC_KEYS), "General Purpose is the VMC defaults (Broadcom's method)");
  for (const p of b.slice(3)) assert.equal(p.values.haSpare, 0, `${p.name}: no HA host, as Broadcom's VDI sizing`);
  assert.ok(!b.some(p => /Conservative|Database production/.test(p.name)), "VMC doesn't show the EVS and VCF list");
});

test("Policies: one browser library for every designer; export and import; fields a designer doesn't use are kept", () => {
  const { P, store } = load();
  const a = P.add({ name: "SQL prod (ACME)", values: { cpuRatio: 1, cpuUtil: 100, memOvOsa: 78.9, mgmtStorTiB: 5.92 }, tierMode: "off", from: "evs" });
  assert.ok(a && /^c-/.test(a.id)); assert.ok(store["vcloudone.policies.v1"]);
  assert.equal(P.add({ name: "SQL prod (ACME)", values: { cpuRatio: 2 } }).name, "SQL prod (ACME) (2)", "names stay unique");
  const text = P.exportText(P.load());
  assert.match(text, /"format": "vcloudone-policies"/);
  const { P: P2 } = load();   // another browser
  const r = P2.importText(text);
  assert.equal(r.added.length, 2); assert.equal(r.error, "");
  assert.deepStrictEqual({ ...P2.load()[0].values }, { cpuRatio: 1, cpuUtil: 100, memOvOsa: 78.9, mgmtStorTiB: 5.92 }, "every field kept, used or not");
  assert.equal(P2.load()[0].tierMode, "off");
  assert.match(P2.importText("not json").error, /isn't a policy file/);
  assert.match(P2.importText('{"policies":[{"name":"x","values":{"cpuRatio":"<script>"}}]}').error, /No policies|No valid/);
  assert.equal(P.clean({ name: "x", values: { "a b": 1, cpuRatio: 3, evil: "<img src=x onerror=1>" } }).values.cpuRatio, 3);
});

test("Policies: both designers show the policy bar and load the shared file at its current tag", () => {
  const tag = createHash("sha1").update(src).digest("hex").slice(0, 8);
  for (const [n, page] of [["EVS", evsPage], ["VMC", vmcPage]] as const) {
    assert.ok(page.includes(`<script src="/assets/policies.js?v=${tag}"></script>`), `${n}: policies.js?v= tag`);
    assert.match(page, /<div id="polbar"><\/div>/);
    assert.match(page, /VC_POLICIES\.mount\(\{ tool: "(evs|vmc)"/);
    assert.doesNotMatch(page, /id="vdipol"/, `${n}: VDI is a policy now`);
  }
  assert.match(evsPage, /if \(t === "off"\) S\.tierOn = false;/, "EVS: memory tiering follows the policy");
});
