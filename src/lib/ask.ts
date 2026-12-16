import type { MessageParam } from "@anthropic-ai/sdk/resources/messages";
import type { ChatEvent } from "./askProtocol";
import { companyRecord } from "./companyRecord";
import type { Index } from "./data";
import { industryOf } from "./data";
import { createLocalStore } from "./localStore";
import type { Company } from "./types";

export const MAX_CONTEXT = 20;
export const CHAT_URL: string = import.meta.env.VITE_CHAT_URL ?? "";

export type Asked = { question: string; added: string[]; removed: string[] };
export type Turn = Asked & { size: number };
export type Chat = { messages: MessageParam[]; turns: Turn[]; sent: number[] };

export const NO_CHAT: Chat = { messages: [], turns: [], sent: [] };
const NO_IDS: number[] = [];

const isId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;

export function parseIds(raw: string): number[] | null {
  const data: unknown = JSON.parse(raw);
  return Array.isArray(data) ? [...new Set(data.filter(isId))].slice(0, MAX_CONTEXT) : null;
}

export function parseChat(raw: string): Chat | null {
  const data = JSON.parse(raw) as Partial<Chat> | null;
  if (!data || !Array.isArray(data.messages) || !Array.isArray(data.turns) || !Array.isArray(data.sent)) return null;
  const sizes = data.turns.map((t) => t?.size);
  if (!sizes.every((n) => Number.isInteger(n) && n >= 2)) return null;
  if (data.messages.length !== sizes.reduce((a, b) => a + b, 0)) return null;
  return { messages: data.messages, turns: data.turns, sent: data.sent.filter(isId) };
}

export const contextStore = createLocalStore("yc-groups:ask-context", NO_IDS, parseIds);
export const chatStore = createLocalStore("yc-groups:ask-chat", NO_CHAT, parseChat);
export const keyStore = createLocalStore("yc-groups:ask-key", "", (raw) => {
  const v: unknown = JSON.parse(raw);
  return typeof v === "string" ? v : null;
});

export function toggleContext(id: number): void {
  const ids = contextStore.get();
  if (ids.includes(id)) contextStore.set(ids.filter((x) => x !== id));
  else if (ids.length < MAX_CONTEXT) contextStore.set([...ids, id]);
}

export function addContext(ids: number[]): void {
  const current = contextStore.get();
  contextStore.set([...current, ...ids.filter((id) => !current.includes(id))].slice(0, MAX_CONTEXT));
}

export function record(index: Index, c: Company): string {
  return companyRecord(c, index.group.get(c.group), industryOf(index, c).name);
}

export function userTurn(index: Index, question: string, context: number[], sent: number[]): { message: MessageParam; turn: Asked } {
  const added = context
    .filter((id) => !sent.includes(id))
    .map((id) => index.byId.get(id))
    .filter((c): c is Company => Boolean(c));
  const removed = sent.filter((id) => !context.includes(id)).map((id) => index.byId.get(id)?.name ?? `company ${id}`);
  const blocks: string[] = [];
  if (added.length) blocks.push(`<companies_added>\n${added.map((c) => record(index, c)).join("\n")}\n</companies_added>`);
  if (removed.length) blocks.push(`<companies_removed>${removed.join(", ")}</companies_removed>`);
  const content = [...blocks, question].map((text) => ({ type: "text" as const, text }));
  return { message: { role: "user", content }, turn: { question, added: added.map((c) => c.name), removed } };
}

export type Source = { url: string; title: string };
export type Step = { name: string; input: unknown };
export type Answer = { text: string; sources: Source[]; steps: Step[] };

export function readAnswer(messages: MessageParam[]): Answer {
  const sources = new Map<string, Source>();
  const steps: Step[] = [];
  let text = "";
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    const blocks = typeof message.content === "string" ? [{ type: "text" as const, text: message.content }] : message.content;
    let part = "";
    for (const block of blocks) {
      if (block.type === "text") {
        part += block.text;
        for (const c of block.citations ?? []) if (c.type === "search_result_location" && !sources.has(c.source)) sources.set(c.source, { url: c.source, title: c.title || hostOf(c.source) });
      } else if (block.type === "tool_use") {
        steps.push({ name: block.name, input: block.input });
      }
    }
    if (part.trim()) text = part.trim();
  }
  return { text, sources: [...sources.values()], steps };
}

export function describeStep(index: Index, { name, input }: Step): string {
  const args = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const named = (slug: unknown) => index.bySlug.get(String(slug))?.name ?? String(slug);
  switch (name) {
    case "find_companies": {
      const place = index.group.get(String(args.group))?.name ?? index.industry.get(String(args.industry))?.name;
      if (args.query) return `Searched ${place ?? "all companies"} for “${String(args.query)}”`;
      return place ? `Listed the companies in ${place}` : "Filtered all companies";
    }
    case "read_companies":
      return `Read the records of ${Array.isArray(args.slugs) ? args.slugs.map(named).join(", ") : "companies"}`;
    case "rank_groups":
      return args.compared_to ? "Ranked groups by growth" : "Ranked groups by size";
    case "read_yc_profile":
      return `Read the YC profile of ${named(args.slug)}`;
    case "read_website":
      return `Read ${hostOf(index.bySlug.get(String(args.slug))?.website ?? String(args.slug))}${typeof args.path === "string" && args.path !== "/" ? args.path : ""}`;
    case "web_search":
      return `Searched the web for “${String(args.query)}”`;
    default:
      return "Looked something up";
  }
}

export function mentioned(index: Index, text: string): Company[] {
  const slugs = new Set([...text.matchAll(/\]\(company:([^)\s]+)\)/g)].map((m) => m[1]!));
  return [...slugs].flatMap((slug) => index.bySlug.get(slug) ?? []);
}

export function turnAnswers(chat: Chat): Answer[] {
  let start = 0;
  return chat.turns.map((turn) => {
    const answer = readAnswer(chat.messages.slice(start + 1, start + turn.size));
    start += turn.size;
    return answer;
  });
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    let end: number;
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const data = frame
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (data) yield JSON.parse(data) as ChatEvent;
    }
    if (done) return;
  }
}

export class ChatError extends Error {
  constructor(
    message: string,
    readonly wrongPassword = false,
  ) {
    super(message);
  }
}

export async function* sendChat(messages: MessageParam[], password: string, signal: AbortSignal): AsyncGenerator<ChatEvent> {
  let response: Response;
  try {
    response = await fetch(CHAT_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${password}`, "content-type": "application/json" },
      body: JSON.stringify({ messages }),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new ChatError("Could not reach the chat server. Check your connection and try again.");
  }
  if (response.status === 401) throw new ChatError("Wrong password.", true);
  if (!response.ok || !response.body) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new ChatError(body?.error ?? `The chat server answered with error ${response.status}.`);
  }
  yield* readEvents(response.body);
}
