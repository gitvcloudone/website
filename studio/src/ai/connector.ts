// The one way the studio talks to an AI model. Everything inside the studio speaks one request and response
// shape (the Claude Messages API). A connector carries it to a provider: the user's own key or local server,
// called from the browser (providers.ts lists them; OpenAI-style APIs are translated here), or a hosted
// backend (later) that adds sign-in, usage limits and the key. No DOM; the fetch is injectable for tests.

export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> }
  | { type: "tool_result"; tool_use_id: string; content: string; is_error?: boolean }
  /** a file the architect chose to send (VCF Design Studio Pro): an image, or a PDF document */
  | { type: "image" | "document"; source: { type: "base64"; media_type: string; data: string }; title?: string };
export interface AiMessage { role: "user" | "assistant"; content: string | ContentBlock[] }
export interface ToolSpec { name: string; description: string; input_schema: Record<string, unknown> }
/** cache: ask the provider to keep what repeats between requests (Claude's prompt caching; others ignore it). staticSystem: how many
 *  characters at the start of the system prompt never change; the rest (the design as it is now) changes now and then. */
/** recover: Claude's API drops thinking that no longer matches what came before it instead of refusing the request (a conversation
 *  that hit "bound to a different conversation"; the beta header thinking-binding-controls-2026-08-01 is sent with it) */
export interface AiRequest { model: string; max_tokens: number; system: string; messages: AiMessage[]; tools?: ToolSpec[]; cache?: { staticSystem: number }; recover?: boolean }
/** usage: input tokens read fresh, and (Claude with caching) written to and read from the cache */
export interface AiUsage { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number }
export interface AiResponse { content: ContentBlock[]; stop_reason: string; usage?: AiUsage }
export interface Connector { label: string; send(req: AiRequest, signal?: AbortSignal): Promise<AiResponse> }
export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export const MODELS: [id: string, label: string][] = [
  ["claude-sonnet-5-5", "Claude Sonnet 5.5 (fast; recommended)"],
  ["claude-opus-5-5", "Claude Opus 5.5 (most capable, slower)"],
  ["claude-haiku-5-5", "Claude Haiku 5.5 (fastest, lightest)"],
];
const API = "https://api.anthropic.com/v1/messages";

/** A plain-language message for what went wrong. */
export async function failure(res: Response, plug: "key" | "hosted", name = "the AI service"): Promise<Error> {
  let detail = "";
  try { const j = await res.json() as { error?: { message?: string } }; detail = j.error?.message || ""; } catch { /* not JSON */ }
  const why = res.status === 401 || res.status === 403 ? (plug === "key" ? "The API key wasn't accepted. Check it in the AI settings." : "You're not signed in to the AI service.")
    : res.status === 429 ? "Too many AI requests right now. Wait a moment and try again."
    : res.status === 529 || res.status === 503 ? "The AI service is busy. Try again in a minute."
    : res.status === 404 ? `${name} doesn't know that model or address. Check them in the AI settings.`
    : res.status === 400 ? `${name} couldn't use that request.` : `${name} answered with an error (${res.status}).`;
  return new Error(detail && (res.status === 400 || res.status === 404) ? `${why} ${detail}` : why);
}

/** Plug 1: the user's own Claude API key, from the browser. The key goes only to Anthropic. */
/** The request as Claude's API takes it. With cache: cache points after the tools, the unchanging instructions, the rest of the
 *  system prompt and the conversation so far, so the next request reads them from the cache (a tenth of the input price). */
export function anthropicBody(req: AiRequest): Record<string, unknown> {
  const { cache, recover, ...base } = req;
  const rest: Record<string, unknown> & typeof base = recover ? { ...base, thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } } } : base;
  if (!cache) return rest;
  const cc = { cache_control: { type: "ephemeral" } }, cut = Math.max(0, Math.min(cache.staticSystem, req.system.length));
  const system = [{ type: "text", text: req.system.slice(0, cut), ...cc }, ...(cut < req.system.length ? [{ type: "text", text: req.system.slice(cut), ...cc }] : [])].filter(b => b.text);
  const tools = req.tools?.map((t, i, a) => i === a.length - 1 ? { ...t, ...cc } : t);
  const messages = req.messages.map((m, i, a) => { if (i !== a.length - 1) return m;
    const blocks: ContentBlock[] = typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content;
    // the last block that can carry it (an empty text block can't)
    let at = blocks.length - 1; while (at >= 0 && blocks[at].type === "text" && !(blocks[at] as { text: string }).text) at--;
    return { ...m, content: blocks.map((b, j) => j === at ? { ...b, ...cc } : b) }; });
  return { ...rest, system, ...(tools ? { tools } : {}), messages };
}

/** Claude's preserved thinking: each thinking block is bound to everything before it (system, tools, earlier messages), so a change
 *  there makes the API refuse the request ("bound to a different conversation"). Conversations here are append-only; where older
 *  messages are dropped or shortened, the thinking after the change goes too (leaving out the newest run of thinking is allowed).
 *  https://platform.claude.com/docs/en/build-with-claude/preserved-thinking/prefix-checks */
export const THINKING_BINDING = "thinking-binding-controls-2026-08-01";
const THINKING = new Set(["thinking", "redacted_thinking"]);
export function dropThinking(h: AiMessage[], from = 0): AiMessage[] {
  return h.map((m, i) => i < from || m.role !== "assistant" || typeof m.content === "string" || !m.content.some(b => THINKING.has(b.type)) ? m
    : { ...m, content: m.content.filter(b => !THINKING.has(b.type)) });
}
/** The API refused a thinking block bound to a different conversation (matched by Anthropic's documented message) */
export const boundElsewhere = (e: unknown) => /bound to a different conversation/i.test(String((e as Error)?.message || e));

/** Claude's prices in US dollars per million tokens (https://platform.claude.com/docs/en/about-claude/pricing, verified 5 Dec 2026):
 *  input, output; a cache write costs 1.25 times the input price (5-minute cache) and a cache read 0.1 times. */
export const PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 }, "claude-sonnet-5-5": { input: 2, output: 10 }, "claude-haiku-5-5": { input: 0.1, output: 0.5 } };   // Haiku: prompts up to 100,000 tokens (the assistant's are)
/** What a request cost, in US dollars, when the model's price is known (else null) */
export function costOf(model: string, u: AiUsage): number | null {
  const p = PRICES[model]; if (!p) return null;
  return (u.input_tokens * p.input + (u.cache_creation_input_tokens || 0) * p.input * 1.25 + (u.cache_read_input_tokens || 0) * p.input * 0.1 + u.output_tokens * p.output) / 1e6;
}

export function keyConnector(key: string, doFetch: Fetch = (u, i) => fetch(u, i)): Connector {
  return {
    label: "your Claude API key",
    async send(req, signal) {
      let res: Response;
      try {
        res = await doFetch(API, { method: "POST", signal, headers: {
          "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true", ...(req.recover ? { "anthropic-beta": THINKING_BINDING } : {}) }, body: JSON.stringify(anthropicBody(req)) });
      } catch (e) { if ((e as Error).name === "AbortError") throw e; throw new Error("Couldn't reach the Claude API. Check your connection."); }
      if (!res.ok) throw await failure(res, "key");
      return await res.json() as AiResponse;
    },
  };
}

/** Plug 2 (later): a hosted backend at `url` that takes the same request, adds the key and returns the same response. */
export function hostedConnector(url: string, doFetch: Fetch = (u, i) => fetch(u, i)): Connector {
  return {
    label: "the vCloudOne AI service",
    async send(req, signal) {
      let res: Response;
      try { res = await doFetch(url, { method: "POST", signal, credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify(req) }); }
      catch (e) { if ((e as Error).name === "AbortError") throw e; throw new Error("Couldn't reach the AI service. Check your connection."); }
      if (!res.ok) throw await failure(res, "hosted");
      return await res.json() as AiResponse;
    },
  };
}


// ---------- OpenAI-style chat completions (OpenAI, OpenRouter, xAI, Ollama, LM Studio, custom) ----------
interface OaToolCall { id?: string; type?: string; function: { name: string; arguments: string | Record<string, unknown> } }
type OaPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } } | { type: "file"; file: { filename: string; file_data: string } };
interface OaMessage { role: "system" | "user" | "assistant" | "tool"; content: string | OaPart[]; tool_calls?: OaToolCall[]; tool_call_id?: string }
export interface OaRequest { model: string; messages: OaMessage[]; tools?: unknown[]; max_tokens?: number; max_completion_tokens?: number }

/** Our request → an OpenAI chat-completions request. Tool results become "tool" messages; tool calls carry JSON arguments. */
export function toOpenAi(req: AiRequest, tokens: "max_tokens" | "max_completion_tokens" = "max_tokens"): OaRequest {
  const messages: OaMessage[] = req.system ? [{ role: "system", content: req.system }] : [];
  for (const m of req.messages) {
    if (typeof m.content === "string") { messages.push({ role: m.role, content: m.content }); continue; }
    const text = m.content.filter(b => b.type === "text").map(b => (b as { text: string }).text).join("\n\n");
    if (m.role === "assistant") {
      const calls = m.content.filter((b): b is Extract<ContentBlock, { type: "tool_use" }> => b.type === "tool_use")
        .map(b => ({ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
      messages.push({ role: "assistant", content: text, ...(calls.length ? { tool_calls: calls } : {}) });   // "" not null: Ollama rejects null content
    } else {
      for (const b of m.content) if (b.type === "tool_result") messages.push({ role: "tool", tool_call_id: b.tool_use_id, content: b.is_error ? `Error: ${b.content}` : b.content });
      // files sent along: images as image parts, PDFs as file parts (providers that don't take them say so)
      const files = m.content.filter((b): b is Extract<ContentBlock, { type: "image" | "document" }> => b.type === "image" || b.type === "document");
      if (files.length) messages.push({ role: "user", content: [...(text ? [{ type: "text" as const, text }] : []), ...files.map(f => f.type === "image"
        ? { type: "image_url" as const, image_url: { url: `data:${f.source.media_type};base64,${f.source.data}` } }
        : { type: "file" as const, file: { filename: f.title || "document.pdf", file_data: `data:${f.source.media_type};base64,${f.source.data}` } })] });
      else if (text) messages.push({ role: "user", content: text });
    }
  }
  const out: OaRequest = { model: req.model, messages, [tokens]: req.max_tokens };
  if (req.tools?.length) out.tools = req.tools.map(t => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));
  return out;
}

/** An OpenAI chat-completions response → our response. Missing call ids are filled in; bad JSON arguments reach the tool as an error. */
export function fromOpenAi(j: unknown): AiResponse {
  const o = j as { choices?: { message?: { content?: string | null; tool_calls?: OaToolCall[] }; finish_reason?: string }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
  const ch = o?.choices?.[0];
  if (!ch?.message) throw new Error("The AI service's answer wasn't in the expected form.");
  const content: ContentBlock[] = [];
  if (ch.message.content && ch.message.content.trim()) content.push({ type: "text", text: ch.message.content });
  (ch.message.tool_calls || []).forEach((c, i) => {
    let input: Record<string, unknown>;
    const a = c.function?.arguments;
    if (a && typeof a === "object") input = a;
    else { try { const p = JSON.parse(a || "{}"); input = p && typeof p === "object" ? p : {}; } catch { input = { _unreadable: String(a) }; } }
    content.push({ type: "tool_use", id: c.id || `call_${i + 1}`, name: c.function?.name || "", input });
  });
  const calls = content.some(b => b.type === "tool_use");
  const stop = calls ? "tool_use" : ch.finish_reason === "length" ? "max_tokens" : "end_turn";
  return { content, stop_reason: stop, usage: { input_tokens: o.usage?.prompt_tokens || 0, output_tokens: o.usage?.completion_tokens || 0 } };
}

/** An OpenAI-compatible chat-completions API at `base` (e.g. https://api.openai.com/v1). The key, if any, goes only there. */
export function openAiConnector(o: { name: string; base: string; key?: string; tokens?: "max_tokens" | "max_completion_tokens"; unreachable?: string }, doFetch: Fetch = (u, i) => fetch(u, i)): Connector {
  return {
    label: o.name,
    async send(req, signal) {
      let res: Response;
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (o.key) headers.authorization = `Bearer ${o.key}`;
      try { res = await doFetch(`${o.base.replace(/\/+$/, "")}/chat/completions`, { method: "POST", signal, headers, body: JSON.stringify(toOpenAi(req, o.tokens)) }); }
      catch (e) { if ((e as Error).name === "AbortError") throw e; throw new Error(o.unreachable || `Couldn't reach ${o.name}. Check your connection.`); }
      if (!res.ok) throw await failure(res, "key", o.name);
      return fromOpenAi(await res.json());
    },
  };
}
