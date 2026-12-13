import { createHash, timingSafeEqual } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import type { ContentBlock, Message, MessageCreateParamsBase, MessageParam, MessageStreamEvent } from "@anthropic-ai/sdk/resources/messages";
import { MAX_BODY_BYTES, type ChatEvent, type ChatRequest } from "../src/lib/askProtocol.ts";
import { SYSTEM_PROMPT } from "./prompt.ts";

export const MODEL = "claude-opus-5-5";
const MAX_MESSAGES = 200;
const MAX_RESUMES = 5;

export type ChatStream = AsyncIterable<MessageStreamEvent> & { finalMessage(): Promise<Message> };
export type StreamFn = (params: MessageCreateParamsBase) => ChatStream;

export type HttpRequest = { method: string; authorization: string | undefined; body: string };
export type Reply = { status: number; events?: AsyncIterable<ChatEvent>; error?: string };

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

export function requestParams(messages: MessageParam[], container: string | undefined): MessageCreateParamsBase {
  return {
    model: MODEL,
    max_tokens: 32000,
    system: SYSTEM_PROMPT,
    output_config: { effort: "high" },
    cache_control: { type: "ephemeral" },
    tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 5 }],
    messages,
    ...(container ? { container } : {}),
  };
}

export async function* answer(stream: StreamFn, messages: MessageParam[]): AsyncGenerator<ChatEvent> {
  const content: ContentBlock[] = [];
  let container: string | undefined;
  for (let resume = 0; resume <= MAX_RESUMES; resume++) {
    const turn = content.length ? [...messages, { role: "assistant" as const, content }] : messages;
    const response = stream(requestParams(turn, container));
    const searchInput = new Map<number, string>();
    for await (const event of response) {
      if (event.type === "content_block_start" && event.content_block.type === "server_tool_use" && event.content_block.name === "web_search") {
        searchInput.set(event.index, "");
      } else if (event.type === "content_block_delta") {
        if (event.delta.type === "text_delta") yield { type: "text", text: event.delta.text };
        else if (event.delta.type === "input_json_delta" && searchInput.has(event.index)) searchInput.set(event.index, searchInput.get(event.index) + event.delta.partial_json);
      } else if (event.type === "content_block_stop" && searchInput.has(event.index)) {
        const query = searchQuery(searchInput.get(event.index)!);
        if (query) yield { type: "search", query };
        searchInput.delete(event.index);
      }
    }
    const message = await response.finalMessage();
    content.push(...message.content);
    container = message.container?.id ?? container;
    if (message.stop_reason !== "pause_turn") {
      yield { type: "done", content, stopReason: message.stop_reason };
      return;
    }
  }
  yield { type: "error", message: "Claude kept searching for too long. Ask a narrower question." };
}

function searchQuery(json: string): string | null {
  try {
    const query = (JSON.parse(json) as { query?: unknown }).query;
    return typeof query === "string" ? query : null;
  } catch {
    return null;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof Anthropic.RateLimitError) return "Too many questions at once. Try again in a minute.";
  if (error instanceof Anthropic.APIError && error.status === 400) return "Claude could not read this chat. Start a new chat.";
  if (error instanceof Anthropic.APIError && error.status !== undefined && error.status >= 500) return "Claude is not available now. Try again soon.";
  return "Something went wrong on the server. Try again.";
}

export function handle(request: HttpRequest, deps: { stream: StreamFn; passwordHash: string }): Reply {
  if (request.method !== "POST") return { status: 405, error: "Use POST." };
  if (!passwordMatches(request.authorization, deps.passwordHash)) return { status: 401, error: "Wrong password." };
  const messages = parseRequest(request.body);
  if (!messages) return { status: 400, error: "The chat could not be read." };
  return { status: 200, events: answer(deps.stream, messages) };
}
