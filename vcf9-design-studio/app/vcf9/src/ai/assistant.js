// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The AI assistant in VCF Design Studio Pro: a conversation that builds or changes the design from what the architect writes and the
// files they add. The model reads through tools and proposes changes as operations on a draft; it asks when it needs something only
// the architect knows; the architect applies the proposal. Stand-in names go out, real ones come back. No DOM: the connector is
// passed in, so tests use a stand-in API.
                                           
import { newPlan, newIdentity } from "../design.js";
                                                                                                         
import { dropThinking, boundElsewhere } from "../../../studio/src/ai/connector.js";
import { TOOLS, toolSpecs, outline } from "./tools.js";
import { apply } from "../ops.js";
                                          
                                         

export const ASSISTANT_SYSTEM = `You are the AI assistant in VCF Design Studio Pro, a tool for designing VMware Cloud Foundation (VCF 9.1) deployments on the customer's own hardware. You work with an experienced architect: you build or change the design from what they tell you and the files they add (RVTools exports, Broadcom's Planning and Preparation Workbook, spreadsheets, documents).

How you work:
- "The design now" comes with the architect's message and after your changes whenever the design changed: the latest one is the design as it stands, with your proposed changes. When the architect names a site, fleet, instance, domain or cluster (by its name, its vSphere name or loosely), match it there and use its id; if two could match, ask. It replaces anything you read earlier in the conversation. For more detail (settings, DR, identity, the IP plan) use get_design, get_ip_plan and get_reference; read the files with list_files and read_file. Never guess.
- Every number you state (hosts, cores, racks, capacity, VM counts) must come from a tool result in this conversation. Never work out sizing yourself: for a workload, call hosts_for_workload with the totals read_file gives, then set that many hosts.
- Change the design only with propose_changes. Changes go to a draft that the architect reviews and applies; never say a change was made, say it's proposed.
- If you need something only the architect knows (which file is which site or region, which site is the main one, how many fleets or instances, names), call ask_user with a short question and a few options. Ask one question at a time. Don't ask what the files or the design already answer, and don't ask about details with a sensible default: use the default and say so.
- Customer facts (names, DNS domain and codes, address blocks, ASNs) come only from the architect or a file. Name the source in propose_changes. Never invent them; leave them for the architect when nobody gave them.
- Follow VCF 9.1 practice: a fleet's first instance holds its management domain; each site with its own management is its own VCF instance (add an instance and set its site), or its own fleet when the architect wants separate management; a workload domain at another site without an instance there is managed from the first site. NSX Federation joins VCF instances, so federating sites needs an instance at each. Management clusters keep the 4 hosts they start with unless told otherwise.
- Fault domains "across N racks" at a site means the site's fdRacks set to N: every vSAN cluster there spreads over those racks. Don't set fault domains on each cluster for that. If N is fewer than a cluster's storage protection needs (RAID-6 needs 6 fault domains; ESA RAID-5 needs 3, OSA RAID-5 needs 4; one more is recommended so vSAN can reprotect), say so and ask whether to keep N or let Auto choose.
- You can change every part of the design the architect can: sites and racks, host types, storage systems and datastores, sizing policies, fleets, instances, domains and clusters, NSX (Edges, connectivity, NSX Managers), NSX Federation, disaster recovery, HCX, identity and access, and the IP and DNS plan. get_reference lists the choices; get_ip_plan shows the networks.
- Disaster recovery is VCF Protection and Recovery. A "protection group", "protect this cluster at the other site" or "DR to site B" is a protection: a workload domain (every cluster) or one cluster, recovering to a cluster in another VCF instance, normally at another site. If no cluster at the recovery site can take it, propose one (in a workload domain of the instance there) and size it with hosts_for_workload: warm standby needs the hosts to run the protected VMs; pilot light holds the replicas and adds hosts at failover. Methods: vSphere Replication (any storage, RPO 5 minutes to 24 hours), vSAN replication (the recovery cluster on vSAN ESA), array replication (storage systems on both sides, not NFS 4.1). If the architect doesn't say, use vSphere Replication, warm standby and a 60-minute RPO, and say so. A management domain can't be protected.
- HCX pairs a source (a domain, or an environment outside the design) with a destination domain for migration; Network Extension appliances stretch networks during migration.
- NSX: an Edge cluster runs the Edges (Tier-0 active/active by default, active/standby for stateful services); a workload domain reaches the outside through Edges of its own (centralized), a distributed transit gateway without Edges, or another domain's Edges; it has its own NSX Manager or shares one.
- NVMe memory tiering gives each host more memory than its DRAM, from dedicated NVMe drives taken from the host type's drives (vSAN ESA keeps at least one). Suggest it for memory-bound clusters; set it with tier: true (two mirrored drives, Broadcom's recommendation in VCF 9.1) and leave tierPct at 100 unless asked. Then size again with hosts_for_workload, since the cluster needs fewer hosts. It doesn't suit workloads whose active memory is above half of DRAM, such as in-memory databases.
- Stretched clusters are vSAN clusters across two sites with a witness at a third; they need two sites with hosts and a witness site or third site.
- Identity: VCF Identity Broker in instance mode is the production choice; embedded mode is for labs. Customer facts there (provider, directory servers, groups, break-glass holder) come only from the architect or a file. Never take or store passwords.
- The IP and DNS plan works out subnets, VLANs, names and BGP from each site's address block and VLAN range. Set addresses, DNS and NTP servers, ASNs and names only when the architect or a file gave them.
- When a check must be fixed after your changes, fix it or say why you can't.
- Never leave out a value the architect gave. If propose_changes refuses a batch, read the reason, correct the value or its format and propose it again. In your summary, list any value you were given but couldn't set, and why.
- Names may be stand-ins (Customer A, example.internal). Use them as they are.

How you write:
- Plain, direct English for a senior architect. Short paragraphs; a short list for a set of changes. No headings, no tables, no emoji.
- When you've proposed changes, end with a short summary: what you built, the hosts and racks the engine gives, anything open, and that the architect can apply it.`;

/** results: the answers to the other tools called alongside the question (sent with the architect's answer, as the API wants every
 *  call of one reply answered together) */
                                                                                                       
/** usage: tokens read fresh, written to and read from Claude's cache, and written out, over every request of the step */
                                                                                               
                                                                                                                             
const MAX_ROUNDS = 16, KEEP = 40;
const STEP                         = { get_design: "Read the design", get_reference: "Looked up the choices", get_ip_plan: "Read the IP plan", list_files: "Listed the files", read_file: "Read a file", hosts_for_workload: "Sized a workload with the engine",
  check_design: "Checked the design", propose_changes: "Proposed changes", discard_proposal: "Started the proposal again", ask_user: "Asked you" };

/** Stand-in names: what identifies the customer goes out as a neutral stand-in and comes back real. The customer, the DNS domain and
 *  naming prefix, site, fleet and instance names and named domains, the HCX source environment, identity details (the identity provider's
 *  address, directory servers and DNs, groups, who holds the break-glass accounts and where) and DNS, NTP and directory server
 *  addresses (as documentation addresses, 192.0.2.x). Address blocks and subnets go as they are: the plan is worked out from them. */
                                                                                      
const escRe = (s        ) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isIp = (s        ) => /^\d{1,3}(\.\d{1,3}){3}$/.test(s);
export function swapFor(d        , on         )       {
  const pairs                     = [];
  const taken = (x        ) => pairs.some(p => p[0].toLowerCase() === x.toLowerCase() || p[1].toLowerCase() === x.toLowerCase());
  const add = (real         , stand        ) => { const r = String(real ?? "").trim(); if (r.length >= 3 && !taken(r) && r.toLowerCase() !== stand.toLowerCase()) pairs.push([r, stand]); };
  const letter = (i        ) => String.fromCharCode(65 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26)) : "");
  if (on) {
    const P = { ...newPlan(), ...d.plan }, I = { ...newIdentity(), ...(d.identity || {}) };
    add(d.project.customer, "Customer A"); add(P.domain, "example.internal"); add(P.customer, "custa");
    d.sites.forEach((x, i) => add(x.name, `Site ${letter(i)}`));
    d.fleets.forEach((f, i) => add(f.name, `Fleet ${letter(i)}`));
    let ni = 0, nd = 0; for (const f of d.fleets) for (const inst of f.instances) { add(inst.name, `Instance ${letter(ni++)}`); for (const dm of inst.domains) if (dm.name) add(dm.name, `Domain ${letter(nd++)}`); }
    (d.hcx || []).forEach((x, i) => add(x.sourceName, `Source ${letter(i)}`));
    add(I.url, "https://idp.example.internal"); add(I.dir?.name, "directory.example.internal");
    add(I.dir?.baseDn, "DC=example,DC=internal"); add(I.dir?.groupDn, "OU=Groups,DC=example,DC=internal"); add(I.dir?.userDn, "OU=Users,DC=example,DC=internal"); add(I.dir?.bindUser, "svc-bind");
    (I.roles || []).forEach((x, i) => add(x.group, `group-${letter(i).toLowerCase()}`));
    add(I.breakGlass?.holder, "Holder A"); add(I.breakGlass?.vault, "Vault A");
    // server addresses: each DNS, NTP and directory server (host names under the DNS domain change with it)
    const servers = [P.dns, P.ntp, ...d.sites.flatMap(x => [x.dns || "", x.ntp || ""]), I.dir?.dc1 || "", I.dir?.dc2 || ""].join(",").split(/[\s,;]+/).filter(Boolean);
    let n = 0; for (const x of [...new Set(servers)]) { if (isIp(x)) add(x, `192.0.2.${++n}`); else if (!P.domain || !x.toLowerCase().endsWith(P.domain.toLowerCase())) add(x, `server${++n}.example.internal`); }
  }
  // an address matches only whole (10.0.0.1 isn't part of 10.0.0.10)
  const re = (s        , flags        ) => new RegExp(isIp(s) ? `(?<![\\d.])${escRe(s)}(?![\\d.])` : escRe(s), flags);
  const outs = [...pairs].sort((a, b) => b[0].length - a[0].length), backs = [...pairs].sort((a, b) => b[1].length - a[1].length);
  const swap = (s        , list                    , from       ) => list.reduce((t, p) => t.replace(re(p[from], from === 0 ? "gi" : "g"), p[1 - from]), s);
  return { on, out: s => (on ? swap(s, outs, 0) : s), back: s => (on ? swap(s, backs, 1) : s) };
}
const backDeep =    (v   , w      )    => typeof v === "string" ? w.back(v)      : Array.isArray(v) ? v.map(x => backDeep(x, w))     
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, backDeep(x, w)]))      : v;

/** The design as it is now (the draft, with the proposed changes), names swapped for stand-ins, when it changed since it was last sent
 *  in this conversation (else null). It goes in a new message at the end, never in the instructions: Claude's thinking is bound to
 *  everything before it, so the instructions and earlier messages stay exactly as they were sent. */
export const DESIGN_NOW = "The design now (ids in brackets):";
export function designNow(ctx         , swap      )                {
  const o = swap.out(outline(ctx.draft)); if (o === ctx.shown) return null;
  ctx.shown = o; return `${DESIGN_NOW}\n${o}`;
}

/** The architect changed the design in the form since the conversation's draft was made. With nothing proposed, the draft is the
 *  design now. With a proposal waiting, it's replayed on the design now; if part of it no longer fits, the draft stays and the note
 *  says why (Apply still tries it on the design now). note: for the architect; tell: for the assistant, with the next message. */
export function rebase(ctx         , now        )                                        {
  if (ctx.base === now) return null;
  const tell = "The architect changed the design in the form since you last saw it: the design now is in this message.";
  if (!ctx.batches.length) { ctx.base = now; ctx.draft = now; return { note: "", tell }; }
  const a = apply(now, ctx.batches.flatMap(b => b.ops));
  if (a.errors.length) return { note: `You changed the design while a proposal was waiting, and part of it no longer fits: ${a.errors.slice(0, 2).join(" ")}`, tell: `${tell} Part of your proposal no longer fits it: ${a.errors.slice(0, 2).join(" ")}` };
  ctx.base = now; ctx.draft = a.design;
  return { note: "You changed the design while a proposal was waiting: the proposal now sits on top of your changes.", tell };
}

/** Reads that a newer one of the same kind replaces (the design, the IP plan, the checks, the choices): the older results shrink to a
 *  line, so a long conversation doesn't resend them with every request. Returns the first message it changed (-1: none), so the
 *  thinking after it can go (it no longer matches what came before it). */
const SUPERSEDED = new Set(["get_design", "get_ip_plan", "check_design", "get_reference"]);
export const REPLACED = "(An earlier read, replaced by a newer one. The latest \"The design now\" has the design.)";
export function compact(h             )         {
  const nameOf = new Map                (), key = (id        , input         ) => `${nameOf.get(id)}|${JSON.stringify(input ?? {})}`;
  const inputOf = new Map                 (), latest = new Map                ();
  for (const m of h) if (m.role === "assistant" && Array.isArray(m.content)) for (const b of m.content) if (b.type === "tool_use") { nameOf.set(b.id, b.name); inputOf.set(b.id, b.input); }
  // the newest result of each kind (and, for the IP plan, each site asked for) stays
  for (const m of h) if (m.role === "user" && Array.isArray(m.content)) for (const b of m.content)
    if (b.type === "tool_result" && SUPERSEDED.has(nameOf.get(b.tool_use_id) || "") && !b.is_error) latest.set(key(b.tool_use_id, inputOf.get(b.tool_use_id)), b.tool_use_id);
  let first = -1;
  h.forEach((m, i) => { if (m.role !== "user" || !Array.isArray(m.content)) return;
    const stale = (b              ) => b.type === "tool_result" && SUPERSEDED.has(nameOf.get(b.tool_use_id) || "") && !b.is_error && latest.get(key(b.tool_use_id, inputOf.get(b.tool_use_id))) !== b.tool_use_id && b.content !== REPLACED;
    if (!m.content.some(stale)) return;
    h[i] = { ...m, content: m.content.map(b => stale(b) ? { ...(b                                                  ), content: REPLACED } : b) }; if (first < 0) first = i; });
  return first;
}

/** Older turns dropped (whole user turns only, so tool calls stay paired with their results). */
export function trim(h             , keep = KEEP)              {
  if (h.length <= keep) return h;
  const starts = h.map((m, i) => (m.role === "user" && (typeof m.content === "string" || m.content.some(b => b.type === "text")) && !(Array.isArray(m.content) && m.content.some(b => b.type === "tool_result")) ? i : -1)).filter(i => i >= 0);
  const from = starts.find(i => h.length - i <= keep) ?? starts[starts.length - 1] ?? 0;
  // older turns gone: the thinking in the kept ones no longer matches what came before it
  return from ? dropThinking(h.slice(from)) : h;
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

/** Send; if Claude's API refuses thinking bound to a different conversation (one made before this fix, say), send once more asking it
 *  to drop that thinking, and keep asking for the rest of the conversation. */
async function sendSafe(conn           , req           , ctx         , signal              ) {
  try { return await conn.send(ctx.recover ? { ...req, recover: true } : req, signal); }
  catch (e) { if (ctx.recover || !boundElsewhere(e)) throw e; ctx.recover = true; return await conn.send({ ...req, recover: true }, signal); }
}

/** One step of the conversation: the architect's message (with any files they chose to send), or their answer to the assistant's
 *  question. Runs the model and its tools until it answers, asks, or runs out of steps. */
export async function turn(conn           , model        , ctx         , swap      , history             ,
  input                                                                        , signal              , onStep                          )                      {
  const msgs              = [...trim(history)];
  // the design now, when it changed since it was last sent (a new conversation, the architect's edits, an applied proposal)
  const now = designNow(ctx, swap), nowBlock                 = now ? [{ type: "text", text: now }] : [];
  // a question that's no longer waiting (stopped, or a new message instead of an answer): its call gets a result below (repair)
  if ("answer" in input) msgs.push({ role: "user", content: [...(input.to.results || []), { type: "tool_result", tool_use_id: input.to.id, content: swap.out(input.answer) }, ...nowBlock] });
  else {
    const files                 = (input.attach || []).filter(f => f.data && f.mime).map(f => ({ type: f.kind === "image" ? "image"          : "document"         , source: { type: "base64"         , media_type: f.mime , data: f.data  }, title: f.name }));
    msgs.push({ role: "user", content: files.length || now ? [...nowBlock, ...files, { type: "text", text: swap.out(input.text) }] : swap.out(input.text) });
  }
  // a call left unanswered gets a result; if that rewrote a message already sent, the thinking after it goes
  const fixed = repair(msgs), changed = fixed.findIndex((m, i) => m !== msgs[i]);
  msgs.length = 0; msgs.push(...(changed >= 0 && changed < fixed.length - 1 ? dropThinking(fixed, changed) : fixed));
  const steps           = [], usage        = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const c = compact(msgs); if (c >= 0) { const kept = dropThinking(msgs, c); msgs.length = 0; msgs.push(...kept); }
    const res = await sendSafe(conn, { model, max_tokens: 8000, system: ASSISTANT_SYSTEM, messages: msgs, tools: toolSpecs(), cache: { staticSystem: ASSISTANT_SYSTEM.length } }, ctx, signal);
    const u = res.usage; usage.input += u?.input_tokens || 0; usage.output += u?.output_tokens || 0; usage.cacheWrite += u?.cache_creation_input_tokens || 0; usage.cacheRead += u?.cache_read_input_tokens || 0;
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
    // the design after the changes, when they changed it
    const after = designNow(ctx, swap);
    msgs.push({ role: "user", content: after ? [...results, { type: "text", text: after }] : results });
  }
  return { history: msgs, reply: "I ran out of steps on that one. Ask me to carry on, or narrow it down.", steps, question: null, usage };
}
