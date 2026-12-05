// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The AI assistant in VCF Design Studio Pro: a conversation that builds or changes the design from what the architect writes and the
// files they add. The model reads through tools and proposes changes as operations on a draft; it asks when it needs something only
// the architect knows; the architect applies the proposal. Stand-in names go out, real ones come back. No DOM: the connector is
// passed in, so tests use a stand-in API.
                                           
import { newPlan } from "../design.js";
                                                                                              
import { TOOLS, toolSpecs } from "./tools.js";
                                          
                                         

export const ASSISTANT_SYSTEM = `You are the AI assistant in VCF Design Studio Pro, a tool for designing VMware Cloud Foundation (VCF 9.1) deployments on the customer's own hardware. You work with an experienced architect: you build or change the design from what they tell you and the files they add (RVTools exports, Broadcom's Planning and Preparation Workbook, spreadsheets, documents).

How you work:
- Read the design with get_design and the files with list_files and read_file before you propose anything. Never guess either.
- Every number you state (hosts, cores, racks, capacity, VM counts) must come from a tool result in this conversation. Never work out sizing yourself: for a workload, call hosts_for_workload with the totals read_file gives, then set that many hosts.
- Change the design only with propose_changes. Changes go to a draft that the architect reviews and applies; never say a change was made, say it's proposed.
- If you need something only the architect knows (which file is which site or region, which site is the main one, how many fleets or instances, names), call ask_user with a short question and a few options. Ask one question at a time. Don't ask what the files or the design already answer, and don't ask about details with a sensible default: use the default and say so.
- Customer facts (names, DNS domain and codes, address blocks, ASNs) come only from the architect or a file. Name the source in propose_changes. Never invent them; leave them for the architect when nobody gave them.
- Follow VCF 9.1 practice: a fleet's first instance holds its management domain; each site with its own management is its own VCF instance (add an instance and set its site), or its own fleet when the architect wants separate management; a workload domain at another site without an instance there is managed from the first site. NSX Federation joins VCF instances, so federating sites needs an instance at each. Management clusters keep the 4 hosts they start with unless told otherwise.
- Fault domains "across N racks" at a site means the site's fdRacks set to N: every vSAN cluster there spreads over those racks. Don't set fault domains on each cluster for that. If N is fewer than a cluster's storage protection needs (RAID-6 needs 6 fault domains; ESA RAID-5 needs 3, OSA RAID-5 needs 4; one more is recommended so vSAN can reprotect), say so and ask whether to keep N or let Auto choose.
- When a check must be fixed after your changes, fix it or say why you can't.
- Names may be stand-ins (Customer A, example.internal). Use them as they are.

How you write:
- Plain, direct English for a senior architect. Short paragraphs; a short list for a set of changes. No headings, no tables, no emoji.
- When you've proposed changes, end with a short summary: what you built, the hosts and racks the engine gives, anything open, and that the architect can apply it.`;

/** results: the answers to the other tools called alongside the question (sent with the architect's answer, as the API wants every
 *  call of one reply answered together) */
                                                                                                       
                                                                                                                                                         
const MAX_ROUNDS = 16, KEEP = 40;
const STEP                         = { get_design: "Read the design", list_files: "Listed the files", read_file: "Read a file", hosts_for_workload: "Sized a workload with the engine",
  check_design: "Checked the design", propose_changes: "Proposed changes", discard_proposal: "Started the proposal again", ask_user: "Asked you" };

/** Stand-in names: the customer and the DNS domain go out as neutral ones and come back real. */
                                                                                      
const escRe = (s        ) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function swapFor(d        , on         )       {
  const pairs                     = [];
  const add = (real         , stand        ) => { const r = String(real ?? "").trim(); if (r.length >= 3 && !pairs.some(p => p[0].toLowerCase() === r.toLowerCase())) pairs.push([r, stand]); };
  if (on) { add(d.project.customer, "Customer A"); add({ ...newPlan(), ...d.plan }.domain, "example.internal"); add({ ...newPlan(), ...d.plan }.customer, "custa"); }
  const outs = [...pairs].sort((a, b) => b[0].length - a[0].length), backs = [...pairs].sort((a, b) => b[1].length - a[1].length);
  const swap = (s        , list                    , from       ) => list.reduce((t, p) => t.replace(new RegExp(escRe(p[from]), from === 0 ? "gi" : "g"), p[1 - from]), s);
  return { on, out: s => (on ? swap(s, outs, 0) : s), back: s => (on ? swap(s, backs, 1) : s) };
}
const backDeep =    (v   , w      )    => typeof v === "string" ? w.back(v)      : Array.isArray(v) ? v.map(x => backDeep(x, w))     
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, backDeep(x, w)]))      : v;

/** Older turns dropped (whole user turns only, so tool calls stay paired with their results). */
export function trim(h             , keep = KEEP)              {
  if (h.length <= keep) return h;
  const starts = h.map((m, i) => (m.role === "user" && (typeof m.content === "string" || m.content.some(b => b.type === "text")) && !(Array.isArray(m.content) && m.content.some(b => b.type === "tool_result")) ? i : -1)).filter(i => i >= 0);
  return h.slice(starts.find(i => h.length - i <= keep) ?? starts[starts.length - 1] ?? 0);
}

/** Every tool call answered in the very next message, as every API wants. A conversation can be left with calls unanswered (stopped
 *  while a question waited, an error mid-step, a reply cut off); those get a short result saying they weren't run, so the next
 *  message is accepted, whichever provider it goes to. */
export function repair(h             )              {
  const out              = [];
  for (let i = 0; i < h.length; i++) {
    const m = h[i]; out.push(m);
    if (m.role !== "assistant" || typeof m.content === "string") continue;
    const ids = m.content.filter(b => b.type === "tool_use").map(b => (b                  ).id); if (!ids.length) continue;
    const nx = h[i + 1], blocks = nx && nx.role === "user" && Array.isArray(nx.content) ? nx.content : null;
    const have = new Set((blocks || []).filter(b => b.type === "tool_result").map(b => (b                           ).tool_use_id));
    const miss                 = ids.filter(id => !have.has(id)).map(id => ({ type: "tool_result", tool_use_id: id, content: "Not answered: the architect moved on.", is_error: true }));
    if (!miss.length) continue;
    // the results go first in the next message (a plain text message becomes text after them)
    if (blocks) { out.push({ role: "user", content: [...miss, ...blocks] }); i++; }
    else if (nx && nx.role === "user" && typeof nx.content === "string") { out.push({ role: "user", content: [...miss, { type: "text", text: nx.content }] }); i++; }
    else out.push({ role: "user", content: miss });
  }
  // two user messages in a row (a repaired step followed by the new message) join into one
  const joined              = [];
  for (const m of out) { const last = joined[joined.length - 1];
    if (last && last.role === "user" && m.role === "user") { const a = typeof last.content === "string" ? [{ type: "text"         , text: last.content }] : last.content, b = typeof m.content === "string" ? [{ type: "text"         , text: m.content }] : m.content; joined[joined.length - 1] = { role: "user", content: [...a, ...b] }; }
    else joined.push(m); }
  return joined;
}

/** One step of the conversation: the architect's message (with any files they chose to send), or their answer to the assistant's
 *  question. Runs the model and its tools until it answers, asks, or runs out of steps. */
export async function turn(conn           , model        , ctx         , swap      , history             ,
  input                                                                        , signal              , onStep                          )                      {
  const msgs              = [...trim(history)];
  // a question that's no longer waiting (stopped, or a new message instead of an answer): its call gets a result below (repair)
  if ("answer" in input) msgs.push({ role: "user", content: [...(input.to.results || []), { type: "tool_result", tool_use_id: input.to.id, content: swap.out(input.answer) }] });
  else {
    const files                 = (input.attach || []).filter(f => f.data && f.mime).map(f => ({ type: f.kind === "image" ? "image"          : "document"         , source: { type: "base64"         , media_type: f.mime , data: f.data  }, title: f.name }));
    msgs.push({ role: "user", content: files.length ? [...files, { type: "text", text: swap.out(input.text) }] : swap.out(input.text) });
  }
  const fixed = repair(msgs); msgs.length = 0; msgs.push(...fixed);
  const steps           = [], usage = { input: 0, output: 0 };
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const res = await conn.send({ model, max_tokens: 8000, system: ASSISTANT_SYSTEM, messages: msgs, tools: toolSpecs() }, signal);
    usage.input += res.usage?.input_tokens || 0; usage.output += res.usage?.output_tokens || 0;
    msgs.push({ role: "assistant", content: res.content });
    const text = res.content.filter((b)                                               => b.type === "text").map(b => b.text).join("\n\n").trim();
    const calls = res.content.filter((b)                                                   => b.type === "tool_use");
    // a reply cut off at its token limit can still carry calls: run them, so none is left unanswered
    if (!calls.length) return { history: msgs, reply: swap.back(text) || "(No answer.)", steps, question: null, usage };
    // a question waits for the architect: the other calls in the same reply are answered now, the question when they answer
    const ask = calls.find(c => c.name === "ask_user");
    const results                 = calls.filter(c => c !== ask).map(c => {
      const tool = TOOLS.find(t => t.name === c.name); const label = STEP[c.name] || c.name; steps.push(label); onStep?.(label);
      try { if (!tool) throw new Error(`No tool ${c.name}.`); const out = tool.run(backDeep(c.input || {}, swap), ctx);
        return { type: "tool_result"         , tool_use_id: c.id, content: swap.out(typeof out === "string" ? out : JSON.stringify(out)) }; }
      catch (e) { return { type: "tool_result"         , tool_use_id: c.id, content: swap.out((e         ).message), is_error: true }; }
    });
    if (ask) {
      steps.push(STEP.ask_user); onStep?.(STEP.ask_user);
      const q           = { id: ask.id, question: swap.back(String(ask.input?.question || "")), options: (Array.isArray(ask.input?.options) ? ask.input .options              : []).map(x => swap.back(String(x))).slice(0, 6) };
      return { history: msgs, reply: swap.back(text), steps, question: { ...q, ...(results.length ? { results } : {}) }, usage };
    }
    msgs.push({ role: "user", content: results });
  }
  return { history: msgs, reply: "I ran out of steps on that one. Ask me to carry on, or narrow it down.", steps, question: null, usage };
}
