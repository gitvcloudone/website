// Step 7: design outputs. The HLD content, the Word, Excel, SVG and draw.io writers, the prerequisites,
// the exporter registry, and the Design output page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { crc32 } from "node:zlib";
import * as engine from "../src/index.ts";
import * as store from "../../studio/src/store.ts";
import * as flags from "../../studio/src/flags.ts";
import { CASES } from "../fixtures/cases.mjs";
import { buildInputs } from "../baseline/harness.mjs";
import { fakeFiles } from "../baseline/rvtools-files.mjs";
import { buildHld, walk } from "../../studio/src/hld.ts";
import type { Block } from "../../studio/src/hld.ts";
import { hldDocx } from "../../studio/src/export/docx.ts";
import { hldHtml } from "../../studio/src/export/html.ts";
import { workbook } from "../../studio/src/export/xlsx.ts";
import { zip } from "../../studio/src/export/zip.ts";
import { EXPORTERS, slug } from "../../studio/src/export/index.ts";
import { diagrams, toSvg, toDrawio, topologyDiagram, networkDiagram } from "../../studio/src/diagram.ts";
import { prerequisites, TEAMS } from "../../studio/src/prereqs.ts";
import { stepHtml } from "../../studio/src/guided.ts";

const caseDesign = (name: string) => {
  const i = buildInputs(engine, CASES.find(x => x.name === name)!, fakeFiles());
  const r = engine.loadDesign({ v: 1, tool: "vcf", settings: i.S, hostTypes: i.hostTypes, topo: i.topo, groups: i.groups });
  if (r.kind !== "design") throw new Error(); return r.design;
};
const must = (d: engine.Design, ops: store.Op[]) => { const o = store.propose(d, { source: "test", ops }); if (!o.ok) throw new Error(o.error); return o.design; };
const SIZED = CASES.filter(c => c.topo && c.hostTypes).map(c => c.name);
const ui = { sel: "", closed: new Set() } as never;

/** Read a stored zip (what ours writes): entries by name, every CRC checked against Node's own. */
function unzip(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), dec = new TextDecoder(), out = new Map<string, Uint8Array>();
  let p = 0;
  while (v.getUint32(p, true) === 0x04034b50) {
    const crc = v.getUint32(p + 14, true), size = v.getUint32(p + 18, true), n = v.getUint16(p + 26, true), x = v.getUint16(p + 28, true);
    const name = dec.decode(b.subarray(p + 30, p + 30 + n)), data = b.subarray(p + 30 + n + x, p + 30 + n + x + size);
    assert.equal(v.getUint16(p + 8, true), 0, `${name}: stored`); assert.equal(crc32(data) >>> 0, crc, `${name}: CRC`);
    out.set(name, data); p += 30 + n + x + size;
  }
  assert.equal(v.getUint32(p, true), 0x02014b50, "central directory follows the entries");
  return { names: [...out.keys()], text: (k: string) => dec.decode(out.get(k)!), bytes: (k: string) => out.get(k) };
}
/** Well-formed XML: every tag closed in order, attributes quoted, no stray "&". */
function wellFormed(x: string, what: string) {
  const body = x.replace(/^<\?xml[^>]*\?>/, ""), stack: string[] = [];
  assert.doesNotMatch(body, /&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i, `${what}: stray &`);
  for (const m of body.matchAll(/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>/g)) {
    if (m[1]) assert.equal(stack.pop(), m[2], `${what}: </${m[2]}> closes the wrong tag`);
    else if (!m[4]) stack.push(m[2]);
  }
  assert.deepStrictEqual(stack, [], `${what}: unclosed tags`);
  assert.equal(body.replace(/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"]*")*)\s*(\/?)>/g, "").includes("<"), false, `${what}: a tag that doesn't parse`);
}
const texts = (b: Block): string[] => b.t === "p" || b.t === "tbd" ? [b.text] : b.t === "list" ? b.items : b.t === "table" ? [...b.head, ...b.rows.flat()] : b.t === "ai" ? [b.label, ...b.paras] : [b.caption];

test("HLD: every section CLAUDE.md lists, for every sized test design, with no undefined or NaN", () => {
  const want = ["Executive summary", "Requirements, assumptions, constraints and risks", "Fleet, instance, domain and cluster design", "Host and storage design",
    "Identity and access", "Network design", "Add-ons", "Capacity analysis", "Bill of materials and licensing", "Design decisions", "Best-practice scorecard", "Prerequisites", "Appendix: method and sources"];
  for (const name of SIZED) {
    const d = caseDesign(name), h = buildHld(d, store.sizeDesign(d), "2026-11-27");
    assert.deepStrictEqual(h.sections.map(s => s.title), want, name);
    for (const { s } of walk(h)) for (const b of s.blocks) for (const t of texts(b)) assert.doesNotMatch(String(t), /undefined|NaN|\[object/, `${name} / ${s.title}: "${t}"`);
    for (const { s } of walk(h)) for (const b of s.blocks) if (b.t === "table") for (const r of b.rows) assert.equal(r.length, b.head.length, `${name} / ${s.title}: row width`);
  }
});

test("HLD: a skipped step is marked To be defined in its section and listed as an open item", () => {
  let d = caseDesign("simple-basic");
  d = must(d, [{ op: "set", path: ["decisions", "steps"], value: { nsx: "skipped", identity: "skipped" } }]);
  const h = buildHld(d, store.sizeDesign(d), "2026-11-27"), by = new Map(walk(h).map(x => [x.s.id, x.s]));
  assert.ok(by.get("net-nsx")!.blocks.some(b => b.t === "tbd" && /NSX & connectivity step was skipped/.test(b.text)));
  assert.ok(by.get("identity")!.blocks.some(b => b.t === "tbd" && /Identity & access step was skipped/.test(b.text)));
  assert.ok(by.get("req-risks")!.blocks.some(b => b.t === "tbd" && /NSX & connectivity was skipped/.test(b.text)));
  assert.match(h.status, /open items/);
  assert.ok(by.get("summary")!.blocks.some(b => b.t === "list" && b.items.some(t => /Still to define: Identity & access, NSX & connectivity/.test(t))));
});

test("HLD: the numbers are the sizing's, and licensing counts at least 16 cores per CPU", () => {
  const d = caseDesign("multi-instance"), r = store.sizeDesign(d), h = buildHld(d, r, "2026-11-27");
  const exec = walk(h).find(x => x.s.id === "summary")!.s, txt = exec.blocks.flatMap(texts).join(" ");
  assert.match(txt, new RegExp(`${r.hosts.toLocaleString("en-US")} hosts`)); assert.match(txt, new RegExp(`${r.licCores.toLocaleString("en-US")} VCF cores`));
  const bom = walk(h).find(x => x.s.id === "bom")!.s, lic = bom.blocks.filter(b => b.t === "table")[1] as Extract<Block, { t: "table" }>;
  assert.equal(lic.rows[0][1], `${r.lic.licCores.toLocaleString("en-US")} cores`);
  assert.ok(r.lic.licCores >= r.clusters.reduce((a, x) => a + x.total * x.c.hw.sockets * 16, 0), "16-core minimum per CPU");
});

test("zip: entries and CRCs read back exactly", () => {
  const z = unzip(zip([{ name: "a.txt", data: "hello" }, { name: "dir/b.bin", data: new Uint8Array([0, 1, 2, 255]) }]));
  assert.deepStrictEqual(z.names, ["a.txt", "dir/b.bin"]); assert.equal(z.text("a.txt"), "hello"); assert.deepStrictEqual([...z.bytes("dir/b.bin")!], [0, 1, 2, 255]);
});

test("Word: a valid .docx with every section heading, the cover, and diagrams embedded when given", () => {
  for (const name of ["simple-basic", "multi-instance", "stretched"]) {
    const d = caseDesign(name), h = buildHld(d, store.sizeDesign(d), "2026-11-27");
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]);
    const z = unzip(hldDocx(h, { topology: { png, w: 800, h: 400 }, network: { png, w: 2000, h: 900 } }));
    for (const part of ["[Content_Types].xml", "_rels/.rels", "word/document.xml", "word/styles.xml", "word/numbering.xml", "word/settings.xml", "word/footer1.xml", "word/_rels/document.xml.rels", "docProps/core.xml", "word/media/topology.png", "word/media/network.png"])
      assert.ok(z.names.includes(part), `${name}: ${part}`);
    for (const part of z.names.filter(n => /\.xml$|\.rels$/.test(n))) wellFormed(z.text(part), `${name} ${part}`);
    const doc = z.text("word/document.xml");
    for (const { s } of walk(h)) assert.ok(doc.includes(s.title.replace(/&/g, "&amp;")), `${name}: heading ${s.title}`);
    assert.match(doc, /w:pStyle w:val="Heading1"/); assert.match(doc, /TOC \\o/); assert.match(doc, new RegExp(h.customer));
    const ext = [...doc.matchAll(/<wp:extent cx="(\d+)"/g)].map(m => Number(m[1]));
    assert.ok(ext.length === 2 && ext.every(cx => cx <= Math.round((10080 / 1440) * 96 * 9525) + 1), `${name}: images fit the page width`);
    const plain = unzip(hldDocx(h));
    assert.ok(!plain.names.some(n => n.startsWith("word/media/")), "no images when none given");
    assert.match(plain.text("word/document.xml"), /download it from the Design output page/);
  }
});

test("Excel: valid workbooks; the prerequisite sheet has a row per prerequisite and columns to fill in", () => {
  const z = unzip(workbook([{ name: "A/B: c", head: ["x", "n"], rows: [["a & <b>", 1.5], ["", 0]] }]));
  for (const n of z.names.filter(n => n.endsWith(".xml") || n.endsWith(".rels"))) wellFormed(z.text(n), n);
  assert.match(z.text("xl/workbook.xml"), /name="A B  c"/, "sheet names cleaned of characters Excel refuses");
  assert.match(z.text("xl/worksheets/sheet1.xml"), /<v>1.5<\/v>/); assert.match(z.text("xl/worksheets/sheet1.xml"), /a &amp; &lt;b&gt;/);
  const d = caseDesign("vdefend-atp"), r = store.sizeDesign(d);
  const pre = unzip(EXPORTERS.find(e => e.id === "prereqs-xlsx")!.build!(d, r, "2026-11-27").data as Uint8Array);
  const rows = pre.text("xl/worksheets/sheet1.xml").match(/<row /g)!.length;
  assert.equal(rows, prerequisites(d, r).length + 1);
  assert.match(pre.text("xl/worksheets/sheet1.xml"), />Owner</); assert.match(pre.text("xl/worksheets/sheet1.xml"), />Due date</);
  const plan = unzip(EXPORTERS.find(e => e.id === "ipplan-xlsx")!.build!(d, r, "2026-11-27").data as Uint8Array);
  assert.match(plan.text("xl/workbook.xml"), /IP and VLAN plan/); assert.match(plan.text("xl/workbook.xml"), /DNS records/);
});

test("prerequisites: by owning team, Done exactly when the design holds what's needed", () => {
  let d = caseDesign("simple-basic"), r = store.sizeDesign(d), pre = prerequisites(d, r);
  assert.ok(pre.every(x => TEAMS.includes(x.team) && x.item && x.detail));
  const dns = () => pre.find(x => x.item.startsWith("DNS servers"))!;
  assert.equal(dns().done, false);
  d = must(d, [{ op: "set", path: ["network", "dns"], value: "10.0.0.53, 10.0.0.54" }]); r = store.sizeDesign(d); pre = prerequisites(d, r);
  assert.equal(dns().done, true); assert.match(dns().detail, /10\.0\.0\.53/);
  assert.ok(pre.some(x => x.team === "Servers" && /hosts:/.test(x.item)), "hosts to buy");
  assert.ok(pre.some(x => x.team === "Licensing and Broadcom" && x.detail.includes(`${r.lic.licCores.toLocaleString("en-US")} cores`)));
  const fc = caseDesign("ha-small-nfs-fc"), fr = store.sizeDesign(fc);
  assert.ok(prerequisites(fc, fr).some(x => x.team === "Storage"), "external storage needs the storage team");
});

test("diagrams: every cluster drawn, boxes inside their containers, siblings never overlapping; SVG and draw.io well-formed", () => {
  for (const name of SIZED) {
    const d = caseDesign(name), r = store.sizeDesign(d);
    for (const g of [topologyDiagram(d, r), networkDiagram(d, r)]) {
      const by = new Map(g.nodes.map(n => [n.id, n]));
      for (const n of g.nodes) if (n.parent) { const p = by.get(n.parent)!;
        assert.ok(n.x >= p.x && n.y >= p.y && n.x + n.w <= p.x + p.w + 0.5 && n.y + n.h <= p.y + p.h + 0.5, `${name} ${g.id}: ${n.id} inside ${p.id}`); }
      const kids = new Map<string, typeof g.nodes>(); for (const n of g.nodes) kids.set(n.parent || "", [...(kids.get(n.parent || "") || []), n]);
      for (const sib of kids.values()) for (let i = 0; i < sib.length; i++) for (let j = i + 1; j < sib.length; j++) {
        const a = sib[i], b = sib[j];
        assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${name} ${g.id}: ${a.id} overlaps ${b.id}`);
      }
      for (const l of g.links) assert.ok(by.has(l.from) && by.has(l.to), `${name} ${g.id}: link ends exist`);
      wellFormed(toSvg(g), `${name} ${g.id}.svg`);
      const x = toDrawio(g); wellFormed(x, `${name} ${g.id}.drawio`);
      const ids = new Set([...x.matchAll(/<mxCell id="([^"]+)"/g)].map(m => m[1]));
      for (const m of x.matchAll(/(?:parent|source|target)="([^"]+)"/g)) assert.ok(ids.has(m[1]), `${name} ${g.id}.drawio: ${m[1]} exists`);
    }
    const topo = topologyDiagram(d, r);
    for (const { c } of d.topology.instances.flatMap(i => [i.mgmt, ...i.wlds]).flatMap(dm => dm.clusters.map(c => ({ c })))) assert.ok(topo.nodes.some(n => n.id === `cl-${c.id}`), `${name}: ${c.name} drawn`);
  }
  assert.deepStrictEqual(diagrams(engine.newDesign(), store.sizeDesign(engine.newDesign())), [], "nothing to draw without a topology");
});

test("exporters: each has a feature flag, builds a named, non-empty file, and turning its flag off hides its button", () => {
  for (const e of EXPORTERS) assert.ok(e.feature in flags.FEATURES, `${e.id}: flag`);
  const d = must(caseDesign("addons"), [{ op: "set", path: ["project", "customer"], value: "Acme Bank & Trust" }]), r = store.sizeDesign(d);
  assert.equal(slug(d), "acme-bank-trust");
  for (const e of EXPORTERS.filter(x => x.how === "file")) {
    const o = e.build!(d, r, "2026-11-27");
    assert.ok(o.data.length > 100, `${e.id}: content`); assert.match(o.name, /^acme-bank-trust-[\w-]+\.(docx|svg|drawio|xlsx)$/, `${e.id}: ${o.name}`);
  }
  const page = stepHtml(d, r, ui, "output");
  for (const e of EXPORTERS) assert.match(page, new RegExp(`data-export="${e.id}"`), `${e.id}: button`);
  try {
    flags.setOverrides({ exportWord: false, exportDiagrams: false });
    const off = stepHtml(d, r, ui, "output");
    assert.doesNotMatch(off, /data-export="hld-docx"/); assert.doesNotMatch(off, /data-export="topology-svg"/); assert.match(off, /data-export="prereqs-xlsx"/);
  } finally { flags.setOverrides({}); }
});

test("Design output page: downloads, diagrams, the IP plan and the HLD preview; Review links to it", () => {
  const d = caseDesign("simple-basic"), r = store.sizeDesign(d), page = stepHtml(d, r, ui, "output");
  assert.match(page, /<h3>Downloads<\/h3>/); assert.match(page, /<figure class="diagram"><svg/); assert.match(page, /id="plan"/); assert.match(page, /<article class="hld">/);
  assert.doesNotMatch(page, /comes in a later build step/);
  const review = stepHtml(d, r, ui, "review");
  assert.doesNotMatch(review, /href="#plan"/, "the old #plan link fell through the router to Start");
  assert.match(review, /href="#\/step\/output"/);
  const empty = engine.newDesign(); assert.match(stepHtml(empty, store.sizeDesign(empty), ui, "output"), /need a sized design/);
  const html = hldHtml(buildHld(d, r, "2026-11-27"), { topology: "<svg></svg>" });
  assert.doesNotMatch(html, /href="#hld-/, "no in-page links that the hash router would catch");
});

const scaled = (name: string, k: number, maxHosts?: number) => {
  const d0 = caseDesign(name);
  const ops: store.Op[] = d0.workload.groups.map((g, i) => ({ op: "set", path: ["workload", "groups", i, "values"], value: Object.fromEntries(Object.entries(g.values).map(([kk, v]) => [kk, typeof v === "number" ? v * k : v])) }));
  if (maxHosts) ops.push({ op: "set", path: ["topology", "instances", 0, "wlds", 0, "clusters", 0, "maxHosts"], value: maxHosts });
  return must(d0, ops);
};
const SCALED: [string, number, number?][] = [["simple-basic", 6], ["simple-basic", 6, 20], ["auto-spill", 6], ["auto-stretched-spill", 6], ["mgmt-cluster-auto", 6], ["dr-protection", 6]];

test("clusters the sizing added: on Topology and in the summary, and they follow the cluster's max hosts", async () => {
  const { addedClusters, addedText } = await import("../../studio/src/hostnet.ts");
  for (const [max, n] of [[32, 12], [20, 21]] as const) {
    const d0 = caseDesign("simple-basic"), g = d0.workload.groups[0];
    const d = must(d0, [{ op: "set", path: ["workload", "groups", 0, "values"], value: { ...g.values, vms: 8000, vcpu: 40000, vramGiB: 320000, usedTiB: 2000, allocTiB: 3000 } },
      { op: "set", path: ["topology", "instances", 0, "wlds", 0, "clusters", 0, "maxHosts"], value: max }]);
    const r = store.sizeDesign(d), a = addedClusters(r);
    assert.equal(a.length, 1); assert.equal(a[0].names.length, n, `max ${max}`);
    assert.equal(addedText(a[0]), `Sizing added ${n} clusters to WLD-01 (${max} hosts each; c1's max is ${max})`);
    assert.match(stepHtml(d, r, ui, "topology"), new RegExp(`c1-02 … c1-${String(n + 1).padStart(2, "0")}</span><span class="hint">${n} clusters, ${max} hosts each · added by sizing`));
  }
  const small = caseDesign("simple-basic"), rs = store.sizeDesign(small);
  assert.deepStrictEqual(addedClusters(rs), [], "nothing added when the clusters hold the workload");
  assert.doesNotMatch(stepHtml(small, rs, ui, "topology"), /added by sizing/);
});

test("every output accounts for every cluster the engine sized, added ones included, and their hosts add up", async () => {
  const { dnsRecords, planNets } = await import("../../studio/src/ip.ts");
  const { prerequisites } = await import("../../studio/src/prereqs.ts");
  let checked = 0;
  for (const [name, k, max] of SCALED) {
    const d = scaled(name, k, max), r = store.sizeDesign(d), added = r.clusters.filter(x => x.c.clone);
    assert.ok(added.length > 0, `${name}: the scaled design has clusters sizing added`);
    const nets = planNets(d, r), dns = dnsRecords(d, r), h = JSON.stringify(buildHld(d, r, "x")), pre = JSON.stringify(prerequisites(d, r));
    const top = topologyDiagram(d, r), net = networkDiagram(d, r);
    for (const x of r.clusters) {
      const at = `${name}: ${x.c.name}`;
      assert.equal(nets.find(n => n.key === `${x.c.id}:esx`)?.need, x.total, `${at}: its own ESX management network, sized for its hosts`);
      assert.ok(nets.some(n => n.key === `${x.c.id}:vmotion`), `${at}: vMotion network`);
      if (engine.isVsan(x.c)) assert.equal(nets.find(n => n.key === `${x.c.id}:vsan`)?.need, x.total, `${at}: its own vSAN network`);
      assert.equal(dns.filter(z => z.net === `${x.c.id}:esx`).reduce((a, z) => a + z.fqdn, 0), x.total, `${at}: a DNS record per host`);
      assert.ok(h.includes(`/ ${x.c.name}"`), `${at}: in the HLD's host networking tables`);
      assert.ok(pre.includes(x.c.name), `${at}: in the prerequisites`);
      const box = top.nodes.find(n => n.id === `cl-${x.c.id}`);
      assert.ok(box && box.title === x.c.name && box.lines[0].startsWith(`${x.total} hosts`), `${at}: its own labelled box in the topology diagram`);
      assert.equal(!!box!.dashed, !!x.c.clone, `${at}: added clusters drawn dashed`);
      assert.ok(net.nodes.some(n => n.id === `nc-${x.c.id}` && n.title.startsWith(`${x.c.name} (${x.total} hosts`)), `${at}: its own box in the network diagram`);
      checked++;
    }
    const hostsIn = (g: typeof top) => g.nodes.filter(n => n.kind === "cluster").reduce((a, n) => a + Number(n.lines[0].split(" ")[0] || 0), 0);
    assert.equal(hostsIn(top), r.hosts, `${name}: the topology diagram's hosts add up to the engine's total`);
    assert.equal(dns.filter(z => /:esx$/.test(z.net)).reduce((a, z) => a + z.fqdn, 0), r.hosts, `${name}: ESX DNS records add up to the hosts`);
    assert.match(h, /\(added by sizing\)/, `${name}: the HLD's domain table names the added clusters`);
  }
  assert.ok(checked > 100, `${checked} clusters checked`);
});

test("diagrams with many clusters: a grid, every box inside its domain, none overlapping", () => {
  for (const [name, k, max] of SCALED) {
    const d = scaled(name, k, max), r = store.sizeDesign(d);
    for (const g of [topologyDiagram(d, r), networkDiagram(d, r)]) {
      const by = new Map(g.nodes.map(n => [n.id, n]));
      for (const n of g.nodes) if (n.parent) { const p = by.get(n.parent)!;
        assert.ok(n.x >= p.x && n.y >= p.y && n.x + n.w <= p.x + p.w + 0.5 && n.y + n.h <= p.y + p.h + 0.5, `${name} ${g.id}: ${n.id} inside ${p.id}`); }
      const kids = new Map<string, typeof g.nodes>(); for (const n of g.nodes) kids.set(n.parent || "", [...(kids.get(n.parent || "") || []), n]);
      for (const sib of kids.values()) for (let i = 0; i < sib.length; i++) for (let j = i + 1; j < sib.length; j++) { const a = sib[i], b = sib[j];
        assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${name} ${g.id}: ${a.id} overlaps ${b.id}`); }
      assert.doesNotThrow(() => toDrawio(g)); assert.match(toSvg(g), /^<\?xml|^<svg/);
    }
    const top = topologyDiagram(d, r), many = r.clusters.filter(x => x.di > 0).length;
    if (many > 6) assert.ok(new Set(top.nodes.filter(n => n.kind === "cluster" && n.parent === top.nodes.find(z => z.kind === "domain" && /WLD|workload/i.test(z.title))?.id).map(n => n.x)).size > 1, `${name}: ${many} clusters laid out in columns`);
  }
});

test("Add to design: the added clusters become design clusters, the host change is the one shown first, and each then takes its own settings", async () => {
  const { addedClusters, effective } = await import("../../studio/src/hostnet.ts");
  const { keepPreview } = await import("../../studio/src/expert.ts");
  const { actionOps } = await import("../../studio/src/edit.ts");
  const { netOps } = await import("../../studio/src/hostnet.ts");
  for (const [name, k, max] of SCALED) {
    let d = scaled(name, k, max);
    const net = d.topology.instances[0].wlds[0]?.clusters[0];
    if (net) d = must(d, netOps(d, net.id, "mtu", 8800));
    const r = store.sizeDesign(d), a = addedClusters(r)[0], pv = keepPreview(d, r, a)!;
    assert.equal(pv.hosts[0], r.hosts);
    assert.match(stepHtml(d, r, ui, "storage"), new RegExp(`Add ${a.names.length === 1 ? "it" : `these ${a.names.length}`} to the design`));
    assert.match(stepHtml(d, r, ui, "hostnet"), /added by sizing, with the same settings as/);
    const kept = must(d, actionOps(d, { act: "keepClus", id: a.src, names: a.names }).ops), r2 = store.sizeDesign(kept);
    assert.equal(r2.hosts, pv.hosts[1], `${name}: the host count is the one the button showed`);
    assert.equal(r2.licCores, pv.lic[1]);
    const dm = kept.topology.instances.flatMap(i => [i.mgmt, ...i.wlds]).find(x => x.clusters.some(c => c.id === a.src))!;
    const names = dm.clusters.map(c => c.name);
    for (const n of a.names) assert.ok(names.includes(n), `${name}: ${n} is now a design cluster`);
    const src = dm.clusters.find(c => c.id === a.src)!, one = dm.clusters.find(c => c.name === a.names[0])!;
    assert.deepStrictEqual(effective(kept, one), effective(kept, src), "same network choices as the cluster it copied");
    const tiered = must(kept, [{ op: "set", path: ["topology", "instances", kept.topology.instances.findIndex(i => [i.mgmt, ...i.wlds].includes(dm)), ...(dm.kind === "mgmt" ? ["mgmt"] : ["wlds", kept.topology.instances.flatMap(i => i.wlds).indexOf(dm)]), "clusters", dm.clusters.indexOf(one), "storage"], value: src.storage }]);
    assert.ok(tiered, "each added cluster can now be edited on its own");
    assert.match(stepHtml(kept, r2, ui, "storage"), new RegExp(`<h4>${a.names[0]} `), `${name}: on Cluster storage as its own cluster`);
  }
});

test("NICs per host are set on Host types (step 7), shown read-only on Host networking, drive the switch layout, and survive skipping or recommending Host networking", async () => {
  const { nicsOps, nicsOf, effective, allClusters } = await import("../../studio/src/hostnet.ts");
  const { skipOps, recommendOps } = await import("../../studio/src/steps.ts");
  const d0 = caseDesign("simple-basic"), r0 = store.sizeDesign(d0), ht = d0.hostTypes[0];
  const hosts = stepHtml(d0, r0, ui, "hosts");
  assert.match(hosts, new RegExp(`data-edit="[^"]*&quot;t&quot;:&quot;nics&quot;,&quot;ht&quot;:&quot;${ht.id}&quot;[^"]*" data-type="select"`), "a NICs field on the host type card");
  assert.match(hosts, /<span class="lbl">NICs per (<span class="nw">)?host/); assert.match(hosts, new RegExp(`· ${nicsOf(d0, ht.id)} NICs</p>`));
  const net = stepHtml(d0, r0, ui, "hostnet");
  assert.doesNotMatch(net, /&quot;t&quot;:&quot;nics&quot;/, "not editable on Host networking any more");
  assert.match(net, /Set with each host type in <a href="#\/step\/hosts">Hardware<\/a>/);
  const d4 = must(d0, nicsOps(d0, ht.id, 4));
  const vsan = allClusters(d4).find(x => x.c.hostType === ht.id && engine.isVsan(x.c));
  if (vsan) assert.equal(effective(d4, vsan.c).vds, "storage", "4 NICs: storage separation on vSAN");
  assert.match(stepHtml(d4, store.sizeDesign(d4), ui, "hostnet"), new RegExp(`<td>${ht.name}</td><td class="num">4 NICs</td>`));
  for (const ops of [skipOps(d4, "hostnet"), recommendOps(d4, "hostnet")]) assert.equal(nicsOf(must(d4, ops), ht.id), 4, "skipping or recommending Host networking keeps the host's NICs");
});

// ---------- external storage systems ----------
const nfsfc = () => caseDesign("ha-small-nfs-fc");
const cluIds = (d: engine.Design) => d.topology.instances.flatMap(i => [i.mgmt, ...i.wlds]).flatMap(dm => dm.clusters);

test("storage format: a format 10 design gets an array for its NFS and FC clusters, sized exactly as before; bad storage data is cleaned", async () => {
  const { readFileSync } = await import("node:fs");
  const raw = JSON.parse(readFileSync(new URL("../fixtures/designs/format-10.vcf-design.json", import.meta.url), "utf8"));
  assert.equal(raw.formatVersion, 10);
  const l = engine.loadDesign(raw); if (l.kind !== "design") throw new Error();
  const d = l.design; assert.equal(d.formatVersion, engine.FORMAT_VERSION);
  assert.deepStrictEqual(d.storage.arrays.map(a => [a.name, a.protocol]), [["NFS array 1", "nfs3"], ["FC array 1", "fc"]]);
  for (const c of cluIds(d)) if (c.storage !== "esa") assert.equal(d.storage.arrays.find(a => a.id === c.array)!.protocol, c.storage === "nfs" ? "nfs3" : "fc", c.name);
  const before = store.sizeDesign(nfsfc()), after = store.sizeDesign(d);
  assert.deepStrictEqual([after.hosts, after.licCores, after.clusters.map(x => x.total)], [before.hosts, before.licCores, before.clusters.map(x => x.total)], "same numbers");
  assert.ok(!JSON.stringify(engine.designToEngine(d).topo).includes('"array"'), "the engine never sees arrays");
  // junk is dropped or repaired
  const j = JSON.parse(engine.serializeDesign(d)) as any;
  j.storage.arrays.push({ id: "x", protocol: "smb" }, "junk", { id: "s1", name: "dup id", protocol: "iscsi", usableTiB: -5, reduction: 99 });
  const ci = cluIds(j) as any[]; const nfs = ci.find(c => c.storage === "nfs");
  nfs.array = "nope"; nfs.datastores = [{ array: "nope" }, { array: nfs.array }, { array: "s2", purpose: "backups", tib: 50 }, { array: "s2", tib: -1 }];
  const vs = ci.find(c => c.storage === "esa"); if (vs) vs.array = "s1";
  const l2 = engine.loadDesign(j); if (l2.kind !== "design") throw new Error();
  const a2 = l2.design.storage.arrays;
  assert.equal(a2.length, 3, "unknown protocol and junk dropped; the duplicate id renamed"); assert.notEqual(a2[2].id, "s1");
  assert.equal(a2[2].usableTiB, 0); assert.equal(a2[2].reduction, 1);
  const n2 = cluIds(l2.design).find(c => c.name === nfs.name)!;
  assert.equal(l2.design.storage.arrays.find(a => a.id === n2.array)!.protocol, "nfs3", "a missing array is replaced by one of the cluster's kind");
  assert.deepStrictEqual(n2.datastores, [{ array: "s2", purpose: "backups", tib: 50 }, { array: "s2", purpose: "", tib: 0 }].filter(z => z.array !== n2.array));
  if (vs) assert.equal(cluIds(l2.design).find(c => c.name === vs.name)!.array, undefined, "a vSAN cluster has no principal array");
});

test("Hardware step: storage systems added, edited and removed; principal storage and datastores set per cluster on Cluster storage", async () => {
  const { actionOps, fieldOps } = await import("../../studio/src/edit.ts");
  const { arrayOps, datastoreOps, arrayLoad } = await import("../../studio/src/storage.ts");
  let d = caseDesign("simple-basic");
  const r0 = store.sizeDesign(d), c = cluIds(d).find(x => x.storage === "esa" && d.topology.instances[0].wlds[0].clusters.includes(x))!;
  let r = store.sizeDesign(d);
  let html = stepHtml(d, r, ui, "hosts");
  assert.match(html, /<h4>Host types<\/h4>/); assert.match(html, /<h4>Storage systems<\/h4>/); assert.match(html, /Add storage system/);
  d = must(d, actionOps(d, { act: "addArr" }).ops); const s = d.storage.arrays[0];
  d = must(d, arrayOps(d, s.id, "name", "PowerStore-01")); d = must(d, arrayOps(d, s.id, "usableTiB", 100)); d = must(d, arrayOps(d, s.id, "reduction", 2));
  assert.deepStrictEqual(store.sizeDesign(d).hosts, r0.hosts, "defining an array changes nothing");
  // principal storage on the cluster: the select offers vSAN and the array
  r = store.sizeDesign(d);
  const st = stepHtml(d, r, ui, "storage");
  assert.match(st, new RegExp(`<option value="arr:${s.id}"[^>]*>PowerStore-01 \\(NFS v3\\)</option>`));
  assert.doesNotMatch(stepHtml(d, r, ui, "topology"), /<span class="lbl">Principal (<span class="nw">)?storage/, "Topology no longer has it");
  d = must(d, fieldOps(d, c.id, "storage", `arr:${s.id}`));
  let cc = cluIds(d).find(x => x.id === c.id)!; assert.equal(cc.storage, "nfs"); assert.equal(cc.array, s.id);
  r = store.sizeDesign(d); const need = r.clusters.filter(x => x.c.id.split("+")[0] === c.id).reduce((a, x) => a + x.extTiB, 0);
  assert.ok(need > 0); assert.equal(Math.round(arrayLoad(d, r)[0].need * 100), Math.round(need * 100));
  // a block protocol: the cluster sizes as block (FC kind), and VCF can't create it: the rule says import
  d = must(d, arrayOps(d, s.id, "protocol", "iscsi")); cc = cluIds(d).find(x => x.id === c.id)!; assert.equal(cc.storage, "fc");
  const { evaluate } = await import("../../studio/src/rules.ts");
  r = store.sizeDesign(d); const vcf = evaluate(d, r).find(x => x.rule.id === "MG-STORAGE-VCF-CREATES")!;
  assert.equal(vcf.status, "open"); assert.match(vcf.findings[0].where, /PowerStore-01 \(VMFS on iSCSI\): build in vSphere, then import into VCF/);
  // capacity: short when what's needed beats usable × reduction
  const capOf = (x: engine.Design) => evaluate(x, store.sizeDesign(x)).find(y => y.rule.id === "AV-ARRAY-CAPACITY")!;
  const tiny = must(d, arrayOps(d, s.id, "usableTiB", 1));
  assert.equal(capOf(tiny).status, "open"); assert.match(capOf(tiny).findings[0].where, /PowerStore-01: needs [\d.,]+ TiB, has 2 TiB effective/);
  assert.equal(capOf(must(d, arrayOps(d, s.id, "usableTiB", 1e5))).status, "met");
  // a second array as a datastore, counted in its load
  d = must(d, actionOps(d, { act: "addArr" }).ops); const s2 = d.storage.arrays[1];
  d = must(d, actionOps(d, { act: "addDs", id: c.id }).ops);
  d = must(d, datastoreOps(d, c.id, 0, "purpose", "backups")); d = must(d, datastoreOps(d, c.id, 0, "tib", 40));
  cc = cluIds(d).find(x => x.id === c.id)!; assert.deepStrictEqual(cc.datastores, [{ array: s2.id, purpose: "backups", tib: 40 }]);
  r = store.sizeDesign(d); assert.equal(arrayLoad(d, r)[1].need, 40);
  assert.match(stepHtml(d, r, ui, "storage"), /placeholder="e.g. backups, templates, archive"/);
  // removing: blocked while principal; a datastore's array goes with it
  assert.throws(() => actionOps(d, { act: "delArr", id: s.id }), /uses it as principal storage/);
  d = must(d, actionOps(d, { act: "delArr", id: s2.id }).ops); assert.equal(cluIds(d).find(x => x.id === c.id)!.datastores, undefined);
  // back to vSAN: the array is unused and the numbers are the original ones
  d = must(d, fieldOps(d, c.id, "storage", "esa")); assert.equal(cluIds(d).find(x => x.id === c.id)!.array, undefined);
  assert.equal(store.sizeDesign(d).hosts, r0.hosts);
});

test("storage outputs: the HLD's storage systems and datastores, prerequisites per protocol, labels with the array's name", async () => {
  const { actionOps, fieldOps } = await import("../../studio/src/edit.ts");
  const { arrayOps } = await import("../../studio/src/storage.ts");
  let d = nfsfc(); const nfsArr = d.storage.arrays.find(a => a.protocol === "nfs3")!;
  d = must(d, arrayOps(d, nfsArr.id, "name", "NetApp-01")); d = must(d, arrayOps(d, nfsArr.id, "usableTiB", 500)); d = must(d, arrayOps(d, nfsArr.id, "model", "NetApp AFF A400"));
  d = must(d, actionOps(d, { act: "addArr" }).ops); const nv = d.storage.arrays.at(-1)!; d = must(d, arrayOps(d, nv.id, "protocol", "nvmetcp"));
  const fcClu = cluIds(d).find(c => c.storage === "fc")!;
  d = must(d, actionOps(d, { act: "addDs", id: fcClu.id }).ops);
  const { datastoreOps } = await import("../../studio/src/storage.ts");
  d = must(d, datastoreOps(d, fcClu.id, 0, "array", nv.id));
  const r = store.sizeDesign(d), h = buildHld(d, r, "x"), arr = walk(h).find(({ s }) => s.id === "hosts-arrays")!.s, txt = JSON.stringify(arr.blocks);
  assert.match(txt, /NetApp-01","NFS v3","NetApp AFF A400"/); assert.match(txt, /Supplemental datastores/); assert.match(txt, /NVMe over TCP/);
  const stor = JSON.stringify(walk(h).find(({ s }) => s.id === "hosts-storage")!.s.blocks); assert.match(stor, /NetApp-01 \(NFS v3\)/);
  const pre = prerequisites(d, r).map(p => `${p.team}: ${p.item}`).join("\n");
  assert.match(pre, /Storage: NFS v3 export for .* on NetApp-01/); assert.match(pre, /Storage: NFS access for NetApp-01/);
  assert.match(pre, /Storage: Fibre Channel zoning and masking for FC array 1/);
  assert.match(pre, /Network: Storage network for NetApp-01/); assert.match(pre, /Network: Storage network for Storage system 3/, "a datastore's IP storage needs a network too");
  assert.match(pre, /Storage: NVMe\/TCP namespace for .* on Storage system 3/);
  assert.ok(hldDocx(h).length > 1000);
  // a cluster moved to NVMe/TCP as principal: the VCF team builds it in vSphere first
  const p2 = prerequisites(must(d, fieldOps(d, fcClu.id, "storage", `arr:${nv.id}`)), r).map(p => `${p.team}: ${p.item}`).join("\n");
  assert.match(p2, /VCF team: Build .* in vSphere on NVMe over TCP/);
});

test("IP storage networks: NFS, iSCSI and NVMe/TCP (principal or datastore) give each cluster a storage network; FC doesn't; arrays drawn", async () => {
  const { actionOps } = await import("../../studio/src/edit.ts");
  const { arrayOps, datastoreOps } = await import("../../studio/src/storage.ts");
  const { networksOf } = await import("../../studio/src/hostnet.ts");
  const { planNets } = await import("../../studio/src/ip.ts");
  let d = nfsfc();
  const nfsC = cluIds(d).find(c => c.storage === "nfs")!, fcC = cluIds(d).find(c => c.storage === "fc")!;
  let r = store.sizeDesign(d), nets = planNets(d, r);
  const own = (id: string) => r.clusters.find(x => x.c.id === id)!.total;
  assert.equal(nets.find(n => n.key === `${nfsC.id}:ipstor`)?.need, own(nfsC.id)); assert.match(nets.find(n => n.key === `${nfsC.id}:ipstor`)!.name, /IP storage \(NFS v3\)/);
  assert.ok(!nets.some(n => n.key === `${fcC.id}:ipstor`), "Fibre Channel needs no IP storage network");
  assert.ok(networksOf(d, nfsC, 4).some(n => n.net === "IP storage (NFS v3)"));
  // an NVMe/TCP datastore on the FC cluster adds one
  d = must(d, actionOps(d, { act: "addArr" }).ops); const nv = d.storage.arrays.at(-1)!; d = must(d, arrayOps(d, nv.id, "protocol", "nvmetcp"));
  d = must(d, actionOps(d, { act: "addDs", id: fcC.id }).ops); d = must(d, datastoreOps(d, fcC.id, 0, "array", nv.id));
  r = store.sizeDesign(d); nets = planNets(d, r);
  assert.match(nets.find(n => n.key === `${fcC.id}:ipstor`)!.name, /IP storage \(NVMe over TCP\)/);
  // diagrams: arrays drawn with what uses them; the cluster box names its storage; the network diagram shows the VLAN line
  const top = topologyDiagram(d, r), st = top.nodes.filter(n => n.kind === "storage");
  assert.equal(st.length, d.storage.arrays.length);
  assert.ok(st.find(n => n.title === "NFS array 1")!.lines.some(l => l.startsWith("Principal for:") && l.includes(nfsC.name)));
  assert.ok(top.nodes.find(n => n.id === `cl-${fcC.id}`)!.lines.some(l => /^Datastores: Storage system 3/.test(l)));
  assert.ok(top.h >= Math.max(...st.map(n => n.y + n.h)), "the diagram is tall enough for them");
  assert.ok(networkDiagram(d, r).nodes.find(n => n.id === `nc-${nfsC.id}`)!.lines.some(l => /^IP storage \(NFS v3\): VLAN to enter/.test(l)));
  // clusters sizing adds on an NFS array get their own storage network too
  const big = scaled("ha-small-nfs-fc", 8), rb = store.sizeDesign(big), added = rb.clusters.filter(x => x.c.clone && x.c.storage === "nfs");
  if (added.length) assert.ok(planNets(big, rb).some(n => n.key === `${added[0].c.id}:ipstor`), "an added NFS cluster has its own storage network");
});
