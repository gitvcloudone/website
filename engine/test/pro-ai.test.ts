// The AI assistant in VCF Design Studio Pro, with a stand-in model (CI never needs a key): files read in the browser, the engine's
// host counts, a question when it needs one, proposals on a draft, stand-in names out and real ones back, and the golden case:
// five RVTools exports, one data center each, five fault-domain racks at the main site, from a blank design.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import XLSX from "xlsx";
import { blankDesign, newDesign, walk } from "../../vcf9/src/design.ts";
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
