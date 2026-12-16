import type { MessageParam } from "@anthropic-ai/sdk/resources/messages";
import type { ChatEvent } from "./askProtocol";
import type { Index } from "./data";
import { industryOf } from "./data";
import { FORM_LABEL, batchName } from "./labels";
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
  const group = index.group.get(c.group);
  const lines = [
    `<company name="${c.name}" batch="${batchName(c.batch)}">`,
    `One-liner: ${c.oneLiner}`,
    c.description && `Description: ${c.description}`,
    group && `Group: ${industryOf(index, c).name} / ${group.name} - ${group.why}`,
    `Form: ${FORM_LABEL[c.form]}`,
    `Team: ${c.teamSize ?? "unknown"}; location: ${c.location || "unknown"}; status: ${c.status}${c.isHiring ? ", hiring" : ""}`,
    c.tags.length > 0 && `Tags: ${c.tags.join(", ")}`,
    c.website && `Website: ${c.website}`,
    `YC profile: ${c.ycUrl}`,
    "</company>",
  ];
  return lines.filter(Boolean).join("\n");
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
export type Answer = { text: string; sources: Source[]; searches: string[] };

export function readAnswer(messages: MessageParam[]): Answer {
  const sources = new Map<string, Source>();
  const searches: string[] = [];
  const parts: string[] = [];
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    if (typeof message.content === "string") {
      parts.push(message.content);
      continue;
    }
    let text = "";
    for (const block of message.content) {
      if (block.type === "text") {
        text += block.text;
        for (const c of block.citations ?? []) if (c.type === "search_result_location" && !sources.has(c.source)) sources.set(c.source, { url: c.source, title: c.title || hostOf(c.source) });
      } else if (block.type === "tool_use" && block.name === "web_search") {
        const query = (block.input as { query?: unknown } | null)?.query;
        if (typeof query === "string") searches.push(query);
      }
    }
    if (text.trim()) parts.push(text.trim());
  }
  return { text: parts.join("\n\n"), sources: [...sources.values()], searches };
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
