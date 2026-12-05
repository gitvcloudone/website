// The AI assistant in VCF Design Studio Pro, with a stand-in model (CI never needs a key): files read in the browser, the engine's
// host counts, a question when it needs one, proposals on a draft, stand-in names out and real ones back, and the golden case:
// five RVTools exports, one data center each, five fault-domain racks at the main site, from a blank design.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import XLSX from "xlsx";
import { blankDesign, newDesign, walk, clName } from "../../vcf9/src/design.ts";
import type { Design } from "../../vcf9/src/design.ts";
import { apply } from "../../vcf9/src/ops.ts";
import { design as run, hostsFor } from "../../vcf9/src/engine.ts";
import { layout } from "../../vcf9/src/network.ts";
import { intake } from "../../vcf9/src/ai/files.ts";
import type { AiFile } from "../../vcf9/src/ai/files.ts";
import { bookFrom } from "../../vcf9/src/ai/sheet.ts";
import { TOOLS } from "../../vcf9/src/ai/tools.ts";
import type { ToolCtx } from "../../vcf9/src/ai/tools.ts";
import { turn, swapFor } from "../../vcf9/src/ai/assistant.ts";
import type { Connector, AiRequest, AiResponse, ContentBlock } from "../../studio/src/ai/connector.ts";

const DIR = new URL("../fixtures/_rvtools/", import.meta.url);
const book = (b: Uint8Array) => bookFrom(XLSX as never, b);
let FILES: AiFile[] | null = null;
async function files() {
  if (FILES) return FILES;
  const names = readdirSync(DIR).filter(f => /\.xlsm$/.test(f)).sort();
  FILES = await Promise.all(names.map((n, i) => intake(`file${i + 1}`, n, new Uint8Array(readFileSync(new URL(n, DIR))), "", book)));
  return FILES;
}
const ctxOf = (d: Design, fs: AiFile[]): ToolCtx => ({ base: d, draft: d, batches: [], files: fs });
const tool = (name: string) => TOOLS.find(t => t.name === name)!;

test("Files: RVTools exports give the sizing pages' totals; other spreadsheets, CSV and text are read; VM rows never leave", async () => {
  const fs = await files();
  assert.equal(fs.length, 5); for (const f of fs) assert.equal(f.kind, "rvtools", f.note);
  assert.deepEqual(fs.map(f => f.rv!.vms), [423, 5953, 1322, 67, 1541]);
  const golden = JSON.parse(readFileSync(new URL("golden/rv-vc01-by-file.json", DIR), "utf8"));
  assert.ok(JSON.stringify(golden).includes("423"), "the same VM count as the sizing page's golden output");
  const seen = JSON.stringify(tool("read_file").run({ id: "file1" }, ctxOf(blankDesign(), fs)));
  assert.ok(!fs[0].rvFile!.vms.slice(0, 50).some(v => v.name.length > 4 && seen.includes(`"${v.name}"`)), "no VM names in what's sent");
  const csv = await intake("c", "sites.csv", new TextEncoder().encode("site,code\nDallas,dfw\nAshburn,iad\n"), "text/csv", null);
  assert.equal(csv.kind, "table"); assert.deepEqual(csv.sheets![0].head[1], ["Dallas", "dfw"]);
  const txt = await intake("t", "notes.md", new TextEncoder().encode("Main site is Dallas."), "", null); assert.equal(txt.text, "Main site is Dallas.");
  const img = await intake("i", "rack.png", new Uint8Array([137, 80, 78, 71]), "image/png", null); assert.equal(img.kind, "image"); assert.equal(img.mime, "image/png");
  const odd = await intake("o", "thing.bin", new Uint8Array([1]), "", null); assert.match(odd.note, /can't be read/);
});

test("Tools: hosts come from the engine; a batch is checked whole, can name what it adds, and lands on the draft only", async () => {
  const base = newDesign(), ctx = ctxOf(base, []);
  const wc = walk(base).find(w => w.dom.kind === "wld")!.cl.id, r = run(base);
  const h = tool("hosts_for_workload").run({ cluster_id: wc, vms: 400, vcpu: 2000, ram_gib: 8000, used_tib: 50 }, ctx) as { hosts_needed: number };
  assert.equal(h.hosts_needed, hostsFor(r, wc, { vms: 400, vcpu: 2000, ramGiB: 8000, usedTiB: 50 })!.hosts);
  const out = tool("propose_changes").run({ summary: "A second site with its own instance", ops: [
    { op: "add", kind: "site", name: "Site B", as: "b" }, { op: "add", kind: "instance", to: base.fleets[0].id, as: "i2" }, { op: "update", id: "@i2", values: { site: "@b" } }] }, ctx) as { new_ids: Record<string, string> };
  assert.ok(out.new_ids.b && out.new_ids.i2); assert.equal(ctx.draft.fleets[0].instances[1].site, out.new_ids.b); assert.equal(base.fleets[0].instances.length, 1, "the design itself is untouched");
  assert.throws(() => tool("propose_changes").run({ summary: "bad", ops: [{ op: "add", kind: "site", name: "C" }, { op: "update", id: "nope", values: { hosts: 3 } }] }, ctx), /Operation 2.*Nothing in this batch was taken/);
  assert.equal(ctx.draft.sites.length, 2, "the failed batch left the draft as it was"); assert.equal(ctx.batches.length, 1);
  tool("discard_proposal").run({}, ctx); assert.equal(ctx.draft, base);
});

test("Stand-in names: the customer and DNS domain go out as stand-ins and come back real", () => {
  let d = newDesign(); d = apply(d, [{ op: "update", id: "project", values: { customer: "Acme Bank" } }, { op: "update", id: "plan", values: { domain: "acmebank.com" } }]).design;
  const w = swapFor(d, true); assert.equal(w.out("Acme Bank at vc01.acmebank.com"), "Customer A at vc01.example.internal"); assert.equal(w.back("Customer A · example.internal"), "Acme Bank · acmebank.com");
  assert.equal(swapFor(d, false).out("Acme Bank"), "Acme Bank");
});

// ---------- the golden case, with a stand-in model that follows the tools the way a model would ----------
type Call = { name: string; input: Record<string, unknown> };
/** a stand-in model: each reply is worked out from the conversation so far (tool results parsed), like a model reading them */
function standIn(script: (req: AiRequest, last: any[]) => { text?: string; calls?: Call[] }): Connector & { requests: AiRequest[] } {
  const requests: AiRequest[] = []; let n = 0;
  return { label: "stand-in", requests, async send(req) {
    requests.push(structuredClone(req));
    const m = req.messages[req.messages.length - 1], last = Array.isArray(m.content) ? m.content.filter(b => b.type === "tool_result").map(b => { try { return JSON.parse((b as { content: string }).content); } catch { return (b as { content: string }).content; } }) : [];
    const s = script(req, last), content: ContentBlock[] = [...(s.text ? [{ type: "text" as const, text: s.text }] : []), ...(s.calls || []).map(c => ({ type: "tool_use" as const, id: `t${++n}`, name: c.name, input: c.input }))];
    return { content, stop_reason: s.calls?.length ? "tool_use" : "end_turn", usage: { input_tokens: 10, output_tokens: 10 } } as AiResponse;
  } };
}

test("Golden: five RVTools files, one data center each, five fault-domain racks at the main site, built from a blank design", async () => {
  const fs = await files(), base = blankDesign(), ctx = ctxOf(base, fs), swap = swapFor(base, true);
  let step = 0, main = "", totals: Record<string, { vms: number; vcpu: number; ramGiB: number; usedTiB: number }> = {}, wlds: { id: string; file: string }[] = [];
  const conn = standIn((req, last) => {
    step++;
    if (step === 1) return { calls: [{ name: "list_files", input: {} }, { name: "get_design", input: {} }] };
    if (step === 2) return { calls: (last[0] as { id: string }[]).map(f => ({ name: "read_file", input: { id: f.id } })) };
    if (step === 3) { for (const f of last as { id: string; name: string; workload: { vms: number; vcpu: number; ramGiB: number; usedTiB: number } }[]) totals[f.id] = f.workload;
      return { text: "Five exports read.", calls: [{ name: "ask_user", input: { question: "Which data center is the main site?", options: fs.map(f => f.name) } }] }; }
    if (step === 4) { main = fs.find(f => JSON.stringify(req.messages[req.messages.length - 1]).includes(f.name))!.id;
      const order = [main, ...fs.map(f => f.id).filter(id => id !== main)], sites = order.map((id, k) => ({ op: "add", kind: "site", name: `DC ${id.slice(4)}`, as: `s${k}` }));
      // the blank design has Site 1: rename it for the main data center, add the other four
      return { calls: [{ name: "propose_changes", input: { summary: "Sites for the five data centers and a fleet", sources: ["the architect", ...fs.map(f => f.name)], ops: [
        { op: "update", id: base.sites[0].id, values: { name: `DC ${main.slice(4)}`, fdRacks: 5 } }, ...sites.slice(1), { op: "add", kind: "fleet", as: "f" }, { op: "update", id: "@f", values: { site: base.sites[0].id } }] } }] }; }
    if (step === 5) { const d = ctx.draft, f = d.fleets[0], others = d.sites.slice(1).filter(s => !s.witness);
      return { calls: [{ name: "propose_changes", input: { summary: "An instance for each other data center, a workload domain in each", ops: [
        { op: "add", kind: "domain", to: f.instances[0].id, hosts: 4 },
        ...others.flatMap((s, k) => [{ op: "add", kind: "instance", to: f.id, as: `i${k}` }, { op: "update", id: `@i${k}`, values: { site: s.id } }, { op: "add", kind: "domain", to: `@i${k}`, hosts: 4 }])] } }] }; }
    if (step === 6) { const d = ctx.draft, order = [main, ...fs.map(f => f.id).filter(id => id !== main)];
      wlds = d.fleets[0].instances.map((inst, k) => ({ id: inst.domains.find(x => x.kind === "wld")!.clusters[0].id, file: order[k] }));
      return { calls: wlds.map(w => ({ name: "hosts_for_workload", input: { cluster_id: w.id, vms: totals[w.file].vms, vcpu: totals[w.file].vcpu, ram_gib: totals[w.file].ramGiB, used_tib: totals[w.file].usedTiB } })) }; }
    if (step === 7) return { calls: [{ name: "propose_changes", input: { summary: "Workload clusters sized by the engine", ops: (last as { cluster_id: string; hosts_needed: number }[]).map(x => ({ op: "update", id: x.cluster_id, values: { hosts: x.hosts_needed } })) } }] };
    if (step === 8) return { calls: [{ name: "check_design", input: {} }] };
    return { text: "Proposed: five data centers, one fleet with an instance each, workload clusters sized by the engine. Apply it when you're ready." };
  });
  const t1 = await turn(conn, "m", ctx, swap, [], { text: "Each file is a data center. Build me an environment that supports the workload, with fault domains across five racks on my main site." });
  assert.ok(t1.question, "it asks which is the main site"); assert.deepEqual(t1.question!.options, fs.map(f => f.name));
  assert.equal(ctx.batches.length, 0, "nothing proposed before the answer");
  const t2 = await turn(conn, "m", ctx, swap, t1.history, { answer: fs[1].name, to: t1.question! });
  assert.match(t2.reply, /Apply it/); assert.equal(ctx.batches.length, 3);
  // every call in a reply is answered in the next message (the API's rule)
  for (let i = 0; i < t2.history.length - 1; i++) { const m = t2.history[i]; if (m.role !== "assistant" || typeof m.content === "string") continue;
    const ids = m.content.filter(b => b.type === "tool_use").map(b => (b as { id: string }).id), nx = t2.history[i + 1];
    if (ids.length) assert.deepEqual(ids, (nx.content as ContentBlock[]).filter(b => b.type === "tool_result").map(b => (b as { tool_use_id: string }).tool_use_id)); }
  // applying the batches to the design gives the draft, and the engine agrees with every host count
  const d = apply(base, ctx.batches.flatMap(b => b.ops)); assert.deepEqual(d.errors, []);
  assert.deepEqual(JSON.parse(JSON.stringify(d.design)), JSON.parse(JSON.stringify(ctx.draft)), "Apply gives what was previewed");
  const r = run(d.design), L = layout(d.design, r);
  assert.equal(d.design.sites.filter(s => !s.witness).length, 5); assert.equal(d.design.sites[0].fdRacks, 5); assert.equal(d.design.fleets[0].instances.length, 5);
  for (const c of r.clusters.filter(x => x.kind === "wld")) assert.ok(c.hosts >= c.need && !c.short, `${c.name}: ${c.hosts} hosts, the engine needs ${c.need}`);
  assert.equal(L.sites.find(s => s.id === base.sites[0].id)!.fdRacks, 5); assert.ok(L.sites[0].racks.filter(k => k.fdSet !== undefined).length >= 5, "five fault-domain racks at the main site");
  assert.ok(!r.warnings.some(w => w.lvl === "crit"), r.warnings.filter(w => w.lvl === "crit").map(w => w.t).join(" | "));
  // nothing identifying went out: no VM names, and stand-ins for the customer
  const sent = JSON.stringify(conn.requests); assert.ok(!fs[1].rvFile!.vms.slice(0, 30).some(v => v.name.length > 5 && sent.includes(`"${v.name}"`)));
});

test("The assistant's section: first in the menu; setup until a provider is ready (Gemini listed); then files, a waiting question and the proposal with Apply", async () => {
  const { NAV } = await import("../../vcf9/src/pro/nav.ts");
  const { assistantHtml, aiState } = await import("../../vcf9/src/ai/panel.ts");
  const { DEFAULT_AI } = await import("../../studio/src/ai/providers.ts");
  assert.equal(NAV[0].card.id, "ai"); assert.equal(NAV[0].card.title, "AI assistant");
  const keep = { ...aiState };
  try {
    Object.assign(aiState, { settings: structuredClone(DEFAULT_AI), edit: structuredClone(DEFAULT_AI), setup: false });
    let h = assistantHtml(); assert.match(h, /id="pai-provider"/); assert.match(h, />Google Gemini</); assert.match(h, /How to set up Claude/);
    const fs = await files(), base = blankDesign(), ctx = ctxOf(base, fs);
    tool("propose_changes").run({ summary: "A fleet", ops: [{ op: "add", kind: "fleet" }] }, ctx);
    Object.assign(aiState, { settings: { ...structuredClone(DEFAULT_AI), provider: "ollama", cfg: { ollama: { key: "", base: "http://localhost:11434/v1", model: "qwen3" } } },
      files: fs.slice(0, 2), ctx, lines: [{ role: "user", text: "Build it" }, { role: "assistant", text: "Which is the main site?", steps: ["Read a file"] }],
      question: { id: "q", question: "Which is the main site?", options: ["DC 01", "DC 04"] } });
    h = assistantHtml();
    assert.match(h, /Using Local: Ollama · qwen3/); assert.equal((h.match(/class="pai-file"/g) || []).length, 2); assert.match(h, /RVTools export: 423 VMs/);
    assert.match(h, /data-ai-answer="DC 01"/); assert.match(h, /Proposed<\/span> <b>1 change<\/b> · hosts 0 → <b>4<\/b>/); assert.match(h, /data-ai="apply"/);
    assert.equal(NAV[0].count({ d: base, r: run(base), lib: { list: () => [], assign: () => null } } as never)!.t, "1 proposed");
  } finally { Object.assign(aiState, keep); }
});

test("The desktop app's build carries the AI connector and providers, and SheetJS comes from this site", () => {
  const built = readdirSync(new URL("../../vcf9-design-studio/app/studio/src/ai/", import.meta.url)).sort();
  assert.deepEqual(built, ["connector.js", "providers.js"]);
  const ai = readFileSync(new URL("../../vcf9/src/pro/ai.ts", import.meta.url), "utf8"); assert.match(ai, /"\/assets\/vendor\/xlsx-0\.20\.3\.full\.min\.js"/);
});

test("A conversation left with an unanswered call (stopped at a question, then a new message) still goes through", async () => {
  const { repair } = await import("../../vcf9/src/ai/assistant.ts");
  const base = blankDesign(), ctx = ctxOf(base, []), swap = swapFor(base, false);
  const valid = (req: AiRequest) => { for (let i = 0; i < req.messages.length; i++) { const m = req.messages[i]; if (m.role !== "assistant" || typeof m.content === "string") continue;
    const ids = m.content.filter(b => b.type === "tool_use").map(b => (b as { id: string }).id); if (!ids.length) continue;
    const nx = req.messages[i + 1], got = Array.isArray(nx?.content) ? nx.content.filter(b => b.type === "tool_result").map(b => (b as { tool_use_id: string }).tool_use_id) : [];
    for (const id of ids) assert.ok(got.includes(id), `call ${id} answered in the next message`); }
    for (let i = 1; i < req.messages.length; i++) assert.notEqual(req.messages[i].role === "user" && req.messages[i - 1].role === "user", true, "no two user messages in a row"); };
  let asked = false;
  const conn = standIn((req) => { valid(req); if (!asked) { asked = true; return { calls: [{ name: "get_design", input: {} }, { name: "ask_user", input: { question: "Which site?", options: ["A", "B"] } }] }; } return { text: "OK." }; });
  const t1 = await turn(conn, "m", ctx, swap, [], { text: "Build it" }); assert.ok(t1.question);
  // stopped: no answer; a new message instead
  const t2 = await turn(conn, "m", ctx, swap, t1.history, { text: "Five sites, the biggest is the main one." }); assert.equal(t2.reply, "OK.");
  // and a plain history with a dangling call from another provider (call_ ids) is repaired the same way
  const h = repair([{ role: "user", content: "x" }, { role: "assistant", content: [{ type: "tool_use", id: "call_o4fu6jp8", name: "get_design", input: {} }] }, { role: "user", content: "next" }]);
  assert.deepEqual(h[2], { role: "user", content: [{ type: "tool_result", tool_use_id: "call_o4fu6jp8", content: "Not answered: the architect moved on.", is_error: true }, { type: "text", text: "next" }] });
});

test("Model picker: once models are loaded it's a dropdown with every model, whatever is chosen; 'Type a model name…' gives a text box", async () => {
  const { assistantHtml, aiState } = await import("../../vcf9/src/ai/panel.ts");
  const { DEFAULT_AI } = await import("../../studio/src/ai/providers.ts");
  const keep = { ...aiState };
  try {
    const set = { ...structuredClone(DEFAULT_AI), provider: "ollama" as const, cfg: { ollama: { key: "", base: "http://localhost:11434/v1", model: "qwen3.8:27b" } } };
    Object.assign(aiState, { settings: set, edit: structuredClone(set), setup: true, typeModel: false, models: { ollama: [["nemotron-3.5-lightning:30b", "nemotron-3.5-lightning:30b"], ["qwen3.8:27b", "qwen3.8:27b"], ["qwen3.6:27b", "qwen3.6:27b"]] } });
    let h = assistantHtml(); assert.match(h, /id="pai-model-pick"/);
    for (const m of ["nemotron-3.5-lightning:30b", "qwen3.8:27b", "qwen3.6:27b"]) assert.ok(h.includes(`<option value="${m}"`), `${m} listed after choosing another`);
    assert.match(h, /<option value="qwen3.8:27b" selected>/); assert.match(h, /value="__type__">Type a model name…/);
    Object.assign(aiState, { typeModel: true }); h = assistantHtml(); assert.match(h, /id="pai-model"/); assert.match(h, /data-ai="model-list"/);
    Object.assign(aiState, { typeModel: false, models: {} }); assert.match(assistantHtml(), /id="pai-model"[^>]*placeholder="Load models, or type a model name"/);
  } finally { Object.assign(aiState, keep); }
});

// ---- every part of the design: disaster recovery, HCX, NSX, identity, the IP plan, sizing policies ----
import { OPS_GUIDE, policyIds, designView, ipView } from "../../vcf9/src/ai/tools.ts";
import { ASSISTANT_SYSTEM } from "../../vcf9/src/ai/assistant.ts";

/** Two data centers: a fleet at the first with a workload domain, and a second VCF instance at the second with only its management. */
function twoSites() {
  const d0 = newDesign(), f = d0.fleets[0];
  const a = apply(d0, [{ op: "add", kind: "site", name: "DC B" }]); const sB = a.added[0];
  const b = apply(a.design, [{ op: "update", id: f.id, values: { site: d0.sites[0].id } }, { op: "add", kind: "instance", to: f.id }]); const i2 = b.added[0];
  const c = apply(b.design, [{ op: "update", id: i2, values: { site: sB } }]); assert.deepEqual(c.errors, []);
  const wld = walk(c.design).find(w => w.dom.kind === "wld")!;
  return { d: c.design, sB, i2, wldDom: wld.dom.id, wldCl: wld.cl.id };
}

test("The assistant knows every part of the design: the operations guide covers every kind of change the form can make", () => {
  const ops = readFileSync(new URL("../../vcf9/src/ops.ts", import.meta.url), "utf8");
  const kinds = [...ops.matchAll(/\| \{ op: "add"; kind: "([a-zA-Z]+)"/g)].map(m => m[1]);
  assert.ok(kinds.length >= 11); for (const k of kinds) assert.match(OPS_GUIDE, new RegExp(`"kind":"${k}"`), `add ${k}`);
  // the update targets by name, and the fields of each area
  for (const id of ["project", "avgVm", "settings", "network", "policy", "identity", "plan", "dr"]) assert.match(OPS_GUIDE, new RegExp(`"${id}"`), id);
  for (const k of ["rpo", "standby", "repNet", "edgeCfg", "nsxCfg", "stretched", "witness", "ext", "kit", "fdRacks", "torAsn", "breakGlass", "provisioning", "vlanPerRack", "bgp", "neHa", "sourceName", "members", "tier", "lag", "vds"])
    assert.match(OPS_GUIDE, new RegExp(`\\b${k}\\b`), k);
  for (const k of ["Disaster recovery", "protection group", "HCX", "NSX", "Identity", "IP and DNS plan", "Stretched"]) assert.match(ASSISTANT_SYSTEM, new RegExp(k), k);
  const names = TOOLS.map(t => t.name); for (const n of ["get_reference", "get_ip_plan"]) assert.ok(names.includes(n), n);
});

test("Disaster recovery: 'protect my cluster at the other site' becomes a protection to a recovery cluster there, sized by the engine", async () => {
  const { d, i2, wldCl, sB } = twoSites(), ctx = ctxOf(d, []), swap = swapFor(d, true);
  let step = 0, protId = "", recCl = "";
  const conn = standIn((_req, last) => {
    step++;
    if (step === 1) return { calls: [{ name: "get_design", input: {} }, { name: "get_reference", input: {} }] };
    if (step === 2) { const [view, ref] = last as [ReturnType<typeof designView>, { dr_methods: { id: string }[] }];
      assert.deepEqual(view.disaster_recovery.protections, []); assert.deepEqual(ref.dr_methods.map(m => m.id).sort(), ["array", "vr", "vsan"]);
      return { text: "There's no cluster at DC B to recover into, so I'll add one.", calls: [{ name: "propose_changes", input: { summary: "A recovery cluster at DC B and a protection of the workload cluster to it", ops: [
        { op: "add", kind: "domain", to: i2, hosts: 4, as: "rec" },
        { op: "add", kind: "protection", from: wldCl, to: "@rec.cluster", method: "vr", standby: "warm", as: "p" },
        { op: "update", id: "@p", values: { rpo: 60 } }] } }] }; }
    if (step === 3) { assert.equal(typeof last[0], "object", String(last[0])); protId = (last[0] as { new_ids: Record<string, string> }).new_ids.p; return { calls: [{ name: "get_design", input: {} }] }; }
    if (step === 4) { const v = last[0] as ReturnType<typeof designView>, p = v.disaster_recovery.protections[0], t = v.disaster_recovery.recovery_clusters[0];
      recCl = p.recovers_to_id; assert.notEqual(p.from_site, p.to_site, "it recovers at the other site");
      return { calls: [{ name: "propose_changes", input: { summary: "Recovery cluster sized for warm standby", ops: [{ op: "update", id: recCl, values: { hosts: Math.max(t.hosts_needed, 4) } }] } }] }; }
    if (step === 5) return { calls: [{ name: "check_design", input: {} }] };
    return { text: "Proposed: a protection of the workload cluster to a new recovery cluster at DC B, vSphere Replication, warm standby, 60-minute RPO. Apply it when you're ready." };
  });
  const t = await turn(conn, "m", ctx, swap, [], { text: "Create a protection group to protect my workload cluster across sites." });
  assert.match(t.reply, /Apply it/); assert.equal(ctx.batches.length, 2);
  const a = apply(d, ctx.batches.flatMap(b => b.ops)); assert.deepEqual(a.errors, []);
  const r = run(a.design), p = a.design.dr!.protections.find(x => x.id === protId)!;
  assert.deepEqual([p.from, p.method, p.standby, p.rpo], [wldCl, "vr", "warm", 60]);
  assert.equal(walk(a.design).find(w => w.cl.id === recCl)!.inst.site, sB);
  const tg = r.dr.targets.find(x => x.id === recCl)!; assert.equal(tg.status, "ok", `recovery cluster ${tg.hosts} hosts, needs ${tg.need}`);
  assert.ok(!r.warnings.some(w => w.lvl === "crit"), r.warnings.filter(w => w.lvl === "crit").map(w => w.t).join(" | "));
});

test("Sizing policies by id, HCX, NSX, identity and the IP plan: what the assistant reads and can change", () => {
  const { d, wldDom, wldCl } = twoSites();
  const vdi = { id: "vdi", name: "VDI", ver: 2, tier: "allowed" as const, values: { ...d.policy.values, cpuRatio: 6 } };
  const ctx: ToolCtx = { ...ctxOf(d, []), policies: { list: () => [{ id: "vdi", name: "VDI", builtin: true, version: 2, tierMode: "allowed", values: vdi.values }], assign: (id: string) => id === "vdi" ? structuredClone(vdi) : null } };
  // a policy by its id on a cluster, and back to inherit
  const op = policyIds({ op: "update", id: wldCl, values: { policy: "vdi" } }, ctx) as unknown as { values: { policy: { name: string } } }; assert.equal(op.values.policy.name, "VDI");
  assert.equal((policyIds({ op: "update", id: wldCl, values: { policy: "inherit" } }, ctx) as unknown as { values: { policy: null } }).values.policy, null);
  assert.throws(() => policyIds({ op: "update", id: wldCl, values: { policy: "nope" } }, ctx), /No sizing policy nope/);
  const ref = tool("get_reference").run({}, ctx) as { sizing_policies: { id: string }[]; identity_providers: { id: string }[]; rack_components: unknown[] };
  assert.deepEqual(ref.sizing_policies.map(p => p.id), ["vdi"]); assert.ok(ref.identity_providers.some(p => p.id === "okta")); assert.ok(ref.rack_components.length > 3);
  // one batch across the areas, checked like the form's edits
  const out = tool("propose_changes").run({ summary: "Policy, NSX, HCX, identity and naming", ops: [
    { op: "update", id: wldCl, values: { policy: "vdi", edge: true, edgeCfg: { nodes: 2, size: "large" } } },
    { op: "update", id: wldDom, values: { nsxCfg: { conn: "centralized" } } },
    { op: "add", kind: "hcx", source: "", target: wldDom, as: "h" }, { op: "update", id: "@h", values: { sourceName: "Legacy DC", ne: 2 } },
    { op: "update", id: "identity", values: { mode: "instance", idp: "okta", provisioning: "scim" } }, { op: "add", kind: "role", starter: true },
    { op: "update", id: "plan", values: { domain: "example.internal", vlanPerRack: "unique" } }] }, ctx) as { taken: number };
  assert.equal(out.taken, 7);
  const v = designView(ctx.draft), cl = v.fleets[0].instances[0].domains.flatMap(x => x.clusters).find(c => c.id === wldCl)!;
  assert.deepEqual([cl.policy, cl.edge_cluster, cl.edge], ["VDI", true, { nodes: 2, size: "large" }]);
  assert.equal(v.hcx[0].source_name, "Legacy DC"); assert.equal(v.identity.provider, "okta"); assert.equal(v.identity.roles.length, 3); assert.equal(v.ip_and_dns_plan.vlans_per_rack, "unique");
  // the IP plan: networks with the keys the plan's net takes
  const ip = ipView(ctx.draft); assert.ok(ip.networks.length > 3 && ip.networks.every(n => n.key));
  const k = ip.networks[0].key, set = tool("propose_changes").run({ summary: "A subnet the architect gave", ops: [{ op: "update", id: "plan", values: { net: { key: k, cidr: "10.10.0.0/24", vlan: 1010 } } }] }, ctx) as { taken: number };
  assert.equal(set.taken, 1); assert.equal(ipView(ctx.draft).networks.find(n => n.key === k)!.cidr, "10.10.0.0/24");
});

// ---- the design as it is now, with every message ----
import { outline } from "../../vcf9/src/ai/tools.ts";
import { rebase, designNow, DESIGN_NOW } from "../../vcf9/src/ai/assistant.ts";

/** the text of a message's blocks (or the message itself) */
const textOf = (m: { content: unknown }) => typeof m.content === "string" ? m.content : (m.content as { type: string; text?: string; content?: string }[]).map(b => b.text ?? b.content ?? "").join("\n");

test("The assistant always sees the design now: it comes with the message and after each change, by the names the architect sees; the instructions never change", async () => {
  const { d, wldCl } = twoSites(), ctx = ctxOf(d, []), swap = swapFor(d, true);
  const w = walk(d).find(x => x.cl.id === wldCl)!, name = clName(w.fleet, w.fi, w.ii, w.dom, w.ci);
  const o = outline(d); assert.match(o, new RegExp(`cluster ${name} \\(vSphere [a-z0-9-]+\\) \\[${wldCl}\\] \\d+ hosts`)); assert.match(o, /DC B \[s\d+\]/); assert.match(o, /Totals: \d+ hosts/);
  // the architect names the cluster; the model finds its id in the message without reading, and sees its own change next round
  const conn = standIn((req) => { const last = textOf(req.messages[req.messages.length - 1]);
    if (req.messages.length === 1) { const id = new RegExp(`cluster ${name} .*?\\[(c\\d+)\\]`).exec(last)![1];
      return { calls: [{ name: "propose_changes", input: { summary: "Two more hosts", ops: [{ op: "update", id, values: { hosts: w.cl.hosts + 2 } }] } }] }; }
    return { text: "Proposed two more hosts. Apply it when you're ready." }; });
  await turn(conn, "m", ctx, swap, [], { text: `Add two hosts to ${name}.` });
  const [r1, r2] = conn.requests, m1 = textOf(r1.messages[0]), m2 = textOf(r2.messages[r2.messages.length - 1]);
  assert.ok(m1.startsWith(DESIGN_NOW) && m1.includes(`[${wldCl}] ${w.cl.hosts} hosts`) && m1.endsWith(`Add two hosts to ${name}.`));
  assert.ok(m2.includes(`${DESIGN_NOW}`) && m2.includes(`[${wldCl}] ${w.cl.hosts + 2} hosts`), "refreshed after the change");
  assert.ok(conn.requests.every(r => r.system === ASSISTANT_SYSTEM), "the instructions are the same on every request");
  // the next message carries no outline when nothing changed since it was sent
  await turn(conn, "m", ctx, swap, [...conn.requests[1].messages, { role: "assistant", content: [{ type: "text", text: "ok" }] }], { text: "Thanks." });
  assert.ok(!textOf(conn.requests[2].messages[conn.requests[2].messages.length - 1]).includes(DESIGN_NOW));
  // stand-in names apply to it too
  const named = apply(d, [{ op: "update", id: "project", values: { customer: "Contoso Bank" } }, { op: "update", id: "plan", values: { domain: "contoso.example" } }]).design;
  const sent = designNow(ctxOf(named, []), swapFor(named, true))!; assert.ok(sent.startsWith(DESIGN_NOW) && !/contoso/i.test(sent), "no real names in what's sent");
});

test("Edits in the form while talking: the draft follows them, and a waiting proposal is replayed on top (or the architect is told it no longer fits)", () => {
  const { d, wldCl, wldDom } = twoSites();
  // nothing proposed: the draft is the design now, and the assistant is told
  const c1 = ctxOf(d, []), d1 = apply(d, [{ op: "update", id: wldCl, values: { hosts: 9 } }]).design;
  const x1 = rebase(c1, d1)!; assert.equal(c1.draft, d1); assert.equal(x1.note, ""); assert.match(x1.tell, /changed the design in the form/);
  assert.equal(rebase(c1, d1), null, "nothing to say when nothing changed");
  // a proposal waiting (a new cluster), then the architect renames the domain: both are in the draft
  const c2 = ctxOf(d, []); tool("propose_changes").run({ summary: "Another cluster", ops: [{ op: "add", kind: "cluster", to: wldDom, hosts: 4 }] }, c2);
  const d2 = apply(d, [{ op: "update", id: wldDom, values: { name: "Payments" } }]).design, x2 = rebase(c2, d2)!;
  assert.match(x2.note, /sits on top of your changes/); const dm = walk(c2.draft).find(x => x.dom.id === wldDom)!.dom; assert.deepEqual([dm.name, dm.clusters.length], ["Payments", 2]);
  // the architect removes the domain the proposal adds to: told, and the draft stays as it was
  const c3 = ctxOf(d, []); tool("propose_changes").run({ summary: "Another cluster", ops: [{ op: "add", kind: "cluster", to: wldDom, hosts: 4 }] }, c3);
  const before = c3.draft, d3 = apply(d, [{ op: "remove", id: wldDom }]).design, x3 = rebase(c3, d3)!;
  assert.match(x3.note, /no longer fits/); assert.equal(c3.draft, before);
  // the desktop app keeps the policy library after Apply and Discard (one place makes the context)
  const src = readFileSync(new URL("../../vcf9/src/pro/ai.ts", import.meta.url), "utf8");
  assert.match(src, /const freshCtx = \(d: Design\): ToolCtx => \(\{ base: d, draft: d, batches: \[\], files: S\.files, policies: lib \}\)/);
  assert.doesNotMatch(src, /S\.ctx = \{ base:/);
});

test("Performance: the design outline for a large design takes little time", () => {
  let d = newDesign(); const f = d.fleets[0];
  for (let i = 0; i < 40; i++) { const a = apply(d, [{ op: "add", kind: "domain", to: f.instances[0].id, hosts: 16 }]); d = a.design; }
  const r = run(d), t = performance.now(); for (let i = 0; i < 5; i++) outline(d, r); const ms = (performance.now() - t) / 5;
  assert.ok(ms < 60, `${ms.toFixed(1)} ms`); assert.ok(outline(d, r).length < 24_100);
});

// ---- tokens: Claude's prompt caching, old reads shrunk, and what each answer used ----
import { anthropicBody, costOf, toOpenAi } from "../../studio/src/ai/connector.ts";
import { compact, REPLACED } from "../../vcf9/src/ai/assistant.ts";
import { usedText, addUsed } from "../../vcf9/src/ai/panel.ts";

test("Claude's prompt caching: cache points after the tools, the instructions, the design now and the conversation; nothing else changes", () => {
  const req = { model: "claude-sonnet-5-5", max_tokens: 100, system: "RULES" + "DESIGN", messages: [{ role: "user" as const, content: "hi" }, { role: "assistant" as const, content: [{ type: "text" as const, text: "ok" }] }, { role: "user" as const, content: "more" }],
    tools: [{ name: "a", description: "", input_schema: {} }, { name: "b", description: "", input_schema: {} }] };
  assert.deepEqual(anthropicBody(req), req, "no cache asked: the request as it was");
  const b = anthropicBody({ ...req, cache: { staticSystem: 5 } }) as { system: { text: string; cache_control?: unknown }[]; tools: { cache_control?: unknown }[]; messages: { content: { cache_control?: unknown }[] | string }[]; cache?: unknown };
  assert.equal(b.cache, undefined); assert.deepEqual(b.system.map(x => [x.text, !!x.cache_control]), [["RULES", true], ["DESIGN", true]]);
  assert.deepEqual(b.tools.map(t => !!t.cache_control), [false, true]);
  assert.equal(b.messages[0].content, "hi"); assert.ok((b.messages[2].content as { cache_control?: unknown }[])[0].cache_control, "the last message ends the cached part");
  assert.ok(!("cache" in toOpenAi({ ...req, cache: { staticSystem: 5 } })), "other providers don't see it");
  // costs: Sonnet 5.5 at $2 in, $10 out per million; a cache write 1.25 times the input price, a read 0.1 times
  assert.equal(costOf("claude-sonnet-5-5", { input_tokens: 1_000_000, output_tokens: 0 }), 2);
  assert.equal(Math.round(costOf("claude-sonnet-5-5", { input_tokens: 1000, output_tokens: 1000, cache_creation_input_tokens: 4000, cache_read_input_tokens: 20000 })! * 1e6), 1000 * 2 + 1000 * 10 + 4000 * 2.5 + 20000 * 0.2);
  assert.equal(costOf("qwen3.8:27b", { input_tokens: 1, output_tokens: 1 }), null);
  assert.equal(usedText({ input: 3000, cached: 9000, output: 400, cost: 0.023 }), "12,000 tokens in (9,000 from the cache) · 400 out · about 2 cents");
  assert.equal(usedText(addUsed({ input: 1, cached: 0, output: 1, cost: null }, { input: 1, cached: 0, output: 1, cost: null })), "2 tokens in · 2 out");
});

test("Old reads shrink once a newer one replaces them; files and other results stay; every call keeps its result", async () => {
  const { d } = twoSites(), ctx = ctxOf(d, []);
  const conn = standIn((req) => { const n = req.messages.filter(m => m.role === "assistant").length;
    if (n === 0) return { calls: [{ name: "get_design", input: {} }, { name: "get_ip_plan", input: { site: "DC B" } }] };
    if (n === 1) return { calls: [{ name: "get_design", input: {} }, { name: "get_ip_plan", input: {} }, { name: "check_design", input: {} }] };
    return { text: "Done." }; });
  const t = await turn(conn, "claude-sonnet-5-5", ctx, swapFor(d, true), [], { text: "Look twice." });
  const results = t.history.flatMap(m => Array.isArray(m.content) ? m.content.filter(b => b.type === "tool_result") : []) as { content: string }[];
  assert.equal(results.length, 5); assert.equal(results[0].content, REPLACED, "the first design read is replaced");
  assert.notEqual(results[1].content, REPLACED, "an IP plan read for one site isn't replaced by one for every site");
  assert.ok(results.slice(2).every(r => r.content !== REPLACED));
  // what went to the model: caching asked, the instructions marked as the part that never changes
  assert.ok(conn.requests.every(r => r.cache?.staticSystem === ASSISTANT_SYSTEM.length));
  assert.equal(compact(structuredClone(t.history)), -1, "nothing left to shrink");
});

// ---- Claude's preserved thinking: the conversation stays append-only ----
import { dropThinking, boundElsewhere, keyConnector } from "../../studio/src/ai/connector.ts";
import { trim } from "../../vcf9/src/ai/assistant.ts";

test("Preserved thinking: every request extends the last one as it was sent, thinking goes back as it came, and only what follows a shortened read loses its thinking", async () => {
  const { d } = twoSites(), ctx = ctxOf(d, []), swap = swapFor(d, true);
  let k = 0;
  const conn = standIn(() => { k++;
    if (k === 1) return { calls: [{ name: "get_design", input: {} }] };
    if (k === 2) return { calls: [{ name: "propose_changes", input: { summary: "Name", ops: [{ op: "update", id: "project", values: { notes: "x" } }] } }] };
    if (k === 3) return { text: "Done." };
    if (k === 4) return { calls: [{ name: "check_design", input: {} }] };
    return { text: "Still done." }; });
  // the stand-in's replies carry a thinking block, as Claude's do
  const send = conn.send.bind(conn);
  conn.send = async (req, sig) => { const r = await send(req, sig); return { ...r, content: [{ type: "thinking", thinking: `t${k}`, signature: `s${k}` } as never, ...r.content] }; };
  const t1 = await turn(conn, "m", ctx, swap, [], { text: "Do it." });
  await turn(conn, "m", ctx, swap, t1.history, { text: "Check it." });
  const R = conn.requests;
  for (let i = 1; i < R.length; i++) {
    assert.equal(R[i].system, R[0].system); assert.deepEqual(R[i].tools, R[0].tools);
    assert.deepEqual(R[i].messages.slice(0, R[i - 1].messages.length), R[i - 1].messages, `request ${i + 1} extends request ${i}`);
  }
  assert.ok(R[R.length - 1].messages.some(m => Array.isArray(m.content) && m.content.some(b => (b as { type: string }).type === "thinking" && (b as { signature?: string }).signature === "s1")), "thinking goes back as it came");
  // a shortened read (a newer one of the same kind came) takes the thinking after it, and only that
  const h = [{ role: "user" as const, content: "a" }, { role: "assistant" as const, content: [{ type: "thinking", thinking: "1", signature: "1" } as never, { type: "text" as const, text: "b" }] },
    { role: "user" as const, content: "c" }, { role: "assistant" as const, content: [{ type: "thinking", thinking: "2", signature: "2" } as never, { type: "text" as const, text: "d" }] }];
  const out = dropThinking(h, 2); assert.equal(out[1], h[1], "thinking before the change stays"); assert.deepEqual(out[3].content, [{ type: "text", text: "d" }]);
  // dropping older turns takes the thinking of the turns kept
  const long = Array.from({ length: 50 }, (_, i) => i % 2 ? { role: "assistant" as const, content: [{ type: "thinking", thinking: "t", signature: "s" } as never, { type: "text" as const, text: "ok" }] } : { role: "user" as const, content: `q${i}` });
  const kept = trim(long); assert.ok(kept.length < long.length && kept.every(m => typeof m.content === "string" || !m.content.some(b => (b as { type: string }).type === "thinking")));
});

test("Preserved thinking: a conversation Claude's API refuses as bound to a different conversation is sent once more with its thinking dropped, and stays that way", async () => {
  const { d } = twoSites(), ctx = ctxOf(d, []), seen: AiRequest[] = [];
  const err = "the AI service couldn't use that request. messages.1.content.0: Invalid `signature` in `thinking` block. The block is bound to a different conversation.";
  const conn = { label: "x", async send(req: AiRequest) { seen.push(req); if (!req.recover) throw new Error(err); return { content: [{ type: "text", text: "ok" }], stop_reason: "end_turn" } as AiResponse; } } as Connector;
  const t = await turn(conn, "m", ctx, swapFor(d, true), [], { text: "Hi." });
  assert.equal(t.reply, "ok"); assert.deepEqual(seen.map(r => !!r.recover), [false, true]); assert.ok(ctx.recover);
  await turn(conn, "m", ctx, swapFor(d, true), t.history, { text: "Again." }); assert.equal(seen[2].recover, true, "the rest of the conversation keeps it");
  assert.ok(boundElsewhere(new Error(err))); assert.ok(!boundElsewhere(new Error("overloaded")));
  // what goes to Claude: the beta header and the setting that drops the stale thinking
  const calls: { url: string; init: RequestInit }[] = [];
  const kc = keyConnector("sk-ant-x", async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify({ content: [], stop_reason: "end_turn" }), { status: 200 }); });
  await kc.send({ model: "claude-sonnet-5-5", max_tokens: 10, system: "s", messages: [{ role: "user", content: "hi" }], recover: true });
  await kc.send({ model: "claude-sonnet-5-5", max_tokens: 10, system: "s", messages: [{ role: "user", content: "hi" }] });
  const [a, b] = calls.map(c => ({ h: c.init.headers as Record<string, string>, body: JSON.parse(String(c.init.body)) }));
  assert.equal(a.h["anthropic-beta"], "thinking-binding-controls-2026-08-01"); assert.deepEqual(a.body.thinking, { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } }); assert.ok(!("recover" in a.body));
  assert.equal(b.h["anthropic-beta"], undefined); assert.ok(!("thinking" in b.body), "nothing changes for a conversation that doesn't need it");
});

test("Stand-in names cover sites, instances, named domains, identity and DNS/NTP server addresses, and come back exactly", () => {
  const { d, sB, i2, wldDom } = twoSites();
  const named = apply(d, [{ op: "update", id: "project", values: { customer: "Acme Financial" } }, { op: "update", id: "plan", values: { domain: "acme.example", customer: "acme" } },
    { op: "update", id: d.sites[0].id, values: { name: "Ashburn", dns: "10.10.0.10, 10.10.0.1", ntp: "ntp.corp-time.net" } }, { op: "update", id: sB, values: { name: "Dallas" } }, { op: "update", id: i2, values: { name: "Dallas DR" } },
    { op: "update", id: wldDom, values: { name: "Payments" } }, { op: "update", id: "identity", values: { idp: "entra", url: "https://login.microsoftonline.com/acme-tenant", breakGlass: { holder: "Jane Doe", vault: "CyberArk" } } }]).design;
  const w = swapFor(named, true), text = "Acme Financial: Ashburn and Dallas (Dallas DR), domain Payments, DNS 10.10.0.10 and 10.10.0.1, NTP ntp.corp-time.net, IdP https://login.microsoftonline.com/acme-tenant, held by Jane Doe in CyberArk, block 10.10.0.0/16, acme.example";
  const out = w.out(text);
  for (const real of ["Acme", "Ashburn", "Dallas", "Payments", "10.10.0.10", "10.10.0.1,", "corp-time", "microsoftonline", "Jane Doe", "CyberArk", "acme.example"]) assert.ok(!out.includes(real), `${real} went out: ${out}`);
  assert.match(out, /192\.0\.2\.\d+ and 192\.0\.2\.\d+/); assert.match(out, /10\.10\.0\.0\/16/, "address blocks stay");
  assert.equal(w.back(out), text, "and come back exactly");
  assert.equal(swapFor(named, false).out(text), text, "off: nothing changes");
});
