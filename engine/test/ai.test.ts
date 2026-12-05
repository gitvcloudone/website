// Step 9: the AI layer, tested with a stand-in API (no key, no network). The AI suggests and explains;
// the engine decides; customer facts and real names stay home.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import * as engine from "../src/index.ts";
import * as store from "../../studio/src/store.ts";
import * as flags from "../../studio/src/flags.ts";
import { CASES } from "../fixtures/cases.mjs";
import { buildInputs } from "../baseline/harness.mjs";
import { fakeFiles } from "../baseline/rvtools-files.mjs";
import { keyConnector, hostedConnector, openAiConnector, toOpenAi, fromOpenAi } from "../../studio/src/ai/connector.ts";
import { loadAi, saveAi, aiReady, connectorFor, DEFAULT_AI, PROVIDERS, problem, listModels, testConnection, modelOf } from "../../studio/src/ai/providers.ts";
import type { AiRequest, AiResponse, Connector, ContentBlock } from "../../studio/src/ai/connector.ts";
import { redactorFor, backDeep } from "../../studio/src/ai/redact.ts";
import { catalog, coerce } from "../../studio/src/ai/catalog.ts";
import { TOOLS, changesToOps, designSummary, impactOf } from "../../studio/src/ai/tools.ts";
import type { Suggestion } from "../../studio/src/ai/tools.ts";
import { ask, trimHistory, COPILOT_SYSTEM } from "../../studio/src/ai/copilot.ts";
import { draft, writerFacts } from "../../studio/src/ai/writer.ts";
import { copilotHtml, writerHtml, aiView, textHtml } from "../../studio/src/ai/panel.ts";
import { decisionRegister, evaluate } from "../../studio/src/rules.ts";
import { buildHld, walk, designSnap } from "../../studio/src/hld.ts";
import { hldDocx } from "../../studio/src/export/docx.ts";
import { stepHtml } from "../../studio/src/guided.ts";
import { toDrawio, topologyDiagram } from "../../studio/src/diagram.ts";
import { snapOf } from "../../studio/src/snap.ts";
import { slots } from "../../studio/src/slots.ts";

const caseDesign = (name: string) => {
  const i = buildInputs(engine, CASES.find(x => x.name === name)!, fakeFiles());
  const r = engine.loadDesign({ v: 1, tool: "vcf", settings: i.S, hostTypes: i.hostTypes, topo: i.topo, groups: i.groups });
  if (r.kind !== "design") throw new Error(); return r.design;
};
const must = (d: engine.Design, ops: store.Op[]) => { const o = store.propose(d, { source: "test", ops }); if (!o.ok) throw new Error(o.error); return o.design; };
/** A design with things that identify the customer. */
const acme = () => {
  let d = caseDesign("simple-basic");
  d = must(d, [{ op: "set", path: ["project", "customer"], value: "Acme Bank" }, { op: "set", path: ["project", "site"], value: "Ashburn" },
    { op: "set", path: ["project", "notes"], value: "Secret merger with Initech" },
    { op: "set", path: ["workload", "groups", 0, "name"], value: "Core banking" },
    { op: "set", path: ["network", "domain"], value: "acme.local" }, { op: "set", path: ["network", "dns"], value: "10.9.8.7" }, { op: "set", path: ["network", "ntp"], value: "10.9.8.6" }]);
  return d;
};
/** A stand-in API that replies from a script and records every request. */
function fakeApi(script: ((req: AiRequest) => AiResponse)[]) {
  const seen: AiRequest[] = [];
  const conn: Connector = { label: "fake", async send(req) { seen.push(structuredClone(req)); const f = script.shift(); if (!f) throw new Error("script ran out"); return f(req); } };
  return { conn, seen };
}
const say = (text: string): AiResponse => ({ content: [{ type: "text", text }], stop_reason: "end_turn" });
const call = (...uses: [string, Record<string, unknown>][]): AiResponse => ({ content: uses.map(([name, input], i) => ({ type: "tool_use", id: `t${i}${name}`, name, input }) as ContentBlock), stop_reason: "tool_use" });
const ids = () => { let n = 0; return () => `s${++n}`; };

test("connector: own key goes only to Anthropic with the browser-access header; errors in plain words; hosted plug uses sign-in cookies", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const ok = (body: unknown, status = 200) => async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify(body), { status }); };
  const res = await keyConnector("sk-ant-test", ok({ content: [{ type: "text", text: "hi" }], stop_reason: "end_turn" })).send({ model: "m", max_tokens: 10, system: "s", messages: [] });
  assert.equal(res.stop_reason, "end_turn");
  const h = calls[0].init.headers as Record<string, string>;
  assert.equal(calls[0].url, "https://api.anthropic.com/v1/messages"); assert.equal(h["x-api-key"], "sk-ant-test");
  assert.equal(h["anthropic-dangerous-direct-browser-access"], "true"); assert.equal(h["anthropic-version"], "2023-06-01");
  await assert.rejects(keyConnector("sk-ant-x", ok({ error: { message: "invalid x-api-key" } }, 401)).send({ model: "m", max_tokens: 1, system: "", messages: [] }), /API key wasn't accepted/);
  await assert.rejects(keyConnector("sk-ant-x", async () => { throw new TypeError("fetch failed"); }).send({ model: "m", max_tokens: 1, system: "", messages: [] }), /Couldn't reach the Claude API/);
  calls.length = 0;
  await hostedConnector("https://ai.example/api", ok(say("x"))).send({ model: "m", max_tokens: 1, system: "", messages: [] });
  assert.equal(calls[0].url, "https://ai.example/api"); assert.equal(calls[0].init.credentials, "include"); assert.equal((calls[0].init.headers as Record<string, string>)["x-api-key"], undefined, "no key in the browser for the hosted plug");
});

test("AI settings: not ready until set up; keys saved only when asked to remember them; the first release's settings still load", () => {
  const m: Record<string, string> = {}, st = { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; }, removeItem: (k: string) => { delete m[k]; } };
  assert.deepStrictEqual(loadAi(st), DEFAULT_AI); assert.equal(aiReady(DEFAULT_AI), false); assert.equal(connectorFor(DEFAULT_AI), null);
  const claude = (key: string, remember: boolean) => ({ ...DEFAULT_AI, remember, cfg: { anthropic: { key, base: "", model: "" } } });
  saveAi(st, claude("sk-ant-secret", false));
  assert.doesNotMatch(m["vcfStudio.ai"], /sk-ant-secret/); assert.equal(loadAi(st).cfg.anthropic?.key, "");
  saveAi(st, claude("sk-ant-secret", true));
  assert.equal(loadAi(st).cfg.anthropic?.key, "sk-ant-secret"); assert.ok(aiReady(loadAi(st)), "Claude has a default model");
  assert.equal(modelOf(loadAi(st)), "claude-sonnet-5-5");
  assert.match(problem(claude("not-a-key", false)), /start with sk-ant-/);
  assert.equal(loadAi({ ...st, getItem: () => "{broken" }).provider, "anthropic");
  // first release: { plug, key, model }
  m["vcfStudio.ai"] = JSON.stringify({ plug: "key", key: "sk-ant-old", remember: true, model: "claude-opus-5-5", standIns: false, hostedUrl: "" });
  const old = loadAi(st);
  assert.equal(old.provider, "anthropic"); assert.equal(old.cfg.anthropic?.key, "sk-ant-old"); assert.equal(modelOf(old), "claude-opus-5-5"); assert.equal(old.standIns, false); assert.ok(aiReady(old));
  m["vcfStudio.ai"] = JSON.stringify({ provider: "bogus", cfg: { openai: { key: 5, model: "gpt-x" } } });
  assert.equal(loadAi(st).provider, "anthropic", "an unknown provider falls back"); assert.equal(loadAi(st).cfg.openai?.key, "", "bad values dropped");
});

const oaReply = (message: unknown, finish = "stop") => ({ choices: [{ message, finish_reason: finish }], usage: { prompt_tokens: 7, completion_tokens: 3 } });
const recorder = (body: unknown | ((url: string) => unknown), status = 200) => {
  const calls: { url: string; init: RequestInit; body: any }[] = [];
  const f = async (url: string, init: RequestInit) => { calls.push({ url, init, body: init.body ? JSON.parse(String(init.body)) : null }); return new Response(JSON.stringify(typeof body === "function" ? (body as (u: string) => unknown)(url) : body), { status }); };
  return { f, calls };
};

test("OpenAI format: tools, tool calls and tool results translate both ways", () => {
  const req: AiRequest = { model: "m", max_tokens: 99, system: "sys", tools: [{ name: "get_design", description: "d", input_schema: { type: "object", properties: {} } }], messages: [
    { role: "user", content: "hi" },
    { role: "assistant", content: [{ type: "text", text: "Let me look." }, { type: "tool_use", id: "c1", name: "get_design", input: { a: 1 } }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "c1", content: "{...}" }, { type: "tool_result", tool_use_id: "c2", content: "bad", is_error: true }] }] };
  const o = toOpenAi(req, "max_completion_tokens");
  assert.equal(o.max_completion_tokens, 99); assert.equal(o.max_tokens, undefined);
  assert.deepStrictEqual(o.messages[0], { role: "system", content: "sys" });
  assert.deepStrictEqual(o.messages[2], { role: "assistant", content: "Let me look.", tool_calls: [{ id: "c1", type: "function", function: { name: "get_design", arguments: "{\"a\":1}" } }] });
  assert.deepStrictEqual(o.messages[3], { role: "tool", tool_call_id: "c1", content: "{...}" });
  assert.match(String(o.messages[4].content), /^Error: bad/);
  assert.deepStrictEqual(o.tools, [{ type: "function", function: { name: "get_design", description: "d", parameters: { type: "object", properties: {} } } }]);
  assert.equal(toOpenAi(req).max_tokens, 99);
  // back: tool calls (string or object arguments, missing ids, bad JSON), finish reasons, usage
  const r = fromOpenAi(oaReply({ content: null, tool_calls: [{ id: "x1", function: { name: "what_if", arguments: "{\"changes\":[]}" } }, { function: { name: "get_design", arguments: { k: 2 } } }, { function: { name: "check_rules", arguments: "{oops" } }] }, "stop"));
  assert.equal(r.stop_reason, "tool_use", "tool calls mean tool use even when a local server says stop");
  assert.deepStrictEqual(r.content.map(b => b.type === "tool_use" ? [b.id, b.name, b.input] : null), [["x1", "what_if", { changes: [] }], ["call_2", "get_design", { k: 2 }], ["call_3", "check_rules", { _unreadable: "{oops" }]]);
  assert.deepStrictEqual(r.usage, { input_tokens: 7, output_tokens: 3 });
  assert.equal(fromOpenAi(oaReply({ content: "cut" }, "length")).stop_reason, "max_tokens");
  assert.deepStrictEqual(fromOpenAi(oaReply({ content: "done" })).content, [{ type: "text", text: "done" }]);
  assert.throws(() => fromOpenAi({ error: "x" }), /expected form/);
});

test("providers: each goes to its own address with its own key; local ones send no key and explain how to let the site in", async () => {
  const set = (provider: any, c: { key?: string; base?: string; model?: string }) => ({ ...DEFAULT_AI, provider, cfg: { [provider]: { key: "", base: "", model: "", ...c } } });
  const cases: [string, any, string, string | null, string][] = [
    ["openai", { key: "sk-proj-1", model: "gpt-x" }, "https://api.openai.com/v1/chat/completions", "Bearer sk-proj-1", "max_completion_tokens"],
    ["google", { key: "AIza-g1", model: "gemini-3.8-flash" }, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", "Bearer AIza-g1", "max_tokens"],
    ["openrouter", { key: "sk-or-v1-2", model: "google/gemini-x" }, "https://openrouter.ai/api/v1/chat/completions", "Bearer sk-or-v1-2", "max_tokens"],
    ["xai", { key: "xai-3", model: "grok-x" }, "https://api.x.ai/v1/chat/completions", "Bearer xai-3", "max_completion_tokens"],
    ["ollama", { model: "qwen3" }, "http://localhost:11434/v1/chat/completions", null, "max_tokens"],
    ["lmstudio", { model: "local-model" }, "http://localhost:1234/v1/chat/completions", null, "max_tokens"],
    ["custom", { base: "https://llm.example.com/v1/", model: "m" }, "https://llm.example.com/v1/chat/completions", null, "max_tokens"],
  ];
  for (const [id, c, url, auth, tokens] of cases) {
    const s = set(id, c); assert.equal(problem(s), "", id);
    const { f, calls } = recorder(oaReply({ content: "OK" }));
    assert.match(await testConnection(s, f), /Connected: .* answered "OK"/, id);
    assert.equal(calls[0].url, url, id);
    const h = calls[0].init.headers as Record<string, string>;
    assert.equal(h.authorization ?? null, auth, id); assert.equal(h["x-api-key"], undefined, id);
    assert.equal(calls[0].body.model, c.model); assert.ok(tokens in calls[0].body, `${id} uses ${tokens}`);
  }
  assert.match(problem(set("openai", { model: "m" })), /Add your OpenAI API key/);
  assert.match(problem(set("openrouter", { key: "sk-ant-x", model: "m" })), /start with sk-or-/);
  assert.match(problem(set("ollama", {})), /Choose a model/);
  assert.match(problem(set("custom", { model: "m" })), /Enter the service's API address/);
  assert.match(problem(set("custom", { base: "http://10.0.0.5:8000/v1", model: "m" })), /https:\/\/, or be http:\/\/localhost/, "plain http only to this computer");
  // a local server that can't be reached (or blocks the site) gets the fix in the message
  const down = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(testConnection(set("ollama", { model: "qwen3" }), down), /OLLAMA_ORIGINS/);
  await assert.rejects(testConnection(set("lmstudio", { model: "x" }), down), /Enable CORS/);
  const { f: e401 } = recorder({ error: { message: "bad key" } }, 401);
  await assert.rejects(testConnection(set("openai", { key: "sk-1", model: "m" }), e401), /API key wasn't accepted/);
  const { f: e404 } = recorder({ error: { message: "model not found" } }, 404);
  await assert.rejects(testConnection(set("xai", { key: "xai-1", model: "nope" }), e404), /xAI \(Grok\) doesn't know that model.*model not found/);
});

test("Ollama: a tool-only turn is sent with empty text, never null (Ollama rejects null: \"invalid message content type: <nil>\")", async () => {
  const d = acme(), sent: any[] = [];
  const script = [
    () => oaReply({ content: null, tool_calls: [{ id: "a", type: "function", function: { name: "get_design", arguments: "{}" } }] }, "tool_calls"),
    () => oaReply({ content: "Done." }),
  ];
  const ollamaLike = async (_u: string, init: RequestInit) => {   // answers like Ollama's /v1/chat/completions
    const body = JSON.parse(String(init.body)); sent.push(body);
    const bad = body.messages.find((m: any) => typeof m.content !== "string");
    if (bad) return new Response(JSON.stringify({ error: { message: "invalid message content type: <nil>" } }), { status: 400 });
    return new Response(JSON.stringify(script.shift()!()));
  };
  const s = { ...DEFAULT_AI, provider: "ollama" as const, cfg: { ollama: { key: "", base: "", model: "qwen3.6:27b" } } };
  const out = await ask(connectorFor(s, ollamaLike)!, "qwen3.6:27b", d, redactorFor(d, true), [], "Explain the design", [], ids());
  assert.equal(out.reply, "Done.");
  assert.equal(sent[1].messages.find((m: any) => m.role === "assistant").content, "");
  // and a follow-up question carrying that history works too
  script.push(() => oaReply({ content: "Still here." }));
  assert.equal((await ask(connectorFor(s, ollamaLike)!, "qwen3.6:27b", d, redactorFor(d, true), out.history, "you there?", [], ids())).reply, "Still here.");
});

test("load models: OpenRouter lists only tool-capable models; OpenAI hides non-chat models; Claude uses its own headers", async () => {
  const set = (provider: any, key = "") => ({ ...DEFAULT_AI, provider, cfg: { [provider]: { key, base: "", model: "" } } });
  let r = recorder({ data: [{ id: "anthropic/claude-x", name: "Claude X" }, { id: "google/gemini-y", name: "Gemini Y" }] });
  assert.deepStrictEqual(await listModels(set("openrouter", "sk-or-1"), "openrouter", r.f), [["anthropic/claude-x", "Claude X"], ["google/gemini-y", "Gemini Y"]]);
  assert.equal(r.calls[0].url, "https://openrouter.ai/api/v1/models?supported_parameters=tools");
  r = recorder({ data: [{ id: "gpt-x" }, { id: "text-embedding-3-small" }, { id: "whisper-1" }, { id: "gpt-x-mini" }] });
  assert.deepStrictEqual((await listModels(set("openai", "sk-1"), "openai", r.f)).map(m => m[0]), ["gpt-x", "gpt-x-mini"]);
  r = recorder({ data: [{ id: "claude-sonnet-5-5", display_name: "Claude Sonnet 5.5" }] });
  await listModels(set("anthropic", "sk-ant-1"), "anthropic", r.f);
  assert.equal(r.calls[0].url, "https://api.anthropic.com/v1/models"); assert.equal((r.calls[0].init.headers as Record<string, string>)["anthropic-dangerous-direct-browser-access"], "true");
  r = recorder({ object: "list", data: [] });
  await assert.rejects(listModels(set("ollama"), "ollama", r.f), /Download one first/);
  await assert.rejects(listModels(set("openai"), "openai", r.f), /API key first/);
});

test("copilot works the same over an OpenAI-format provider: tools run, proposals wait, real names stay home", async () => {
  const d = acme(); const sent: any[] = [];
  const script = [
    () => oaReply({ content: null, tool_calls: [{ id: "a", type: "function", function: { name: "get_design", arguments: "{}" } }] }, "tool_calls"),
    () => oaReply({ content: "Customer A has a sound design." }),
  ];
  const f = async (_u: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response(JSON.stringify(script.shift()!())); };
  const conn = openAiConnector({ name: "OpenAI", base: "https://api.openai.com/v1", key: "sk-1", tokens: "max_completion_tokens" }, f);
  const out = await ask(conn, "gpt-x", d, redactorFor(d, true), [], "Is Acme Bank's design sound?", [], ids());
  assert.equal(out.reply, "Acme Bank has a sound design.");
  assert.equal(sent.length, 2); assert.ok(sent[0].tools.length >= 6, "every copilot tool offered");
  const toolMsg = sent[1].messages.find((m: any) => m.role === "tool");
  assert.equal(toolMsg.tool_call_id, "a"); assert.match(toolMsg.content, /Customer A/);
  assert.doesNotMatch(JSON.stringify(sent), /Acme|Ashburn|Initech|10\.9\.8/, "no real names or addresses sent");
});

test("stand-in names: customer details go out swapped and come back real; addresses and notes never go out", () => {
  const d = acme(), red = redactorFor(d, true), sent = red.out(JSON.stringify(designSummary(d)));
  for (const real of ["Acme Bank", "Ashburn", "Core banking", "acme.local", "10.9.8.7", "10.9.8.6", "Initech"]) assert.ok(!sent.includes(real), `${real} not sent`);
  for (const stand of ["Customer A", "Site A", "Workload group 1"]) assert.ok(sent.includes(stand), `${stand} sent instead`);
  assert.equal(red.back("Customer A runs Workload group 1 at Site A"), "Acme Bank runs Core banking at Ashburn");
  assert.deepStrictEqual(backDeep({ a: ["Customer A"], b: 2 }, red), { a: ["Acme Bank"], b: 2 });
  const off = redactorFor(d, false); assert.equal(off.out("Acme Bank"), "Acme Bank");
  const s = JSON.stringify(designSummary(d)); assert.ok(!s.includes("10.9.8.7") && !s.includes("Initech"), "even without stand-ins, addresses and notes aren't in the summary");
});

test("catalogue: design choices only; customer facts can't be set; values are checked", () => {
  const d = acme(), cat = catalog(d), idsOf = cat.map(s => s.id);
  assert.ok(idsOf.length > 40);
  for (const id of idsOf) assert.match(id, /^(policy|fleet|addons|hostType|nics|cluster|net|nsx|identity)\./, id);
  assert.ok(!idsOf.some(id => /dns|ntp|domain$|Asn|idp|roles|breakGlass|plan|workload|project|customer/i.test(id)), "no customer facts");
  assert.deepStrictEqual(idsOf.filter(i => i.startsWith("identity.")), ["identity.mode"]);
  const nplus = cat.find(s => s.id.endsWith(".nPlus"))!;
  assert.deepStrictEqual(coerce(nplus, "2"), { ok: true, value: 2 }); assert.equal(coerce(nplus, 9).ok, false);
  const ratio = cat.find(s => s.id === "policy.cpuRatio")!; assert.equal(coerce(ratio, -1).ok, false); assert.equal(coerce(ratio, "abc").ok, false);
  assert.equal(changesToOps(d, [{ setting: "project.customer", value: "x" }], redactorFor(d, true)).ok, false);
  assert.equal(changesToOps(d, [{ setting: "policy.cpuRatio", value: 0 }], redactorFor(d, true)).ok, false);
  assert.equal(changesToOps(d, [], redactorFor(d, true)).ok, false);
});

test("what-if and proposals: the engine's numbers, and the design itself never changes", () => {
  const d = acme(), before = snapOf(d), red = redactorFor(d, true);
  const cid = d.topology.instances[0].wlds[0].clusters[0].id, sug: Suggestion[] = [], ctx = { design: d, red, suggestions: sug, nextId: ids() };
  const w = TOOLS.find(t => t.name === "what_if")!.run({ changes: [{ setting: `cluster.${cid}.nPlus`, value: 2 }] }, ctx) as { before: { hosts: number }; after: { hosts: number } };
  const changed = must(d, catalog(d).find(s => s.id === `cluster.${cid}.nPlus`)!.ops(2));
  assert.equal(w.after.hosts, store.sizeDesign(changed).hosts, "after = the engine on the changed design");
  assert.equal(w.before.hosts, store.sizeDesign(d).hosts);
  TOOLS.find(t => t.name === "propose_changes")!.run({ summary: "N+2 on the workload cluster", reason: "Customer A wants maintenance headroom", changes: [{ setting: `cluster.${cid}.nPlus`, value: 2 }] }, ctx);
  assert.equal(sug.length, 1); assert.equal(sug[0].status, "pending"); assert.equal(sug[0].reason, "Acme Bank wants maintenance headroom", "real names back in what the architect sees");
  assert.deepStrictEqual(sug[0].after, impactOf(changed));
  assert.equal(snapOf(d), before, "tools never change the design");
  assert.throws(() => TOOLS.find(t => t.name === "explain_cluster")!.run({ cluster: "nope" }, ctx), /No cluster nope/);
});

test("copilot: reads through tools, sends only stand-ins, returns real names, and proposals wait for the architect", async () => {
  const d = acme(), before = snapOf(d), cid = d.topology.instances[0].wlds[0].clusters[0].id;
  const { conn, seen } = fakeApi([
    () => call(["get_design", {}]),
    () => call(["propose_changes", { summary: "N+2 for Workload group 1's cluster", reason: "headroom", changes: [{ setting: `cluster.${cid}.nPlus`, value: 2 }] }], ["no_such_tool", {}]),
    () => call(["what_if", { changes: [{ setting: "workload.groups", value: 1 }] }]),
    () => say("Customer A's design has **room**. I proposed N+2; apply it if you agree."),
  ]);
  const sug: Suggestion[] = [];
  const out = await ask(conn, "claude-sonnet-5-5", d, redactorFor(d, true), [], "How does Acme Bank's design look?", sug, ids());
  assert.equal(out.reply, "Acme Bank's design has **room**. I proposed N+2; apply it if you agree.");
  assert.deepStrictEqual(out.steps, ["Read the design", "Proposed a change", "Ran a what-if"]);
  const wire = JSON.stringify(seen);
  for (const real of ["Acme Bank", "Core banking", "acme.local", "10.9.8.7"]) assert.ok(!wire.includes(real), `${real} never sent`);
  assert.equal(seen[0].system, COPILOT_SYSTEM); assert.ok(seen[0].tools!.some(t => t.name === "propose_changes"));
  const third = seen[2].messages.at(-1)!.content as ContentBlock[];
  assert.ok(third.some(b => b.type === "tool_result" && b.is_error && /No tool no_such_tool/.test(b.content)), "an unknown tool is an error the model sees");
  const fourth = seen[3].messages.at(-1)!.content as ContentBlock[];
  assert.ok(fourth.some(b => b.type === "tool_result" && b.is_error && /not changeable setting/.test(b.content)), "customer facts refused");
  assert.equal(sug.length, 1); assert.equal(sug[0].summary, "N+2 for Core banking's cluster"); assert.equal(snapOf(d), before, "nothing applied");
  // tool calls stay paired with their results when the history is trimmed
  const t = trimHistory([...out.history, ...out.history, ...out.history], 6);
  assert.ok(t[0].role === "user" && typeof t[0].content === "string");
});

test("applying an AI suggestion goes through the same checks and is recorded as AI-suggested in the register and the HLD", () => {
  const d = acme(), cid = d.topology.instances[0].wlds[0].clusters[0].id;
  const c = changesToOps(d, [{ setting: `cluster.${cid}.nPlus`, value: 2 }], redactorFor(d, false)); if (!c.ok) throw new Error(c.error);
  const x = must(d, [...c.ops, { op: "set", path: ["decisions", "ai"], value: [{ summary: "N+2 on wld01", reason: "headroom", at: "2026-11-27", paths: [`cluster.${cid}.nPlus`] }] }]);
  assert.equal(x.topology.instances[0].wlds[0].clusters[0].nPlus, 2);
  const r = store.sizeDesign(x), reg = decisionRegister(x, evaluate(x, r));
  assert.ok(reg.some(e => e.kind === "ai" && e.text === "N+2 on wld01" && e.reason === "headroom"));
  const dec = walk(buildHld(x, r, "2026-11-27")).find(s => s.s.id === "decisions")!.s;
  assert.ok(dec.blocks.some(b => b.t === "table" && b.rows.some(row => row.includes("N+2 on wld01") && row.some(v => /AI-suggested/.test(v)))));
  const saved = engine.loadDesign(engine.serializeDesign(x)); if (saved.kind !== "design") throw new Error();
  assert.deepStrictEqual(saved.design.decisions.ai, x.decisions.ai, "the record survives a save");
});

test("writer: drafts from the design's facts with stand-ins, stored labelled; flagged when the design changes; edits labelled", async () => {
  const d = acme();
  const { conn, seen } = fakeApi([() => say("# Heading\n\nCustomer A gets a **solid** design.\n\n\n\nSecond paragraph.")]);
  const n = await draft(conn, "claude-sonnet-5-5", d, redactorFor(d, true), "summary", "2026-11-27");
  assert.equal(n.text, "Acme Bank gets a solid design.\n\nSecond paragraph.", "no markdown, real names");
  assert.equal(n.snap, designSnap(d)); assert.equal(n.edited, false);
  const wire = JSON.stringify(seen); assert.ok(!wire.includes("Acme Bank") && !wire.includes("10.9.8.7"));
  assert.ok(JSON.stringify(writerFacts(d)).includes('"decisions"'));
  let x = must(d, [{ op: "set", path: ["narrative"], value: { summary: n } }]);
  const block = () => walk(buildHld(x, store.sizeDesign(x), "2026-11-27")).find(s => s.s.id === "summary")!.s.blocks.find(b => b.t === "ai") as { label: string; paras: string[]; stale: boolean };
  assert.deepStrictEqual(block().paras, ["Acme Bank gets a solid design.", "Second paragraph."]); assert.match(block().label, /AI draft/); assert.equal(block().stale, false);
  x = must(x, [{ op: "set", path: ["policy", "cpuRatio"], value: 5 }]);
  assert.equal(block().stale, true, "the design changed after drafting");
  x = must(x, [{ op: "set", path: ["narrative"], value: { summary: { ...x.narrative.summary!, text: "Mine now.", edited: true } } }]);
  assert.match(block().label, /edited by the architect/);
  const docx = new TextDecoder().decode(hldDocx(buildHld(x, store.sizeDesign(x), "2026-11-27")));
  assert.match(docx, /AiLabel/); assert.match(docx, /Mine now\./);
  await assert.rejects(draft(fakeApi([() => say("   ")]).conn, "m", d, redactorFor(d, true), "rationale", "x"), /no text/);
});

test("HLD drafts: numbers the design doesn't contain are flagged in the drafts card and the HLD; names with digits aren't", async () => {
  const d0 = acme(), r = store.sizeDesign(d0), keep = structuredClone(aiView);
  const good = `Customer A needs ${r.hosts} hosts licensed as ${r.licCores.toLocaleString("en-US")} VCF cores on VCF ${d0.project.version}. Cluster wld01-cl01 keeps N+1 and VM-3 runs in Workload group 1.`;
  const bad = `Customer A needs ${r.hosts + 2} hosts and 37.5 TiB of extra capacity, about 99% utilised.`;
  const withDraft = async (text: string) => { const n = await draft(fakeApi([() => say(text)]).conn, "m", d0, redactorFor(d0, true), "summary", "2026-11-27");
    return must(d0, [{ op: "set", path: ["narrative"], value: { summary: n } }]); };
  const aiOf = (d: engine.Design) => walk(buildHld(d, store.sizeDesign(d), "x")).flatMap(({ s }) => s.blocks).find(b => b.t === "ai") as Extract<ReturnType<typeof buildHld>["sections"][number]["blocks"][number], { t: "ai" }>;
  let d = await withDraft(good);
  assert.deepStrictEqual(aiOf(d).unmatched, [], "the engine's own numbers and names pass");
  assert.doesNotMatch(aiOf(d).label, /check these numbers/);
  d = await withDraft(bad);
  assert.deepStrictEqual(aiOf(d).unmatched, [`${r.hosts + 2} hosts`, "37.5 TiB", "99%"]);
  assert.match(aiOf(d).label, new RegExp(`check these numbers, they aren't in the design: ${r.hosts + 2} hosts, 37\\.5 TiB, 99%`));
  assert.match(new TextDecoder().decode(hldDocx(buildHld(d, store.sizeDesign(d), "x"))), /check these numbers, they aren&apos;t in the design|check these numbers, they aren't in the design/, "the Word file carries the warning");
  flags.setEdition("ai");
  try { Object.assign(aiView, { ready: true }); assert.match(writerHtml(d), new RegExp(`These numbers aren't in the design: <b>${r.hosts + 2} hosts, 37\\.5 TiB, 99%</b>`)); }
  finally { flags.setEdition("classic"); Object.assign(aiView, keep); }
  // an edit that fixes the number clears the flag
  d = must(d, [{ op: "set", path: ["narrative", "summary", "text"], value: good }]);
  assert.deepStrictEqual(aiOf(d).unmatched, []);
});

test("stand-in names match whatever the capitals; the AI can't suggest fewer hosts than the engine needs; page messages read as text", () => {
  const d = acme(), red = redactorFor(d, true);
  assert.equal(red.out("ACME BANK in ashburn and acme bank"), "Customer A in Site A and Customer A");
  assert.equal(red.back("Customer A"), "Acme Bank", "coming back, the name as entered");
  const r = store.sizeDesign(d), x = r.clusters.find(c => c.need > 3)!;
  const ctx = { design: d, red, suggestions: [] as Suggestion[], nextId: ids() };
  const propose = TOOLS.find(t => t.name === "propose_changes")!;
  assert.throws(() => propose.run({ summary: "Trim", reason: "x", changes: [{ setting: `cluster.${x.c.id}.fixedHosts`, value: 1 }] }, ctx), /Not proposed: it would fix .* at 1 hosts, but the engine needs \d+/);
  assert.equal(ctx.suggestions.length, 0);
  propose.run({ summary: "Pin", reason: "x", changes: [{ setting: `cluster.${x.c.id}.fixedHosts`, value: x.total }] }, ctx);
  assert.equal(ctx.suggestions.length, 1, "at or above the engine's figure is fine");
  assert.ok(TOOLS.find(t => t.name === "what_if")!.run({ changes: [{ setting: `cluster.${x.c.id}.fixedHosts`, value: 1 }] }, ctx), "what-ifs can still explore it");
  const page = readFileSync(new URL("../../studio/src/ai/page.ts", import.meta.url), "utf8");
  for (const m of page.matchAll(/text: `([^`]*)`/g)) assert.doesNotMatch(m[1].replace(/\$\{[^}]*\}/g, ""), /D\(\)|ctx\./, `message reads as text: ${m[1]}`);
});

test("design format 10: a format 9 file opens with no AI record and no drafts; bad AI data is dropped", () => {
  const raw = JSON.parse(readFileSync(new URL("../fixtures/designs/format-9.vcf-design.json", import.meta.url), "utf8"));
  assert.equal(raw.formatVersion, 9);
  const r = engine.loadDesign(raw); if (r.kind !== "design") throw new Error();
  assert.equal(r.design.formatVersion, engine.FORMAT_VERSION); assert.deepStrictEqual(r.design.decisions.ai, []); assert.deepStrictEqual(r.design.narrative, {});
  const bad = engine.loadDesign({ ...JSON.parse(engine.serializeDesign(r.design)), narrative: { summary: { text: "ok", edited: "yes" }, bogus: { text: "x" }, rationale: { text: "  " } },
    decisions: { ...r.design.decisions, ai: [{ summary: "  kept  ", paths: ["a", 3] }, { summary: "" }, "junk"] } });
  if (bad.kind !== "design") throw new Error();
  assert.deepStrictEqual(Object.keys(bad.design.narrative), ["summary"]); assert.equal(bad.design.narrative.summary!.edited, false);
  assert.deepStrictEqual(bad.design.decisions.ai, [{ summary: "kept", reason: "", at: "", paths: ["a"] }]);
});

test("panel: off until a key; behind its flags; suggestions offer Apply; drafts card explains what it needs", () => {
  const d = acme(), keep = structuredClone(aiView);
  flags.setEdition("ai");
  try {
    assert.match(copilotHtml(), /data-act="ai-toggle"/, "a closed launcher by default");
    Object.assign(aiView, { open: true, ready: false });
    assert.match(copilotHtml(), /id="ai-key"/); assert.match(copilotHtml(), /stand-in names/i);
    assert.match(copilotHtml(), /id="ai-provider"/); assert.match(copilotHtml(), /How to set up Claude/); assert.match(copilotHtml(), /What the AI can do/);
    Object.assign(aiView, { ready: true, showSettings: false, turns: [{ role: "user", text: "q" }, { role: "assistant", text: "a\n\n- one\n- two", steps: ["Read the design"] }],
      suggestions: [{ id: "s1", summary: "Do X", reason: "why", changes: [{ setting: "policy.cpuRatio", label: "CPU ratio", where: "Sizing policy", from: 4, to: 5 }], ops: [], before: impactOf(d), after: impactOf(d), status: "pending" }] });
    const html = copilotHtml();
    assert.match(html, /data-act="ai-apply" data-sid="s1"/); assert.match(html, /<li>one<\/li>/); assert.match(html, /Read the design/);
    assert.match(writerHtml(d), /Draft with AI/);
    Object.assign(aiView, { ready: false }); assert.match(writerHtml(d), /Set up an AI provider/);
    flags.setOverrides({ aiCopilot: false, aiWriter: false }); assert.equal(copilotHtml(), ""); assert.equal(writerHtml(d), "");
  } finally { flags.setOverrides({}); flags.setEdition("classic"); Object.assign(aiView, keep); }
  assert.equal(textHtml("<b>x</b>"), "<p>&lt;b&gt;x&lt;/b&gt;</p>", "model text is escaped");
});

test("settings panel: every provider shows its setup steps, cost and where the design goes; local ones name this site", () => {
  const keep = structuredClone(aiView);
  flags.setEdition("ai");
  try {
    for (const p of PROVIDERS) {
      Object.assign(aiView, { open: true, ready: false, showSettings: true, origin: "https://vcloudone.com", status: { kind: "", text: "" },
        edit: { ...DEFAULT_AI, provider: p.id, cfg: {} }, settings: structuredClone(DEFAULT_AI) });
      const html = copilotHtml(), g = p.guide("https://vcloudone.com");
      assert.ok(g.steps.length >= 3 && g.cost, p.id);
      assert.match(html, new RegExp(`How to set up ${p.name.replace(/[()]/g, "\\$&")}`), p.id);
      assert.match(html, /Where the design goes:/, p.id);
      assert.equal(/id="ai-key"/.test(html), p.key !== "none", `${p.id} key field`);
      assert.equal(/id="ai-base"/.test(html), true, `${p.id} address field`);
      for (const [, u] of g.links) assert.match(u, /^https:\/\//, `${p.id} links`);
      if (p.local) assert.match(html, /stays on this computer/, p.id);
    }
    const o = PROVIDERS.find(p => p.id === "ollama")!.guide("https://vcloudone.com").steps.join(" ");
    assert.match(o, /launchctl setenv OLLAMA_ORIGINS "https:\/\/vcloudone.com"/); assert.match(o, /systemctl edit ollama.service/); assert.match(o, /Windows/);
  } finally { flags.setEdition("classic"); Object.assign(aiView, keep); }
});

test("model picker: once models are loaded it's a dropdown with every model, whatever is selected; 'Type a model name…' gives a text box", () => {
  const keep = structuredClone(aiView);
  flags.setEdition("ai");
  try {
    const models: [string, string][] = [["qwen3.6:27b", "qwen3.6:27b"], ["qwen3:30b", "qwen3:30b"], ["llama3.1:8b", "llama3.1:8b"]];
    const edit = (model: string) => ({ ...DEFAULT_AI, provider: "ollama" as const, cfg: { ollama: { key: "", base: "", model } } });
    Object.assign(aiView, { open: true, ready: false, showSettings: true, status: { kind: "", text: "" }, settings: structuredClone(DEFAULT_AI), models: { ollama: models }, typeModel: false, edit: edit("qwen3.6:27b") });
    let html = copilotHtml();
    const pick = html.match(/<select id="ai-model-pick">([\s\S]*?)<\/select>/)![1];
    assert.deepStrictEqual([...pick.matchAll(/<option value="([^"]*)"/g)].map(m => m[1]), ["qwen3.6:27b", "qwen3:30b", "llama3.1:8b", "__type__"], "all three listed with one selected");
    assert.match(pick, /<option value="qwen3.6:27b" selected>/);
    assert.doesNotMatch(html, /<datalist/);
    Object.assign(aiView, { edit: edit("my-finetune:latest") });
    assert.match(copilotHtml(), /<option value="my-finetune:latest" selected>my-finetune:latest \(not in the list\)/, "a typed model stays selected");
    Object.assign(aiView, { typeModel: true });
    html = copilotHtml();
    assert.match(html, /<input id="ai-model"[^>]*value="my-finetune:latest"/); assert.match(html, /data-act="ai-model-list">Pick from the list/);
    Object.assign(aiView, { typeModel: false, models: {}, edit: edit("") });
    assert.match(copilotHtml(), /<input id="ai-model"[^>]*placeholder="Load models, or type a model name"/, "nothing loaded yet: a text box and Load models");
  } finally { flags.setEdition("classic"); Object.assign(aiView, keep); }
});

test("editions: classic has no AI anywhere; AI-powered has it; each names itself in its documents", () => {
  const d = acme(), r = store.sizeDesign(d), ui = { sel: "", closed: new Set() } as never, keep = structuredClone(aiView);
  try {
    flags.setEdition("classic");
    assert.equal(flags.enabled("aiCopilot"), false); assert.equal(flags.enabled("aiWriter"), false);
    Object.assign(aiView, { open: true, ready: true });
    assert.equal(copilotHtml(), ""); assert.equal(writerHtml(d), "");
    assert.doesNotMatch(stepHtml(d, r, ui, "output"), /data-act="ai-|ai-drafts/);
    assert.equal(buildHld(d, r, "x").tool, "VCF Design Studio");
    assert.match(new TextDecoder().decode(hldDocx(buildHld(d, r, "x"))), /<dc:creator>VCF Design Studio by vCloudOne</);
    flags.setEdition("ai");
    assert.ok(flags.enabled("aiCopilot") && flags.enabled("aiWriter"));
    const was = slots.output; slots.output = x => writerHtml(x);   // as studio/src/ai/page.ts does on the AI-powered page
    try { assert.match(stepHtml(d, r, ui, "output"), /ai-drafts/); } finally { slots.output = was; }
    const h = buildHld(d, r, "x"); assert.equal(h.tool, "VCF Design Studio: AI-powered");
    assert.match(new TextDecoder().decode(hldDocx(h)), /Prepared with VCF Design Studio: AI-powered by vCloudOne/);
    assert.match(toDrawio(topologyDiagram(d, r)), /<mxfile host="VCF Design Studio: AI-powered">/);
    flags.setEdition("bogus" as never); assert.equal(flags.currentEdition(), "classic", "unknown editions fall back to classic");
  } finally { flags.setEdition("classic"); Object.assign(aiView, keep); }
});

test("classic never loads AI code: nothing the page imports at start reaches studio/src/ai; the AI page loads it on demand", () => {
  const app = new URL("../../vcf-design-studio/app/", import.meta.url);
  const seen = new Set<string>(), queue = ["studio/src/main.js"];
  while (queue.length) {
    const f = queue.pop()!; if (seen.has(f)) continue; seen.add(f);
    const text = readFileSync(new URL(f, app), "utf8");
    for (const m of text.matchAll(/^\s*(?:import|export)\s[^;]*?from\s*["'](\.{1,2}\/[^"']+)["']/gm)) queue.push(new URL(m[1], new URL(f, app)).href.slice(app.href.length));
  }
  assert.ok(seen.size > 20, "walked the app");
  assert.deepStrictEqual([...seen].filter(f => f.includes("/ai/")), [], "static imports reach no AI module");
  const main = readFileSync(new URL("studio/src/main.js", app), "utf8");
  assert.match(main, /import\("\.\/ai\/page\.js"\)/, "the AI page module is a dynamic import");
  assert.match(main, /if \(enabled\("aiCopilot"\) \|\| enabled\("aiWriter"\)\)/, "and only when the edition has AI");
});

test("pages: the AI-powered page uses the shared app, is unlinked and kept out of search; classic stays classic", () => {
  const root = new URL("../../", import.meta.url), read = (p: string) => readFileSync(new URL(p, root), "utf8");
  const classic = read("vcf-design-studio/index.html"), ai = read("vcf-design-studio-ai/index.html");
  assert.doesNotMatch(classic, /data-edition/); assert.match(classic, /<h1>VCF Design Studio <span/);
  assert.match(ai, /<html lang="en" data-edition="ai">/); assert.match(ai, /<title>VCF Design Studio: AI-powered \| vCloudOne<\/title>/);
  assert.match(ai, /<meta name="robots" content="noindex">/);
  for (const ref of [...ai.matchAll(/(?:src|href)="(\.\.\/vcf-design-studio\/[^"]+)"/g)].map(m => m[1])) assert.ok(existsSync(new URL(ref.replace("../", ""), root)), `${ref} exists`);
  assert.match(ai, /src="\.\.\/vcf-design-studio\/app\/studio\/src\/main\.js"/);
  assert.doesNotMatch(ai, /never leave your machine: designs/, "no promise the AI page can't keep");
  const others = ["index.html", "sitemap.xml", "404.html", "vcf-sizing/index.html", "evs-sizing/index.html", "vmc-sizing/index.html", "vcf-design-studio/index.html"].map(read).join("");
  assert.doesNotMatch(others, /vcf-design-studio-ai/, "nothing links to it yet");
  const line = ai.match(/<p class="indep">([^<]+)<\/p>/)![1];
  assert.match(line, /choose an AI provider/); assert.match(line, /stays on this computer with a local model/); assert.doesNotMatch(line, /Claude API key|goes to Anthropic/, "names no single provider");
});

test("installable: each page has a manifest with square icons, an Apple icon and the same network-first service worker", () => {
  const root = new URL("../../", import.meta.url), read = (p: string) => readFileSync(new URL(p, root), "utf8");
  const png = (p: string) => { const b = readFileSync(new URL(p, root)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  for (const [dir, name, icons] of [["vcf-design-studio/", "VCF Design Studio", ""], ["vcf-design-studio-ai/", "VCF Design Studio: AI-powered", "../vcf-design-studio/"]] as const) {
    const html = read(dir + "index.html"), m = JSON.parse(read(dir + "manifest.webmanifest"));
    assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/, dir);
    assert.match(html, new RegExp(`<link rel="apple-touch-icon" href="${icons.replace(/\./g, "\\.")}icons/apple-touch-icon\\.png">`), dir);
    assert.equal(m.name, name); assert.equal(m.start_url, "./"); assert.equal(m.scope, "./"); assert.equal(m.display, "standalone");
    for (const i of m.icons) {
      const f = new URL(i.src, new URL(dir, root)).href.slice(root.href.length), [w, h] = png(f);
      assert.equal(`${w}x${h}`, i.sizes, f);
    }
    assert.ok(m.icons.some((i: { sizes: string }) => i.sizes === "192x192") && m.icons.some((i: { sizes: string; purpose?: string }) => i.sizes === "512x512" && !i.purpose), `${dir} has 192 and 512 icons`);
    assert.deepStrictEqual(png(icons ? "vcf-design-studio/icons/apple-touch-icon.png" : dir + "icons/apple-touch-icon.png"), [180, 180]);
  }
  const sw = read("vcf-design-studio/sw.js");
  assert.equal(read("vcf-design-studio-ai/sw.js"), sw, "one service worker, copied to both folders");
  assert.match(sw, /url\.origin !== self\.location\.origin\) return/, "never touches AI providers or other sites");
  assert.match(sw, /const res = await fetch\(req\)[\s\S]*catch[\s\S]*caches\.match/, "network first, cache only when offline");
  assert.match(read("studio/src/main.ts"), /navigator\.serviceWorker\.register\("sw\.js"\)/);
});

test("Google Gemini: its own provider (AI Studio key, OpenAI-compatible endpoint), a suggested model, models listed, and the free-tier privacy note", async () => {
  const g = PROVIDERS.find(p => p.id === "google")!;
  assert.equal(g.base, "https://generativelanguage.googleapis.com/v1beta/openai"); assert.equal(g.models[0][0], "gemini-3.8-flash");
  const s = { ...DEFAULT_AI, provider: "google" as const, cfg: { google: { key: "AIza-1", base: "", model: "" } } };
  assert.equal(problem(s), ""); assert.equal(modelOf(s), "gemini-3.8-flash");
  assert.match(problem({ ...s, cfg: { google: { key: "", base: "", model: "" } } }), /Add your Google Gemini API key/);
  const { f, calls } = recorder({ data: [{ id: "gemini-3.8-flash" }, { id: "gemini-4-argon" }] });
  assert.deepEqual((await listModels(s, "google", f)).map(m => m[0]), ["gemini-3.8-flash", "gemini-4-argon"]);
  assert.equal(calls[0].url, "https://generativelanguage.googleapis.com/v1beta/openai/models");
  assert.ok(g.guide("https://vcloudone.com").notes.some(n => /free tier.*improve its products/i.test(n)));
  assert.ok(!PROVIDERS.find(p => p.id === "openrouter")!.guide("").notes.some(n => /Gemini/.test(n)), "Gemini no longer routed through OpenRouter");
});
