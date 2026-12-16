import { createHash, timingSafeEqual } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import type {
  Message,
  MessageCreateParamsBase,
  MessageParam,
  MessageStreamEvent,
  ToolResultBlockParam,
  ToolUseBlock,
} from "@anthropic-ai/sdk/resources/messages";
import { MAX_BODY_BYTES, type ChatEvent, type ChatRequest } from "../src/lib/askProtocol.ts";
import { DashboardError, type Dashboard } from "./dashboard.ts";
import type { ReadPage } from "./pages.ts";
import { systemPrompt } from "./prompt.ts";
import { ToolInputError, chatTools, type ChatTool, type SearchFn } from "./tools.ts";

export const MODEL = "global.anthropic.claude-opus-4-6-v1";
const MAX_MESSAGES = 400;
const MAX_ROUNDS = 10;
const MAX_READS = 24;

export type ChatStream = AsyncIterable<MessageStreamEvent> & { finalMessage(): Promise<Message> };
export type StreamFn = (params: MessageCreateParamsBase) => ChatStream;
export type Deps = { stream: StreamFn; dashboard: () => Promise<Dashboard>; readPage: ReadPage; search?: SearchFn };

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

function withCacheBreakpoint(messages: MessageParam[]): MessageParam[] {
  const last = messages.at(-1);
  if (!last || typeof last.content === "string" || last.content.length === 0) return messages;
  const blocks = last.content.map((b, i) => (i === last.content.length - 1 ? { ...b, cache_control: { type: "ephemeral" as const } } : b));
  return [...messages.slice(0, -1), { ...last, content: blocks } as MessageParam];
}

export function requestParams(messages: MessageParam[], overview: string, tools: ChatTool[], last: boolean): MessageCreateParamsBase {
  return {
    model: MODEL,
    max_tokens: 32000,
    system: [
      { type: "text", text: systemPrompt(tools.some((t) => t.definition.name === "web_search")) },
      { type: "text", text: overview, cache_control: { type: "ephemeral" } },
    ],
    thinking: { type: "adaptive" },
    output_config: { effort: "medium" },
    tools: tools.map((t) => t.definition),
    ...(last ? { tool_choice: { type: "none" as const } } : {}),
    messages: withCacheBreakpoint(messages),
  };
}

async function runTool(tool: ChatTool | undefined, call: ToolUseBlock, allowed: boolean): Promise<ToolResultBlockParam> {
  const failed = (content: string): ToolResultBlockParam => ({ type: "tool_result", tool_use_id: call.id, is_error: true, content });
  if (!tool) return failed(`There is no tool named ${call.name}.`);
  if (!allowed) return failed("Reading limit reached. Answer with what you have.");
  try {
    return { type: "tool_result", tool_use_id: call.id, content: await tool.run(call.input) };
  } catch (error) {
    if (error instanceof ToolInputError) return failed(error.message);
    console.error(error);
    return failed("This page could not be read. Answer without it and say so.");
  }
}

export async function* answer(deps: Deps, messages: MessageParam[]): AsyncGenerator<ChatEvent> {
  const dashboard = await deps.dashboard();
  const tools = chatTools(dashboard, deps.readPage, deps.search);
  const added: MessageParam[] = [];
  let reads = 0;
  for (let round = 1; ; round++) {
    const response = deps.stream(requestParams([...messages, ...added], dashboard.overview, tools, round >= MAX_ROUNDS));
    for await (const event of response) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield { type: "text", text: event.delta.text };
    }
    const message = await response.finalMessage();
    added.push({ role: "assistant", content: message.content });
    const calls = message.content.filter((b): b is ToolUseBlock => b.type === "tool_use");
    if (message.stop_reason !== "tool_use" || calls.length === 0 || round >= MAX_ROUNDS) {
      yield { type: "done", messages: added, stopReason: message.stop_reason };
      return;
    }
    const planned = calls.map((call) => {
      const tool = tools.find((t) => t.definition.name === call.name);
      return { call, tool, allowed: !tool?.readsWeb || ++reads <= MAX_READS };
    });
    for (const { call, tool, allowed } of planned) if (tool && allowed) yield { type: "step", name: call.name, input: call.input };
    added.push({ role: "user", content: await Promise.all(planned.map((p) => runTool(p.tool, p.call, p.allowed))) });
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof DashboardError) return "The dashboard data did not load. Try again in a minute.";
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
