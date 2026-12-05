// The AI assistant's events in VCF Design Studio Pro: provider setup, files added (read here; SheetJS from this site's own copy,
// loaded with the first spreadsheet), the conversation with its questions, and applying or discarding the proposal. The section's
// HTML is vcf9/src/ai/panel.ts; the model works only through vcf9/src/ai/tools.ts.
import type { Host } from "../app.ts";
import { lib } from "../app.ts";
import { loadAi, saveAi, connectorFor, modelOf, problem, listModels, testConnection, cfgOf } from "../../../studio/src/ai/providers.ts";
import type { ProviderId } from "../../../studio/src/ai/providers.ts";
import { aiState as S, addUsed } from "../ai/panel.ts";
import { costOf } from "../../../studio/src/ai/connector.ts";
import { intake } from "../ai/files.ts";
import type { ReadBook } from "../ai/files.ts";
import { bookFrom } from "../ai/sheet.ts";
import { turn, swapFor, rebase, ASSISTANT_SYSTEM } from "../ai/assistant.ts";
import { toolSpecs, designView, outline } from "../ai/tools.ts";
import type { ToolCtx } from "../ai/tools.ts";
import type { Design } from "../design.ts";

declare global { interface Window { XLSX?: unknown } }
const SHEETJS = "/assets/vendor/xlsx-0.20.3.full.min.js";
let host: Host, nav = () => {}, abort: AbortController | null = null, fileNo = 0, applied = "";
const store = () => { try { return localStorage; } catch { return null; } };
const shown = () => !!document.getElementById("pai-log") || !!document.querySelector(".pai");
function draw() {
  if (!shown()) return;
  host.renderForm();
  const log = document.getElementById("pai-log"); if (log) log.scrollTop = log.scrollHeight;
}

/** SheetJS, this site's copy, loaded once when the first spreadsheet arrives */
let sheetjs: Promise<ReadBook | null> | null = null;
function reader(): Promise<ReadBook | null> {
  if (window.XLSX) return Promise.resolve((b: Uint8Array) => bookFrom(window.XLSX as never, b));
  return sheetjs ||= new Promise(res => { const s = document.createElement("script"); s.src = SHEETJS;
    s.onload = () => res(window.XLSX ? (b: Uint8Array) => bookFrom(window.XLSX as never, b) : null); s.onerror = () => { sheetjs = null; res(null); }; document.head.appendChild(s); });
}
async function addFiles(list: FileList | File[]) {
  for (const f of Array.from(list)) {
    S.reading = `Reading ${f.name}`; draw();
    await new Promise(r => setTimeout(r, 20));   // let the line show before a big file
    const bytes = new Uint8Array(await f.arrayBuffer()), sheet = /\.xls[xmb]?$/i.test(f.name) ? await reader() : null;
    const x = await intake(`file${++fileNo}`, f.name, bytes, f.type, sheet);
    const same = S.files.findIndex(y => y.name === x.name); if (same >= 0) S.files.splice(same, 1, { ...x, id: S.files[same].id }); else S.files.push(x);
  }
  S.reading = ""; draw();
}

const freshCtx = (d: Design): ToolCtx => ({ base: d, draft: d, batches: [], files: S.files, policies: lib });
/** The conversation's draft, up to date with the design: edits made in the form are seen (and a waiting proposal replayed on them). */
function context(): { ctx: ToolCtx; tell: string } {
  const d = host.d();
  if (!S.ctx) { S.ctx = freshCtx(d); return { ctx: S.ctx, tell: "" }; }
  S.ctx.files = S.files; S.ctx.policies = lib;
  const x = rebase(S.ctx, d); if (x?.note) S.lines.push({ role: x.note.includes("no longer fits") ? "error" : "note", text: x.note });
  return { ctx: S.ctx, tell: x && S.history.length ? x.tell : "" };
}

async function send(text: string) {
  const conn = connectorFor(S.settings); if (!conn) { S.setup = true; draw(); return; }
  const t = text.trim(); if (!t && !S.question) return;
  const { ctx, tell } = context(), swap = swapFor(host.d(), S.settings.standIns), q = S.question;
  S.lines.push({ role: "user", text: t }); S.input = ""; S.question = null; S.busy = "Thinking"; abort = new AbortController(); draw();
  try {
    const note = [applied, tell].filter(Boolean).join(" "); applied = "";
    const res = await turn(conn, modelOf(S.settings), ctx, swap, S.history,
      q ? { answer: note ? `(${note}) ${t}` : t, to: q } : { text: note ? `(${note}) ${t}` : t, attach: S.files.filter(f => S.attach.has(f.id)) },
      abort.signal, (label) => { S.busy = label; draw(); });
    S.attach.clear(); S.history = res.history; S.question = res.question;
    const u = res.usage, model = modelOf(S.settings), used = { input: u.input + u.cacheWrite, cached: u.cacheRead, output: u.output,
      cost: S.settings.provider === "anthropic" ? costOf(model, { input_tokens: u.input, output_tokens: u.output, cache_creation_input_tokens: u.cacheWrite, cache_read_input_tokens: u.cacheRead }) : null };
    S.spent = addUsed(S.spent, used);
    if (res.reply || res.question) S.lines.push({ role: "assistant", text: res.reply || "", steps: res.steps, used });
  } catch (e) {
    if ((e as Error).name === "AbortError") S.lines.push({ role: "note", text: "Stopped." });
    else { S.lines.push({ role: "error", text: (e as Error).message }); if (q) S.question = q; }
  } finally { S.busy = ""; abort = null; draw(); nav(); }
}

function applyProposal() {
  const x = S.ctx; if (!x || !x.batches.length) return;
  const ops = x.batches.flatMap(b => b.ops), n = x.batches.length, same = JSON.stringify(host.d()) === JSON.stringify(x.base);
  const a = host.run(ops);
  if (a.errors.length) { S.lines.push({ role: "error", text: `Some changes no longer fit the design (it changed since they were proposed): ${a.errors.slice(0, 3).join(" ")}` }); }
  else S.lines.push({ role: "note", text: `Applied ${n} proposed change${n === 1 ? "" : "s"}${same ? "" : " to the design as it is now"}. Undo takes them back.` });
  applied = "The architect applied the proposed changes; get_design shows the design now.";
  // the outline already sent, and whether Claude is asked to drop stale thinking, belong to the conversation and carry on
  const was = S.ctx; S.ctx = { ...freshCtx(host.d()), shown: was?.shown, recover: was?.recover };
  nav(); host.status(`Applied the AI assistant's ${n} proposed change${n === 1 ? "" : "s"}.`);
  draw();
}

function preview() {
  const d = host.d(), swap = swapFor(d, S.settings.standIns), v = swap.out(JSON.stringify(designView(d), null, 1));
  S.preview = `Each message goes to ${cfgOf(S.settings, S.settings.provider as ProviderId).base} with:\n\n` +
    `Instructions (${ASSISTANT_SYSTEM.length.toLocaleString("en-US")} characters): how to work, VCF practice, plain English. They stay the same for the whole conversation.\n` +
    `Tools: ${toolSpecs().map(t => t.name).join(", ")}.\n` +
    `The conversation so far, as it was sent.\n\n` +
    `The design as it is now, added to your message (and after the assistant's changes) whenever it changed:\n${swap.out(outline(d))}\n\n` +
    `When the assistant reads the design in detail (get_design), it gets:\n${v.length > 4000 ? v.slice(0, 4000) + "\n…" : v}\n\n` +
    `Files: only what read_file returns. RVTools exports send totals (VMs, vCPU, RAM, storage, hosts, CPU models, cluster names), never VM names. ` +
    `PDFs and images go only when you tick Send.\n${S.files.map(f => `- ${f.name}: ${f.note}`).join("\n")}`;
  draw();
}

function editCfg(patch: Partial<{ key: string; base: string; model: string }>) {
  const id = (S.edit.provider === "hosted" ? "anthropic" : S.edit.provider) as ProviderId;
  S.edit.cfg[id] = { ...cfgOf(S.edit, id), ...(S.edit.cfg[id] || {}), ...patch };
}

/** Wire the section's events into the form pane. */
export function wireAi(h: Host, renderNav: () => void) {
  host = h; nav = renderNav;
  S.settings = loadAi(store()); S.edit = structuredClone(S.settings); S.origin = location.origin;
  const form = document.getElementById("form")!;
  form.addEventListener("click", (e) => {
    const t = e.target as HTMLElement, b = t.closest<HTMLElement>("[data-ai],[data-ai-example],[data-ai-answer],[data-ai-remove]"); if (!b || !b.closest(".pai")) return;
    if (b.dataset.aiExample !== undefined) { S.input = b.textContent || ""; draw(); (document.getElementById("pai-input") as HTMLTextAreaElement | null)?.focus(); return; }
    if (b.dataset.aiAnswer !== undefined) { void send(b.dataset.aiAnswer); return; }
    if (b.dataset.aiRemove) { S.files = S.files.filter(f => f.id !== b.dataset.aiRemove); S.attach.delete(b.dataset.aiRemove); draw(); return; }
    const a = b.dataset.ai;
    if (a === "send") void send((document.getElementById("pai-input") as HTMLTextAreaElement).value);
    else if (a === "stop") abort?.abort();
    else if (a === "apply") applyProposal();
    else if (a === "discard") { if (S.ctx) { S.ctx.batches.length = 0; S.ctx.draft = S.ctx.base; } S.lines.push({ role: "note", text: "Discarded the proposal." }); applied = "The architect discarded the proposed changes."; draw(); }
    else if (a === "clear") { S.lines = []; S.history = []; S.question = null; S.ctx = null; S.preview = ""; S.spent = { input: 0, cached: 0, output: 0, cost: null }; draw(); }
    else if (a === "preview") { if (S.preview) S.preview = ""; else preview(); draw(); }
    else if (a === "setup") { S.setup = true; S.edit = structuredClone(S.settings); S.status = { kind: "", text: "" }; draw(); }
    else if (a === "close-setup") { S.setup = false; draw(); }
    else if (a === "model-list") { S.typeModel = false; draw(); }
    else if (a === "save") { S.settings = structuredClone(S.edit); saveAi(store(), S.settings); const why = problem(S.settings); S.status = why ? { kind: "err", text: why } : { kind: "ok", text: "Saved." }; if (!why) S.setup = false; draw(); }
    else if (a === "forget") { for (const c of Object.values(S.settings.cfg)) if (c) c.key = ""; for (const c of Object.values(S.edit.cfg)) if (c) c.key = ""; saveAi(store(), S.settings); S.status = { kind: "ok", text: "Keys forgotten on this device." }; draw(); }
    else if (a === "test") { S.status = { kind: "busy", text: "Testing…" }; draw(); testConnection(S.edit).then(m => { S.status = { kind: "ok", text: m }; }, (x: Error) => { S.status = { kind: "err", text: x.message }; }).finally(draw); }
    else if (a === "models") { const id = S.edit.provider as ProviderId; S.status = { kind: "busy", text: "Loading models…" }; draw();
      listModels(S.edit, id).then(m => { S.models[id] = m; S.typeModel = false; S.status = { kind: "ok", text: `${m.length} model${m.length === 1 ? "" : "s"} found.` }; }, (x: Error) => { S.status = { kind: "err", text: x.message }; }).finally(draw); }
  });
  form.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement; if (!el.closest(".pai")) return;
    if (el.id === "pai-file" && el.files) { void addFiles(el.files); el.value = ""; return; }
    if (el.dataset.aiAttach) { if (el.checked) S.attach.add(el.dataset.aiAttach); else S.attach.delete(el.dataset.aiAttach); return; }
    if (el.id === "pai-provider") { S.edit.provider = el.value as ProviderId; S.typeModel = false; S.status = { kind: "", text: "" }; draw(); return; }
    if (el.id === "pai-model-pick") { if (el.value === "__type__") { S.typeModel = true; draw(); (document.getElementById("pai-model") as HTMLInputElement | null)?.focus(); } else editCfg({ model: el.value }); return; }
    if (el.id === "pai-remember") S.edit.remember = el.checked;
    if (el.id === "pai-standins") S.edit.standIns = el.checked;
  });
  form.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement; if (!el.closest(".pai")) return;
    if (el.id === "pai-input") S.input = el.value;
    else if (el.id === "pai-key") editCfg({ key: el.value.trim() });
    else if (el.id === "pai-base") editCfg({ base: el.value.trim() });
    else if (el.id === "pai-model") editCfg({ model: el.value.trim() });
  });
  form.addEventListener("keydown", (e) => {
    const el = e.target as HTMLElement; if (el.id !== "pai-input" || e.key !== "Enter" || e.shiftKey) return;
    e.preventDefault(); void send((el as HTMLTextAreaElement).value);
  });
  // files dropped on the section
  form.addEventListener("dragover", (e) => { if ((e.target as HTMLElement).closest(".pai")) { e.preventDefault(); (e.target as HTMLElement).closest(".pai")!.classList.add("dropping"); } });
  form.addEventListener("dragleave", (e) => { (e.target as HTMLElement).closest(".pai")?.classList.remove("dropping"); });
  form.addEventListener("drop", (e) => { const p = (e.target as HTMLElement).closest(".pai"); if (!p || !e.dataTransfer?.files.length) return; e.preventDefault(); p.classList.remove("dropping"); void addFiles(e.dataTransfer.files); });
  // the page drew before the settings were read: draw the section again with them
  draw(); nav();
}
