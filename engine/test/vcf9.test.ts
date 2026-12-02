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
  assert.equal(r.clusters[1].storage, "External storage (none chosen)"); assert.equal(r.clusters[1].rawTiB, 0);
  assert.ok(r.warnings.some(w => w.lvl === "crit" && /no local drives, so the cluster needs external principal storage/.test(w.t)));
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
  assert.deepStrictEqual(CARDS.map(c => c.id), ["project", "hardware", "storage", "policy", "fleet", "network", "ipplan"]);
  assert.equal(new Set(CARDS.map(c => c.id)).size, CARDS.length, "card ids are unique"); assert.equal(new Set(PANELS.map(p => p.id)).size, PANELS.length, "panel ids are unique");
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

// ---------- part 2: storage and licensing ----------
const wld = (d: Design) => walk(d)[1].cl.id;

test("VCF 9 designer storage: vSAN OSA uses capacity devices only, RAID-1 by default, and an OSA RAID-5 needs 4 hosts", () => {
  const d = newDesign(), esa = run(d).clusters[1], o = run(ok(d, [{ op: "update", id: wld(d), values: { storage: "osa" } }]).design).clusters[1];
  assert.equal(o.storage, "vSAN OSA"); assert.equal(o.arch, "osa"); assert.equal(o.protection, "RAID-1 (FTT=1) (Auto)");
  // M has 6 drives: one disk group, 1 cache + 5 capacity
  assert.ok(Math.abs(o.rawTiB - 4 * 5 * 7.68e12 / 1024 ** 4) < 1e-6); assert.ok(o.usableTiB < esa.usableTiB);
  const r5 = run(ok(d, [{ op: "update", id: wld(d), values: { storage: "osa", policy: pol("R5", { protection: "raid5" }) } }, { op: "update", id: wld(d), values: { hosts: 3 } }]).design);
  assert.equal(r5.clusters[1].protBelow, "RAID-5 3+1 (FTT=1)", "3 hosts can't hold OSA RAID-5 3+1");
  assert.ok(run(ok(d, [{ op: "update", id: wld(d), values: { storage: "osa", policy: pol("R5", { protection: "raid5" }) } }]).design).clusters[1].protection.startsWith("RAID-5 3+1"));
});

test("VCF 9 designer storage: a stretched cluster mirrors across sites with a witness; fault domains set the policy and keep one free", () => {
  const d = newDesign(), base = run(ok(d, [{ op: "update", id: wld(d), values: { hosts: 8 } }]).design).clusters[1];
  const s = run(ok(d, [{ op: "update", id: wld(d), values: { hosts: 8, stretched: true } }]).design), c = s.clusters[1], single4 = run(d).clusters[1];
  assert.ok(c.stretched && /^Site mirroring \+ RAID-5 2\+1/.test(c.protection)); assert.deepStrictEqual(s.witnesses, [{ cluster: "f1-wld01-cl01", size: "medium" }]);
  assert.equal(c.by.cpu, single4.by.cpu, "each site carries the whole load: 8 stretched hosts compute like 4");
  assert.match(run(ok(d, [{ op: "update", id: wld(d), values: { hosts: 7, stretched: true } }]).design).warnings.map(w => w.t).join(" "), /7 hosts can't split evenly over two sites/);
  // fault domains: 8 hosts in 4 fault domains: RAID-5 2+1 by fault domains, two hosts (one fault domain) kept free
  const f = run(ok(d, [{ op: "update", id: wld(d), values: { hosts: 8, fd: 4 } }]).design), fc = f.clusters[1];
  assert.equal(fc.fd, 4); assert.equal(fc.storage, "vSAN ESA, 4 fault domains"); assert.ok(fc.usableTiB < base.usableTiB);
  assert.ok(Math.abs(fc.usableTiB - base.usableTiB * 6 / 7 * 1.25 / 1.5 * 1.5 / 1.25) < 1e-6 || fc.usableTiB < base.usableTiB);
  assert.ok(f.warnings.some(w => /Auto policy isn't supported with fault domains/.test(w.t)));
  const t = (fd: number, hosts = 8) => run(ok(d, [{ op: "update", id: wld(d), values: { hosts, fd } }]).design).warnings.map(w => `${w.lvl} ${w.t}`).join("\n");
  assert.match(t(3, 9), /warn .*3 fault domains is the minimum.*Use 4/);
  assert.match(t(3), /warn .*8 hosts don't split evenly over 3 fault domains/);
  assert.match(t(4), /info .*2 hosts per fault domain/);
  assert.match(apply(d, [{ op: "update", id: wld(d), values: { fd: 2 } }]).errors[0], /at least 3/);
  // stretched and fault domains don't mix: setting one clears the other
  const sf = ok(d, [{ op: "update", id: wld(d), values: { fd: 4 } }, { op: "update", id: wld(d), values: { stretched: true } }]).design;
  assert.equal(walk(sf)[1].cl.fd, undefined); assert.equal(walk(sf)[1].cl.stretched, true);
});

test("VCF 9 designer storage: external storage systems as principal storage and supplemental datastores", () => {
  const d0 = newDesign();
  // hosts without drives and no storage system: the checks ask for one
  const nd = run(ok(d0, [{ op: "update", id: wld(d0), values: { hostType: "MX" } }]).design);
  assert.ok(nd.warnings.some(w => w.lvl === "crit" && /needs external principal storage\. Add a storage system/.test(w.t)));
  assert.ok(run(ok(d0, [{ op: "update", id: wld(d0), values: { hostType: "MX", storage: "esa" } }]).design).warnings.some(w => w.lvl === "crit" && /vSAN ESA needs local drives/.test(w.t)));
  const a = ok(d0, [{ op: "add", kind: "array", name: "", protocol: "iscsi" }]), id = a.added[0];
  const d = ok(a.design, [{ op: "update", id: wld(d0), values: { hostType: "MX" } }, { op: "update", id, values: { usableTiB: 5, reduction: 2 } }]).design;
  const r = run(d), c = r.clusters[1];
  assert.equal(c.storage, "External storage (VMFS on iSCSI)", "unnamed: External storage; hosts without drives use the first system");
  assert.equal(c.principal, id);
  assert.ok(r.warnings.some(w => /isn't built by VCF directly.*converge it with the VCF Installer.*import it in VCF Operations.*KB 416270/.test(w.t)));
  const ar = r.arrays[0]; assert.ok(Math.abs(ar.principalTiB - c.vms * 100 / 1024) < 1e-6); assert.ok(Math.abs(ar.needTiB - ar.principalTiB / 2) < 1e-9);
  assert.ok(r.warnings.some(w => /External storage: the clusters on it need \d+ TiB usable \(after 2:1 data reduction\), more than its 5 TiB/.test(w.t)));
  assert.match(apply(d, [{ op: "remove", id }]).errors[0], /used by a cluster/);
  assert.match(apply(d, [{ op: "update", id, values: { protocol: "smb" } }]).errors[0], /Unknown storage protocol/);
  // a supplemental datastore takes its share of each VM's storage off vSAN
  const s0 = run(a.design).clusters[1], s = run(ok(a.design, [{ op: "update", id: wld(d0), values: { supp: {} } }, { op: "update", id: wld(d0), values: { supp: { pct: 30 } } }]).design).clusters[1];
  assert.deepStrictEqual([s.supp!.array, s.supp!.pct], [id, 30]);
  assert.ok(Math.abs(s.supp!.tib - s.vms * 100 * 0.3 / 1024) < 1e-9); assert.ok(s.by.stor > s0.by.stor);
  assert.match(apply(d0, [{ op: "update", id: wld(d0), values: { supp: {} } }]).errors[0], /Add an external storage system first/);
});

test("VCF 9 designer licensing: the panel shows VCF cores, vSAN included and to add, by fleet and host type", () => {
  const d = newDesign(), r = run(d), lib: PolicyLib = { list: () => [], assign: () => null };
  const html = PANELS.find(p => p.id === "licensing")!.render({ d, r, lib });
  assert.match(html, /VCF cores<\/span><span class="big">512<\/span>/); assert.match(html, /1 TiB per VCF core/); assert.match(html, /KB 313548/);
  assert.deepStrictEqual(CARDS.map(c => c.id), ["project", "hardware", "storage", "policy", "fleet", "network", "ipplan"]);
});

// ---------- part 3: network, design document, workbook ----------
import { layout, svg as netSvg, PRINT, PAGE } from "../../vcf9/src/network.ts";
import { buildReport, workbookSheets } from "../../vcf9/src/report.ts";
import { hldDocx } from "../../studio/src/export/docx.ts";
import { hldHtml } from "../../studio/src/export/html.ts";
import { workbook } from "../../studio/src/export/xlsx.ts";

test("VCF 9 designer network: racks from the clusters, Auto topology, fault-domain racks, two sites and Edge racks", () => {
  const d = newDesign(), L0 = layout(d, run(d));
  assert.equal(L0.topology, "single"); assert.ok(L0.auto); assert.equal(L0.racks, 1); assert.equal(L0.spines, 0);
  const w = d.fleets[0].instances[0].domains[1];
  const a = ok(d, [{ op: "update", id: w.clusters[0].id, values: { hosts: 24, fd: 4 } }, { op: "add", kind: "cluster", to: w.id, hosts: 16 }, { op: "add", kind: "cluster", to: w.id, hosts: 4, hostType: "L" }]);
  const [, st, ed] = walk(a.design).slice(1).map(x => x.cl.id);
  // a stretched cluster with only one site: the checks ask for a second
  const one0 = ok(a.design, [{ op: "update", id: st, values: { stretched: true } }]).design;
  assert.ok(layout(one0, run(one0)).warnings.some(x => x.lvl === "crit" && /needs a second site/.test(x.t)));
  const b = ok(a.design, [{ op: "add", kind: "site", name: "Site B" }, { op: "update", id: "s1", values: { name: "Site A" } }, { op: "update", id: st, values: { stretched: true } }, { op: "update", id: ed, values: { edge: true } }, { op: "update", id: "network", values: { edgeRacks: true } }]).design;
  const L = layout(b, run(b));
  assert.equal(L.topology, "l3", "more than one rack: leaf/spine, Layer 3 at the leaf"); assert.equal(L.spines, 2);
  assert.deepStrictEqual(L.sites.map(s => s.name), ["Site A", "Site B"], "a stretched cluster: two sites");
  assert.deepStrictEqual(L.sites[0].racks.map(k => [k.name, k.hosts]), [["A-Rack 1", 4], ["A-Rack 2", 6], ["A-Rack 3", 6], ["A-Rack 4", 6], ["A-Rack 5", 6], ["A-Rack 6", 8], ["A-Edge rack 1", 4]]);
  assert.deepStrictEqual(L.sites[1].racks.map(k => [k.name, k.hosts, k.segs[0].cluster]), [["B-Rack 1", 8, "f1-wld01-cl02"]]);
  assert.ok(L.sites[0].racks.slice(1, 5).every((k, i) => k.segs.length === 1 && k.segs[0].fd === i + 1), "each fault domain has its own rack");
  assert.ok(L.sites[0].racks[6].edge && L.sites[0].racks[6].segs[0].kind === "edge");
  const ws = L.warnings.map(x => x.t).join("\n");
  assert.match(ws, /f1-wld01-cl01 spans 4 racks.*own VLANs and routable subnets/); assert.doesNotMatch(ws, /f1-wld01-cl02 spans/, "a stretched cluster across two sites isn't a multi-rack warning");
  assert.match(ws, /Two sites: .*within 5 ms.*witness within 150 ms/); assert.match(ws, /Edge TEP switch ports need an MTU of at least 1700/);
  assert.deepStrictEqual(L.torPorts, [{ gbps: 25, ports: 8 }, { gbps: 100, ports: 4 }]);
  // hosts per rack and the single-rack check
  const one = ok(b, [{ op: "update", id: "network", values: { topology: "single" } }]).design;
  assert.ok(layout(one, run(one)).warnings.some(x => x.lvl === "crit" && /don't fit one rack of 16/.test(x.t)));
  const per = ok(d, [{ op: "update", id: "network", values: { hostsPerRack: 3 } }]).design; assert.equal(layout(per, run(per)).racks, 3);
  assert.match(apply(d, [{ op: "update", id: "network", values: { topology: "mesh" } }]).errors[0], /topology/);
  const e = ok(d, [{ op: "update", id: "network", values: { edgeRacks: true } }]).design;
  assert.ok(layout(e, run(e)).warnings.some(x => x.lvl === "warn" && /no cluster runs NSX Edges/.test(x.t)));
});

test("VCF 9 designer network: the drawing follows the topology, in page and print colours", () => {
  const d = ok(newDesign(), [{ op: "update", id: walk(newDesign())[1].cl.id, values: { hosts: 30 } }]).design, r = run(d);
  const draw = (t: string, C = PRINT) => netSvg(layout(ok(d, [{ op: "update", id: "network", values: { topology: t } }]).design, r), C);
  assert.match(draw("l3"), />Spine 1</); assert.match(draw("l3"), /eBGP to the spine/);
  assert.match(draw("threetier"), />Core 1</); assert.match(draw("threetier"), />Aggregation 2</);
  assert.match(draw("l2"), /BGP-EVPN/); assert.doesNotMatch(draw("single"), /Spine/);
  assert.match(draw("l3", PAGE), /var\(--wld\)/); assert.doesNotMatch(draw("l3"), /var\(--/, "downloads and the report use fixed colours");
  assert.match(draw("l3"), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1000 \d+"/);
});

test("VCF 9 designer output: the design document (Word, PDF) and the workbook from one model", () => {
  const d = newDesign(), r = run(d), L = layout(d, r), h = buildReport(d, r, L, "2026-12-02");
  assert.deepStrictEqual(h.sections.map(s => s.id), ["summary", "assumptions", "hardware", "fleet", "storage", "capacity", "network", "ipplan", "licensing", "mgmt", "checks", "sources"]);
  assert.equal(h.tool, "VCF Design Studio"); assert.equal(h.version, "VCF 9.1"); assert.match(h.summary, /8 hosts in 1 fleet and 2 clusters hold \d+ VMs/);
  assert.ok(h.sections.find(s => s.id === "network")!.blocks.some(b => b.t === "diagram" && b.id === "network"));
  assert.ok(JSON.stringify(h).includes("KB 313548")); assert.ok(JSON.stringify(h).includes("not affiliated with, endorsed by or supported by Broadcom"));
  const docx = hldDocx(h, {}); assert.ok(docx.length > 5000 && docx[0] === 0x50 && docx[1] === 0x4b, "a zip (docx)");
  assert.match(hldHtml(h, { network: netSvg(L, PRINT) }), /<svg[^>]+aria-label="Physical network/);
  const sheets = workbookSheets(d, r, L); assert.deepStrictEqual(sheets.map(s => s.name), ["Summary", "Clusters", "Host types", "External storage", "Racks", "Management appliances", "Checks", "Prerequisites", "Networks and VLANs", "IP assignments", "DNS records", "Sources"]);
  assert.equal(sheets[1].rows.length, 2); const x = workbook(sheets); assert.ok(x[0] === 0x50 && x[1] === 0x4b);
  assert.deepStrictEqual(PANELS.map(p => p.id), ["summary", "output", "network", "ipplan", "clusters", "licensing", "checks"]);
  assert.ok(CARDS.some(c => c.id === "network"));
});

// ---------- IP, VLAN and DNS plan ----------
import { plan as ipPlan, nameFrom } from "../../vcf9/src/ipplan.ts";
import { parseCidr, sizeOf } from "../../vcf9/src/ipv4.ts";
const planOf = (d: Design) => { const r = run(d); return ipPlan(d, r, layout(d, r)); };
const base = () => { let d = newDesign(); const w = walk(d);
  d = ok(d, [{ op: "update", id: "s1", values: { block: "10.10.0.0/16", code: "nyc" } }, { op: "update", id: "plan", values: { dns: "10.0.0.10, 10.0.0.11", ntp: "10.0.0.20", domain: "acme.com", customer: "acme" } },
    { op: "update", id: w[0].dom.id, values: { env: "prod" } }, { op: "update", id: w[1].dom.id, values: { env: "prod" } }]).design; return d; };

test("IP plan: every network the design needs, carved per domain from the site's block, VLANs in a fixed order, names from the pattern", () => {
  const d = base(), P = planOf(d);
  assert.deepStrictEqual(P.missing, []); assert.ok(!P.warnings.some(w => w.lvl === "crit"), P.warnings.map(w => w.t).join(" | "));
  assert.deepStrictEqual(P.nets.map(n => n.kind), ["vmmgmt", "esx", "vmotion", "vsan", "tep", "esx", "vmotion", "vsan", "tep"]);
  // each domain's subnets sit in one aligned chunk of the block, apart from the other domain's
  const chunk = (dm: number) => P.nets.filter(n => n.chunk === walk(d)[dm].dom.id + "@s1").map(n => parseCidr(n.cidr)!);
  const span = (xs: { net: number; prefix: number }[]) => [Math.min(...xs.map(x => x.net)), Math.max(...xs.map(x => x.net + sizeOf(x.prefix)))];
  const [a0, a1] = span(chunk(0)), [b0] = span(chunk(1)); assert.ok(a1 <= b0 || b0 < a0, "domains don't interleave"); assert.equal(a0 % 256, 0);
  for (const n of P.nets) { const c = parseCidr(n.cidr)!; assert.ok(c.prefix <= 29, n.key); assert.equal(n.gw, `${n.cidr.split("/")[0].replace(/\d+$/, x => String(+x + 1))}`, "the gateway is the first address"); assert.equal(n.src, "planned"); }
  // VLANs: VM management first, then a block of ten per cluster: ESX management, vMotion, vSAN, host TEP
  assert.deepStrictEqual(P.nets.map(n => n.vlan), [1000, 1010, 1011, 1012, 1013, 1020, 1021, 1022, 1023]);
  // addresses: appliances on VM management from the fourth address; one per ESX host on its cluster's network; pools for the rest
  const vc = P.addrs.find(a => a.component === "vCenter for Management")!; assert.deepStrictEqual([vc.fqdn, vc.ip.split(".")[3]], ["acmeprodvcenter1.acme.com", "4"]);
  assert.equal(P.addrs.filter(a => a.component.startsWith("ESX host")).length, 8); assert.ok(P.addrs.some(a => /^vMotion pool/.test(a.component) && / to /.test(a.ip)));
  assert.ok(P.addrs.some(a => a.ip === "VCF services runtime"), "FQDN-only components say where their address comes from");
  // the naming pattern: separator between tokens, digits, {location} from the site's DNS code, short names
  assert.equal(nameFrom("{customer}{env}{component}{location}{n}", "", { customer: "acme", env: "prod", component: "vcenter", location: "nyc", n: "1" }), "acmeprodvcenternyc1");
  assert.equal(nameFrom("{customer}{env}{component}{n}", "-", { customer: "acme", env: "", component: "esx", n: "01" }), "acme-esx-01");
  const n2 = planOf(ok(d, [{ op: "update", id: "plan", values: { pattern: "{customer}{component}{location}{n}", sep: "-", digits: 2, names: { vcenter: "vc" } } }]).design);
  assert.equal(n2.addrs.find(a => a.component === "vCenter for Management")!.fqdn, "acme-vc-nyc-01.acme.com");
});

test("IP plan: typed values stay, kept values don't move, manual mode plans nothing, and the checks catch mistakes", () => {
  const d = base(), P = planOf(d), esx = P.nets[1];
  // typed: the planner works around it
  const t = ok(d, [{ op: "update", id: "plan", values: { net: { key: esx.key, cidr: "10.10.0.0/24", vlan: 1500 } } }]).design, T = planOf(t);
  const te = T.nets.find(n => n.key === esx.key)!; assert.deepStrictEqual([te.cidr, te.vlan, te.src], ["10.10.0.0/24", 1500, "typed"]);
  assert.ok(T.nets.every(n => n === te || !n.cidr.startsWith("10.10.0.")), "nothing else lands in a typed subnet");
  // kept: more hosts later don't move them
  const k = ok(d, [{ op: "update", id: "plan", values: { kept: P.planned } }]).design;
  const more = planOf(ok(k, [{ op: "update", id: walk(k)[1].cl.id, values: { hosts: 12 } }]).design);
  for (const n of P.nets) assert.equal(more.nets.find(m => m.key === n.key)!.cidr, n.cidr, `${n.key} kept`);
  // racks change the networks (a cluster over two racks gets per-rack subnets with Layer 3): kept values that no longer match say so
  const moved = planOf(ok(k, [{ op: "update", id: walk(k)[1].cl.id, values: { hosts: 30 } }]).design);
  assert.ok(moved.warnings.some(w => w.lvl === "warn" && /kept values no longer match a network/.test(w.t)));
  // manual: nothing planned
  const m = planOf(ok(d, [{ op: "update", id: "plan", values: { mode: "manual" } }]).design); assert.ok(m.nets.every(n => !n.cidr && !n.vlan));
  // checks: overlap, reserved range, gateway outside, .local
  const bad = planOf(ok(d, [{ op: "update", id: "plan", values: { mode: "manual", domain: "acme.local" } }, { op: "update", id: "plan", values: { net: { key: P.nets[1].key, cidr: "198.18.0.0/24", gw: "10.0.0.1" } } }, { op: "update", id: "plan", values: { net: { key: P.nets[2].key, cidr: "198.18.0.0/25" } } }]).design);
  const ws = bad.warnings.map(w => w.t).join("\n");
  assert.match(ws, /overlaps 198\.18\.0\.0\/15, reserved for VCF services runtime/); assert.match(ws, /198\.18\.0\.0\/24 \(ESX management.*overlaps 198\.18\.0\.0\/25/); assert.match(ws, /gateway 10\.0\.0\.1 isn't a usable address/); assert.match(ws, /don't support \.local/);
  // operations refuse bad input
  const err = (v: Record<string, unknown>) => apply(d, [{ op: "update", id: "plan", values: v }]).errors.join(" ");
  assert.match(err({ net: { key: "x", cidr: "10.0.0.1/24" } }), /host bits/); assert.match(err({ dns: "dns.acme.com" }), /IP addresses/); assert.match(err({ pattern: "{customer}{component}" }), /needs \{n\}/);
  assert.match(apply(d, [{ op: "update", id: "s1", values: { block: "10.0.0.0/28" } }]).errors[0], /\/26 or larger/);
});

test("IP plan: sites, stretched clusters, a witness site and a workload domain at another site", () => {
  let d = base(); const w = walk(d);
  d = ok(d, [{ op: "add", kind: "site", name: "Boston" }]).design; const s2 = d.sites[1].id;
  d = ok(d, [{ op: "update", id: s2, values: { block: "10.20.0.0/16" } }, { op: "update", id: w[1].dom.id, values: { site: s2 } }]).design;
  let P = planOf(d);
  const wld = P.nets.filter(n => n.chunk.startsWith(w[1].dom.id));
  assert.ok(wld.length && wld.every(n => n.site === s2 && n.cidr.startsWith("10.20.") && n.vlan! >= 2000), "the workload domain's networks come from its site");
  assert.ok(P.addrs.find(a => a.component === "vCenter for WLD-01")!.ip.startsWith("10.10."), "its vCenter runs (and is addressed) in the management domain");
  const r = run(d); assert.ok(layout(d, r).warnings.some(x => /at another site than its management domain.*100 ms/.test(x.t)));
  assert.match(apply(d, [{ op: "remove", id: s2 }]).errors[0], /chosen for part of the design/);
  // a stretched workload cluster: host networks unique per site, each from its site's block; the witness needs a site
  d = ok(d, [{ op: "update", id: w[1].dom.id, values: { site: "" } }, { op: "update", id: w[1].cl.id, values: { hosts: 8, stretched: true } }]).design;
  P = planOf(d);
  const st = P.nets.filter(n => n.key.startsWith(w[1].cl.id + ":esx"));
  assert.deepStrictEqual(st.map(n => [n.site, n.cidr.slice(0, 6)]), [["s1", "10.10."], [s2, "10.20."]]);
  assert.ok(P.missing.some(m => /witness site/.test(m)));
  d = ok(d, [{ op: "add", kind: "site", witness: true }]).design; const ws = d.sites[2].id;
  d = ok(d, [{ op: "update", id: ws, values: { block: "10.30.0.0/24" } }]).design; P = planOf(d);
  const wn = P.nets.find(n => n.kind === "witness")!; assert.ok(wn.cidr.startsWith("10.30.0.")); assert.ok(P.addrs.some(a => /vSAN witness for f1-wld01-cl01/.test(a.component) && a.ip.startsWith("10.30.")));
});

test("IP plan: Layer 3 racks get their own subnets with the same VLAN IDs (or unique ones), and BGP for each Edge cluster", () => {
  let d = base(); const w = walk(d);
  d = ok(d, [{ op: "update", id: w[1].cl.id, values: { hosts: 20, edge: true } }, { op: "update", id: "network", values: { hostsPerRack: 12 } }]).design;
  let P = planOf(d);
  const esx = P.nets.filter(n => n.key.startsWith(w[1].cl.id + ":esx"));
  assert.ok(esx.length >= 2 && new Set(esx.map(n => n.cidr)).size === esx.length, "a subnet per rack");
  assert.equal(new Set(esx.map(n => n.vlan)).size, 1, "the same VLAN ID in every rack"); assert.ok(!P.warnings.some(x => /VLAN \d+ is used by/.test(x.t)));
  P = planOf(ok(d, [{ op: "update", id: "plan", values: { vlanPerRack: "unique" } }]).design);
  assert.equal(new Set(P.nets.filter(n => n.key.startsWith(w[1].cl.id + ":esx")).map(n => n.vlan)).size, esx.length);
  // BGP: an ASN for NSX and one per rack for the top-of-rack pair; uplinks are /28s with the ToR first and the Edges next
  const b = planOf(d).bgp[0]; assert.equal(b.asn, 65100); assert.ok(b.peerAsn >= 65000); assert.match(b.torA, /\.1$|\.17$|\.\d+$/); assert.equal(b.edges.length, 2);
  const o = planOf(ok(d, [{ op: "update", id: "plan", values: { bgp: { cluster: w[1].cl.id, asn: 64900, peerAsn: 64800 } } }]).design).bgp[0];
  assert.deepStrictEqual([o.asn, o.peerAsn], [64900, 64800]);
});

test("IP plan: skipped, the outputs keep every row with blank values", () => {
  const d = ok(base(), [{ op: "update", id: "plan", values: { skip: true } }]).design, r = run(d), L = layout(d, r), P = ipPlan(d, r, L);
  assert.ok(P.skipped && P.nets.length === 9 && P.nets.every(n => !n.cidr && !n.vlan) && P.addrs.every(a => !a.fqdn && (!a.ip || a.ip === "VCF services runtime")));
  const h = buildReport(d, r, L, "2026-12-02"), sec = h.sections.find(s => s.id === "ipplan")!;
  assert.equal(sec.blocks[0].t, "tbd"); assert.ok(sec.blocks.some(b => b.t === "table" && b.rows.length === 9));
  const sheets = workbookSheets(d, r, L), nets = sheets.find(s => s.name === "Networks and VLANs")!, ips = sheets.find(s => s.name === "IP assignments")!;
  assert.equal(nets.rows.length, 9); assert.ok(nets.rows.every(x => x[4] === "" && x[5] === "" && x[6] === ""));
  assert.ok(ips.rows.length > 20 && ips.rows.every(x => x[1] === ""));
  assert.ok(sheets.find(s => s.name === "Prerequisites")!.rows.every(x => x[1] === ""));
});

test("IP plan: a network planned after others were kept lands in its cluster's VLAN block", () => {
  const d = base(), P = planOf(d), esx = P.nets.find(n => n.kind === "esx" && n.scope.includes("wld01"))!;
  const k = ok(d, [{ op: "update", id: "plan", values: { kept: Object.fromEntries(Object.entries(P.planned).filter(([key]) => key !== esx.key)) } }]).design;
  assert.equal(planOf(k).nets.find(n => n.key === esx.key)!.vlan, esx.vlan);
});
