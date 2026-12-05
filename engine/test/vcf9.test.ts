// VCF Design Studio (VCF 9.1, design from hardware; vcf9/src): the design file and its operations, the engine on top of the tested
// VCF engine (engine/src), the cards and panels as modules, and the committed browser build.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { convertOld } from "../../vcf9/src/app.ts";
import { newDesign, walk, POLICY_DEFAULTS, generalPolicy, TEMPLATES, domLabel, rackOf } from "../../vcf9/src/design.ts";
import type { Design, PolicyAssign } from "../../vcf9/src/design.ts";
import { apply, load } from "../../vcf9/src/ops.ts";
import type { Op } from "../../vcf9/src/ops.ts";
import { design as run, policyAt, autoProfile, POLICY_MIN_R6 } from "../../vcf9/src/engine.ts";
import { CARDS, PANELS } from "../../vcf9/src/cards/index.ts";
import { setFold, VBUF } from "../../vcf9/src/ui.ts";
import { plan as planOf2 } from "../../vcf9/src/ipplan.ts";
import { evenRacks } from "../../vcf9/src/racks.ts";
import { DIAGRAMS } from "../../vcf9/src/pro/diagrams/index.ts";
import type { PolicyLib } from "../../vcf9/src/ui.ts";
import { build } from "../../studio/build.mjs";

const ok = (d: Design, ops: Op[]) => { const a = apply(d, ops); assert.deepStrictEqual(a.errors, []); return a; };
/** a new design without racks as fault domains: one rack while the hosts fit, for tests about something else */
const flat = () => ok(newDesign(), [{ op: "update", id: "s1", values: { fdRacks: 0 } }]).design;
const ids = (d: Design) => { const w = walk(d); return { fleet: d.fleets[0].id, inst: d.fleets[0].instances[0].id, mgmt: w[0].dom.id, wld: w[1].dom.id, c1: w[0].cl.id, c2: w[1].cl.id }; };
const pol = (name: string, set: Record<string, number | string>): PolicyAssign => ({ id: name.toLowerCase(), name, ver: 1, tier: "allowed", values: { ...POLICY_DEFAULTS, ...set } });

test("VCF 9 designer: a new design is one fleet, a 4-host management domain and a 4-host workload domain on the M template", () => {
  const d = newDesign(), r = run(d);
  assert.equal(d.format, "vcf9-design-studio"); assert.equal(d.formatVersion, 1);
  assert.deepStrictEqual(d.hostTypes.map(h => h.id), ["S", "M", "L", "MX"]); assert.equal(d.defaultHost, "M");
  assert.deepStrictEqual(r.clusters.map(c => [c.name, c.hosts, c.hostType]), [["fl1-i1-mgmt-cl01", 4, "M"], ["fl1-i1-wld01-cl01", 4, "M"]]);
  // the management cluster runs the fleet's management, the workload domain's vCenter and its NSX Edges; the workload domain shares
  // the management domain's NSX Manager (Auto, VCF 9.1) and uses its Edges, so it adds no NSX Manager; the workload cluster runs none
  const m = r.clusters[0].mgmt.items.map(i => i.name).join(" | ");
  assert.match(m, /VCF management, first instance/); assert.match(m, /WLD-01: vCenter/); assert.doesNotMatch(m, /WLD-01: NSX Manager/); assert.match(m, /Management: NSX Edge ec01/);
  assert.equal(d.fleets[0].instances[0].domains[0].clusters[0].edge, true, "a new management domain runs NSX Edges");
  assert.ok(!r.warnings.some(w => /north\/south/.test(w.t)), "the workload domain reaches north/south through the management Edges");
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
  assert.deepStrictEqual(r.clusters.map(c => c.name), ["fl1-i1-mgmt-cl01", "fl1-i1-wld01-cl01", "fl1-i1-wld01-cl02", "fl1-i1-wld02-cl01", "fl1-i2-mgmt-cl01", "fl2-i1-mgmt-cl01"]);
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
  assert.equal(r.clusters[0].limiter, "Not enough hosts"); assert.ok(r.warnings.some(w => w.lvl === "crit" && /fl1-i1-mgmt-cl01: set to 3 hosts but needs 4/.test(w.t)));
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
  assert.deepStrictEqual(CARDS.map(c => c.id), ["project", "hardware", "policy", "sites", "storage", "fleet", "nsx", "federation", "identity", "dr", "hcx", "ipplan"]);
  // Sites and network: the fabric settings sit above the sites
  const sh = CARDS.find(c => c.id === "sites")!.render(v);
  assert.match(sh, /Sites and network/); assert.match(sh, /data-key="edgeRacks"/);
  for (const k of ["topology", "rackU", "kit.add", "kit.0.count", "powerKw", "hostsPerRack", "fdRacks"]) assert.match(sh, new RegExp(`data-id="s1" data-key="${k}"`), `each site has its own ${k}`);
  assert.match(sh, /38U for servers: 19 × M \(2U\) per rack\. 4 racks here/);
  assert.equal(new Set(CARDS.map(c => c.id)).size, CARDS.length, "card ids are unique"); assert.equal(new Set(PANELS.map(p => p.id)).size, PANELS.length, "panel ids are unique");
  for (const c of CARDS) assert.match(c.render(v), new RegExp(`<section class="card" id="card-${c.id}" data-card="${c.id}">`));
  for (const p of PANELS) assert.ok(p.render(v).includes(`id="p-${p.id}"`));
  // every control names an operation: an id and a key, or add / remove
  const html = CARDS.map(c => c.render(v)).join("");
  for (const m of html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) if (!/id="(openfile|addtmpl)"|disabled aria-label="VCF version"|name="defhost"|type="file"/.test(m[2])) assert.match(m[2], /data-id="[^"]+" data-key="[^"]+"/, m[0].slice(0, 80));
  assert.match(html, /data-add="cluster" data-to="d\d+"/); assert.match(html, /data-add="domain"/); assert.match(html, /data-add="instance"/); assert.match(html, /data-add="fleet"/);
  assert.match(html, /fl1-i1-wld01-cl01/); assert.match(html, /Hosts in Fleet 1/);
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
  const d = flat(), esa = run(d).clusters[1], o = run(ok(d, [{ op: "update", id: wld(d), values: { storage: "osa" } }]).design).clusters[1];
  assert.equal(o.storage, "vSAN OSA"); assert.equal(o.arch, "osa"); assert.equal(o.protection, "RAID-1 (FTT=1) (Auto)");
  // M has 6 drives: one disk group, 1 cache + 5 capacity
  assert.ok(Math.abs(o.rawTiB - 4 * 5 * 7.68e12 / 1024 ** 4) < 1e-6); assert.ok(o.usableTiB < esa.usableTiB);
  const r5 = run(ok(d, [{ op: "update", id: wld(d), values: { storage: "osa", policy: pol("R5", { protection: "raid5" }) } }, { op: "update", id: wld(d), values: { hosts: 3 } }]).design);
  assert.equal(r5.clusters[1].protBelow, "RAID-5 3+1 (FTT=1)", "3 hosts can't hold OSA RAID-5 3+1");
  assert.ok(run(ok(d, [{ op: "update", id: wld(d), values: { storage: "osa", policy: pol("R5", { protection: "raid5" }) } }]).design).clusters[1].protection.startsWith("RAID-5 3+1"));
});

test("VCF 9 designer storage: a stretched cluster mirrors across sites with a witness; fault domains set the policy and keep one free", () => {
  const d = flat(), base = run(ok(d, [{ op: "update", id: wld(d), values: { hosts: 8 } }]).design).clusters[1];
  const s = run(ok(d, [{ op: "update", id: wld(d), values: { hosts: 8, stretched: true } }]).design), c = s.clusters[1], single4 = run(d).clusters[1];
  assert.ok(c.stretched && /^Site mirroring \+ RAID-5 2\+1/.test(c.protection)); assert.deepStrictEqual(s.witnesses.map(w => [w.cluster, w.size]), [["fl1-i1-wld01-cl01", "medium"]]);
  assert.equal(c.by.cpu, single4.by.cpu, "each site carries the whole load: 8 stretched hosts compute like 4");
  assert.match(run(ok(d, [{ op: "update", id: wld(d), values: { hosts: 7, stretched: true } }]).design).warnings.map(w => w.t).join(" "), /7 hosts can't split evenly over two sites/);
  // fault domains: 8 hosts in 4 fault domains: RAID-5 2+1 by fault domains, two hosts (one fault domain) kept free
  const f = run(ok(d, [{ op: "update", id: wld(d), values: { hosts: 8, fd: 4 } }]).design), fc = f.clusters[1];
  assert.equal(fc.fd, 4); assert.equal(fc.storage, "vSAN ESA, 4 fault domains"); assert.ok(fc.usableTiB < base.usableTiB);
  assert.ok(Math.abs(fc.usableTiB - base.usableTiB * 6 / 7 * 1.25 / 1.5 * 1.5 / 1.25) < 1e-6 || fc.usableTiB < base.usableTiB);
  assert.match(fc.protection, /RAID-5 .*\(Auto, a fault domain spare\)/, "Auto over fault domains keeps one spare (vSAN ESA's own Auto isn't used with fault domains)");
  const t = (fd: number, hosts = 8) => run(ok(d, [{ op: "update", id: wld(d), values: { hosts, fd } }]).design).warnings.map(w => `${w.lvl} ${w.t}`).join("\n");
  assert.match(t(3, 9), /warn .*3 fault domains is the minimum.*Use 4/);
  assert.match(t(3), /warn .*8 hosts don't split evenly over 3 fault domains/);
  assert.match(t(4), /info .*2 hosts per fault domain/);
  assert.match(apply(d, [{ op: "update", id: wld(d), values: { fd: 2 } }]).errors[0], /at least 3/);
  // stretched and fault domains don't mix: setting one clears the other
  const sf = ok(d, [{ op: "update", id: wld(d), values: { fd: 4 } }, { op: "update", id: wld(d), values: { stretched: true } }]).design;
  assert.equal(walk(sf)[1].cl.fd, undefined); assert.equal(walk(sf)[1].cl.stretched, true);
});

test("VCF 9 designer stretched clusters: the witness at a third site (Auto or chosen), its load there, and site failover", () => {
  let d = ok(flat(), [{ op: "add", kind: "site", name: "B" }]).design;
  const [s1, s2] = d.sites.map(s => s.id), id = wld(d);
  d = ok(d, [{ op: "update", id, values: { hosts: 8, stretched: true } }]).design;
  const crit = (r: ReturnType<typeof run>) => r.warnings.filter(w => w.lvl === "crit").map(w => w.t).join("\n");
  // no third site: nowhere for the witness yet
  let r = run(d); assert.equal(r.witnesses[0].how, "none"); assert.match(crit(r), /needs a vSAN witness at a third site/);
  // each site carries the whole cluster with a host to spare
  const fo = r.clusters[1].failover!; assert.equal(fo.siteHosts, 4); assert.equal(fo.status, "ok"); assert.ok(fo.spare >= 1 && fo.need === fo.siteHosts - fo.spare);
  assert.equal(r.clusters[0].failover, undefined, "only stretched clusters");
  // a witness site: Auto puts it there, and no cluster in the design carries it
  const dw = ok(d, [{ op: "add", kind: "site", witness: true }]).design, ws = dw.sites[2].id, rw = run(dw);
  assert.deepEqual([rw.witnesses[0].how, rw.witnesses[0].site, rw.witnesses[0].on], ["witness", ws, undefined]);
  assert.doesNotMatch(crit(rw), /witness/);
  assert.ok(!rw.clusters.some(c => c.mgmt.items.some(i => /vSAN witness/.test(i.name))));
  // no witness site but a third site with a VCF instance: Auto runs the witness on that instance's management cluster
  let d3 = ok(d, [{ op: "add", kind: "site", name: "C" }, { op: "add", kind: "instance", to: d.fleets[0].id }]).design;
  const s3 = d3.sites[2].id, inst2 = d3.fleets[0].instances[1];
  const before = run(d3).clusters.find(c => c.id === inst2.domains[0].clusters[0].id)!;
  d3 = ok(d3, [{ op: "update", id: inst2.id, values: { site: s3 } }]).design;
  const r3 = run(d3), m3 = r3.clusters.find(c => c.id === inst2.domains[0].clusters[0].id)!;
  assert.deepEqual([r3.witnesses[0].how, r3.witnesses[0].site, r3.witnesses[0].onId], ["third", s3, m3.id]);
  const it = m3.mgmt.items.find(i => i.name === "vSAN witness for fl1-i1-wld01-cl01 (medium)")!;
  assert.deepEqual([it.vcpu, it.ram, it.disk], [4, 16, 0], "Medium: 4 vCPU, 16 GB (VCF 9.1); no disk size is stated");
  assert.equal(m3.mgmt.ram, before.mgmt.ram + 16, "the only change to that cluster's load");
  assert.doesNotMatch(crit(r3), /witness/);
  // the witness picked by hand: at one of the cluster's own sites is flagged
  for (const s of [s1, s2]) assert.match(crit(run(ok(d3, [{ op: "update", id, values: { witness: s } }]).design)), /its witness is at .*one of the cluster's own sites/);
  // on a cluster that is itself stretched to one of this cluster's sites
  const mg3 = inst2.domains[0].clusters[0].id, dx = ok(d3, [{ op: "update", id: mg3, values: { hosts: 8, stretched: true, site2: s1 } }, { op: "update", id, values: { witness: s3 } }]).design;
  assert.match(crit(run(dx)), /would run on .*stretched to .*a site this cluster uses too/);
  // the choice is kept with the cluster: Auto clears it, an unknown site is refused, and a site in use can't be removed
  assert.match(apply(d3, [{ op: "update", id, values: { witness: "nope" } }]).errors[0], /No site nope for the witness/);
  const dc = ok(d3, [{ op: "update", id, values: { witness: s3 } }]).design;
  assert.equal(walk(dc)[1].cl.witness, s3); assert.equal(walk(ok(dc, [{ op: "update", id, values: { witness: "auto" } }]).design)[1].cl.witness, undefined);
  assert.match(apply(ok(dc, [{ op: "update", id: inst2.id, values: { site: "" } }]).design, [{ op: "remove", id: s3 }]).errors[0], /is chosen for part of the design/);
  assert.equal(walk(ok(dc, [{ op: "update", id, values: { stretched: false } }]).design)[1].cl.witness, undefined, "not stretched: no witness");
  // the IP plan: a witness on a third site's cluster is on that VCF instance's VM management network; at a witness site, on the
  // witness network there
  const ipOf = (x: Design) => { const r = run(x); return { r, P: planOf2(x, r, layout(x, r)) }; };
  { const { P } = ipOf(d3), wa = P.addrs.find(a => a.comp === "witness")!, n = P.nets.find(x => x.key === wa.net)!;
    assert.equal(n.kind, "vmmgmt"); assert.equal(n.site, s3); assert.ok(!P.nets.some(x => x.kind === "witness")); }
  { const { P } = ipOf(dw), wa = P.addrs.find(a => a.comp === "witness")!;
    assert.equal(wa.net, "witness"); assert.equal(P.nets.find(x => x.key === "witness")!.site, ws); }
  // the Pro Physical diagram marks the cluster that runs it, and draws the witness site with its appliances
  const ph = DIAGRAMS.find(x => x.id === "physical")!, svgOf = (x: Design) => ph.draw({ d: x, r: run(x), lib: { list: () => [], assign: () => null } }, { on: () => false, view: null, print: true });
  assert.match(svgOf(d3), />Witness</); assert.match(svgOf(d3), /runs the vSAN witness for fl1-i1-wld01-cl01 \(medium\)/);
  assert.match(svgOf(dw), /Witness site · vSphere outside this design/); assert.match(svgOf(dw), />fl1-i1-wld01-cl01 · medium</);
  // the HLD says where each witness is and what a site failure leaves
  const r3b = run(d3), hld = JSON.stringify(buildReport(d3, r3b, layout(d3, r3b), "2026-12-04"));
  assert.match(hld, /fl1-i1-wld01-cl01 \(medium\) at C, on /); assert.match(hld, /Hosts at each site/);
  // no spare host in the sizing policy: a site failure leaves none either
  const t = run(ok(d, [{ op: "update", id: "policy", values: { set: { haSpare: 0 } } }]).design);
  assert.equal(t.clusters[1].failover!.status, "tight"); assert.ok(t.warnings.some(w => w.lvl === "warn" && /with a site down, the 4 hosts at the other site carry the whole cluster with no host to spare/.test(w.t)));
});

test("VCF 9 designer storage: hosts without local drives use external storage only; a change to such hosts clears vSAN", () => {
  const d0 = newDesign(), id = wld(d0), v = (d: Design) => ({ d, r: run(d), lib: { list: () => [], assign: () => null } });
  const fleetCard = CARDS.find(c => c.id === "fleet")!, picker = (d: Design) => (fleetCard.render(v(d)).match(/<select[^>]*aria-label="fl1-i1-wld01-cl01 principal storage"[^>]*>(.*?)<\/select>/s) || ["", ""])[1];
  // the picker: no vSAN for hosts without drives; with no storage system yet, a pointer to Hardware
  const nd = ok(d0, [{ op: "update", id, values: { hostType: "MX" } }]).design;
  assert.doesNotMatch(picker(nd), /value="esa"|value="osa"/); assert.match(picker(nd), /Add a storage system in Hardware first/);
  const a = ok(nd, [{ op: "add", kind: "array", name: "PowerStore", protocol: "nfs3" }]), wa = a.design;
  assert.match(picker(wa), new RegExp(`value="${a.added[0]}" selected`), "the first system at the site is the default");
  assert.match(picker(d0), /value="esa"/, "hosts with drives still offer vSAN");
  // picking vSAN on them is refused
  assert.match(apply(wa, [{ op: "update", id, values: { storage: "esa" } }]).errors[0], /has no local drives, so this cluster can't use vSAN/);
  // a stretched vSAN cluster moved to hosts without drives: vSAN and its settings go, and the status says so
  const st = ok(d0, [{ op: "add", kind: "site", name: "B" }, { op: "update", id, values: { storage: "esa", hosts: 8, stretched: true } }]).design;
  const m = apply(st, [{ op: "update", id, values: { hostType: "MX" } }]); assert.deepStrictEqual(m.errors, []);
  const cl = walk(m.design)[1].cl; assert.equal(cl.storage, undefined); assert.equal(cl.stretched, undefined);
  assert.match(m.notes.join(" "), /fl1-i1-wld01-cl01: its hosts have no local drives, so vSAN was cleared/);
  // the same through the design's default host type
  const dd = apply(ok(d0, [{ op: "update", id, values: { storage: "esa" } }]).design, [{ op: "update", id: "settings", values: { defaultHost: "MX" } }]);
  assert.deepStrictEqual(dd.errors, []); assert.equal(walk(dd.design)[1].cl.storage, undefined); assert.ok(dd.notes.length >= 1);
  // nothing else moves: a valid design's ops leave no notes
  assert.deepStrictEqual(apply(d0, [{ op: "update", id, values: { hosts: 5 } }]).notes, []);
});

test("VCF 9 designer host networks: a set per rack, the same in every rack, or one cluster shared across its racks", () => {
  // the default design spreads its clusters over four fault-domain racks with Layer 3 at the leaf: a set of host networks per rack
  let d = newDesign(); const id = d.sites[0].id, wl = wld(d);
  const esx = (x: Design, cl?: string) => { const r = run(x), P = planOf2(x, r, layout(x, r)); return P.nets.filter(n => n.kind === "esx" && (!cl || n.parts?.some(p => p.cluster === cl))); };
  assert.ok(esx(d, wl).length > 1, "a set per rack");
  // the site's Host networks: the same VLANs and subnets in every rack
  const same = ok(d, [{ op: "update", id, values: { hostNets: "site" } }]).design;
  assert.equal(same.sites[0].topology, "l2"); assert.equal(esx(same, wl).length, 1, "one set for the site"); assert.equal(esx(same, wl)[0].rack, "");
  assert.equal(ok(same, [{ op: "update", id, values: { hostNets: "rack" } }]).design.sites[0].topology, "l3");
  assert.match(apply(d, [{ op: "update", id, values: { hostNets: "x" } }]).errors[0], /rack or site/);
  // one cluster kept on one set across its racks, the site staying Layer 3 at the leaf; its VLANs then have to reach each rack
  const sh = ok(d, [{ op: "update", id: wl, values: { netShare: true } }]).design, r = run(sh), P = planOf2(sh, r, layout(sh, r));
  assert.equal(esx(sh, wl).length, 1, "one set across its racks"); assert.ok(esx(sh, wl)[0].rack.includes("+"), "over several racks");
  assert.ok(P.warnings.some(w => /span.*with Layer 3 at the leaf.*VLANs must reach each of those racks/.test(w.t)));
  assert.equal(walk(ok(sh, [{ op: "update", id: wl, values: { netShare: false } }]).design)[1].cl.netShare, undefined);
  // the cards: Host networks at a site with several racks, the cluster's own tick box
  const v = (x: Design) => ({ d: x, r: run(x), lib: { list: () => [], assign: () => null } });
  assert.match(CARDS.find(c => c.id === "sites")!.render(v(d)), /Host networks.*A set per rack \(Layer 3 at the leaf\)/s);
  assert.match(CARDS.find(c => c.id === "fleet")!.render(v(d)), /Same networks across its racks/);
});

test("VCF 9 designer storage: external storage systems as principal storage and external datastores", () => {
  const d0 = newDesign();
  // hosts without drives and no storage system: the checks ask for one
  const nd = run(ok(d0, [{ op: "update", id: wld(d0), values: { hostType: "MX" } }]).design);
  assert.ok(nd.warnings.some(w => w.lvl === "crit" && /needs external principal storage\. Add a storage system/.test(w.t)));
  // a design saved with vSAN on hosts without drives (the picker no longer allows it) opens as it is, flagged
  const sv = ok(d0, [{ op: "update", id: wld(d0), values: { hostType: "MX" } }]).design; walk(sv)[1].cl.storage = "esa";
  assert.ok(run(sv).warnings.some(w => w.lvl === "crit" && /vSAN ESA needs local drives/.test(w.t)));
  const a = ok(d0, [{ op: "add", kind: "array", name: "", protocol: "iscsi" }]), id = a.added[0];
  const d = ok(a.design, [{ op: "update", id: wld(d0), values: { hostType: "MX" } }, { op: "update", id, values: { usableTiB: 5, reduction: 2 } }]).design;
  const r = run(d), c = r.clusters[1];
  assert.equal(c.storage, "External storage (VMFS on iSCSI)", "unnamed: External storage; hosts without drives use the first system");
  assert.equal(c.principal, id);
  assert.ok(r.warnings.some(w => /isn't built by VCF directly.*converge it with the VCF Installer.*import it in VCF Operations.*KB 416270/.test(w.t)));
  const ar = r.arrays[0]; assert.ok(Math.abs(ar.principalTiB - c.vms * 100 / 1024) < 1e-6); assert.ok(Math.abs(ar.needTiB - ar.principalTiB / 2) < 1e-9);
  assert.equal(ar.effectiveTiB, 10, "5 TiB usable at 2:1"); assert.ok(Math.abs(ar.leftTiB - (10 - ar.usedTiB)) < 1e-9);
  assert.ok(r.warnings.some(w => /External storage: the clusters on it take [\d.,]+ TiB, more than its 10 TiB effective capacity \(5 TiB usable at 2:1 data reduction\)/.test(w.t)));
  assert.match(apply(d, [{ op: "remove", id }]).errors[0], /used by a cluster/);
  assert.match(apply(d, [{ op: "update", id, values: { protocol: "smb" } }]).errors[0], /Unknown storage protocol/);
  // external datastores: sized in TiB, they hold VM storage vSAN would otherwise hold, and come off the system's effective capacity
  const big = ok(a.design, [{ op: "update", id, values: { usableTiB: 100, reduction: 3 } }]).design;
  const s0 = run(big).clusters[1], e1 = ok(big, [{ op: "update", id: wld(d0), values: { ext: { add: true } } }, { op: "update", id: wld(d0), values: { ext: { 0: { tib: 40 } } } }, { op: "update", id: wld(d0), values: { ext: { add: id } } }]).design;
  assert.deepStrictEqual(walk(e1)[1].cl.ext, [{ array: id, tib: 40 }, { array: id, tib: 10 }], "two datastores, the second at the default 10 TiB");
  const r1 = run(e1), s1 = r1.clusters[1];
  assert.ok(s1.by.stor > s0.by.stor, "more room for VMs on a storage-bound vSAN cluster");
  assert.deepStrictEqual([r1.arrays[0].effectiveTiB, r1.arrays[0].dsTiB, r1.arrays[0].leftTiB], [300, 50, 250]);
  assert.deepStrictEqual(walk(ok(e1, [{ op: "update", id: wld(d0), values: { ext: { remove: 0 } } }]).design)[1].cl.ext, [{ array: id, tib: 10 }]);
  assert.match(apply(e1, [{ op: "update", id: wld(d0), values: { ext: { 0: { tib: -1 } } } }]).errors[0], /0 to 100,000 TiB/);
  assert.match(apply(e1, [{ op: "update", id: wld(d0), values: { ext: { 0: { array: "nope" } } } }]).errors[0], /isn't in the design/);
  // a design saved with the older form (a share of VM storage) opens with the TiB that share came to, rounded up
  const oldD = JSON.parse(JSON.stringify(big)); oldD.fleets[0].instances[0].domains[1].clusters[0].supp = { array: id, pct: 30 };
  const share = run(oldD).clusters[1].ext![0]; assert.equal(share.array, id); assert.ok(Number.isInteger(share.tib) && share.tib > 0);
  const conv = convertOld(oldD); assert.deepStrictEqual(walk(conv)[1].cl.ext, [share]); assert.equal(walk(conv)[1].cl.supp, undefined);
  assert.equal(run(conv).clusters[1].vms, run(oldD).clusters[1].vms, "sized the same way once converted");
  assert.match(apply(d0, [{ op: "update", id: wld(d0), values: { ext: { add: true } } }]).errors[0], /Add an external storage system first/);
});

test("VCF 9 designer licensing: the panel shows VCF cores, vSAN included and to add, by fleet and host type", () => {
  const d = newDesign(), r = run(d), lib: PolicyLib = { list: () => [], assign: () => null };
  const html = PANELS.find(p => p.id === "licensing")!.render({ d, r, lib });
  assert.match(html, /VCF cores<\/span><span class="big">512<\/span>/); assert.match(html, /1 TiB per VCF core/); assert.match(html, /KB 313548/);
  assert.deepStrictEqual(CARDS.map(c => c.id), ["project", "hardware", "policy", "sites", "storage", "fleet", "nsx", "federation", "identity", "dr", "hcx", "ipplan"]);
});

// ---------- part 3: network, design document, workbook ----------
import { layout, svg as netSvg, PRINT, PAGE } from "../../vcf9/src/network.ts";
import { buildReport, workbookSheets } from "../../vcf9/src/report.ts";
import { hldDocx } from "../../studio/src/export/docx.ts";
import { hldHtml } from "../../studio/src/export/html.ts";
import { workbook } from "../../studio/src/export/xlsx.ts";

test("VCF 9 designer network: racks from the clusters, Auto topology, fault-domain racks, two sites and Edge racks", () => {
  const d0 = flat(), L0 = layout(d0, run(d0));
  assert.equal(L0.topology, "single"); assert.ok(L0.auto); assert.equal(L0.racks, 1); assert.equal(L0.spines, 0);
  // the management cluster without Edges here, so only the workload Edge cluster gets an Edge rack
  const d = ok(d0, [{ op: "update", id: walk(d0)[0].cl.id, values: { edge: false } }]).design;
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
  // the stretched cluster's 8 hosts at Site A fit whole next to the management cluster (same instance), so no extra rack
  assert.deepStrictEqual(L.sites[0].racks.map(k => [k.name, k.hosts]), [["A-Rack 1", 12], ["A-Rack 2", 6], ["A-Rack 3", 6], ["A-Rack 4", 6], ["A-Rack 5", 6], ["A-Edge rack 1", 4]]);
  assert.deepStrictEqual(L.sites.map(s => s.topology), ["l3", "single"], "Auto per site: Site B's one rack is just its ToR pair");
  assert.deepStrictEqual(L.sites[1].racks.map(k => [k.name, k.hosts, k.segs[0].cluster]), [["B-Rack 1", 8, "fl1-i1-wld01-cl02"]]);
  assert.ok(L.sites[0].racks.slice(1, 5).every((k, i) => k.segs.length === 1 && k.segs[0].fd === i + 1), "each fault domain has its own rack");
  assert.ok(L.sites[0].racks[5].edge && L.sites[0].racks[5].segs[0].edge === true && L.sites[0].racks[5].segs[0].kind === "wld");
  const ws = L.warnings.map(x => x.t).join("\n");
  assert.match(ws, /fl1-i1-wld01-cl01 spans 4 racks.*spine links carry its vSAN and vMotion traffic/); assert.doesNotMatch(ws, /fl1-i1-wld01-cl02 spans/, "a stretched cluster across two sites isn't a multi-rack warning");
  assert.match(ws, /Two sites: .*within 5 ms.*witness within 150 ms/); assert.match(ws, /Edge TEP switch ports need an MTU of at least 1700/);
  assert.deepStrictEqual(L.torPorts, [{ gbps: 25, ports: 12 }, { gbps: 100, ports: 4 }]);
  // hosts per rack and the single-rack check
  const one = ok(b, [{ op: "update", id: "network", values: { topology: "single" } }]).design;
  assert.ok(layout(one, run(one)).warnings.some(x => x.lvl === "crit" && /Single rack at Site A: the hosts need \d+ racks/.test(x.t)));
  // three hosts per rack: each 4-host cluster spans the fewest racks it can (3 + 1); the remainders share a rack (4 Dec: fewer racks)
  const per = ok(d, [{ op: "update", id: "network", values: { hostsPerRack: 3 } }]).design; assert.deepStrictEqual(layout(per, run(per)).sites[0].racks.map(k => k.hosts), [3, 2, 3]);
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
  assert.deepStrictEqual(h.sections.map(s => s.id), ["summary", "assumptions", "hardware", "fleet", "identity", "storage", "capacity", "network", "nsx", "dr", "hcx", "ipplan", "licensing", "mgmt", "checks", "sources"]);
  assert.equal(h.tool, "VCF Design Studio"); assert.equal(h.version, "VCF 9.1"); assert.match(h.summary, /8 hosts in 1 fleet and 2 clusters hold \d+ VMs/);
  assert.ok(h.sections.find(s => s.id === "network")!.blocks.some(b => b.t === "diagram" && b.id === "network"));
  assert.ok(JSON.stringify(h).includes("KB 313548")); assert.ok(JSON.stringify(h).includes("not affiliated with, endorsed by or supported by Broadcom"));
  const docx = hldDocx(h, {}); assert.ok(docx.length > 5000 && docx[0] === 0x50 && docx[1] === 0x4b, "a zip (docx)");
  assert.match(hldHtml(h, { network: netSvg(L, PRINT) }), /<svg[^>]+aria-label="Physical network/);
  const sheets = workbookSheets(d, r, L); assert.deepStrictEqual(sheets.map(s => s.name), ["Summary", "Clusters", "Host types", "External storage", "Racks", "Management appliances", "Checks", "Prerequisites", "Networks and VLANs", "IP assignments", "DNS records", "Object names", "BGP", "NSX connectivity", "NSX Edge clusters", "Identity and access", "Roles", "Sources"]);
  // the management domain's Edges: a BGP row and an Edge cluster row; each domain's NSX Manager and whose Edges it uses
  const nc = sheets.find(s => s.name === "NSX connectivity")!; assert.deepStrictEqual(nc.head.slice(0, 3), ["Domain", "NSX Manager", "Connectivity"]);
  assert.deepStrictEqual(nc.rows.map(x => x.slice(0, 3)), [["Management", "Its own", "Centralized (its own Edges)"], ["WLD-01", "Management's", "Centralized (Management's Edges)"]]);
  assert.equal(sheets[1].rows.length, 2); const x = workbook(sheets); assert.ok(x[0] === 0x50 && x[1] === 0x4b);
  assert.deepStrictEqual(PANELS.map(p => p.id), ["summary", "output", "network", "ipplan", "clusters", "licensing", "checks"]);
  assert.ok(!CARDS.some(c => c.id === "network"), "the Network card's settings are in Sites and network");
});

test("VCF 9 designer network: racks follow the design (fleet, instance, domain), shared at the site unless an instance or fleet keeps its own, a cluster stays in one rack when it fits", () => {
  // David's design (2 Dec): fleet 1 with two instances (an Edge cluster in the first management domain), fleet 2 with one
  let d = flat(); const w0 = walk(d);
  d = ok(d, [{ op: "update", id: w0[0].cl.id, values: { edge: true } }, { op: "update", id: w0[1].cl.id, values: { hosts: 12 } }, { op: "add", kind: "domain", to: w0[0].inst.id, hosts: 16 }]).design;
  const d2 = walk(d)[2].dom.id; d = ok(d, [{ op: "add", kind: "cluster", to: d2, hosts: 16 }, { op: "add", kind: "cluster", to: d2, hosts: 16 }, { op: "add", kind: "instance", to: w0[0].fleet.id }, { op: "add", kind: "fleet" }]).design;
  d = ok(d, [{ op: "add", kind: "domain", to: d.fleets[0].instances[1].id, hosts: 4 }, { op: "add", kind: "domain", to: d.fleets[1].instances[0].id, hosts: 4 }]).design;
  // Auto (4 Dec): instances and fleets share the site's racks, filling free units before opening a rack
  const L0 = layout(d, run(d));
  // (4 Dec: management clusters first, then the biggest, so the racks fill with fewer gaps)
  assert.deepStrictEqual(L0.sites[0].racks.map(k => [k.group, k.shared || [], k.segs.map(g => `${g.cluster} ${g.hosts}`)]), [
    ["Fleet 1 · Instance 1", ["Fleet 1 · Instance 2", "Fleet 2"], ["fl1-i1-mgmt-cl01 4", "fl1-i2-mgmt-cl01 4", "fl2-i1-mgmt-cl01 4", "fl1-i2-wld01-cl01 4"]],
    ["Fleet 1 · Instance 1", [], ["fl1-i1-wld02-cl01 16"]], ["Fleet 1 · Instance 1", [], ["fl1-i1-wld02-cl02 16"]], ["Fleet 1 · Instance 1", [], ["fl1-i1-wld02-cl03 16"]],
    ["Fleet 1 · Instance 1", ["Fleet 2"], ["fl1-i1-wld01-cl01 12", "fl2-i1-wld01-cl01 4"]]]);
  assert.ok(!L0.warnings.some(x => /as chosen in Fleet design/.test(x.t)), "sharing by Auto isn't a choice to point out");
  // racks of its own (each instance, or the whole fleet): each keeps to its own racks (management clusters' racks open first)
  d = ok(d, [{ op: "update", id: d.fleets[0].instances[1].id, values: { ownRacks: true } }, { op: "update", id: d.fleets[1].id, values: { ownRacks: "own" } }]).design;
  const L = layout(d, run(d)), R = L.sites[0].racks;
  assert.deepStrictEqual(R.map(k => [k.group, k.segs.map(g => `${g.cluster} ${g.hosts}`)]), [
    ["Fleet 1 · Instance 1", ["fl1-i1-mgmt-cl01 4", "fl1-i1-wld01-cl01 12"]], ["Fleet 1 · Instance 2", ["fl1-i2-mgmt-cl01 4", "fl1-i2-wld01-cl01 4"]], ["Fleet 2", ["fl2-i1-mgmt-cl01 4", "fl2-i1-wld01-cl01 4"]],
    ["Fleet 1 · Instance 1", ["fl1-i1-wld02-cl01 16"]], ["Fleet 1 · Instance 1", ["fl1-i1-wld02-cl02 16"]], ["Fleet 1 · Instance 1", ["fl1-i1-wld02-cl03 16"]]]);
  const fcard = CARDS.find(c => c.id === "fleet")!.render({ d, r: run(d), lib: { list: () => [], assign: () => null } });
  assert.match(fcard, new RegExp(`data-id="${d.fleets[1].id}" data-key="ownRacks"[^>]*>`)); assert.match(fcard, /Racks of its own/);
  assert.equal(apply(d, [{ op: "update", id: d.fleets[1].id, values: { ownRacks: "" } }]).design.fleets[1].ownRacks, undefined, "back to Auto");
  assert.ok(!L.spans.some(x => x.racks.length > 1), "no cluster split across racks");
  assert.ok(R[0].segs[0].edge && R[0].segs[0].kind === "mgmt" && !R[0].edge, "an Edge cluster keeps its domain's colour and shares racks unless Edge racks are chosen");
  // the drawing names each fleet and instance; one fleet with one instance has no names
  const pic = netSvg(L, PRINT); assert.match(pic, />Fleet 1 · Instance 2</); assert.match(pic, />Fleet 2</); assert.match(pic, />Edge</);
  assert.ok(layout(flat(), run(flat())).sites[0].racks.every(k => k.group === ""));
  // a cluster bigger than a rack spans the fewest racks: a whole rack, and its remainder where it fits (4 Dec: beside management)
  const big = ok(flat(), [{ op: "update", id: walk(flat())[1].cl.id, values: { hosts: 20 }, }, { op: "update", id: "network", values: { hostsPerRack: 16 } }]).design;
  assert.deepStrictEqual(layout(big, run(big)).sites[0].racks.map(k => k.segs.map(g => g.hosts)), [[4, 4], [16]]);
  // the hardware card: no highlight on the default host type, the Default label marks it
  const nd = newDesign(), hw = CARDS.find(c => c.id === "hardware")!.render({ d: nd, r: run(nd), lib: { list: () => [], assign: () => null } }); assert.doesNotMatch(hw, /hostcard hwcard on/); assert.match(hw, /> Default<\/label>/);
});

// ---------- IP, VLAN and DNS plan ----------
import { plan as ipPlan, nameFrom, NAMING_PRESETS } from "../../vcf9/src/ipplan.ts";
import { parseCidr, sizeOf, ipNum } from "../../vcf9/src/ipv4.ts";
const planOf = (d: Design) => { const r = run(d); return ipPlan(d, r, layout(d, r)); };
const base = () => { let d = flat(); const w = walk(d);
  d = ok(d, [{ op: "update", id: "s1", values: { block: "10.10.0.0/16", code: "nyc" } }, { op: "update", id: "plan", values: { dns: "10.0.0.10, 10.0.0.11", ntp: "10.0.0.20", domain: "acme.com", customer: "acme" } },
    { op: "update", id: w[0].dom.id, values: { env: "prod" } }, { op: "update", id: w[1].dom.id, values: { env: "prod" } }]).design; return d; };

test("IP plan: every network the design needs, carved per domain from the site's block, VLANs in a fixed order, names from the pattern", () => {
  const d = base(), P = planOf(d);
  assert.deepStrictEqual(P.missing, []); assert.ok(!P.warnings.some(w => w.lvl === "crit"), P.warnings.map(w => w.t).join(" | "));
  // the management domain's host networks and its Edge cluster's (Edge TEP and two uplinks), then the workload domain's
  assert.deepStrictEqual(P.nets.map(n => n.kind), ["vmmgmt", "vcfmgmt", "esx", "vmotion", "vsan", "tep", "etep", "up1", "up2", "esx", "vmotion", "vsan", "tep"]);
  // sizes: room for twice today's addresses, no smaller than a /27 (uplinks stay /28)
  assert.deepStrictEqual(P.nets.map(n => n.prefix), [27, 25, 27, 27, 27, 27, 27, 28, 28, 27, 27, 27, 27]);
  // each domain's subnets sit in one aligned chunk of the block, apart from the other domain's
  const chunk = (dm: number) => P.nets.filter(n => n.chunk === walk(d)[dm].dom.id + "@s1").map(n => parseCidr(n.cidr)!);
  const span = (xs: { net: number; prefix: number }[]) => [Math.min(...xs.map(x => x.net)), Math.max(...xs.map(x => x.net + sizeOf(x.prefix)))];
  const [a0, a1] = span(chunk(0)), [b0] = span(chunk(1)); assert.ok(a1 <= b0 || b0 < a0, "domains don't interleave"); assert.equal(a0 % 256, 0);
  for (const n of P.nets) { const c = parseCidr(n.cidr)!; assert.ok(c.prefix <= 28, n.key); assert.equal(n.gw, `${n.cidr.split("/")[0].replace(/\d+$/, x => String(+x + 1))}`, "the gateway is the first address"); assert.equal(n.src, "planned"); }
  // VLANs: VM management and VCF management first, then a block of ten per domain: ESX management, vMotion, vSAN, host TEP, (IP
  // storage), and its first Edge cluster's Edge TEP and uplinks
  assert.deepStrictEqual(P.nets.map(n => n.vlan), [1000, 1001, 1010, 1011, 1012, 1013, 1015, 1016, 1017, 1020, 1021, 1022, 1023]);
  // addresses: appliances on VM management from the fourth address; one per ESX host on its cluster's network; pools for the rest
  const at = (a: { net: string; ip: string }) => ipNum(a.ip)! - parseCidr(P.nets.find(n => n.key === a.net)!.cidr)!.net;
  const vc = P.addrs.find(a => a.component === "vCenter for Management")!; assert.deepStrictEqual([vc.fqdn, at(vc), P.nets.find(n => n.key === vc.net)!.kind], ["acmeprodvcenter1.acme.com", 4, "vmmgmt"]);
  // the VCF management network carries VCF Operations, the management services and their address range (Planning and Preparation Workbook)
  const ops = P.addrs.filter(a => a.component.startsWith("VCF Operations node")); assert.equal(ops.length, 3);
  assert.ok(ops.every(a => P.nets.find(n => n.key === a.net)!.kind === "vcfmgmt" && /^\d/.test(a.ip)));
  assert.ok(P.addrs.some(a => a.pool && a.component.startsWith("VCF management services") && / to /.test(a.ip)));
  // names are unique under the default pattern, which has no {domain} or {node}
  const fq = P.addrs.map(a => a.fqdn).filter(Boolean); assert.equal(new Set(fq).size, fq.length, "no DNS name twice");
  assert.equal(P.addrs.filter(a => a.component.startsWith("ESX host")).length, 8); assert.ok(P.addrs.some(a => /^vMotion pool/.test(a.component) && / to /.test(a.ip)));
  // the naming pattern: separator between tokens, digits, {location} from the site's DNS code, short names
  assert.equal(nameFrom("{customer}{env}{component}{location}{n}", "", { customer: "acme", env: "prod", component: "vcenter", location: "nyc", n: "1" }), "acmeprodvcenternyc1");
  assert.equal(nameFrom("{customer}{env}{component}{n}", "-", { customer: "acme", env: "", component: "esx", n: "01" }), "acme-esx-01");
  const n2 = planOf(ok(d, [{ op: "update", id: "plan", values: { pattern: "{customer}{component}{location}{n}", sep: "-", digits: 2, names: { vcenter: "vc" } } }]).design);
  assert.equal(n2.addrs.find(a => a.component === "vCenter for Management")!.fqdn, "acme-vc-nyc-01.acme.com");
});

test("IP plan: your own subnets and addresses; the gateway follows the subnet; every address is checked", () => {
  const d = ok(base(), [{ op: "update", id: "plan", values: { mode: "manual" } }]).design, P = planOf(d), esx = P.nets.find(n => n.kind === "esx")!, vm = P.nets.find(n => n.kind === "vmmgmt")!;
  // with "I'll enter it" a typed subnet gets its gateway (the first address) until you type one
  const a = ok(d, [{ op: "update", id: "plan", values: { net: { key: esx.key, cidr: "10.20.30.0/23" } } }, { op: "update", id: "plan", values: { net: { key: vm.key, cidr: "10.20.40.0/24" } } }]).design;
  const A = planOf(a); assert.equal(A.nets.find(n => n.key === esx.key)!.gw, "10.20.30.1");
  assert.equal(planOf(ok(a, [{ op: "update", id: "plan", values: { net: { key: esx.key, gw: "10.20.31.254" } } }]).design).nets.find(n => n.key === esx.key)!.gw, "10.20.31.254");
  // a typed address for one component; the others are handed out round it
  const vc = A.addrs.find(x => x.net === vm.key && x.key && !x.pool)!, host = A.addrs.find(x => x.comp === "esx" && x.net === esx.key)!;
  const b = ok(a, [{ op: "update", id: "plan", values: { ip: { key: vc.key, ip: "10.20.40.4" } } }]).design, B = planOf(b);
  assert.equal(B.addrs.find(x => x.key === vc.key)!.ip, "10.20.40.4"); assert.ok(B.addrs.find(x => x.key === vc.key)!.typed);
  assert.equal(B.addrs.filter(x => x.ip === "10.20.40.4").length, 1, "no one else gets it");
  assert.deepStrictEqual(Object.keys(B.issues), [], "nothing wrong");
  // malformed values are refused with the reason
  assert.match(apply(a, [{ op: "update", id: "plan", values: { ip: { key: vc.key, ip: "10.20.300.5" } } }]).errors[0], /four numbers from 0 to 255/);
  assert.match(apply(a, [{ op: "update", id: "plan", values: { net: { key: esx.key, cidr: "10.20.30.7/24" } } }]).errors[0], /did you mean 10\.20\.30\.0\/24/);
  // out of range, network, broadcast, the switch pair's, a gateway, used twice: each flagged on its cell
  const bad = (ip: string, re: RegExp) => { const X = planOf(ok(a, [{ op: "update", id: "plan", values: { ip: { key: host.key, ip } } }]).design); assert.match(X.issues[`ip:${host.key}`] || "", re, ip); };
  bad("10.20.50.9", /isn't in its network, 10\.20\.30\.0\/23/); bad("10.20.30.0", /network address/); bad("10.20.31.255", /broadcast address/);
  bad("10.20.30.2", /top-of-rack pair/); bad("10.20.30.1", /also the gateway/);
  const two = planOf(ok(a, [{ op: "update", id: "plan", values: { ip: { key: host.key, ip: "10.20.30.50" } } }, { op: "update", id: "plan", values: { ip: { key: A.addrs.filter(x => x.comp === "esx" && x.net === esx.key)[1].key, ip: "10.20.30.50" } } }]).design);
  assert.ok(Object.values(two.issues).some(t => /10\.20\.30\.50 is also/.test(t)));
  // overlapping subnets and VLAN clashes are flagged on their cells; public addresses get a note
  const ov = planOf(ok(a, [{ op: "update", id: "plan", values: { net: { key: vm.key, cidr: "10.20.31.0/24", vlan: 7 } } }, { op: "update", id: "plan", values: { net: { key: esx.key, vlan: 7 } } }]).design);
  assert.match(ov.issues[`net:${vm.key}:cidr`] || "", /overlaps/); assert.match(ov.issues[`net:${esx.key}:vlan`] || "", /VLAN 7 is used by/);
  assert.ok(planOf(ok(a, [{ op: "update", id: "plan", values: { net: { key: vm.key, cidr: "8.8.8.0/24" } } }]).design).warnings.some(w => w.lvl === "info" && /public addresses/.test(w.t)));
  // clearing a typed address gives the planned one back
  assert.equal(planOf(ok(b, [{ op: "update", id: "plan", values: { ip: { key: vc.key, ip: "" } } }]).design).addrs.find(x => x.key === vc.key)!.typed, undefined);
});

test("IP plan: typed values stay, kept values don't move, manual mode plans nothing, and the checks catch mistakes", () => {
  const d = base(), P = planOf(d), esx = P.nets.find(n => n.kind === "esx")!, vmo = P.nets.find(n => n.kind === "vmotion")!;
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
  const bad = planOf(ok(d, [{ op: "update", id: "plan", values: { mode: "manual", domain: "acme.local" } }, { op: "update", id: "plan", values: { net: { key: esx.key, cidr: "198.18.0.0/24", gw: "10.0.0.1" } } }, { op: "update", id: "plan", values: { net: { key: vmo.key, cidr: "198.18.0.0/25" } } }]).design);
  const ws = bad.warnings.map(w => w.t).join("\n");
  assert.match(ws, /overlaps 198\.18\.0\.0\/15, reserved for VCF services runtime/); assert.match(ws, /198\.18\.0\.0\/24 \(ESX management.*overlaps 198\.18\.0\.0\/25/); assert.match(ws, /gateway 10\.0\.0\.1 isn't a usable address/); assert.match(ws, /don't support \.local/);
  // operations refuse bad input
  const err = (v: Record<string, unknown>) => apply(d, [{ op: "update", id: "plan", values: v }]).errors.join(" ");
  assert.match(err({ net: { key: "x", cidr: "10.0.0.1/24" } }), /did you mean 10\.0\.0\.0\/24/); assert.match(err({ dns: "dns.acme.com" }), /IP addresses/); assert.match(err({ pattern: "{customer}{component}" }), /needs \{n\}/);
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
  // ... but named for its own site, as the workbook names a workload domain's appliances (sfo-w01-vc01 in San Francisco)
  const named = planOf(ok(d, [{ op: "update", id: s2, values: { code: "bos" } }, { op: "update", id: "plan", values: { ...NAMING_PRESETS.broadcom, namesReplace: true } }]).design);
  assert.equal(named.addrs.find(a => a.component === "vCenter for WLD-01")!.fqdn, "bos-w01-vc01.acme.com"); assert.equal(named.objects.find(o => o.kind === "Workload domain")!.name, "bos-w01");
  const r = run(d); assert.ok(layout(d, r).warnings.some(x => /at another site than its management domain.*100 ms/.test(x.t)));
  assert.match(apply(d, [{ op: "remove", id: s2 }]).errors[0], /chosen for part of the design/);
  // a stretched workload cluster: host networks unique per site, each from its site's block; the witness needs a site
  d = ok(d, [{ op: "update", id: w[1].dom.id, values: { site: "" } }, { op: "update", id: w[1].cl.id, values: { hosts: 8, stretched: true } }]).design;
  P = planOf(d);
  const st = P.nets.filter(n => n.key.startsWith(w[1].dom.id + ":esx"));
  assert.ok(st.every(n => n.parts!.length === 1 && n.parts![0].cluster === w[1].cl.id && n.parts![0].hosts === 4), "four hosts at each site");
  assert.deepStrictEqual(st.map(n => [n.site, n.cidr.slice(0, 6)]), [["s1", "10.10."], [s2, "10.20."]]);
  assert.ok(P.missing.some(m => /witness site/.test(m)));
  d = ok(d, [{ op: "add", kind: "site", witness: true }]).design; const ws = d.sites[2].id;
  d = ok(d, [{ op: "update", id: ws, values: { block: "10.30.0.0/24" } }]).design; P = planOf(d);
  const wn = P.nets.find(n => n.kind === "witness")!; assert.ok(wn.cidr.startsWith("10.30.0.")); assert.ok(P.addrs.some(a => /vSAN witness for fl1-i1-wld01-cl01/.test(a.component) && a.ip.startsWith("10.30.")));
});

test("IP plan: host networks are one per domain at each site; Layer 3 racks get their own unless a cluster spans them; BGP for each Edge cluster", () => {
  let d = base(); const w = walk(d);
  // two workload clusters of 12 hosts, 12 hosts per rack: each in its own rack, so the domain gets a subnet per rack, the same VLAN ID
  d = ok(d, [{ op: "update", id: w[1].cl.id, values: { hosts: 12, edge: true } }, { op: "add", kind: "cluster", to: w[1].dom.id, hosts: 12 }, { op: "update", id: "network", values: { hostsPerRack: 12 } }]).design;
  const c2 = walk(d)[2].cl.id;
  let P = planOf(d);
  const esx = P.nets.filter(n => n.key.startsWith(w[1].dom.id + ":esx"));
  assert.equal(esx.length, 2); assert.equal(new Set(esx.map(n => n.cidr)).size, 2, "a subnet per rack");
  assert.deepStrictEqual(esx.map(n => n.parts!.map(p => [p.cluster, p.hosts])), [[[w[1].cl.id, 12]], [[c2, 12]]]);
  assert.ok(esx.every(n => n.prefix === 27), "12 hosts with room to double: a /27"); assert.ok(!P.warnings.some(x => /spans? /.test(x.t)));
  assert.equal(new Set(esx.map(n => n.vlan)).size, 1, "the same VLAN ID in every rack"); assert.ok(!P.warnings.some(x => /VLAN \d+ is used by/.test(x.t)));
  P = planOf(ok(d, [{ op: "update", id: "plan", values: { vlanPerRack: "unique" } }]).design);
  assert.equal(new Set(P.nets.filter(n => n.key.startsWith(w[1].dom.id + ":esx")).map(n => n.vlan)).size, 2);
  // a cluster's hosts are always on one network: a cluster over two racks makes one network across them, and says its VLANs must reach both
  const sp = planOf(ok(d, [{ op: "update", id: w[1].cl.id, values: { hosts: 20 } }]).design), se = sp.nets.filter(n => n.key.startsWith(w[1].dom.id + ":esx"));
  for (const c of [w[1].cl.id, c2]) assert.equal(se.filter(n => n.parts!.some(p => p.cluster === c)).length, 1, `${c}: one network`);
  assert.ok(se.some(n => / \+ /.test(n.rack))); assert.ok(sp.warnings.some(x => x.lvl === "warn" && /fl1-i1-wld01-cl01.* spans .*must reach each of those racks/.test(x.t)));
  // one site without Layer 3: one network for the whole domain, sized for every host in it
  const one = planOf(ok(d, [{ op: "update", id: "network", values: { topology: "l2" } }]).design).nets.filter(n => n.key.startsWith(w[1].dom.id + ":"));
  assert.deepStrictEqual(one.filter(n => n.kind === "esx").map(n => [n.need, n.prefix]), [[24, 26]]); assert.deepStrictEqual(one.filter(n => n.kind === "tep").map(n => [n.need, n.prefix]), [[48, 25]]);
  // BGP: the management Edges' Tier-0 first (65100), then this one; one ToR ASN per rack; uplinks are /28s
  const bs = planOf(d).bgp, b = bs.find(x => x.clusterId === w[1].cl.id)!; assert.deepStrictEqual(bs.map(x => x.asn), [65100, 65101]); assert.ok(b.peerAsn > 65000); assert.equal(b.edges.length, 2);
  const o = planOf(ok(d, [{ op: "update", id: "plan", values: { bgp: { cluster: w[1].cl.id, asn: 64900, peerAsn: 64800 } } }]).design).bgp.find(x => x.clusterId === w[1].cl.id)!;
  assert.deepStrictEqual([o.asn, o.peerAsn], [64900, 64800]);
});

test("IP plan: subnets have room to double, between the smallest and largest sizes; saved per-cluster values move to the domain's network", () => {
  let d = base(); const w = walk(d);
  // 150 hosts in one workload domain at one Layer 2 site: host TEP needs 300, twice that is a /22, the largest by default
  d = ok(d, [{ op: "update", id: w[1].cl.id, values: { hosts: 50 } }, { op: "add", kind: "cluster", to: w[1].dom.id, hosts: 50 }, { op: "add", kind: "cluster", to: w[1].dom.id, hosts: 50 }, { op: "update", id: "network", values: { topology: "l2" } }]).design;
  const tepOf = (x: Design) => planOf(x).nets.find(n => n.key.startsWith(w[1].dom.id + ":tep"))!;
  assert.deepStrictEqual([tepOf(d).need, tepOf(d).prefix], [300, 22]);
  assert.equal(planOf(d).nets.find(n => n.key.startsWith(w[1].dom.id + ":esx"))!.prefix, 23, "ESX management: 150, room for 300, a /23");
  const cap = ok(d, [{ op: "update", id: "plan", values: { sizes: { largest: 24 } } }]).design;
  assert.equal(tepOf(cap).prefix, 23, "never smaller than today's need"); assert.ok(planOf(cap).warnings.some(x => /larger than the \/24 the plan allows/.test(x.t)));
  const small = ok(base(), [{ op: "update", id: "plan", values: { sizes: { smallest: 24 } } }]).design;
  assert.ok(planOf(small).nets.filter(n => !["up1", "up2"].includes(n.kind)).every(n => n.prefix <= 24));
  assert.match(apply(d, [{ op: "update", id: "plan", values: { sizes: { smallest: 22, largest: 26 } } }]).errors[0], /can't be smaller/);
  assert.match(apply(d, [{ op: "update", id: "plan", values: { sizes: { smallest: 31 } } }]).errors[0], /\/16 to \/29/);
  // a design saved with per-cluster host networks: typed values move to the domain's network, the first cluster's winning
  const b0 = base(), wb = walk(b0), old = JSON.parse(JSON.stringify(b0)) as Design;
  old.plan.nets = { [`${wb[1].cl.id}:esx:s1`]: { cidr: "10.10.40.0/24", vlan: 1400 }, [`${wb[0].cl.id}:up1`]: { vlan: 1499 } };
  const L = load(old, newDesign).design;
  assert.deepStrictEqual(L.plan.nets, { [`${wb[1].dom.id}:esx:s1`]: { cidr: "10.10.40.0/24", vlan: 1400 }, [`${wb[0].cl.id}:up1`]: { vlan: 1499 } });
  const lp = planOf(L).nets.find(n => n.key === `${wb[1].dom.id}:esx:s1`)!; assert.deepStrictEqual([lp.cidr, lp.vlan, lp.src], ["10.10.40.0/24", 1400, "typed"]);
  assert.deepStrictEqual(L.plan.sizes, { smallest: 27, largest: 22 });
});

test("IP plan: the VCF management network, MTUs, ToR peers at .10 and Broadcom's naming (Planning and Preparation Workbook 9.1.1)", () => {
  const d = base(), w = walk(d), P = planOf(d);
  // MTUs: 9000 for vMotion, vSAN and TEPs, 1500 for management; a TEP below 1700 is a must-fix
  const mtu = (k: string) => P.nets.find(n => n.kind === k)!.mtu;
  assert.deepStrictEqual(["vmmgmt", "vcfmgmt", "esx", "vmotion", "vsan", "tep"].map(mtu), [1500, 1500, 1500, 9000, 9000, 9000]);
  const tep = P.nets.find(n => n.kind === "tep")!;
  assert.ok(planOf(ok(d, [{ op: "update", id: "plan", values: { net: { key: tep.key, mtu: 1600 } } }]).design).warnings.some(x => x.lvl === "crit" && /1700/.test(x.t)));
  assert.match(apply(d, [{ op: "update", id: "plan", values: { net: { key: tep.key, mtu: 100 } } }]).errors.join(" "), /MTU/);
  // on VM management: no VCF management network; VCF Operations moves to VM management
  const vm = planOf(ok(d, [{ op: "update", id: "plan", values: { vcfNet: "vm" } }]).design);
  assert.ok(!vm.nets.some(n => n.kind === "vcfmgmt")); assert.equal(vm.nets.find(n => n.key === vm.addrs.find(a => a.component.startsWith("VCF Operations node"))!.net)!.kind, "vmmgmt");
  // VCF Automation adds its names and an address range
  const auto = planOf(ok(d, [{ op: "update", id: w[0].fleet.id, values: { automation: true } }]).design);
  assert.ok(auto.addrs.some(a => a.pool && /Automation/.test(a.component) && / to /.test(a.ip))); assert.ok(!P.addrs.some(a => /Automation/.test(a.component)));
  // Edge uplinks: gateway .1, Edges .2 and .3, the top-of-rack peer .10
  const e = planOf(ok(d, [{ op: "update", id: w[1].cl.id, values: { edge: true } }]).design), b = e.bgp[0];
  const up = e.nets.find(n => n.kind === "up1")!, net = parseCidr(up.cidr)!.net;
  assert.deepStrictEqual([ipNum(b.torA)! - net, ipNum(b.edges[0].split(", ")[0])! - net, ipNum(b.edges[1].split(", ")[0])! - net], [10, 2, 3]);
  // Broadcom's naming, in one operation: sfo-m01-vc01, sfo-m01-nsx01a, flt-ops01a, sfo-m01-r01-esx01
  const bd = ok(d, [{ op: "update", id: "s1", values: { code: "sfo" } }, { op: "update", id: "plan", values: { ...NAMING_PRESETS.broadcom, namesReplace: true } }]).design, B = planOf(bd);
  const fq = (c: string) => B.addrs.filter(a => a.component.startsWith(c)).map(a => a.fqdn.replace(".acme.com", ""));
  assert.deepStrictEqual(fq("vCenter for"), ["sfo-m01-vc01", "sfo-w01-vc01"]);
  assert.deepStrictEqual(fq("NSX Manager node").slice(0, 3), ["sfo-m01-nsx01a", "sfo-m01-nsx01b", "sfo-m01-nsx01c"]);
  assert.deepStrictEqual(fq("NSX Manager cluster VIP"), ["sfo-m01-nsx01"], "Auto: the workload domain shares the management NSX Manager");
  const own = planOf(ok(bd, [{ op: "update", id: w[1].dom.id, values: { nsxCfg: { mgr: "own" } } }]).design);
  assert.deepStrictEqual(own.addrs.filter(a => a.component.startsWith("NSX Manager cluster VIP")).map(a => a.fqdn.replace(".acme.com", "")), ["sfo-m01-nsx01", "sfo-w01-nsx01"]);
  assert.deepStrictEqual(fq("VCF Operations node"), ["flt-ops01a", "flt-ops01b", "flt-ops01c"]);
  assert.equal(fq("ESX host")[0], "sfo-m01-r01-esx01"); assert.equal(fq("SDDC Manager")[0], "sfo-vcf01");
  const all = B.addrs.map(a => a.fqdn).filter(Boolean); assert.equal(new Set(all).size, all.length, "no DNS name twice");
});

test("IP plan: object names as the Planning and Preparation Workbook lays them out, and Tier-0 names from them", () => {
  const d0 = base(), w = walk(d0);
  const d = ok(d0, [{ op: "update", id: "s1", values: { code: "sfo" } }, { op: "update", id: "plan", values: { ...NAMING_PRESETS.broadcom, namesReplace: true } }, { op: "update", id: w[1].cl.id, values: { edge: true } }]).design, P = planOf(d);
  const names = (dom: string, kind: string) => P.objects.filter(o => o.domain === dom && o.kind === kind).map(o => o.name);
  assert.deepStrictEqual([names("Management", "Management domain"), names("Management", "Datacenter"), names("Management", "Cluster"), names("Management", "Datastore (principal)")],
    [["sfo-m01"], ["sfo-m01-dc01"], ["sfo-m01-cl01"], ["sfo-m01-cl01-ds-vsan01"]]);
  assert.deepStrictEqual(names("Management", "Distributed port group"), ["sfo-m01-cl01-vds01-pg-esx-mgmt", "sfo-m01-cl01-vds01-pg-vm-mgmt", "sfo-m01-cl01-vds01-pg-vcf-mgmt", "sfo-m01-cl01-vds01-pg-vmotion", "sfo-m01-cl01-vds01-pg-vsan", "sfo-m01-cl01-vds01-pg-uplink01", "sfo-m01-cl01-vds01-pg-uplink02"]);
  assert.deepStrictEqual([names("WLD-01", "Edge cluster"), names("WLD-01", "Tier-0 gateway")], [["sfo-w01-ec01"], ["sfo-w01-ec01-t0-gw01"]]);
  assert.deepStrictEqual(P.bgp.map(b => b.t0), ["sfo-m01-ec01-t0-gw01", "sfo-w01-ec01-t0-gw01"], "the management domain's Edge cluster first");
  assert.ok(!names("WLD-01", "Distributed port group").some(x => /vm-mgmt|vcf-mgmt/.test(x)), "VM and VCF management live in the management domain");
  // four NICs: storage on a second switch; on VM management, no VCF management port group
  const h = walk(d)[0].cl.hostType || d.defaultHost, four = ok(d, [{ op: "update", id: h, values: { nics: 4, nicGbps: 25 } }, { op: "update", id: "plan", values: { vcfNet: "vm" } }]).design, Q = planOf(four);
  const pg = Q.objects.filter(o => o.domain === "Management" && o.kind === "Distributed port group").map(o => o.name);
  assert.ok(pg.includes("sfo-m01-cl01-vds02-pg-vsan"), pg.join(" ")); assert.ok(!pg.some(x => x.endsWith("vcf-mgmt")));
  // an NFS array as principal storage: an NFS datastore and port group
  const nfs = ok(d, [{ op: "add", kind: "array", name: "Array", protocol: "nfs3" }]).design, arr = nfs.arrays[nfs.arrays.length - 1].id;
  const N = planOf(ok(nfs, [{ op: "update", id: walk(nfs)[1].cl.id, values: { storage: arr } }]).design);
  assert.deepStrictEqual(N.objects.filter(o => o.domain === "WLD-01" && /Datastore|Distributed port group/.test(o.kind) && /nfs/.test(o.name)).map(o => o.name), ["sfo-w01-cl01-ds-nfs01", "sfo-w01-cl01-vds01-pg-nfs"]);
  // skipped: the rows stay, the names go
  const S = planOf(ok(d, [{ op: "update", id: "plan", values: { skip: true } }]).design); assert.ok(S.objects.length === P.objects.length && S.objects.every(o => !o.name));
  assert.match(apply(d, [{ op: "update", id: "plan", values: { objPattern: "{rack}-{domain}" } }]).errors.join(" "), /isn't one of/);
});

test("IP plan: skipped, the outputs keep every row with blank values", () => {
  const d = ok(base(), [{ op: "update", id: "plan", values: { skip: true } }]).design, r = run(d), L = layout(d, r), P = ipPlan(d, r, L);
  assert.ok(P.skipped && P.nets.length === 13 && P.nets.every(n => !n.cidr && !n.vlan) && P.addrs.every(a => !a.fqdn && !a.ip));
  const h = buildReport(d, r, L, "2026-12-02"), sec = h.sections.find(s => s.id === "ipplan")!;
  assert.equal(sec.blocks[0].t, "tbd"); assert.ok(sec.blocks.some(b => b.t === "table" && b.rows.length === 13));
  const sheets = workbookSheets(d, r, L), nets = sheets.find(s => s.name === "Networks and VLANs")!, ips = sheets.find(s => s.name === "IP assignments")!;
  assert.equal(nets.rows.length, 13); assert.ok(nets.rows.every(x => x[4] === "" && x[5] === "" && x[6] === ""));
  assert.ok(ips.rows.length > 20 && ips.rows.every(x => x[1] === ""));
  assert.ok(sheets.find(s => s.name === "Prerequisites")!.rows.every(x => x[1] === ""));
});

test("IP plan: a network planned after others were kept lands in its cluster's VLAN block", () => {
  const d = base(), P = planOf(d), esx = P.nets.find(n => n.kind === "esx" && n.scope.includes("wld01"))!;
  const k = ok(d, [{ op: "update", id: "plan", values: { kept: Object.fromEntries(Object.entries(P.planned).filter(([key]) => key !== esx.key)) } }]).design;
  assert.equal(planOf(k).nets.find(n => n.key === esx.key)!.vlan, esx.vlan);
});

// ---------- filling the Planning and Preparation Workbook ----------
import { ppwFields, fillPpw, setCell } from "../../vcf9/src/ppw.ts";
import { readZip, itemText, newItem, writeZip } from "../../studio/src/export/zipedit.ts";
import { zip as zipFiles } from "../../studio/src/export/zip.ts";

// a stand-in for Broadcom's workbook (which can't be in this public repo): its sheet, defined names and the cell shapes it uses
const fakePpw = async () => {
  const S = "Deploy Management Domain";
  const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Notes" sheetId="1" r:id="rId1"/><sheet name="${S}" sheetId="2" r:id="rId2"/></sheets><definedNames>
    <definedName name="input_mgmt_vc_fqdn">'${S}'!$L$196</definedName><definedName name="input_mgmt_sddc_domain">'${S}'!$L$70</definedName><definedName name="input_mgmt_vc_ip">'${S}'!$L$386</definedName>
    <definedName name="input_mgmt_az1_mgmt_vlan">'${S}'!$L$107</definedName><definedName name="mgmt_vcf_management_network_chosen">'${S}'!$L$46</definedName><definedName name="input_mgmt_az1_mgmt_mtu">'${S}'!$L$108</definedName>
    <definedName name="Some_Range">'${S}'!$A$1:$A$4</definedName></definedNames><calcPr/></workbook>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="x" Target="/xl/worksheets/sheet2.xml"/></Relationships>`;
  const sheet = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="46"><c r="J46" t="s"><v>1</v></c><c r="L46" s="22" t="s"><v>2</v></c></row><row r="70" spans="10:13"><c r="J70" t="s"><v>3</v></c><c r="M70" s="5"/></row><row r="107"><c r="L107" s="22"><f>K107</f><v>1111</v></c></row><row r="108"/><row r="196"><c r="L196" s="22"/></row><row r="400"><c r="A400"/></row></sheetData></worksheet>`;
  const z = zipFiles([{ name: "[Content_Types].xml", data: "<Types/>" }, { name: "xl/workbook.xml", data: wb }, { name: "xl/_rels/workbook.xml.rels", data: rels }, { name: "xl/worksheets/sheet1.xml", data: "<worksheet><sheetData/></worksheet>" }, { name: "xl/worksheets/sheet2.xml", data: sheet }]);
  // compress one entry, as Excel does, so reading deflated entries is covered too
  const items = readZip(z), i = items.findIndex(x => x.name === "xl/worksheets/sheet2.xml"); items[i] = await newItem(items[i], sheet); assert.equal(items[i].method, 8);
  return writeZip(items);
};

test("Planning and Preparation Workbook: values go to the cells the workbook's names point at; formulas, missing names and passwords stay out", async () => {
  const d0 = base(), w = walk(d0);
  const d = ok(d0, [{ op: "update", id: "s1", values: { code: "sfo" } }, { op: "update", id: "plan", values: { ...NAMING_PRESETS.broadcom, namesReplace: true } }, { op: "update", id: w[1].cl.id, values: { edge: true } }]).design;
  const r = run(d), L = layout(d, r), F = ppwFields(d, r, L), v = (n: string) => F.fields.find(f => f.name === n)?.value;
  // what the design gives: names, addresses, networks, the workbook's own choices
  assert.equal(v("input_mgmt_sddc_domain"), "sfo-m01"); assert.equal(v("input_mgmt_vc_fqdn"), "sfo-m01-vc01.acme.com"); assert.match(String(v("input_mgmt_vc_ip")), /^10\.10\./);
  assert.equal(v("input_mgmt_az1_host1_fqdn"), "sfo-m01-r01-esx01.acme.com"); assert.equal(v("input_mgmt_az1_vmotion_mtu"), 9000); assert.match(String(v("input_mgmt_az1_mgmt_gateway_cidr")), /^10\.10\.\d+\.\d+\/\d+$/);
  assert.equal(v("mgmt_vcf_management_network_chosen"), "Use a separate dedicated network"); assert.equal(v("mgmt_principal_storage_chosen"), "vSAN-ESA"); assert.equal(v("mgmt_cl01_vds_profile_chosen"), "Default");
  assert.equal(v("input_xreg_vrops_nodea_fqdn"), "flt-ops01a.acme.com"); assert.ok(v("input_flt_vcfms_node_pool_start_ip"));
  assert.equal(v("input_wld_ec_name"), "sfo-w01-ec01"); assert.equal(v("input_wld_tier0_name"), "sfo-w01-ec01-t0-gw01"); assert.match(String(v("input_wld_az1_tor1_peer_ip")), /\.\d+$/);
  assert.equal(String(v("input_wld_az1_en1_uplink01_interface_cidr")).split("/")[0].split(".")[3], String(+String(v("input_wld_az1_uplink01_cidr")).split("/")[0].split(".")[3] + 2));
  assert.ok(!F.fields.some(f => /password|passphrase/.test(f.name)), "never a password");
  assert.equal(new Set(F.fields.map(f => f.name)).size, F.fields.length, "each cell once");
  // skipped plan: nothing to fill
  assert.equal(ppwFields(ok(d, [{ op: "update", id: "plan", values: { skip: true } }]).design, r, L).fields.length, 0);
  // into a workbook: replaced, added to an existing row in column order, added as a new row; the formula cell kept; calculation on open
  const out = await fillPpw(await fakePpw(), [...F.fields, { name: "input_not_in_this_release", value: "x", what: "Nothing" }]);
  const S = await itemText(readZip(out.bytes).find(x => x.name === "xl/worksheets/sheet2.xml")!), W = await itemText(readZip(out.bytes).find(x => x.name === "xl/workbook.xml")!);
  assert.ok(S.includes(`<c r="L196" s="22" t="inlineStr"><is><t xml:space="preserve">sfo-m01-vc01.acme.com</t></is></c>`));
  assert.ok(S.includes(`<c r="J70" t="s"><v>3</v></c><c r="L70" t="inlineStr"><is><t xml:space="preserve">sfo-m01</t></is></c><c r="M70" s="5"/>`), "in column order");
  assert.match(S, /<row r="196">[\s\S]*<\/row><row r="386"><c r="L386"[^>]*>.*?<\/c><\/row><row r="400">/, "a new row in row order");
  assert.ok(S.includes(`<c r="L46" s="22" t="inlineStr"><is><t xml:space="preserve">Use a separate dedicated network</t></is></c>`));
  assert.ok(S.includes(`<row r="108"><c r="L108"><v>1500</v></c></row>`), "an empty row gets its cell; numbers stay numbers");
  assert.ok(S.includes(`<f>K107</f>`)); assert.ok(out.skipped.some(x => x.name === "input_mgmt_az1_mgmt_vlan" && /formula/.test(x.why)));
  assert.ok(out.skipped.some(x => x.name === "input_not_in_this_release" && /not in this release/.test(x.why)));
  assert.equal(out.filled.length, 5); assert.ok(W.includes(`<calcPr fullCalcOnLoad="1"/>`));
  // not the workbook: a clear message
  await assert.rejects(fillPpw(zipFiles([{ name: "xl/workbook.xml", data: "<workbook/>" }, { name: "xl/_rels/workbook.xml.rels", data: "<Relationships/>" }]), F.fields), /Planning and Preparation Workbook/);
  await assert.rejects(fillPpw(new Uint8Array([1, 2, 3]), F.fields), /isn't an Excel file/);
  // setCell on its own: a sheet with no rows yet
  assert.equal(setCell("<worksheet><sheetData/></worksheet>", "B2", 7), `<worksheet><sheetData><row r="2"><c r="B2"><v>7</v></c></row></sheetData></worksheet>`);
});

// Broadcom's real workbook, when a local copy is named (it can't be committed): every field this design gives finds its cell
test("Planning and Preparation Workbook: a local copy of Broadcom's workbook takes every field", { skip: !process.env.PPW_XLSX }, async () => {
  const d0 = base(), w = walk(d0), d = ok(d0, [{ op: "update", id: w[0].cl.id, values: { edge: true } }, { op: "update", id: w[1].cl.id, values: { edge: true } }, { op: "update", id: w[0].fleet.id, values: { automation: true } }]).design;
  const r = run(d), L = layout(d, r), F = ppwFields(d, r, L), out = await fillPpw(new Uint8Array(readFileSync(process.env.PPW_XLSX!)), F.fields);
  assert.deepStrictEqual(out.skipped, []); assert.equal(out.filled.length, F.fields.length); assert.ok(F.fields.length > 180);
});

// ---------- identity and access ----------
import { identityChecks, scopes } from "../../vcf9/src/identity.ts";

test("Identity and access: the broker mode, identity provider and directory, roles and break-glass, with their checks and outputs", async () => {
  const d0 = base(), w = walk(d0);
  // a new design: instance mode (Broadcom's recommendation), nothing else chosen, a note to say so
  assert.equal(d0.identity.mode, "instance"); assert.ok(identityChecks(d0).some(x => x.lvl === "info" && /no identity provider/.test(x.t)));
  // a directory: provisioning follows the provider; LDAPS on by default; one server and no LDAPS are flagged
  let d = ok(d0, [{ op: "update", id: "identity", values: { idp: "adldap" } }]).design;
  assert.equal(d.identity.provisioning, "directory"); assert.ok(d.identity.dir.ldaps && d.identity.dir.port === 636);
  d = ok(d, [{ op: "update", id: "identity", values: { dir: { dc1: "ad01.acme.com", ldaps: false } } }]).design;
  assert.equal(d.identity.dir.port, 389, "LDAP's port follows"); const c1 = identityChecks(d).map(x => x.t).join(" | ");
  assert.match(c1, /only one directory server/); assert.match(c1, /isn't encrypted/);
  assert.match(apply(d, [{ op: "update", id: "identity", values: { provisioning: "scim" } }]).errors.join(" "), /isn't a provisioning method/);
  assert.match(apply(d, [{ op: "update", id: "identity", values: { dir: { dc1: "not a host!" } } }]).errors.join(" "), /not a host name/);
  // roles: a starter set, a scope per domain, a removed domain flagged, and one fleet-wide admin group expected
  d = ok(d, [{ op: "add", kind: "role", starter: true }]).design; assert.deepStrictEqual(d.identity.roles.map(x => x.access), ["admin", "operator", "readonly"]);
  assert.ok(!identityChecks(d).some(x => /administrator access to every fleet/.test(x.t)));
  d = ok(d, [{ op: "update", id: d.identity.roles[0].id, values: { scope: w[1].dom.id } }, { op: "add", kind: "role", group: "wld-ops", scope: w[1].dom.id, access: "operator" }]).design;
  assert.ok(identityChecks(d).some(x => /administrator access to every fleet/.test(x.t)));
  assert.ok(scopes(d).some(x => x[0] === w[1].dom.id && x[1] === "WLD-01"));
  const gone = ok(d, [{ op: "remove", id: w[1].dom.id }]).design; assert.ok(identityChecks(gone).some(x => /part of the design that's gone/.test(x.t)));
  const rid = d.identity.roles[3].id; assert.equal(ok(d, [{ op: "remove", id: rid }]).design.identity.roles.length, 3);
  assert.match(apply(d, [{ op: "add", kind: "role", scope: "nope" }]).errors.join(" "), /No scope/);
  // embedded: lab use; the broker's own address leaves the IP plan
  const em = ok(d, [{ op: "update", id: "identity", values: { mode: "embedded" } }]).design;
  assert.ok(identityChecks(em).some(x => /labs and proofs of concept/.test(x.t)));
  assert.ok(planOf(d).addrs.some(a => a.comp === "idb")); assert.ok(!planOf(em).addrs.some(a => a.comp === "idb"));
  // the checks reach the design's checks; the document and workbook carry the section, never a password
  d = ok(d, [{ op: "update", id: "identity", values: { breakGlass: { holder: "On-call lead", rotationDays: 90 }, dir: { baseDn: "DC=acme,DC=com", bindUser: "CN=svc,DC=acme,DC=com", ldaps: true } } }]).design;
  const r = run(d), L = layout(d, r); assert.ok(r.warnings.some(x => /Identity and access/.test(x.t)));
  const h = buildReport(d, r, L, "2026-12-02"), s = h.sections.find(x => x.id === "identity")!;
  assert.match(JSON.stringify(s), /Active Directory over LDAP/); assert.match(JSON.stringify(s), /LDAPS, port 636/); assert.match(JSON.stringify(s), /every 90 days/);
  const sheets = workbookSheets(d, r, L); assert.equal(sheets.find(x => x.name === "Roles")!.rows.length, 4);
  // the workbook: the directory goes to Deploy Fleet Management Day-N
  const F = ppwFields(d, r, L), v = (n: string) => F.fields.find(f => f.name === n)?.value;
  assert.deepStrictEqual([v("flt_vidb_chosen"), v("flt_vidb_identity_provider_chosen"), v("input_flt_vidb_primary_domain_controller"), v("input_flt_vidb_primary_domain_controller_port"), v("flt_vidb_encrypted_connection_chosen"), v("input_flt_vidb_base_dn")],
    ["Include", "AD/LDAP", "ad01.acme.com", 636, "Selected", "DC=acme,DC=com"]);
  const okta = ok(d, [{ op: "update", id: "identity", values: { idp: "okta" } }]).design, Fo = ppwFields(okta, r, L);
  assert.equal(okta.identity.provisioning, ""); assert.ok(!Fo.fields.some(f => f.name.startsWith("input_flt_vidb_primary"))); assert.ok(Fo.notes.some(t => /AD and OpenLDAP only/.test(t)));
  // an older design file without identity loads with the defaults
  const old = JSON.parse(JSON.stringify(d0)); delete old.identity; assert.equal(load(old, newDesign).design.identity.mode, "instance");
});

// ---------- NSX ----------
import { nsxChecks, edgeOf, connOf, nsxMgrOf } from "../../vcf9/src/nsx.ts";

test("NSX: connectivity per domain, Edge clusters' nodes, size and Tier-0, their checks, sizing, IP plan and outputs", () => {
  const d0 = base(), w = walk(d0), wd = w[1].dom.id, wc = w[1].cl.id;
  // a new design: the management domain's Edges, and the workload domain (on the management NSX Manager) uses them
  const C0 = connOf(w[1].fleet, w[1].dom); assert.deepStrictEqual([C0.conn, C0.via?.id, C0.connAuto], ["centralized", w[0].dom.id, true]);
  assert.ok(!nsxChecks(d0).some(x => x.lvl !== "info"), nsxChecks(d0).map(x => x.t).join(" | "));
  // no Edge cluster anywhere: the workload domain has no north/south path, which the checks say
  const none = ok(d0, [{ op: "update", id: w[0].cl.id, values: { edge: false } }]).design, N0 = walk(none)[1];
  assert.equal(connOf(N0.fleet, N0.dom).conn, ""); assert.ok(nsxChecks(none).some(x => x.lvl === "warn" && /WLD-01: no north\/south path/.test(x.t)));
  let d = ok(d0, [{ op: "update", id: wc, values: { edge: true } }]).design; const W = walk(d)[1];
  assert.equal(connOf(W.fleet, W.dom).conn, "centralized"); assert.deepStrictEqual(edgeOf(W.fleet, W.cl), { nodes: 2, size: "medium", t0: "aa", sizeAuto: true, sizeWhy: "medium" });
  // the Edge VMs count against their cluster: two medium Edges are 8 vCPU of management load
  const before = run(d0).clusters.find(c => c.id === wc)!, after = run(d).clusters.find(c => c.id === wc)!;
  assert.equal(Math.round(after.mgmt.vcpu - before.mgmt.vcpu), 8); assert.ok(after.vms <= before.vms);
  // VCF Automation: large Edges and an active/standby transit gateway by default; medium Edges then flagged
  const auto = ok(d, [{ op: "update", id: W.fleet.id, values: { automation: true } }]).design, A = walk(auto)[1];
  assert.equal(edgeOf(A.fleet, A.cl).size, "large"); assert.equal(connOf(A.fleet, A.dom).tgwHa, "as");
  assert.ok(nsxChecks(ok(auto, [{ op: "update", id: wc, values: { edgeCfg: { size: "medium" } } }]).design).some(x => /RCMD-CFG-022/.test(x.t)));
  assert.ok(nsxChecks(ok(auto, [{ op: "update", id: wd, values: { nsxCfg: { tgwHa: "aa" } } }]).design).some(x => x.lvl === "crit" && /active\/standby/.test(x.t)));
  // more Edge nodes: more addresses, a bigger Edge TEP pool, the BGP rows list each; active/standby stops at two
  const four = ok(d, [{ op: "update", id: wc, values: { edgeCfg: { nodes: 4 } } }]).design, P4 = planOf(four);
  assert.equal(P4.addrs.filter(a => a.comp === "edge" && a.owner === wc).length, 4); assert.equal(P4.nets.find(n => n.key === `${wc}:etep`)!.need, 8); assert.equal(P4.bgp.find(b => b.clusterId === wc)!.edges.length, 4);
  assert.ok(nsxChecks(ok(four, [{ op: "update", id: wc, values: { edgeCfg: { t0: "as" } } }]).design).some(x => x.lvl === "crit" && /runs on 2 Edge nodes, not 4/.test(x.t)));
  assert.match(apply(d, [{ op: "update", id: wc, values: { edgeCfg: { nodes: 9 } } }]).errors.join(" "), /2 to 8/);
  // centralized without an Edge cluster is a must-fix; distributed adds the transit gateway's external VLAN to the IP plan
  assert.ok(nsxChecks(ok(d0, [{ op: "update", id: wd, values: { nsxCfg: { conn: "centralized" } } }]).design).some(x => x.lvl === "crit" && /needs an NSX Edge cluster/.test(x.t)));
  const dist = ok(d0, [{ op: "update", id: wd, values: { nsxCfg: { conn: "distributed", ext: "10.50.0.0/25", priv: "172.16.0.0/16" } } }]).design, PD = planOf(dist);
  const g = PD.nets.find(n => n.kind === "dtgw")!; assert.ok(g && g.cidr.endsWith("/24") && g.vlan, "a planned /24 with a VLAN");
  assert.ok(nsxChecks(dist).some(x => /smaller than the \/24/.test(x.t)));
  assert.match(apply(d0, [{ op: "update", id: wd, values: { nsxCfg: { ext: "10.50.0.1/24" } } }]).errors.join(" "), /host bits/);
  // the default plan is unchanged by the NSX card: no transit gateway network until distributed is chosen
  assert.ok(!planOf(d0).nets.some(n => n.kind === "dtgw"));
  // outputs: a section, sheets, workbook cells, object names for the IP blocks
  const r = run(dist), L = layout(dist, r), h = buildReport(dist, r, L, "2026-12-02");
  assert.match(JSON.stringify(h.sections.find(s => s.id === "nsx")), /Distributed \(no Edges\)/);
  assert.ok(planOf(dist).objects.some(o => o.kind === "VPC external IP block"));
  const F = ppwFields(dist, r, L), v = (n: string) => F.fields.find(f => f.name === n)?.value;
  assert.deepStrictEqual([v("wld_bgp_chosen"), v("input_wld_vpc_ext_ip_blocks_cidr"), v("input_wld_vpc_transit_gateway_ip_blocks_cidr"), v("input_wld_az1_dtgw_vlan")], ["Distributed Connectivity", "10.50.0.0/25", "172.16.0.0/16", g.vlan]);
  const re = run(four), Fe = ppwFields(four, re, layout(four, re)), ve = (n: string) => Fe.fields.find(f => f.name === n)?.value;
  assert.deepStrictEqual([ve("wld_ec_formfactor_chosen"), ve("wld_tier0_ha_chosen")], ["Medium", "Active Active"]); assert.ok(Fe.notes.some(t => /4 Edge nodes/.test(t)));
});

test("NSX Manager per workload domain: the management domain's (Auto), its own, or another's; Edges shared on one NSX Manager", () => {
  let d = base(); const w = walk(d);
  d = ok(d, [{ op: "update", id: w[1].cl.id, values: { hosts: 70 } }, { op: "add", kind: "domain", to: w[0].inst.id, hosts: 70 }]).design;
  const W = walk(d), m = W[0].dom, w1 = W[1].dom, w2 = W[2].dom, f = W[0].fleet;
  const items = (x: Design) => run(x).clusters[0].mgmt.items.map(i => i.name).join(" | ");
  // Auto: both on the management NSX Manager, using its Edges; a note that its upgrades reach every domain on it
  assert.doesNotMatch(items(d), /WLD-0\d: NSX Manager/); assert.deepStrictEqual([nsxMgrOf(f, w1).mode, nsxMgrOf(f, w1).auto, connOf(f, w2).via?.id], ["mgmt", true, m.id]);
  assert.ok(nsxChecks(d).some(x => x.lvl === "info" && /WLD-02 shares? Management's NSX Manager.*upgrades and patches/.test(x.t)));
  // WLD-01 its own (sized for itself and WLD-02 joining it: 140 hosts, large), WLD-02 joins it: one more NSX Manager, not two
  const j = ok(d, [{ op: "update", id: w1.id, values: { nsxCfg: { mgr: "own" } } }, { op: "update", id: w2.id, values: { nsxCfg: { mgr: w1.id } } }]).design, J = walk(j)[0].fleet;
  assert.match(items(j), /WLD-01: NSX Manager \(large\) × 3/); assert.doesNotMatch(items(j), /WLD-02: NSX Manager/);
  assert.deepStrictEqual([nsxMgrOf(J, walk(j)[2].dom).mode, nsxMgrOf(J, walk(j)[2].dom).root.id], ["join", w1.id]);
  // its own NSX Manager and no Edges: WLD-01 and WLD-02 have no north/south path (the management Edges are on another NSX Manager)
  assert.ok(nsxChecks(j).some(x => x.lvl === "warn" && /WLD-02: no north\/south path/.test(x.t)));
  // an Edge cluster in WLD-01: WLD-02 uses it (Auto), and the IP plan adds no Edge networks or BGP rows for WLD-02
  const je = ok(j, [{ op: "update", id: walk(j)[1].cl.id, values: { edge: true } }]).design, JE = walk(je);
  assert.equal(connOf(JE[0].fleet, JE[2].dom).via?.id, w1.id); const PE = planOf(je);
  assert.equal(PE.bgp.length, 2); assert.ok(!PE.nets.some(n => n.key.startsWith(JE[2].cl.id + ":")));
  // a choice that stops working is flagged: Edges of a domain on another NSX Manager, an NSX Manager that's no longer its own
  assert.ok(nsxChecks(ok(je, [{ op: "update", id: w2.id, values: { nsxCfg: { conn: `via:${m.id}` } } }]).design).some(x => x.lvl === "crit" && /no longer on its NSX Manager/.test(x.t)));
  const lost = ok(je, [{ op: "update", id: w1.id, values: { nsxCfg: { mgr: "" } } }]).design;
  assert.ok(nsxChecks(lost).some(x => x.lvl === "warn" && /WLD-02: the NSX Manager it was set to join/.test(x.t))); assert.equal(nsxMgrOf(walk(lost)[0].fleet, walk(lost)[2].dom).root.id, m.id);
  // operations refuse what VCF doesn't do
  assert.match(apply(d, [{ op: "update", id: m.id, values: { nsxCfg: { mgr: "own" } } }]).errors[0], /management domain has its own/);
  assert.match(apply(d, [{ op: "update", id: w2.id, values: { nsxCfg: { mgr: "d999" } } }]).errors[0], /NSX Manager/);
  assert.match(apply(d, [{ op: "update", id: w2.id, values: { nsxCfg: { conn: "via:d999" } } }]).errors[0], /same instance/);
  // the card: an NSX Manager choice per workload domain, connectivity through any domain's Edges on it, and each Edge cluster's ASNs
  const lib: PolicyLib = { list: () => [], assign: () => null }, html = CARDS.find(c => c.id === "nsx")!.render({ d: je, r: run(je), lib });
  assert.match(html, new RegExp(`data-id="${w2.id}" data-key="nsxCfg.mgr"`)); assert.match(html, /<option value="own"[^>]*>Its own<\/option>/); assert.match(html, /<option value="via:[^"]+">WLD-01&#39;s Edges<\/option>/);
  assert.match(html, /data-key="asn.nsx"/); assert.match(html, /data-key="bgp" data-t="bgp" data-cl="[^"]+" data-f="peerAsn"/); assert.match(html, /Also used by WLD-02/);
  assert.doesNotMatch(CARDS.find(c => c.id === "ipplan")!.render({ d: je, r: run(je), lib }), /data-key="bgp"|data-key="asn\./, "the IP and DNS plan shows BGP, the NSX card and Sites set it");
  // outputs: the document names each domain's NSX Manager and Edges; the workbook marks WLD-02 as joining and leaves its Edges out
  const r = run(je), L = layout(je, r), nsx = JSON.stringify(buildReport(je, r, L, "2026-12-02").sections.find(s => s.id === "nsx"));
  assert.match(nsx, /"WLD-02","WLD-01's","Centralized \(WLD-01's Edges\)"/);
  const F = ppwFields(ok(je, [{ op: "update", id: "plan", values: { ppwWld: w2.id } }]).design, r, L), v = (n: string) => F.fields.find(x => x.name === n)?.value;
  assert.deepStrictEqual([v("wld_cl01_nsxt_deployent_type_chosen"), v("wld_bf_nsx_join_manager_chosen"), v("input_wld_nsxt_vip_fqdn"), v("input_wld_ec_name")], ["Join existing NSX Manager instance", "Join existing NSX Manager Instance", undefined, undefined]);
  assert.ok(F.notes.some(t => /WLD-02 joins WLD-01's NSX Manager/.test(t)) && F.notes.some(t => /uses WLD-01's Edge clusters/.test(t)));
  // a new design's first instance and every added one run Edges in the management domain; saved designs keep what they had
  const ni = ok(newDesign(), [{ op: "add", kind: "instance", to: newDesign().fleets[0].id }]).design;
  assert.ok(ni.fleets[0].instances.every(i => i.domains[0].clusters[0].edge === true));
  const saved = JSON.parse(JSON.stringify(newDesign())) as Design; delete saved.fleets[0].instances[0].domains[0].clusters[0].edge;
  assert.equal(load(saved, newDesign).design.fleets[0].instances[0].domains[0].clusters[0].edge, undefined);
});

test("Network drawing: each rack's ToR pair has two lines to its first cluster; the clusters below aren't wired again", () => {
  const two = newDesign(), three = ok(two, [{ op: "add", kind: "cluster", to: walk(two)[1].dom.id, hosts: 4 }]).design;
  const lines = (x: Design) => (netSvg(layout(x, run(x)), PRINT).match(/<line /g) || []).length;
  assert.equal(layout(three, run(three)).sites[0].racks[0].segs.length, 3); assert.equal(lines(three), lines(two), "a third cluster in the rack adds no lines");
});

test("Planning and Preparation Workbook: a stretched cluster's second site and witness, more racks, and the workload domain to fill", () => {
  let d = base(); d = ok(d, [{ op: "add", kind: "site", name: "B" }, { op: "add", kind: "site", witness: true }]).design;
  const s2 = d.sites[1].id, ws = d.sites[2].id, w = walk(d);
  d = ok(d, [{ op: "update", id: s2, values: { block: "10.20.0.0/16" } }, { op: "update", id: ws, values: { block: "10.30.0.0/24" } },
    { op: "update", id: w[0].cl.id, values: { stretched: true, hosts: 8 } }, { op: "add", kind: "domain", to: w[0].inst.id, hosts: 30 }, { op: "update", id: "network", values: { topology: "l3", hostsPerRack: 12 } }]).design;
  const W = walk(d), r = run(d), L = layout(d, r), F = ppwFields(d, r, L), v = (n: string) => F.fields.find(f => f.name === n)?.value;
  // AZ2: the second site's networks in the workbook's split layout, its hosts, the witness
  assert.equal(v("mgmt_stretched_cluster_chosen"), "Include"); assert.match(String(v("input_mgmt_az2_mgmt_cidr")), /^10\.20\./); assert.match(String(v("input_mgmt_az2_vsan_network")), /^10\.20\.\d+\.\d+$/);
  assert.match(String(v("input_mgmt_az2_vsan_mask")), /^255\.255\.255\.\d+$/); assert.ok(v("input_mgmt_az2_host4_fqdn") && !v("input_mgmt_az2_host5_fqdn"), "four hosts at each site");
  assert.match(String(v("input_mgmt_witnessaz_mgmt_cidr")), /^10\.30\.0\./); assert.ok(v("input_mgmt_witness_fqdn") && v("input_mgmt_witness_ip"));
  // the first workload domain by default; a chosen one with 30 hosts over several racks: one set of networks across them (a cluster's
  // hosts share one network), so the workbook's Additional Racks sheet stays empty
  assert.equal(v("input_wld_sddc_domain"), "acme-nyc-w01"); assert.ok(F.notes.some(t => /hold WLD-01\. For WLD-02/.test(t)));
  const W2 = W.find(x => x.dom.kind === "wld" && x.dom !== W[1].dom)!.dom.id;
  const d2 = ok(d, [{ op: "update", id: "plan", values: { ppwWld: W2 } }]).design, F2 = ppwFields(d2, run(d2), layout(d2, run(d2))), v2 = (n: string) => F2.fields.find(f => f.name === n)?.value;
  const P2 = planOf(d2), en = P2.nets.filter(n => n.kind === "esx" && n.key.startsWith(W2 + ":")); assert.equal(en.length, 1); assert.match(en[0].rack, / \+ .* \+ /, "three racks");
  assert.ok(P2.warnings.some(x => /spans .*must reach each of those racks/.test(x.t)));
  assert.equal(v2("input_wld_sddc_domain"), "acme-nyc-w02"); assert.ok(v2("input_wld_az1_host16_fqdn") && !v2("input_wld_az1_rack2_mgmt_cidr"));
  assert.ok(F2.notes.some(t => /the workbook lists 16 hosts; the other 14/.test(t)));
  assert.match(apply(d, [{ op: "update", id: "plan", values: { ppwWld: W[0].dom.id } }]).errors.join(" "), /No workload domain/);
  assert.equal(new Set(F2.fields.map(f => f.name)).size, F2.fields.length, "each cell once");
});

// ---------- VCF Installer spec ----------
import { installerSpec } from "../../vcf9/src/installer.ts";

test("VCF Installer spec: the management domain as the installer API's SddcSpec, without a single password", () => {
  const d0 = base(), w = walk(d0);
  const d = ok(d0, [{ op: "update", id: "s1", values: { code: "sfo" } }, { op: "update", id: "plan", values: { ...NAMING_PRESETS.broadcom, namesReplace: true } }, { op: "update", id: w[0].fleet.id, values: { automation: true } }]).design;
  const r = run(d), L = layout(d, r), X = installerSpec(d, r, L), S = X.spec as Record<string, any>;
  // the API's required parts, and the names the design gives
  for (const k of ["sddcId", "vcenterSpec", "networkSpecs", "dnsSpec"]) assert.ok(S[k], k);
  assert.equal(S.sddcId, "sfo-m01"); assert.match(S.sddcId, /^[a-zA-Z0-9-]{3,20}$/); assert.equal(S.workflowType, "VCF");
  assert.equal(S.vcenterSpec.vcenterHostname, "sfo-m01-vc01.acme.com"); assert.deepStrictEqual(S.clusterSpec, { datacenterName: "sfo-m01-dc01", clusterName: "sfo-m01-cl01" });
  assert.deepStrictEqual(S.hostSpecs.map((h: any) => h.hostname), ["sfo-m01-r01-esx01", "sfo-m01-r01-esx02", "sfo-m01-r01-esx03", "sfo-m01-r01-esx04"], "host names without the DNS domain");
  assert.deepStrictEqual(S.networkSpecs.map((n: any) => n.networkType), ["MANAGEMENT", "VM_MANAGEMENT", "FLEET_MANAGEMENT", "VMOTION", "VSAN"]);
  const vmo = S.networkSpecs.find((n: any) => n.networkType === "VMOTION"); assert.equal(vmo.mtu, 9000); assert.ok(vmo.includeIpAddressRanges[0].startIpAddress); assert.equal(vmo.portGroupKey, "sfo-m01-cl01-vds01-pg-vmotion");
  assert.equal(S.dvsSpecs[0].dvsName, "sfo-m01-cl01-vds01"); assert.deepStrictEqual(S.dvsSpecs[0].vmnicsToUplinks.map((x: any) => x.id), ["vmnic0", "vmnic1"]);
  assert.equal(S.nsxtSpec.nsxtManagers.length, 3); assert.equal(S.nsxtSpec.vipFqdn, "sfo-m01-nsx01.acme.com"); assert.ok(S.nsxtSpec.transportVlanId > 0);
  assert.deepStrictEqual(S.vcfOperationsSpec.nodes.map((n: any) => n.type), ["master", "replica", "data"]);
  assert.ok(S.vspClusterSpec.ipv4Pool.ipRange.startIpAddress && S.vspClusterSpec.fleetFqdn && S.vspClusterSpec.instanceFqdn);
  assert.equal(S.vcfAutomationSpec.ipPool.length, 5); assert.equal(S.vcfAutomationSpec.internalClusterCidr, "240.0.0.0/15");
  assert.equal(S.vcfManagementComponentsInfrastructureSpec.xRegionNetwork.networkName, "sfo-m01-cl01-vds01-pg-vcf-mgmt");
  assert.ok(!/password/i.test(JSON.stringify(S)), "no password anywhere"); assert.ok(X.notes.some(t => /root passwords/.test(t)));
  // VCF management on VM management: no fleet management network; an embedded broker: no vidbSpec; distributed connectivity: the VPC spec
  const v2 = ok(d, [{ op: "update", id: "plan", values: { vcfNet: "vm" } }, { op: "update", id: "identity", values: { mode: "embedded" } }, { op: "update", id: w[0].dom.id, values: { nsxCfg: { conn: "distributed", ext: "10.70.0.0/24", priv: "172.16.0.0/16" } } }]).design;
  const S2 = installerSpec(v2, run(v2), layout(v2, run(v2))).spec as Record<string, any>;
  assert.ok(!S2.networkSpecs.some((n: any) => n.networkType === "FLEET_MANAGEMENT") && !S2.vcfManagementComponentsInfrastructureSpec && !S2.vidbSpec);
  assert.equal(S2.nsxtSpec.vpcSpec.dtgwSpec.externalIpBlockCidr, "10.70.0.0/24"); assert.ok(S2.nsxtSpec.vpcSpec.dtgwSpec.vlan > 0);
  // a skipped plan: nothing to export
  assert.equal(installerSpec(ok(d, [{ op: "update", id: "plan", values: { skip: true } }]).design, r, L).spec, null);
});

// ---------- sites, rack picks, the drawing per site ----------
test("Sites: their own card above Fleet design, with optional DNS, NTP and first ToR ASN, used by the plan and the outputs", () => {
  let d = base(); const w = walk(d);
  d = ok(d, [{ op: "add", kind: "site", name: "Boston" }]).design; const s2 = d.sites[1].id;
  d = ok(d, [{ op: "update", id: s2, values: { block: "10.20.0.0/16", dns: "10.20.0.10", ntp: "ntp.bos.acme.com" } }, { op: "update", id: w[1].dom.id, values: { site: s2 } }, { op: "update", id: w[1].cl.id, values: { edge: true } }]).design;
  const ids = CARDS.map(c => c.id); assert.ok(ids.indexOf("sites") < ids.indexOf("storage") && ids.indexOf("storage") === ids.indexOf("fleet") - 1, "Sites, then Storage (its systems have a site), right above Fleet design");
  const lib: PolicyLib = { list: () => [], assign: () => null }, html = CARDS.find(c => c.id === "sites")!.render({ d, r: run(d), lib });
  assert.ok(html.includes(`data-id="${s2}" data-key="dns"`)); assert.match(html, /placeholder="65100"/, "Boston's ToR ASN defaults to the plan's plus 100");
  assert.match(html, /Sites and network/); assert.match(html, new RegExp(`data-id="${s2}" data-key="topology"`));
  // the plan: Boston's Edge cluster peers with Boston's ToR ASN; a set ASN wins; bad input is refused; clearing falls back
  const bos = (x: Design) => planOf(x).bgp.find(b => b.clusterId === w[1].cl.id)!;
  assert.equal(bos(d).peerAsn, 65100); assert.equal(planOf(d).bgp.find(b => b.clusterId === w[0].cl.id)!.peerAsn, 65000, "the management Edges peer at Site 1");
  assert.equal(bos(ok(d, [{ op: "update", id: s2, values: { torAsn: 64700 } }]).design).peerAsn, 64700);
  assert.match(apply(d, [{ op: "update", id: s2, values: { dns: "dns.bos.acme.com" } }]).errors.join(" "), /not an IP address/);
  assert.equal(ok(d, [{ op: "update", id: s2, values: { dns: "" } }]).design.sites[1].dns, undefined);
  // a site without servers of its own, with none in the plan either, is named in what's still needed
  const noPlan = ok(d, [{ op: "update", id: "plan", values: { dns: "" } }]).design; assert.ok(planOf(noPlan).missing.some(m => /DNS servers for Site 1/.test(m)));
  // the installer spec and the workbook take the management domain's site's servers; the document lists Boston's
  const r = run(d), L = layout(d, r); assert.deepStrictEqual((installerSpec(d, r, L).spec as any).dnsSpec.nameservers, ["10.0.0.10", "10.0.0.11"]);
  const ms = ok(d, [{ op: "update", id: "s1", values: { dns: "10.10.0.53" } }]).design, rm = run(ms);
  assert.equal(ppwFields(ms, rm, layout(ms, rm)).fields.find(f => f.name === "input_region_dns1_ip")!.value, "10.10.0.53");
  assert.match(JSON.stringify(buildReport(d, r, L, "2026-12-02").sections.find(s => s.id === "ipplan")), /DNS servers \(Boston\)","10\.20\.0\.10"/);
});

test("Racks: picked per cluster, a rack of its own, shared racks, and remote workload domains named for their managing site", () => {
  let d = flat(); const w = walk(d);
  d = ok(d, [{ op: "add", kind: "fleet" }]).design; d = ok(d, [{ op: "add", kind: "domain", to: d.fleets[1].instances[0].id, hosts: 4 }]).design;
  const W = walk(d), f2m = W.find(x => x.fi === 1 && x.dom.kind === "mgmt")!.cl.id;
  // Auto: the fleets share the site's rack; Fleet 2 with racks of its own gets its own
  assert.deepStrictEqual(layout(d, run(d)).sites[0].racks.map(k => [k.group, k.shared]), [["Fleet 1", ["Fleet 2"]]]);
  d = ok(d, [{ op: "update", id: d.fleets[1].id, values: { ownRacks: true } }]).design;
  assert.deepStrictEqual(layout(d, run(d)).sites[0].racks.map(k => k.group), ["Fleet 1", "Fleet 2"]);
  // picked: both management clusters into rack 1 (shared, said so), fleet 1's workload cluster into a rack of its own
  const p = ok(d, [{ op: "update", id: w[0].cl.id, values: { rack: 1 } }, { op: "update", id: f2m, values: { rack: 1 } }, { op: "update", id: w[1].cl.id, values: { rack: "own" } }]).design, L = layout(p, run(p)), R = L.sites[0].racks;
  assert.deepStrictEqual(R[0].segs.map(g => g.cluster), ["fl1-i1-mgmt-cl01", "fl2-i1-mgmt-cl01"]); assert.deepStrictEqual(R[0].shared, ["Fleet 2"]);
  assert.ok(L.warnings.some(x => /Rack 1 holds Fleet 1 and Fleet 2, as chosen/.test(x.t)));
  assert.ok(!R[0].segs.some(g => g.cluster === "fl2-i1-wld01-cl01"), "Auto doesn't add to a shared rack");
  assert.ok(R.some(k => k.own && k.segs[0].cluster === "fl1-i1-wld01-cl01"));
  const e = ok(d, [{ op: "update", id: w[1].cl.id, values: { rack: 4 } }]).design, Le = layout(e, run(e));
  assert.equal(Le.sites[0].racks[3].segs[0].cluster, "fl1-i1-wld01-cl01"); assert.ok(Le.warnings.some(x => /Rack 3 is empty/.test(x.t)) || Le.sites[0].racks[2].segs.length > 0);
  // too many hosts for the picked rack's room: the rest go on, with a note
  const big = ok(d, [{ op: "update", id: w[0].cl.id, values: { rack: 1 } }, { op: "update", id: w[1].cl.id, values: { rack: 1, hosts: 17 } }]).design, Lb = layout(big, run(big));
  assert.ok(Lb.warnings.some(x => /fl1-i1-wld01-cl01: 17 hosts don't fit Rack 1 \(room for 15\)/.test(x.t)), "38U: 19 2U hosts, 4 taken by the management cluster");
  assert.match(apply(d, [{ op: "update", id: w[1].cl.id, values: { rack: 99 } }]).errors.join(" "), /1 to 64/);
  assert.equal(ok(e, [{ op: "update", id: w[1].cl.id, values: { rack: "" } }]).design.fleets[0].instances[0].domains[1].clusters[0].rack, undefined, "back to Auto");
  // a workload domain at another site: its racks there, under "managed from"; a tag in Fleet design; the note on management
  let m = ok(d, [{ op: "add", kind: "site", name: "Site B" }]).design; const sb = m.sites[1].id;
  m = ok(m, [{ op: "update", id: w[1].dom.id, values: { site: sb } }, { op: "update", id: sb, values: { fdRacks: 0 } }]).design; const Lm = layout(m, run(m));
  assert.deepStrictEqual(Lm.sites[1].racks.map(k => k.group), ["Fleet 1 · managed from Site 1"]);
  assert.ok(Lm.warnings.some(x => /If Site 1 is down, its workloads keep running but can't be managed/.test(x.t)));
  const lib: PolicyLib = { list: () => [], assign: () => null }, fc = CARDS.find(c => c.id === "fleet")!.render({ d: m, r: run(m), lib });
  assert.match(fc, /remote site · managed from Site 1/); assert.match(fc, /class="fsw" style="background:#d6336c"/); assert.match(fc, /data-key="rack"/);
  // the drawing: each site its own box and fabric, joined by the inter-site line; fleet colours and their legend
  const pic = netSvg(Lm, PRINT); assert.match(pic, /inter-site links/); assert.match(pic, />Site B</); assert.match(pic, /fill="#2f9e44"/); assert.match(pic, />Fleet 2</);
  assert.deepStrictEqual(Lm.sites.map(s => s.topology), ["l3", "single"], "Site 1 has two racks (a rack per fleet), Site B one: spines only at Site 1"); assert.equal(Lm.spines, 2);
  // one fleet: no colours
  assert.doesNotMatch(netSvg(layout(newDesign(), run(newDesign())), PRINT), /#d6336c/);
});

// ---------- racks: rack units, per-site fabric, racks as fault domains ----------
test("Racks as fault domains: a new design spreads every cluster over 4 racks, management at the top; Auto takes 7 for RAID-6", () => {
  const d = newDesign(), r = run(d), L = layout(d, r), S = L.sites[0];
  assert.deepStrictEqual([S.fdRacks, S.topology, S.racks.length], [4, "l3", 4]);
  assert.ok(S.racks.every((k, i) => k.fd === i + 1 && k.segs.map(g => `${g.cluster} ${g.hosts} ${g.fd}`).join(",") === `fl1-i1-mgmt-cl01 1 ${i + 1},fl1-i1-wld01-cl01 1 ${i + 1}`), "management first in every rack");
  assert.deepStrictEqual(r.clusters.map(c => [c.fd, c.storage]), [[4, "vSAN ESA, 4 fault domains"], [4, "vSAN ESA, 4 fault domains"]]);
  // the same protection and usable capacity as without them (4 hosts: one host's rebuild reserve either way)
  const off = run(flat()), bare = (t: string) => t.replace(/ \(Auto[^)]*\)$/, ""); assert.deepStrictEqual(r.clusters.map(c => [bare(c.protection), +c.usableTiB.toFixed(3)]), off.clusters.map(c => [bare(c.protection), +c.usableTiB.toFixed(3)]));
  assert.equal(r.lic.licCores, off.lic.licCores);
  // 16 workload hosts: RAID-6 needs 6 fault domains and one to spare, so at least 7; 16 don't split evenly over 7, so Auto takes 8
  // (2 hosts in each); the 4-host management cluster has one host in each of 4 of them
  const big = ok(d, [{ op: "update", id: walk(d)[1].cl.id, values: { hosts: 16 } }]).design, rb = run(big), Lb = layout(big, rb);
  assert.equal(Lb.sites[0].fdRacks, 8); assert.deepStrictEqual(Lb.sites[0].racks.map(k => k.hosts), [3, 3, 3, 3, 2, 2, 2, 2], "evened out: management goes to the roomiest racks");
  assert.deepStrictEqual(rb.clusters.map(c => c.fd), [0, 8]); assert.match(rb.clusters[1].protection, /RAID-6/);
  assert.ok(!rb.warnings.some(w => /don't split evenly/.test(w.t)), "Auto's own choice passes its checks");
  // Auto picks the count that splits the most clusters evenly, the fewest racks on a tie
  assert.equal(evenRacks(7, [16]), 8); assert.equal(evenRacks(7, [24, 24, 8]), 8); assert.equal(evenRacks(7, [21]), 7); assert.equal(evenRacks(7, [4, 6]), 7); assert.equal(evenRacks(4, [17]), 4);
  // vSAN keeps one fault domain free to rebuild: less usable than with racks off
  assert.ok(rb.clusters[1].usableTiB < run(ok(big, [{ op: "update", id: "s1", values: { fdRacks: 0 } }]).design).clusters[1].usableTiB);
  // a typed number of racks, off, and bad input
  const five = ok(d, [{ op: "update", id: "s1", values: { fdRacks: 5 } }]).design; assert.equal(layout(five, run(five)).sites[0].racks.length, 5);
  const none = ok(d, [{ op: "update", id: "s1", values: { fdRacks: "off" } }]).design, Ln = layout(none, run(none)); assert.deepStrictEqual([Ln.sites[0].racks.length, Ln.sites[0].topology], [1, "single"]);
  assert.match(apply(d, [{ op: "update", id: "s1", values: { fdRacks: 1 } }]).errors[0], /2 to 16/);
  // the drawing: a box around the fault-domain racks, each rack's units and fault domain
  const pic = netSvg(L, PRINT); assert.match(pic, />vSAN fault domains 1–4: fl1-i1-mgmt-cl01, fl1-i1-wld01-cl01</); assert.match(pic, />4 of 38U · FD 1</);
  // the IP plan: a set of host networks in each rack for each domain (Broadcom's Additional Racks), no warning about spanning racks
  const P = ipPlan(d, r, L), esx = P.nets.filter(n => n.kind === "esx");
  assert.equal(esx.length, 8); assert.ok(!P.warnings.some(x => /must reach each of those racks/.test(x.t)));
  // a cluster pinned to a rack, or stretched, isn't spread
  const pin = ok(d, [{ op: "update", id: walk(d)[1].cl.id, values: { rack: "own" } }]).design, Lp = layout(pin, run(pin));
  assert.ok(Lp.sites[0].racks.some(k => k.own && k.segs[0].cluster === "fl1-i1-wld01-cl01" && k.segs[0].hosts === 4)); assert.equal(run(pin).clusters[1].fd, 0);
});

test("Rack units: each host type's height, each site's rack size, units kept, power and hosts per rack; saved designs keep their racks", () => {
  const d = flat(), w = walk(d);
  assert.deepStrictEqual(d.hostTypes.map(h => [h.id, h.u]), [["S", 1], ["M", 2], ["L", 2], ["MX", 1]]);
  const per = (x: Design) => layout(x, run(x)).sites[0].racks.map(k => k.hosts);
  const many = ok(d, [{ op: "update", id: w[1].cl.id, values: { hosts: 30 } }]).design;
  assert.deepStrictEqual(per(many), [15, 19], "38U: 19 2U hosts a rack; the 11 left over share the management cluster's rack");
  assert.deepStrictEqual(per(ok(many, [{ op: "update", id: w[1].cl.id, values: { hostType: "S" } }]).design), [34], "30 1U hosts and 4 2U: 38U, one rack");
  assert.deepStrictEqual(per(ok(many, [{ op: "update", id: "s1", values: { rackU: 24 } }]).design), [4, 10, 10, 10], "24U less 4: 10 2U hosts");
  assert.deepStrictEqual(per(ok(many, [{ op: "update", id: "s1", values: { powerKw: 10 } }, { op: "update", id: "M", values: { watts: 800 } }]).design), [4, 11, 11, 8], "10 kW less the rack kit's 832 W, at 800 W: 11 hosts");
  assert.deepStrictEqual(per(ok(many, [{ op: "update", id: "s1", values: { hostsPerRack: 8 } }]).design), [4, 8, 8, 8, 6]);
  assert.deepStrictEqual(per(ok(many, [{ op: "update", id: "M", values: { u: 4 } }]).design), [7, 9, 9, 9], "4U hosts: 9 a rack; the 3 left over join the management cluster");
  const pw = ok(many, [{ op: "update", id: "s1", values: { powerKw: 10 } }]).design; assert.ok(layout(pw, run(pw)).warnings.some(x => /no power figure/.test(x.t)));
  assert.match(apply(d, [{ op: "update", id: "s1", values: { rackU: 10, reservedU: 10 } }]).errors[0], /0U to 20U|no room/);
  assert.match(apply(d, [{ op: "update", id: "M", values: { u: 9 } }]).errors[0], /1U to 8U/);
  // the rack kit: what each rack holds besides servers; its units and power come off the rack
  assert.deepStrictEqual(rackOf(d.sites[0]).kept, 4, "default kit: ToR pair, management switch, patch panel");
  const fw = ok(many, [{ op: "update", id: "s1", values: { kit: { add: "fw" } } }, { op: "update", id: "s1", values: { kit: { 3: { u: 2, watts: 400 } } } }]).design;
  assert.deepStrictEqual(fw.sites[0].kit!.map(k => k.kind), ["tor", "oob", "patch", "fw"]);
  assert.deepStrictEqual([rackOf(fw.sites[0]).kept, rackOf(fw.sites[0]).kitW], [6, 832 + 400]);
  assert.deepStrictEqual(per(fw), [16, 18], "36U: 18 2U hosts a rack; the 12 left over share the management cluster's rack");
  const back = ok(fw, [{ op: "update", id: "s1", values: { kit: { reset: true } } }]).design; assert.equal(back.sites[0].kit, undefined);
  assert.deepStrictEqual(ok(fw, [{ op: "update", id: "s1", values: { kit: { remove: 3 } } }]).design.sites[0].kit!.length, 3);
  assert.match(apply(d, [{ op: "update", id: "s1", values: { kit: { add: "toaster" } } }]).errors[0], /No rack component/);
  assert.equal(ok(d, [{ op: "update", id: "s1", values: { kit: { add: "" } } }]).design.sites[0].kit, undefined, "picking the \"+ Add a component\" line changes nothing");
  assert.match(apply(d, [{ op: "update", id: "s1", values: { kit: { 0: { count: 21 } } } }]).errors[0], /0 to 20/);
  assert.match(apply(d, [{ op: "update", id: "s1", values: { rackU: 6, kit: { 0: { count: 6 } } } }]).errors[0], /no room/);
  // a site saved with units kept (before kits) keeps exactly that many units: the default kit's parts that fit, then spare units
  for (const [n, kinds] of [[4, undefined], [6, ["tor", "oob", "patch", "blank"]], [2, ["tor"]], [0, []]] as [number, string[] | undefined][]) {
    const old = JSON.parse(JSON.stringify(d)); old.sites[0].reservedU = n;
    const L2 = load(old, newDesign).design; assert.equal(L2.sites[0].reservedU, undefined); assert.deepStrictEqual(L2.sites[0].kit?.map(k => k.kind), kinds, `${n}U`);
    assert.equal(rackOf(L2.sites[0]).kept, n, `${n}U kept`);
  }
  // per-site topology: two sites, each its own
  const two = ok(d, [{ op: "add", kind: "site", name: "B" }]).design, sb = two.sites[1].id;
  const t2 = ok(two, [{ op: "update", id: w[1].dom.id, values: { site: sb } }, { op: "update", id: sb, values: { topology: "l2", fdRacks: 0 } }]).design;
  assert.deepStrictEqual(layout(t2, run(t2)).sites.map(s => s.topology), ["single", "l2"]);
  // the cards: height and power on host types
  const lib: PolicyLib = { list: () => [], assign: () => null }, hw = CARDS.find(c => c.id === "hardware")!.render({ d, r: run(d), lib });
  assert.match(hw, /data-id="M" data-key="u"/); assert.match(hw, /data-id="M" data-key="watts"/); assert.match(hw, /25 GbE · 2U/);
  // a design saved with one topology and hosts per rack for everything: each site takes them over, racks as fault domains off
  const saved = JSON.parse(JSON.stringify(newDesign())) as any; saved.network = { topology: "l3", hostsPerRack: 12, edgeRacks: false }; delete saved.sites[0].fdRacks;
  const Ld = load(saved, newDesign).design; assert.deepStrictEqual([Ld.sites[0].topology, Ld.sites[0].hostsPerRack, Ld.sites[0].fdRacks, Ld.network.topology], ["l3", 12, 0, undefined]);
  assert.equal(layout(Ld, run(Ld)).sites[0].racks.length, 1, "8 hosts in one rack, as before");
});

test("Names: fleet, instance, domain and cluster each counted from 01 in its parent; the instance in labels and DNS names", () => {
  let d = flat(); const w = walk(d);
  d = ok(d, [{ op: "add", kind: "instance", to: w[0].fleet.id }, { op: "add", kind: "fleet" }]).design;
  d = ok(d, [{ op: "add", kind: "domain", to: d.fleets[0].instances[1].id, hosts: 4 }, { op: "add", kind: "domain", to: d.fleets[0].instances[0].id, hosts: 4 }, { op: "add", kind: "domain", to: d.fleets[1].instances[0].id, hosts: 4 }]).design;
  d = ok(d, [{ op: "add", kind: "cluster", to: walk(d).find(x => x.fi === 1 && x.dom.kind === "wld")!.dom.id, hosts: 4 }]).design;
  assert.deepStrictEqual(run(d).clusters.map(c => c.name), ["fl1-i1-mgmt-cl01", "fl1-i1-wld01-cl01", "fl1-i1-wld02-cl01", "fl1-i2-mgmt-cl01", "fl1-i2-wld01-cl01", "fl2-i1-mgmt-cl01", "fl2-i1-wld01-cl01", "fl2-i1-wld01-cl02"]);
  // labels: the instance named wherever a fleet has several; a workload domain says who manages it
  const W = walk(d).filter(x => x.ci === 0), lab = W.map(x => domLabel(d, x.fleet, x.ii, x.dom));
  assert.deepStrictEqual(lab, ["Fleet 1 · Instance 1 · Management", "Fleet 1 · Instance 1 · WLD-01", "Fleet 1 · Instance 1 · WLD-02", "Fleet 1 · Instance 2 management", "Fleet 1 · Instance 2 · WLD-01", "Fleet 2 · Management", "Fleet 2 · WLD-01"]);
  // an additional instance's management domain is named after its instance, and the label doesn't say the instance twice
  const named = ok(d, [{ op: "update", id: d.fleets[0].instances[1].id, values: { name: "Dallas" } }]).design, nw = walk(named).find(x => x.ii === 1 && x.fi === 0 && x.dom.kind === "mgmt")!;
  assert.equal(domLabel(named, nw.fleet, nw.ii, nw.dom), "Fleet 1 · Dallas management");
  const lib: PolicyLib = { list: () => [], assign: () => null }, fc = CARDS.find(c => c.id === "fleet")!.render({ d, r: run(d), lib });
  assert.match(fc, /Fleet 1 · Instance 2 ·<\/span> <b class="dn">WLD-01<\/b>/); assert.match(fc, />Managed by Instance 2 management</); assert.match(fc, /data-act="tree:fold"/);
  assert.match(fc, /<details data-fold="inst:[^"]+" class="instb tnode" data-inst="[^"]+" open>/); assert.match(fc, /<details data-fold="cl:[^"]+" class="clb cw" data-cl="[^"]+" open><summary class="clh"><b>fl2-i1-wld01-cl02<\/b>/);
  // DNS names: instance 2's domains carry i2, so nothing repeats (Broadcom's naming: sfo-m01-vc01, sfo-i2-w01-vc01)
  const bd = ok(d, [{ op: "update", id: "s1", values: { block: "10.10.0.0/16", code: "sfo" } }, { op: "update", id: "plan", values: { ...NAMING_PRESETS.broadcom, namesReplace: true, domain: "acme.com" } }]).design, P = planOf(bd);
  const vc = P.addrs.filter(a => a.component.startsWith("vCenter for")).map(a => a.fqdn.replace(".acme.com", ""));
  assert.ok(["sfo-m01-vc01", "sfo-w01-vc01", "sfo-w02-vc01", "sfo-i2-m01-vc01", "sfo-i2-w01-vc01"].every(x => vc.includes(x)), vc.join(" "));
  const fq = P.addrs.map(a => a.fqdn).filter(Boolean); assert.equal(new Set(fq).size, fq.length, "no DNS name twice");
  // many clusters in one domain start folded
  const three = ok(flat(), [{ op: "add", kind: "cluster", to: walk(flat())[1].dom.id, hosts: 4 }, { op: "add", kind: "cluster", to: walk(flat())[1].dom.id, hosts: 4 }]).design;
  // and a folded cluster's fields aren't built until it's opened
  const f3 = CARDS.find(c => c.id === "fleet")!.render({ d: three, r: run(three), lib }), wc = walk(three).filter(x => x.dom.kind === "wld").map(x => x.cl.id);
  assert.equal((f3.match(/<details data-fold="cl:[^"]+" class="clb cw" data-cl="[^"]+"><summary/g) || []).length, 3); assert.ok(wc.every(id => !f3.includes(`data-clrow="${id}"`)));
  setFold(`cl:${wc[1]}`, true); const f4 = CARDS.find(c => c.id === "fleet")!.render({ d: three, r: run(three), lib }); assert.ok(f4.includes(`data-clrow="${wc[1]}"`) && !f4.includes(`data-clrow="${wc[0]}"`)); setFold(`cl:${wc[1]}`, false);
});

test("Network drawing: external storage at each site its clusters use it, Ethernet systems on the fabric, Fibre Channel on a SAN pair", () => {
  let d = newDesign(); const w = walk(d);
  d = ok(d, [{ op: "add", kind: "array", name: "PowerStore", protocol: "nfs3" }, { op: "add", kind: "array", name: "PureFA", protocol: "fc" }]).design;
  const [a1, a2] = d.arrays.map(a => a.id);
  d = ok(d, [{ op: "update", id: a1, values: { usableTiB: 200 } }, { op: "add", kind: "cluster", to: w[1].dom.id, hosts: 4, hostType: "MX" }]).design;
  const c2 = walk(d)[2].cl.id; d = ok(d, [{ op: "update", id: c2, values: { storage: a2 } }, { op: "update", id: w[1].cl.id, values: { ext: { add: a1 } } }]).design;
  const L = layout(d, run(d)), S = L.sites[0];
  assert.deepStrictEqual(S.arrays.map(a => [a.name, a.short, a.fc, a.users.map(u => `${u.role} ${u.cluster}`)]), [["PowerStore", "NFS", false, ["datastore fl1-i1-wld01-cl01"]], ["PureFA", "FC", true, ["principal fl1-i1-wld01-cl02"]]]);
  assert.ok(S.racks[0].segs.some(g => g.cluster === "fl1-i1-wld01-cl02" && g.stor === "FC" && !g.fd), "an FC cluster spreads over the racks without vSAN fault domains");
  const pic = netSvg(L, PRINT); assert.match(pic, />FC SAN A · FC SAN B</); assert.match(pic, />PowerStore</); assert.match(pic, />NFS v3 · 200 TiB usable</); assert.match(pic, />External storage</);
  assert.doesNotMatch(netSvg(layout(newDesign(), run(newDesign())), PRINT), /External storage/, "none without storage systems");
});

test("Storage per site: each system at one site, clusters pick from their own, IP data interfaces in the plan, FC ports per fabric", () => {
  let d = flat(); const w = walk(d);
  d = ok(d, [{ op: "add", kind: "site", name: "Boston" }, { op: "add", kind: "array", name: "PowerStore", protocol: "nfs3" }, { op: "add", kind: "array", name: "PureFA", protocol: "fc" }]).design;
  const s2 = d.sites[1].id, [nfs, fc] = d.arrays.map(a => a.id);
  assert.deepStrictEqual(d.arrays.map(a => a.site), ["s1", "s1"], "new systems at the first site");
  // the workload cluster on NFS at Site 1; a second cluster on FC; the checks are quiet
  d = ok(d, [{ op: "update", id: w[1].cl.id, values: { storage: nfs } }, { op: "add", kind: "cluster", to: w[1].dom.id, hosts: 4, hostType: "MX" }]).design;
  const c2 = walk(d)[2].cl.id; d = ok(d, [{ op: "update", id: c2, values: { storage: fc } }]).design;
  assert.ok(!run(d).warnings.some(x => x.lvl === "crit" && /is at/.test(x.t)));
  // the workload domain moves to Boston: its clusters' storage is at Site 1, a must-fix; Fleet design marks it, Copy makes one there
  const mv = ok(d, [{ op: "update", id: w[1].dom.id, values: { site: s2 } }]).design;
  assert.ok(run(mv).warnings.some(x => x.lvl === "crit" && /its principal storage, PowerStore, is at Site 1, and the cluster is at Boston/.test(x.t)));
  const lib: PolicyLib = { list: () => [], assign: () => null };
  assert.match(CARDS.find(c => c.id === "fleet")!.render({ d: mv, r: run(mv), lib }), /PowerStore · NFS v3 \(at Site 1\)/);
  const cp = ok(mv, [{ op: "add", kind: "array", from: nfs }]).design, copy = cp.arrays[cp.arrays.length - 1];
  assert.deepStrictEqual([copy.name, copy.protocol, copy.site], ["PowerStore", "nfs3", s2]);
  const fixed = ok(cp, [{ op: "update", id: w[1].cl.id, values: { storage: copy.id } }]).design;
  assert.ok(!run(fixed).warnings.some(x => x.lvl === "crit" && /PowerStore, is at/.test(x.t)));
  assert.match(CARDS.find(c => c.id === "storage")!.render({ d: cp, r: run(cp), lib }), /Copy to another site/);
  // IP storage: the system's 4 data interfaces sit in the IP storage network, before the hosts' pool; the network grows to hold them
  const bd = ok(d, [{ op: "update", id: "s1", values: { block: "10.10.0.0/16" } }, { op: "update", id: "plan", values: { dns: "10.0.0.10", ntp: "10.0.0.20", domain: "acme.com" } }]).design, P = planOf(bd);
  const ipn = P.nets.find(n => n.kind === "ipstor")!; assert.equal(ipn.need, 8);
  const di = P.addrs.filter(a => a.comp === "stordata"); assert.equal(di.length, 4); assert.ok(di.every(a => a.net === ipn.key && /^10\.10\./.test(a.ip)));
  const pool = P.addrs.find(a => a.pool && a.net === ipn.key)!; assert.ok(ipNum(pool.ip.split(" to ")[0])! > ipNum(di[3].ip)!, "the hosts' pool starts after them");
  // Fibre Channel: ports per fabric from each host's HBAs (2 by default) and the system's ports (4: 2 per fabric); no IP networks
  const L = layout(d, run(d)); assert.deepStrictEqual(L.sites[0].san, { hosts: 4, storage: 2 });
  assert.match(netSvg(L, PRINT), />6 ports per fabric \(hosts 4, storage 2\)</);
  assert.deepStrictEqual(layout(ok(d, [{ op: "update", id: "MX", values: { hba: 4 } }]).design, run(d)).sites[0].san, { hosts: 8, storage: 2 });
  // the document: each system's site and connection, and what the storage team prepares
  const h = JSON.stringify(buildReport(bd, run(bd), layout(bd, run(bd)), "2026-12-02"));
  assert.match(h, /"PureFA","Site 1","VMFS on Fibre Channel","FC SAN A and B, 4 ports"/); assert.match(h, /Zoning on fabrics A and B/); assert.match(h, /NFS v3 uses one path per datastore/);
  // a design saved before systems had a site: each takes its first cluster's site
  const saved = JSON.parse(JSON.stringify(mv)) as Design; saved.arrays.forEach(a => delete a.site);
  assert.deepStrictEqual(load(saved, newDesign).design.arrays.map(a => a.site), [s2, s2]);
  assert.match(apply(d, [{ op: "update", id: nfs, values: { site: "s99" } }]).errors[0], /No site/);
});

// ---------- performance ----------
/** A large design: 2 sites, 2 fleets (one with two instances), 8 workload domains of 3 clusters each, NFS and FC storage. */
function bigDesign() {
  let d = newDesign();
  const A = (ops: Op[]) => { const a = ok(d, ops); d = a.design; return a; };
  A([{ op: "add", kind: "site", name: "Boston" }, { op: "update", id: "s1", values: { block: "10.10.0.0/16", code: "nyc" } }, { op: "update", id: "plan", values: { dns: "10.0.0.10", ntp: "10.0.0.20", domain: "acme.com", customer: "acme" } }]);
  A([{ op: "update", id: d.sites[1].id, values: { block: "10.20.0.0/16", code: "bos" } }, { op: "add", kind: "array", name: "PowerStore", protocol: "nfs3" }, { op: "add", kind: "array", name: "PureFA", protocol: "fc" }]);
  A([{ op: "add", kind: "instance", to: d.fleets[0].id }, { op: "add", kind: "fleet" }]);
  for (const [i, inst] of d.fleets.flatMap(f => f.instances).entries()) for (let k = 0; k < (i === 0 ? 3 : 2); k++) {
    const id = A([{ op: "add", kind: "domain", to: inst.id, hosts: 8 }]).added[0];
    A([{ op: "add", kind: "cluster", to: id, hosts: 6 }, { op: "add", kind: "cluster", to: id, hosts: 4, hostType: "MX" }]);
  }
  return d;
}

test("Performance: a change to a large design is worked out and drawn as text well within budget; each stage runs once per change", () => {
  const d0 = bigDesign(), lib: PolicyLib = { list: () => [], assign: () => null };
  assert.equal(walk(d0).length, 25);
  // the rack layout and IP plan are worked out once per change and shared (the same object back)
  const r0 = run(d0), L0 = layout(d0, r0); assert.equal(layout(d0, r0), L0); assert.equal(planOf2(d0, r0, L0), planOf2(d0, r0, L0));
  // one change end to end, as the page does it: apply, size, lay out, plan, and every card and panel as HTML
  const cl = walk(d0)[1].cl.id, times: number[] = [];
  for (let i = 0; i < 7; i++) {
    const t = performance.now(), d = apply(d0, [{ op: "update", id: cl, values: { hosts: 5 + i } }]).design, r = run(d), v = { d, r, lib };
    for (const c of CARDS) c.render(v); for (const p of PANELS) p.render(v);
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  // a generous budget for shared CI machines (about 30 ms on a laptop); it catches work that grows out of hand, not small drift
  assert.ok(times[3] < 400, `a change took ${Math.round(times[3])} ms`);
  // folded sections and long tables aren't built: the IP plan card holds no network rows until Networks is opened, then a window of them
  const v = { d: d0, r: r0, lib }, ip = CARDS.find(c => c.id === "ipplan")!;
  assert.ok(!ip.render(v).includes('data-key="net"'));
  setFold("ipplan:nets", true); const rows = (ip.render(v).match(/<tr data-row=/g) || []).length; setFold("ipplan:nets", false);
  assert.ok(rows > 10 && rows <= 2 * VBUF, `${rows} network rows drawn of ${planOf2(d0, r0, L0).nets.length}`);
});

test("Racks: fault-domain racks are shared by the instances and fleets at a site; racks of its own gives an instance its own set", () => {
  let d = newDesign(); d = ok(d, [{ op: "add", kind: "instance", to: d.fleets[0].id }, { op: "add", kind: "fleet" }]).design;
  const S = layout(d, run(d)).sites[0];
  assert.equal(S.racks.length, 4, "one set of four fault-domain racks for all of them");
  assert.ok(S.racks.every(k => k.fdSet === S.racks[0].fdSet && (k.shared || []).length === 2), "each rack holds all three");
  d = ok(d, [{ op: "update", id: d.fleets[0].instances[1].id, values: { ownRacks: true } }]).design;
  const T = layout(d, run(d)).sites[0]; assert.equal(T.racks.length, 8); assert.equal(new Set(T.racks.map(k => k.fdSet)).size, 2);
});

test("hostsFor: the engine's own host count for a workload on a cluster, agreeing with its VMs-that-fit", async () => {
  const { hostsFor } = await import("../../vcf9/src/engine.ts");
  const d = newDesign(), r = run(d), c = r.clusters.find(x => x.kind === "wld")!, a = d.avgVm;
  const at = (n: number) => hostsFor(r, c.id, { vms: n, vcpu: n * a.vcpu, ramGiB: n * a.ram, usedTiB: n * a.stor / 1024 })!;
  assert.ok(at(c.vms).hosts <= c.hosts, `${c.vms} VMs fit its ${c.hosts} hosts`);
  assert.ok(at(c.vms * 3).hosts > c.hosts, "three times as many need more hosts");
  assert.ok(at(0).hosts >= at(0).floor && at(0).hosts >= 3);
  assert.ok(["CPU", "RAM", "Storage", "Minimum"].includes(at(c.vms * 3).limiter));
  assert.equal(hostsFor(r, "nope", { vms: 1, vcpu: 1, ramGiB: 1, usedTiB: 0 }), null);
});

test("Racks fill without gaps (David's five-site design, 4 Dec): own fault domains share racks, the spread evens out, no empty racks", () => {
  // Omaha: 8 workload clusters (two with 4 fault domains of their own), racks as fault domains Auto; UK: two 22-host clusters, racks off
  let d = flat(); const f = d.fleets[0], inst = f.instances[0];
  d = ok(d, [{ op: "update", id: "s1", values: { name: "Omaha", fdRacks: "auto" } }, { op: "add", kind: "site", name: "UK" }]).design;
  const uk = d.sites[1].id; d = ok(d, [{ op: "update", id: uk, values: { fdRacks: 0 } }]).design;
  const om = inst.domains[1].id;
  d = ok(d, [{ op: "update", id: inst.domains[1].clusters[0].id, values: { hosts: 24, fd: 4 } }, ...Array.from({ length: 6 }, () => ({ op: "add" as const, kind: "cluster" as const, to: om, hosts: 24 })), { op: "add", kind: "cluster", to: om, hosts: 8 },
    { op: "add", kind: "domain", to: inst.id, hosts: 22 }]).design;
  const w = walk(d), c2 = w.filter(x => x.dom.id === om)[1].cl.id, ukDom = d.fleets[0].instances[0].domains[2];
  d = ok(d, [{ op: "update", id: c2, values: { fd: 4 } }, { op: "update", id: ukDom.id, values: { site: uk } }, { op: "add", kind: "cluster", to: ukDom.id, hosts: 22 }]).design;
  const L = layout(d, run(d)), O = L.sites[0], U = L.sites[1];
  assert.ok(!O.racks.some(k => !k.segs.length), "no empty racks");
  // Auto: at least 7 for RAID-6; 24 and 8 hosts split evenly over 8, so 8 (4 December: 7, with 24 hosts uneven over them)
  assert.equal(O.fdRacks, 8); assert.equal(O.racks.length, 12, "8 fault-domain racks for the site, 4 shared by the two clusters with 4 of their own (was 22)");
  assert.ok(!run(d).warnings.some(x => /don't split evenly/.test(x.t)), "no uneven split from Auto");
  const own = O.racks.filter(k => k.segs.some(g => g.fd && k.fdSet !== undefined && g.cluster.endsWith("cl01")));
  assert.equal(own.length, 4); for (const k of own) assert.equal(k.segs.length, 2, "both 4-fault-domain clusters in each of their racks");
  const spread = O.racks.filter(k => k.segs.some(g => g.kind === "mgmt")); assert.ok(spread.every(k => k.hosts >= 16 && k.hosts <= 17), "the site's fault-domain racks filled evenly");
  assert.deepEqual(U.racks.map(k => k.hosts), [19, 6, 19], "racks off: the two clusters' 3 left over share a rack (was 4 racks)");
  const off = ok(d, [{ op: "update", id: "s1", values: { fdRacks: 0 } }]).design, Lo = layout(off, run(off)).sites[0];
  assert.equal(Lo.racks.length, 11); assert.ok(Lo.racks[0].segs[0].kind === "mgmt", "management at the top left");
  for (const c of run(d).clusters) assert.ok(!c.short, `${c.name} keeps its hosts`);
});

test("DNS and NTP servers: typed naturally, at most two DNS servers (VCF's limit), two of each recommended, each site's shown in the IP plan", async () => {
  const { serverList } = await import("../../vcf9/src/ops.ts");
  assert.deepEqual(serverList("10.10.0.10 and 10.10.0.11", "dns"), ["10.10.0.10", "10.10.0.11"]);
  assert.deepEqual(serverList("10.10.0.12; ntp-and-time.acme.example & 10.10.0.13", "ntp"), ["10.10.0.12", "ntp-and-time.acme.example", "10.10.0.13"]);
  assert.match(String(serverList("10.0.0.1, 10.0.0.2, 10.0.0.3", "dns")), /at most 2/);
  assert.match(String(serverList("dns.acme.example", "dns")), /not an IP address/);
  // two sites with hosts and no servers anywhere: the plan names both
  const d0 = newDesign(), a = ok(d0, [{ op: "add", kind: "site", name: "Dallas" }]), s2 = a.added[0];
  const d = ok(a.design, [{ op: "add", kind: "instance", to: d0.fleets[0].id }]).design, i2 = d.fleets[0].instances[1].id;
  const two = ok(d, [{ op: "update", id: i2, values: { site: s2 } }, { op: "update", id: "plan", values: { dns: "", ntp: "" } }]).design;
  assert.ok(planOf(two).missing.includes(`DNS servers for ${two.sites[0].name} and Dallas`), planOf(two).missing.join(" | "));
  // each site's own: nothing missing; one DNS server at Dallas is flagged for review; three are refused
  const own = ok(two, [{ op: "update", id: two.sites[0].id, values: { dns: "10.10.0.10 and 10.10.0.11", ntp: "10.10.0.12, 10.10.0.13" } }, { op: "update", id: s2, values: { dns: "10.20.0.10", ntp: "10.20.0.12 10.20.0.13" } }]).design;
  const P = planOf(own); assert.ok(!P.missing.some(m => /servers/.test(m)), P.missing.join(" | "));
  assert.ok(P.warnings.some(w => w.lvl === "warn" && w.t === "One DNS server at Dallas: two are recommended, so name resolution keeps working when one is down."));
  assert.equal(P.warnings.filter(w => /One (DNS|NTP) server/.test(w.t)).length, 1);
  assert.match(apply(own, [{ op: "update", id: s2, values: { dns: "10.20.0.10 10.20.0.11 10.20.0.12" } }]).errors.join(" "), /Dallas: DNS servers: VCF takes at most 2/);
  // a design saved with three (before the limit) is told it must be fixed
  const old = load({ ...JSON.parse(JSON.stringify(own)), plan: { ...own.plan, dns: "10.0.0.1, 10.0.0.2, 10.0.0.3" }, sites: own.sites.map(s => ({ ...s, dns: undefined })) }, newDesign).design;
  assert.ok(planOf(old).warnings.some(w => w.lvl === "crit" && /3 DNS servers at .*VCF takes at most 2/.test(w.t)));
  // the IP plan card shows each site's servers when there's more than one site, with the plan's as defaults
  const card = CARDS.find(c => c.id === "ipplan")!, view = (x: Design) => ({ d: x, r: run(x), lib: { list: () => [], assign: () => null } as PolicyLib });
  const html = card.render(view(own));
  assert.ok(html.includes(`data-id="${s2}" data-key="dns"`) && html.includes(`data-id="${own.sites[0].id}" data-key="ntp"`)); assert.match(html, /Default DNS servers/); assert.match(html, /Each site has its own/);
  const one = card.render(view(newDesign())); assert.doesNotMatch(one, /Default DNS servers/); assert.ok(!one.includes(`data-key="dns" data-t="str" value="" placeholder="Default`));
});

test("Review fixes (5 Dec): licensing, workbook sheet names, labels, grouped notes, storage capacity, DR shortfall, wording", async () => {
  // two instances, each with a WLD-01; NSX notes for several domains; a storage system with no capacity entered; a short recovery cluster
  let d = flat(); const f = d.fleets[0];
  d = ok(d, [{ op: "add", kind: "site", name: "Dallas" }, { op: "add", kind: "instance", to: f.id }]).design;
  const s2 = d.sites[1].id, i2 = d.fleets[0].instances[1].id;
  const a = ok(d, [{ op: "update", id: i2, values: { site: s2 } }, { op: "add", kind: "domain", to: i2, hosts: 4 }, { op: "add", kind: "domain", to: d.fleets[0].instances[0].id, hosts: 4 }, { op: "add", kind: "array", name: "PowerStore", protocol: "fc" }]);
  d = a.design; const arr = a.added[2], wld1 = walk(d).find(x => x.ii === 0 && x.dom.kind === "wld")!, rec = walk(d).find(x => x.ii === 1 && x.dom.kind === "wld")!;
  d = ok(d, [{ op: "update", id: walk(d).filter(x => x.ii === 0 && x.dom.kind === "wld")[1].cl.id, values: { storage: arr } }, { op: "add", kind: "protection", from: wld1.dom.id, to: rec.cl.id }]).design;
  const r = run(d), lib: PolicyLib = { list: () => [], assign: () => null }, v = { d, r, lib };
  // licensing: within what's included reads so
  const lic = PANELS.find(p => p.id === "licensing")!.render(v);
  assert.match(lic, /raw [\d.,]+ TiB, within the [\d,]+ TiB included/); assert.doesNotMatch(lic, /past what's included/);
  // the workbook's workload domain list names the instance (two WLD-01s)
  const out = PANELS.find(p => p.id === "output")!.render(v), opts = [...out.matchAll(/<option value="[^"]+"[^>]*>([^<]+)<\/option>/g)].map(m => m[1]);
  assert.deepEqual(opts.filter(o => /WLD/.test(o)), ["Instance 1 · WLD-01", "Instance 1 · WLD-02", "Instance 2 · WLD-01"]);
  // no "Instance 2 · Instance 2 management", and the fleet only named when there are several
  const all = JSON.stringify(r.warnings) + CARDS.map(c => c.render(v)).join("");
  assert.doesNotMatch(all, /Instance 2 · Instance 2 management/); assert.doesNotMatch(JSON.stringify(r.warnings), /Fleet 1 · /);
  // repeated NSX notes are one line each
  assert.equal(r.warnings.filter(w => /external IP block/.test(w.t)).length, 1); assert.match(r.warnings.find(w => /external IP block/.test(w.t))!.t, /still needed for .+, .+ and .+\. Set it in NSX\./);
  assert.equal(r.warnings.filter(w => /shares? Instance 1 · Management's NSX Manager/.test(w.t)).length, 1);
  // a storage system in use with no capacity entered is flagged for review
  assert.ok(r.warnings.some(w => w.lvl === "warn" && /PowerStore: its clusters take [\d.]+ TiB, but its usable capacity isn't entered/.test(w.t)));
  // a short recovery cluster: a button sets the hosts it needs
  const dr = CARDS.find(c => c.id === "dr")!.render(v), t = r.dr.targets[0];
  if (t.status === "short") { assert.ok(dr.includes(`Set to ${t.need} hosts`)); const fixed = ok(d, [JSON.parse(dr.match(/data-op="([^"]+)"[^>]*>Set to/)![1].replace(/&quot;/g, '"'))]).design; assert.equal(run(fixed).dr.targets[0].status === "short", false); }
  // wording: limited by, the rack kit, the section's name, the assistant
  const fc = CARDS.find(c => c.id === "fleet")!.render(v); assert.match(fc, /hosts · limited by (CPU|memory|storage|management)/); assert.doesNotMatch(fc, /hosts · (cpu|ram) ·/);
  assert.match(CARDS.find(c => c.id === "sites")!.render(v), /The rack kit takes \d+U/);
  assert.doesNotMatch(CARDS.map(c => c.render(v)).join(""), /VCF fleet design/);
  const prov = readFileSync(new URL("../../studio/src/ai/providers.ts", import.meta.url), "utf8"); assert.doesNotMatch(prov, /copilot/);
  assert.match(readFileSync(new URL("../../vcf-design-studio-pro/pro.css", import.meta.url), "utf8"), /\.strip \.st span \{[^}]*line-clamp: 2/);
});

test("NVMe memory tiering: per cluster, two mirrored drives by default, the tier's size, fewer hosts when memory-bound, checks and outputs", () => {
  const d0 = flat(), wl = walk(d0).find(x => x.dom.kind === "wld")!.cl.id;
  // a memory-bound workload cluster: VMs with lots of RAM
  const mem = ok(d0, [{ op: "update", id: "avgVm", values: { vcpu: 2, ram: 64 } }, { op: "update", id: wl, values: { hosts: 12 } }]).design, r0 = run(mem), c0 = r0.clusters.find(c => c.id === wl)!;
  // on: two mirrored drives from the host type's NVMe drives, tier at 100% of DRAM
  const on = ok(mem, [{ op: "update", id: wl, values: { tierMode: "2" } }]).design, cl = walk(on).find(x => x.cl.id === wl)!.cl;
  assert.deepEqual([cl.tier, cl.tierDrives, cl.tierPct], [true, 2, undefined]);
  const r1 = run(on), c1 = r1.clusters.find(c => c.id === wl)!, M = on.hostTypes.find(h => h.id === c1.hostTypeId)!;
  assert.deepEqual(c1.tier, { drives: 2, tierGiB: M.ramGB, dramGB: M.ramGB, pct: 100, short: false });
  assert.ok(c1.ramGiB > c0.ramGiB * 1.8, `memory per cluster ${c0.ramGiB} → ${c1.ramGiB}`); assert.ok(c1.vms > c0.vms, "more VMs fit");
  assert.ok(c1.rawTiB < c0.rawTiB, "two drives go from vSAN to the tier");
  // checks: the requirements once, nothing to fix with the mirrored pair at 100%
  assert.equal(r1.warnings.filter(w => /^Memory tiering \(/.test(w.t)).length, 1); assert.match(r1.warnings.find(w => /^Memory tiering \(/.test(w.t))!.t, /Mixed Use, 3 drive writes per day, endurance Class D/);
  assert.ok(!r1.warnings.some(w => w.lvl !== "info" && /memory-tier|memory tiering/i.test(w.t)), r1.warnings.map(w => w.t).join(" | "));
  // one drive: not mirrored, flagged; a tier size other than 100%: a note; bad sizes refused
  const one = ok(on, [{ op: "update", id: wl, values: { tierMode: "1", tierPct: 200 } }]).design, r2 = run(one);
  assert.ok(r2.warnings.some(w => w.lvl === "warn" && /one memory-tier drive per host, not mirrored/.test(w.t)));
  assert.ok(r2.warnings.some(w => w.lvl === "info" && /memory tier at 200% of memory\. Broadcom recommends the default 100%/.test(w.t)));
  assert.match(apply(on, [{ op: "update", id: wl, values: { tierPct: 401 } }]).errors[0], /1 to 400%/); assert.equal(walk(ok(on, [{ op: "update", id: wl, values: { tierPct: 100 } }]).design).find(x => x.cl.id === wl)!.cl.tierPct, undefined);
  // a host type with no drive to spare (vSAN ESA keeps one)
  const h1 = ok(on, [{ op: "update", id: c1.hostTypeId, values: { nvme: 1 } }]).design; assert.ok(run(h1).warnings.some(w => w.lvl === "warn" && /no NVMe drive to spare for it \(vSAN ESA keeps at least one drive\)/.test(w.t)));
  // off clears it all
  const off = walk(ok(on, [{ op: "update", id: wl, values: { tierMode: "" } }]).design).find(x => x.cl.id === wl)!.cl; assert.deepEqual([off.tier, off.tierDrives, off.tierPct], [undefined, undefined, undefined]);
  // a design saved with tiering before drives could be chosen keeps one drive, so its numbers don't move
  const old = JSON.parse(JSON.stringify(mem)); walk(old).find((x: { cl: { id: string } }) => x.cl.id === wl)!.cl.tier = true;
  const loaded = load(old, newDesign).design; assert.equal(walk(loaded).find(x => x.cl.id === wl)!.cl.tierDrives, 1);
  // the Fleet design card, the clusters table, the design document and the prerequisites
  const lib: PolicyLib = { list: () => [], assign: () => null }, fc = CARDS.find(c => c.id === "fleet")!.render({ d: on, r: r1, lib });
  assert.ok(fc.includes(`data-id="${wl}" data-key="tierMode"`) && fc.includes(`data-key="tierPct"`)); assert.match(fc, /On, 2 mirrored drives \(Recommended\)/); assert.match(fc, /GB \+ [\d,]+ GB tier/);
  assert.match(PANELS.find(p => p.id === "clusters")!.render({ d: on, r: r1, lib }), /memory per host [\d,]+ GB \+ [\d,]+ GB tier/);
  const L = layout(on, r1), rep = JSON.stringify(buildReport(on, r1, L, "2026-12-05"));
  assert.match(rep, /NVMe memory tiering: dedicated NVMe drives/); assert.match(rep, /Tier drives per host/); assert.match(rep, /2 \(mirrored\)/); assert.match(rep, /Memory tiering: turn on in vCenter after deployment/);
  // nothing changes for a design without it
  assert.deepEqual(run(mem).clusters.map(c => [c.hosts, c.ramGiB, c.rawTiB]), r0.clusters.map(c => [c.hosts, c.ramGiB, c.rawTiB]));
});
