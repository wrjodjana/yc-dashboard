import { createHash, timingSafeEqual } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import type {
  Message,
  MessageCreateParamsBase,
  MessageParam,
  MessageStreamEvent,
  SearchResultBlockParam,
  ToolResultBlockParam,
  ToolUseBlock,
} from "@anthropic-ai/sdk/resources/messages";
import { MAX_BODY_BYTES, type ChatEvent, type ChatRequest } from "../src/lib/askProtocol.ts";
import { systemPrompt } from "./prompt.ts";

export const MODEL = "global.anthropic.claude-opus-4-6-v1";
const MAX_MESSAGES = 400;
const MAX_ROUNDS = 8;
const MAX_SEARCHES = 6;

export type ChatStream = AsyncIterable<MessageStreamEvent> & { finalMessage(): Promise<Message> };
export type StreamFn = (params: MessageCreateParamsBase) => ChatStream;
export type SearchFn = (query: string) => Promise<SearchResultBlockParam[]>;
export type Deps = { stream: StreamFn; search?: SearchFn };

export type HttpRequest = { method: string; authorization: string | undefined; body: string };
export type Reply = { status: number; events?: AsyncIterable<ChatEvent>; error?: string };

export const SEARCH_TOOL = {
  name: "web_search",
  description:
    "Search the web for current facts the company records do not hold: market size, competitors, pricing, regulation, funding, news. Returns ranked pages with a text extract each. Use a short, specific query; search again with a different query when the results miss.",
  input_schema: {
    type: "object" as const,
    properties: { query: { type: "string", description: "The search query, a few words." } },
    required: ["query"],
    additionalProperties: false,
  },
};

export function hashPassword(password: string): string {
  return createHash("sha256").update(password, "utf8").digest("hex");
}

export function passwordMatches(authorization: string | undefined, expectedHash: string): boolean {
  const given = /^Bearer (.+)$/.exec(authorization ?? "")?.[1];
  if (!given || !/^[0-9a-f]{64}$/.test(expectedHash)) return false;
  return timingSafeEqual(Buffer.from(hashPassword(given), "hex"), Buffer.from(expectedHash, "hex"));
}

export function parseRequest(body: string): MessageParam[] | null {
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) return null;
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  const messages = (data as Partial<ChatRequest> | null)?.messages;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) return null;
  const valid = messages.every(
    (m: unknown, i) =>
      typeof m === "object" &&
      m !== null &&
      (m as MessageParam).role === (i % 2 === 0 ? "user" : "assistant") &&
      (typeof (m as MessageParam).content === "string" || Array.isArray((m as MessageParam).content)),
  );
  return valid && messages.length % 2 === 1 ? (messages as MessageParam[]) : null;
}

function withCacheBreakpoint(messages: MessageParam[]): MessageParam[] {
  const last = messages.at(-1);
  if (!last || typeof last.content === "string" || last.content.length === 0) return messages;
  const blocks = last.content.map((b, i) => (i === last.content.length - 1 ? { ...b, cache_control: { type: "ephemeral" as const } } : b));
  return [...messages.slice(0, -1), { ...last, content: blocks } as MessageParam];
}

export function requestParams(messages: MessageParam[], search: boolean): MessageCreateParamsBase {
  return {
    model: MODEL,
    max_tokens: 32000,
    system: [{ type: "text", text: systemPrompt(search), cache_control: { type: "ephemeral" } }],
    thinking: { type: "adaptive" },
    output_config: { effort: "high" },
    ...(search ? { tools: [SEARCH_TOOL] } : {}),
    messages: withCacheBreakpoint(messages),
  };
}

async function runSearch(search: SearchFn | undefined, call: ToolUseBlock, allowed: boolean): Promise<ToolResultBlockParam> {
  const query = (call.input as { query?: unknown } | null)?.query;
  if (!search || call.name !== SEARCH_TOOL.name || typeof query !== "string" || !query.trim()) {
    return { type: "tool_result", tool_use_id: call.id, is_error: true, content: "Unknown tool or missing query." };
  }
  if (!allowed) return { type: "tool_result", tool_use_id: call.id, is_error: true, content: "Search limit reached. Answer with what you have." };
  try {
    const results = await search(query);
    return { type: "tool_result", tool_use_id: call.id, content: results.length ? results : "No results. Try another query." };
  } catch (error) {
    console.error(error);
    return { type: "tool_result", tool_use_id: call.id, is_error: true, content: "The search failed. Try again or answer without it." };
  }
}

export async function* answer(deps: Deps, messages: MessageParam[]): AsyncGenerator<ChatEvent> {
  const added: MessageParam[] = [];
  let searches = 0;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const response = deps.stream(requestParams([...messages, ...added], Boolean(deps.search)));
    for await (const event of response) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield { type: "text", text: event.delta.text };
    }
    const message = await response.finalMessage();
    added.push({ role: "assistant", content: message.content });
    const calls = message.content.filter((b): b is ToolUseBlock => b.type === "tool_use");
    if (message.stop_reason !== "tool_use" || calls.length === 0) {
      yield { type: "done", messages: added, stopReason: message.stop_reason };
      return;
    }
    const planned = calls.map((call) => {
      const query = (call.input as { query?: unknown } | null)?.query;
      const allowed = Boolean(deps.search) && call.name === SEARCH_TOOL.name && typeof query === "string" && searches < MAX_SEARCHES;
      if (allowed) searches++;
      return { call, query, allowed };
    });
    for (const p of planned) if (p.allowed && typeof p.query === "string") yield { type: "search", query: p.query };
    const results = await Promise.all(planned.map((p) => runSearch(deps.search, p.call, p.allowed)));
    added.push({ role: "user", content: results });
  }
  yield { type: "error", message: "Claude kept searching for too long. Ask a narrower question." };
}

export function errorMessage(error: unknown): string {
  if (error instanceof Anthropic.RateLimitError) return "Too many questions at once. Try again in a minute.";
  if (error instanceof Anthropic.APIError && error.status === 400) return "Claude could not read this chat. Start a new chat.";
  if (error instanceof Anthropic.APIError && error.status !== undefined && error.status >= 500) return "Claude is not available now. Try again soon.";
  return "Something went wrong on the server. Try again.";
}

export function handle(request: HttpRequest, deps: Deps & { passwordHash: string }): Reply {
  if (request.method !== "POST") return { status: 405, error: "Use POST." };
  if (!passwordMatches(request.authorization, deps.passwordHash)) return { status: 401, error: "Wrong password." };
  const messages = parseRequest(request.body);
  if (!messages) return { status: 400, error: "The chat could not be read." };
  return { status: 200, events: answer(deps, messages) };
}
