// VCF Design Studio (VCF 9.1, design from hardware; vcf9/src): the design file and its operations, the engine on top of the tested
// VCF engine (engine/src), the cards and panels as modules, and the committed browser build.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { newDesign, walk, POLICY_DEFAULTS, generalPolicy, TEMPLATES } from "../../vcf9/src/design.ts";
import type { Design, PolicyAssign } from "../../vcf9/src/design.ts";
import { apply, load } from "../../vcf9/src/ops.ts";
import type { Op } from "../../vcf9/src/ops.ts";
import { design as run, policyAt, autoProfile, POLICY_MIN_R6 } from "../../vcf9/src/engine.ts";
import { CARDS, PANELS } from "../../vcf9/src/cards/index.ts";
import type { PolicyLib } from "../../vcf9/src/ui.ts";
import { build } from "../../studio/build.mjs";

const ok = (d: Design, ops: Op[]) => { const a = apply(d, ops); assert.deepStrictEqual(a.errors, []); return a; };
const ids = (d: Design) => { const w = walk(d); return { fleet: d.fleets[0].id, inst: d.fleets[0].instances[0].id, mgmt: w[0].dom.id, wld: w[1].dom.id, c1: w[0].cl.id, c2: w[1].cl.id }; };
const pol = (name: string, set: Record<string, number | string>): PolicyAssign => ({ id: name.toLowerCase(), name, ver: 1, tier: "allowed", values: { ...POLICY_DEFAULTS, ...set } });

test("VCF 9 designer: a new design is one fleet, a 4-host management domain and a 4-host workload domain on the M template", () => {
  const d = newDesign(), r = run(d);
  assert.equal(d.format, "vcf9-design-studio"); assert.equal(d.formatVersion, 1);
  assert.deepStrictEqual(d.hostTypes.map(h => h.id), ["S", "M", "L", "MX"]); assert.equal(d.defaultHost, "M");
  assert.deepStrictEqual(r.clusters.map(c => [c.name, c.hosts, c.hostType]), [["f1-mgmt-cl01", 4, "M"], ["f1-wld01-cl01", 4, "M"]]);
  // the management cluster runs the fleet's management and the workload domain's vCenter and NSX Manager; the workload cluster none
  const m = r.clusters[0].mgmt.items.map(i => i.name).join(" | ");
  assert.match(m, /VCF management, first instance/); assert.match(m, /WLD-01: vCenter/); assert.match(m, /WLD-01: NSX Manager/);
  assert.equal(r.clusters[1].mgmt.items.length, 0);
  assert.ok(r.vmsWld > 0 && r.vmsMgmt > 0 && r.clusters[1].vms === r.vmsWld);
  // licensing: 2 × 32 cores per host, 8 hosts; vSAN raw 6 × 7.68 TB per host, inside the 1 TiB per core included
  assert.equal(r.lic.licCores, 8 * 64); assert.equal(r.cores, 8 * 64);
  assert.ok(Math.abs(r.lic.rawVsan - 8 * 6 * 7.68e12 / 1024 ** 4) < 1e-6); assert.equal(r.lic.addOnTiB, 0);
  assert.equal(r.fleets[0].profile, "Auto (HA Small)");
  assert.ok(!r.warnings.some(w => w.lvl === "crit"), "a new design has nothing to fix");
});

test("VCF 9 designer: operations add, remove and update by id, keep the rules, and never change the design they're given", () => {
  const d = newDesign(), I = ids(d), before = JSON.stringify(d);
  const a = ok(d, [{ op: "add", kind: "cluster", to: I.wld, hosts: 6, hostType: "L" }, { op: "add", kind: "domain", to: I.inst, hosts: 5 }, { op: "add", kind: "instance", to: I.fleet }, { op: "add", kind: "fleet" }]);
  assert.equal(JSON.stringify(d), before, "the input design is untouched");
  const r = run(a.design);
  assert.deepStrictEqual(r.clusters.map(c => c.name), ["f1-mgmt-cl01", "f1-wld01-cl01", "f1-wld01-cl02", "f1-wld02-cl01", "f1-i2-mgmt-cl01", "f2-mgmt-cl01"]);
  assert.equal(r.clusters[2].hostType, "L"); assert.equal(r.clusters[3].hosts, 5);
  // rules
  const err = (ops: Op[]) => apply(a.design, ops).errors.join(" ");
  assert.match(err([{ op: "remove", id: I.mgmt }]), /management domain is its instance's/);
  assert.match(err([{ op: "remove", id: a.design.fleets[0].instances[0].id }]), /first instance holds the fleet's management/);
  assert.match(err([{ op: "remove", id: "M" }]), /used by a cluster/);
  assert.match(err([{ op: "remove", id: I.c1 }]), /needs at least one cluster/);
  assert.match(err([{ op: "update", id: I.c2, values: { hostType: "nope" } }]), /No host type/);
  assert.match(err([{ op: "update", id: "M", values: { nics: 3, nicGbps: 25 } }]), /isn't one of the Ethernet choices/);
  assert.match(err([{ op: "update", id: I.fleet, values: { profile: "Huge" } }]), /Unknown profile/);
  // values are clamped and snapped: hosts 1-96, host types onto real hardware values
  const b = ok(a.design, [{ op: "update", id: I.c2, values: { hosts: 500 } }, { op: "update", id: "S", values: { cores: 17, ramGB: 999 } }]).design;
  assert.equal(walk(b)[1].cl.hosts, 96);
  const s = b.hostTypes.find(h => h.id === "S")!; assert.equal(s.cores, 16); assert.ok([768, 1024].includes(s.ramGB), `balanced memory (${s.ramGB})`);
  // removing works where allowed
  const c = ok(b, [{ op: "remove", id: walk(b)[2].cl.id }, { op: "remove", id: "S" }, { op: "remove", id: b.fleets[1].id }]).design;
  assert.equal(walk(c).length, 4); assert.ok(!c.hostTypes.some(h => h.id === "S"));
});

test("VCF 9 designer: licensing counts 16 cores per CPU at least, and vSAN raw TiB past 1 TiB per core is extra", () => {
  const d = newDesign(), I = ids(d);
  const a = ok(d, [{ op: "add", kind: "hostType", template: "S" }]); const h = a.added[0];
  const b = ok(a.design, [{ op: "update", id: h, values: { cores: 8, nvme: 24, nvmeTB: 30.72 } }, { op: "update", id: I.c2, values: { hostType: h } }]).design;
  const r = run(b), c = r.clusters[1];
  assert.equal(c.licCores, 4 * 2 * 16, "8-core CPUs licensed as 16"); assert.equal(c.cores, 4 * 2 * 8);
  assert.equal(r.lic.licCores, 4 * 64 + 4 * 32);
  assert.equal(r.lic.addOnTiB, Math.ceil(r.lic.rawVsan - r.lic.licCores - 1e-9)); assert.ok(r.lic.addOnTiB > 0);
  assert.ok(r.warnings.some(w => /licensed as 16 cores each/.test(w.t)));
});

test("VCF 9 designer: a host type without local drives makes its clusters external storage; 10 GbE on vSAN is below Broadcom's recommendation", () => {
  const d = newDesign(), I = ids(d);
  const r = run(ok(d, [{ op: "update", id: I.c2, values: { hostType: "MX" } }]).design);
  assert.equal(r.clusters[1].storage, "External storage"); assert.equal(r.clusters[1].rawTiB, 0);
  assert.ok(r.warnings.some(w => w.lvl === "info" && /no local drives.*external storage/.test(w.t)));
  const n = run(ok(d, [{ op: "update", id: "M", values: { nics: 2, nicGbps: 10 } }]).design);
  assert.ok(n.warnings.some(w => w.lvl === "warn" && /highly recommends 25 GbE/.test(w.t)));
  assert.ok(!run(d).warnings.some(w => /GbE/.test(w.t)), "25 GbE says nothing");
});

test("VCF 9 designer: policies apply cluster, domain, fleet, then global; RAID-6 never forces 6 hosts", () => {
  const d = newDesign(), I = ids(d), db = pol("DB", { cpuRatio: 1, protection: "raid6" }), vdi = pol("VDI", { cpuRatio: 6 });
  const a = ok(d, [{ op: "update", id: I.fleet, values: { policy: vdi } }, { op: "update", id: I.wld, values: { policy: db } }]).design;
  const f = a.fleets[0], [m, w] = f.instances[0].domains;
  assert.equal(policyAt(a, f, m, m.clusters[0]).from, "fleet"); assert.equal(policyAt(a, f, w, w.clusters[0]).pol.name, "DB");
  const r = run(a), base = run(d), c = r.clusters[1];
  assert.ok(c.vms < base.clusters[1].vms, "1 vCPU per core fits fewer");
  assert.equal(c.hosts, 4, "still 4 hosts"); assert.equal(c.protBelow, "RAID-6 4+2 (FTT=2)"); assert.ok(POLICY_MIN_R6 === 6);
  assert.ok(r.warnings.some(x => /Below policy\. DB asks for RAID-6/.test(x.t)));
  const g = ok(d, [{ op: "update", id: "policy", values: { set: { cpuRatio: 8 } } }]).design;
  assert.ok(run(g).clusters[1].by.cpu > base.clusters[1].by.cpu, "editing the global value moves the CPU limit");
  assert.match(apply(d, [{ op: "update", id: "policy", values: { set: { bogus: 1 } } }]).errors[0], /not a policy value/);
});

test("VCF 9 designer: a management cluster below its minimum is flagged, and more hosts never fit fewer VMs", () => {
  const d = newDesign(), I = ids(d);
  const r = run(ok(d, [{ op: "update", id: I.c1, values: { hosts: 3 } }]).design);
  assert.equal(r.clusters[0].limiter, "Not enough hosts"); assert.ok(r.warnings.some(w => w.lvl === "crit" && /f1-mgmt-cl01: set to 3 hosts but needs 4/.test(w.t)));
  let prev = -1;
  for (const n of [3, 4, 6, 8, 12, 16]) { const v = run(ok(d, [{ op: "update", id: I.c2, values: { hosts: n } }]).design).clusters[1].vms; assert.ok(v >= prev, `${n} hosts: ${v} VMs`); prev = v; }
  assert.equal(autoProfile(100, 1000), "HA Small"); assert.equal(autoProfile(120, 2000), "HA Medium"); assert.equal(autoProfile(300, 100), "HA Large");
});

test("VCF 9 designer: design files load back, and anything else is refused with a reason", () => {
  const d = ok(newDesign(), [{ op: "update", id: "project", values: { customer: "Acme" } }]).design;
  const l = load(JSON.parse(JSON.stringify(d)), newDesign); assert.equal(l.note, ""); assert.deepStrictEqual(l.design, d);
  assert.match(load({ format: "other" }, newDesign).note, /Not a VCF Design Studio design file/);
  assert.match(load({ ...d, formatVersion: 9 }, newDesign).note, /newer version/);
  const partial = load({ format: "vcf9-design-studio", formatVersion: 1, project: { customer: "X" } }, newDesign).design;
  assert.equal(partial.project.customer, "X"); assert.equal(partial.fleets.length, 1); assert.deepStrictEqual(partial.policy, generalPolicy());
});

test("VCF 9 designer: cards and panels are modules in one list, each rendering its own section from the design", () => {
  const d = newDesign(), r = run(d);
  const lib: PolicyLib = { list: () => [{ id: "general", name: "General purpose", builtin: true, version: 1, tierMode: "allowed", values: { ...POLICY_DEFAULTS } }], assign: () => null };
  const v = { d, r, lib };
  assert.deepStrictEqual(CARDS.map(c => c.id), ["project", "hardware", "policy", "fleet"]);
  assert.equal(new Set([...CARDS.map(c => c.id), ...PANELS.map(p => p.id)]).size, CARDS.length + PANELS.length, "ids are unique");
  for (const c of CARDS) assert.match(c.render(v), new RegExp(`<section class="card" id="card-${c.id}" data-card="${c.id}">`));
  for (const p of PANELS) assert.ok(p.render(v).includes(`id="p-${p.id}"`));
  // every control names an operation: an id and a key, or add / remove
  const html = CARDS.map(c => c.render(v)).join("");
  for (const m of html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) if (!/id="(openfile|addtmpl)"|disabled aria-label="VCF version"|name="defhost"|type="file"/.test(m[2])) assert.match(m[2], /data-id="[^"]+" data-key="[^"]+"/, m[0].slice(0, 80));
  assert.match(html, /data-add="cluster" data-to="d\d+"/); assert.match(html, /data-add="domain"/); assert.match(html, /data-add="instance"/); assert.match(html, /data-add="fleet"/);
  assert.match(html, /f1-wld01-cl01/); assert.match(html, /Hosts in Fleet 1/);
  // the templates: S, M, L and M without local storage
  assert.deepStrictEqual(Object.values(TEMPLATES).map(t => [t.name, t.sockets * t.cores, t.ramGB, t.nvme, `${t.nics}x${t.nicGbps}`]),
    [["S", 32, 512, 4, "2x25"], ["M", 64, 1024, 6, "2x25"], ["L", 96, 2048, 8, "2x100"], ["M, no local storage", 64, 1024, 0, "4x25"]]);
});

test("VCF 9 designer: the page is unlinked and noindex, loads only this site's scripts, and the committed build matches the source", () => {
  const page = readFileSync(new URL("../../vcf9-design-studio/index.html", import.meta.url), "utf8");
  assert.match(page, /<meta name="robots" content="noindex">/);
  assert.match(page, /<script type="module" src="app\/vcf9\/src\/main\.js"><\/script>/);
  for (const m of page.matchAll(/<script[^>]+src="([^"]+)"/g)) assert.ok(!/^(https?:)?\/\//.test(m[1]), m[1]);
  assert.match(page, /not affiliated with or endorsed by Broadcom/);
  for (const f of ["index.html", "evs-sizing/index.html", "vmc-sizing/index.html", "sitemap.xml"]) {
    const t = readFileSync(new URL(`../../${f}`, import.meta.url), "utf8"); assert.ok(!t.includes("vcf9-design-studio"), `${f} doesn't link it yet`);
  }
  const dir = mkdtempSync(join(tmpdir(), "vcf9-"));
  try {
    const files = build(dir, "vcf9"), committed = fileURLToPath(new URL("../../vcf9-design-studio/app/", import.meta.url));
    const walkDir = (p: string): string[] => readdirSync(p).flatMap(f => statSync(join(p, f)).isDirectory() ? walkDir(join(p, f)).map(x => `${f}/${x}`) : [f]);
    assert.deepStrictEqual(walkDir(committed).sort(), [...files].sort(), "committed files match the build (run npm run build)");
    for (const f of files) assert.equal(readFileSync(join(committed, f), "utf8"), readFileSync(join(dir, f), "utf8"), f);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
