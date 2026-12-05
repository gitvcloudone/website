// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The AI assistant's section in VCF Design Studio Pro (the left menu's first entry): setting up a provider, the files added, the
// conversation, a question waiting for an answer, and the proposal with its effect and Apply. HTML from state (no DOM), so tests
// render it; the page (pro/ai.ts) owns the state and the events.
import { PROVIDERS, DEFAULT_AI, provider, cfgOf, problem } from "../../../studio/src/ai/providers.js";
                                                                                  
                                                                     
                                          
import { impact } from "./tools.js";
                                         
                                               

/** used: what the answer took (tokens; cost when the model's price is known) */
                                                                                                                    
                                                                                            
                          
                                                                                                                                                                              
                                                                                                                            
                                                                                
                                                           
                     
                                               
              
 
export const aiState          = { settings: structuredClone(DEFAULT_AI), edit: structuredClone(DEFAULT_AI), setup: false, models: {}, status: { kind: "", text: "" },
  files: [], attach: new Set(), lines: [], history: [], ctx: null, question: null, busy: "", input: "", preview: "", origin: "https://vcloudone.com", reading: "", typeModel: false, spent: { input: 0, cached: 0, output: 0, cost: null } };

const esc = (s         ) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] ));
const nf = (n        ) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
/** The model's text: paragraphs, and lines starting "- " or "1. " as lists. */
export function textHtml(t        ) {
  return t.split(/\n\s*\n/).map(p => { const ls = p.split("\n");
    if (ls.every(l => /^\s*([-*•]|\d+\.)\s+/.test(l))) return `<ul>${ls.map(l => `<li>${esc(l.replace(/^\s*([-*•]|\d+\.)\s+/, "")).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")}</li>`).join("")}</ul>`;
    return `<p>${esc(p).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>")}</p>`; }).join("");
}
export const providerLabel = (s            ) => (s.provider === "hosted" ? "the vCloudOne AI service" : provider(s.provider)?.name || "AI");

/** The model: once the provider's models are loaded, a dropdown that always lists every one of them (whatever is chosen), ending with
 *  "Type a model name…" for one that isn't listed; before that, or when typing was chosen, a text box. */
function modelField(v         , opts                    , model        , loaded         ) {
  const btn = `<button type="button" class="ghost" data-ai="models">${loaded ? "Reload" : "Load models"}</button>`;
  if (opts.length && !v.typeModel) {
    const list = model && !opts.some(([m]) => m === model) ? [[model, `${model} (not in the list)`]                    , ...opts] : opts;
    return `<label class="f"><span>Model</span><span class="pai-row"><select id="pai-model-pick">${model ? "" : `<option value="" selected>Choose a model</option>`}${list.map(([m, l]) => `<option value="${esc(m)}"${m === model ? " selected" : ""}>${esc(l === m ? m : `${l} (${m})`)}</option>`).join("")}<option value="__type__">Type a model name…</option></select>${btn}</span></label>`;
  }
  return `<label class="f"><span>Model</span><span class="pai-row"><input id="pai-model" autocomplete="off" spellcheck="false" placeholder="${opts.length ? "Model name" : "Load models, or type a model name"}" value="${esc(model)}">${btn}</span></label>
    ${opts.length ? `<p class="hint" style="margin:0"><button type="button" class="link" data-ai="model-list">Pick from the list</button></p>` : ""}`;
}

function setupHtml(v         ) {
  const s = v.edit, id = (s.provider === "hosted" ? "anthropic" : s.provider)              , p = provider(id) , c = cfgOf(s, id), g = p.guide(v.origin);
  const loaded = v.models[id] || [], opts = [...p.models, ...loaded.filter(m => !p.models.some(x => x[0] === m[0]))];
  const why = problem(s, id);
  return `<div class="pai-setup">
    <label class="f"><span>AI provider</span><select id="pai-provider">${PROVIDERS.map(x => `<option value="${x.id}" ${x.id === id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
    <p class="hint" style="margin:0">${esc(p.blurb)}</p>
    <p class="pai-where"><b>Where the design goes:</b> ${esc(p.where)}.${p.local ? " It stays on this computer." : " Sent from this browser straight there, never through vCloudOne."}</p>
    ${p.local || !p.base ? `<label class="f"><span>API address</span><input id="pai-base" type="url" autocomplete="off" spellcheck="false" placeholder="https://…/v1" value="${esc(c.base)}"></label>` : ""}
    ${p.key === "none" ? "" : `<label class="f"><span>${p.key === "optional" ? "API key (if the service needs one)" : `${esc(p.name)} API key`}</span><input id="pai-key" type="password" autocomplete="off" placeholder="${esc(p.keyHint || "")}" value="${esc(c.key)}"></label>
      <label class="toggle"><input type="checkbox" id="pai-remember" ${s.remember ? "checked" : ""}> Remember keys on this device</label>`}
    ${modelField(v, opts, c.model, loaded.length > 0)}
    <label class="toggle"><input type="checkbox" id="pai-standins" ${s.standIns ? "checked" : ""}> Stand-in names (recommended): the customer, DNS domain, site, fleet and instance names, identity details and DNS and NTP server addresses go out as stand-ins (Customer A, example.internal, Site A, 192.0.2.1) and come back real</label>
    <div class="row"><button type="button" data-ai="save">Save</button><button type="button" class="ghost" data-ai="test">Test connection</button>${Object.values(v.settings.cfg).some(x => x?.key) ? `<button type="button" class="ghost" data-ai="forget">Forget keys</button>` : ""}${v.settings.provider && !problem(v.settings) ? `<button type="button" class="link" data-ai="close-setup">Back to the assistant</button>` : ""}</div>
    ${v.status.text ? `<p class="pai-status ${v.status.kind}" aria-live="polite">${esc(v.status.text)}</p>` : why ? `<p class="hint">${esc(why)}</p>` : ""}
    <details class="pai-guide" ${problem(v.settings) ? "open" : ""}><summary>How to set up ${esc(p.name)}</summary><ol>${g.steps.map(t => `<li>${esc(t)}</li>`).join("")}</ol>
      <p><b>Cost:</b> ${esc(g.cost)}</p>${g.notes.length ? `<ul>${g.notes.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
      ${g.links.length ? `<p>${g.links.map(([l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}</a>`).join(" · ")}</p>` : ""}</details>
  </div>`;
}

function filesHtml(v         ) {
  return `<div class="pai-files">
    <label class="pai-drop" data-ai-drop><input type="file" id="pai-file" multiple hidden><b>Add files</b><span class="hint">RVTools exports, the Planning and Preparation Workbook, spreadsheets, CSV, text, Word, PDF or images. Read in this browser; only what the assistant asks for is sent.</span></label>
    ${v.reading ? `<p class="hint" aria-live="polite">${esc(v.reading)}…</p>` : ""}
    ${v.files.map(f => `<div class="pai-file"><span class="pai-kind ${f.kind}">${esc({ rvtools: "RVTools", ppw: "Workbook", table: "Table", text: "Text", pdf: "PDF", image: "Image", other: "File" }[f.kind])}</span>
      <span class="pai-fname" title="${esc(f.name)}">${esc(f.name)}</span>
      ${f.data ? `<label class="toggle" title="Send this file to the AI with your next message"><input type="checkbox" data-ai-attach="${esc(f.id)}" ${v.attach.has(f.id) ? "checked" : ""}> Send</label>` : ""}
      <button type="button" class="link" data-ai-remove="${esc(f.id)}" aria-label="Remove ${esc(f.name)}">Remove</button>
      <span class="hint pai-note">${esc(f.note)}</span></div>`).join("")}
  </div>`;
}

const ch = (a        , b        ) => (a === b ? nf(b) : `${nf(a)} → <b>${nf(b)}</b>`);
// the proposal's effect, worked out once per draft (the section redraws on every change)
let memo                                                                         = null;
function proposalHtml(v         ) {
  const x = v.ctx; if (!x || !x.batches.length) return "";
  if (!memo || memo.base !== x.base || memo.draft !== x.draft) memo = { base: x.base, draft: x.draft, e: impact(x.base, x.draft) };
  const e = memo.e;
  return `<div class="pai-prop"><p class="pai-prop-h"><span class="pai-pill">Proposed</span> <b>${x.batches.length} change${x.batches.length === 1 ? "" : "s"}</b> · hosts ${ch(e.hosts.before, e.hosts.after)} · racks ${ch(e.racks.before, e.racks.after)} · VCF cores ${ch(e.licensed_cores.before, e.licensed_cores.after)}</p>
    <ol>${x.batches.map(b => `<li>${esc(b.summary)} <span class="hint">(${b.ops.length} step${b.ops.length === 1 ? "" : "s"}${b.sources.length ? `; from ${esc(b.sources.join(", "))}` : ""})</span></li>`).join("")}</ol>
    ${e.must_fix.length ? `<p class="pai-crit">Must fix after this: ${esc(e.must_fix.slice(0, 3).join(" · "))}${e.must_fix.length > 3 ? ` and ${e.must_fix.length - 3} more` : ""}</p>` : `<p class="hint">Nothing to fix after this. The diagrams update when you apply it.</p>`}
    <div class="row"><button type="button" data-ai="apply">Apply</button><button type="button" class="ghost" data-ai="discard">Discard</button></div></div>`;
}

/** The AI assistant section. */
const n = (x        ) => x.toLocaleString("en-US");
const money = (x        ) => x < 0.01 ? "under 1 cent" : x < 1 ? `about ${Math.round(x * 100)} cents` : `about $${x.toFixed(2)}`;
/** "12,400 tokens in (9,800 from the cache) · 450 out · about 2 cents" */
export function usedText(u      )         {
  return `${n(u.input + u.cached)} tokens in${u.cached ? ` (${n(u.cached)} from the cache)` : ""} · ${n(u.output)} out${u.cost !== null ? ` · ${money(u.cost)}` : ""}`;
}
/** Add one answer's use to the conversation's */
export function addUsed(a      , b      )       { return { input: a.input + b.input, cached: a.cached + b.cached, output: a.output + b.output, cost: a.cost === null && b.cost === null ? null : (a.cost || 0) + (b.cost || 0) }; }

export function assistantHtml(v          = aiState)         {
  const ready = !problem(v.settings);
  if (!ready || v.setup) return `<div class="pai">${!ready ? `<p>The AI assistant builds and changes this design from what you write and the files you add: RVTools exports (each one a site or data center, say), Broadcom's Planning and Preparation Workbook, spreadsheets and documents. It asks when it needs something, and proposes changes for you to apply. Host counts and checks always come from the sizing engine.</p><p class="hint">Choose an AI: Claude, OpenAI, Google Gemini, OpenRouter, xAI, a model on this computer (Ollama, LM Studio), or any OpenAI-compatible service.</p>` : ""}${setupHtml(v)}</div>`;
  const lines = v.lines.map(l => l.role === "user" ? `<div class="pai-msg user">${esc(l.text)}</div>` : l.role === "error" ? `<div class="pai-msg error">${esc(l.text)}</div>`
    : l.role === "note" ? `<p class="hint pai-noteline">${esc(l.text)}</p>`
    : `<div class="pai-msg bot">${l.steps?.length ? `<p class="pai-steps">${esc([...new Set(l.steps)].join(" · "))}</p>` : ""}${textHtml(l.text)}${l.used ? `<p class="pai-used">${esc(usedText(l.used))}</p>` : ""}</div>`).join("");
  const q = v.question;
  const examples = ["Each RVTools file is a data center. Build an environment that supports the workload, with fault domains across five racks at the main site.",
    "Fill in the sites, DNS domain and networks from the Planning and Preparation Workbook.", "What would it take to stretch the management cluster across two sites?"];
  return `<div class="pai">
    <p class="hint pai-using">Using ${esc(providerLabel(v.settings))} · ${esc(cfgOf(v.settings, v.settings.provider              ).model)}${v.settings.standIns ? " · stand-in names on" : ""} · <button type="button" class="link" data-ai="setup">Settings</button>${v.spent.input + v.spent.output ? ` · <span title="${esc(usedText(v.spent))}">This conversation: ${esc(v.spent.cost !== null ? money(v.spent.cost) : `${n(v.spent.input + v.spent.cached + v.spent.output)} tokens`)}</span>` : ""}${v.lines.length ? ` · <button type="button" class="link" data-ai="clear">New conversation</button>` : ""} · <button type="button" class="link" data-ai="preview">What's sent</button></p>
    ${filesHtml(v)}
    <div class="pai-log" id="pai-log">${lines || `<div class="pai-examples">${examples.map(t => `<button type="button" class="ghost" data-ai-example>${esc(t)}</button>`).join("")}</div>`}
      ${v.busy ? `<div class="pai-msg bot busy" aria-live="polite">${esc(v.busy)}…</div>` : ""}</div>
    ${q && !v.busy ? `<div class="pai-q"><p><b>${esc(q.question)}</b></p><div class="pai-opts">${q.options.map(o => `<button type="button" class="ghost" data-ai-answer="${esc(o)}">${esc(o)}</button>`).join("")}</div></div>` : ""}
    ${proposalHtml(v)}
    ${v.preview ? `<details open class="pai-preview"><summary>What's sent to the AI</summary><pre>${esc(v.preview)}</pre></details>` : ""}
    <div class="pai-ask"><textarea id="pai-input" rows="3" placeholder="${q ? "Answer, or pick an option above…" : "Tell the assistant what to build or change…"}" ${v.busy ? "disabled" : ""}>${esc(v.input)}</textarea>
      <div class="row"><button type="button" data-ai="send" ${v.busy ? "disabled" : ""}>${q ? "Answer" : "Send"}</button>${v.busy ? `<button type="button" class="ghost" data-ai="stop">Stop</button>` : ""}</div></div>
  </div>`;
}
