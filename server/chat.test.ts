import Anthropic from "@anthropic-ai/sdk";
import type { ContentBlock, Message, MessageCreateParamsBase, MessageStreamEvent, StopReason } from "@anthropic-ai/sdk/resources/messages";
import { describe, expect, it } from "vitest";
import type { ChatEvent } from "../src/lib/askProtocol.ts";
import { MODEL, answer, errorMessage, handle, hashPassword, parseRequest, passwordMatches, type StreamFn } from "./chat.ts";

const HASH = hashPassword("open sesame");
const ask = (text: string) => ({ role: "user" as const, content: text });

type Turn = { events: MessageStreamEvent[]; content: ContentBlock[]; stopReason: StopReason; container?: string };

function fakeStream(turns: Turn[]) {
  const calls: MessageCreateParamsBase[] = [];
  const stream: StreamFn = (params) => {
    calls.push(structuredClone(params));
    const turn = turns.shift();
    if (!turn) throw new Error("no more turns");
    return {
      async *[Symbol.asyncIterator]() {
        yield* turn.events;
      },
      finalMessage: async () =>
        ({ content: turn.content, stop_reason: turn.stopReason, container: turn.container ? { id: turn.container, expires_at: "" } : null }) as unknown as Message,
    };
  };
  return { stream, calls };
}

const textEvents = (index: number, ...parts: string[]): MessageStreamEvent[] =>
  parts.map((text) => ({ type: "content_block_delta", index, delta: { type: "text_delta", text } }) as MessageStreamEvent);

const searchEvents = (index: number, ...json: string[]): MessageStreamEvent[] => [
  { type: "content_block_start", index, content_block: { type: "server_tool_use", id: "s1", name: "web_search", input: {}, caller: { type: "direct" } } } as MessageStreamEvent,
  ...json.map((partial_json) => ({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json } }) as MessageStreamEvent),
  { type: "content_block_stop", index } as MessageStreamEvent,
];

async function collect(events: AsyncIterable<ChatEvent>) {
  const out: ChatEvent[] = [];
  for await (const e of events) out.push(e);
  return out;
}

describe("passwordMatches", () => {
  it("accepts only the right bearer password", () => {
    expect(passwordMatches("Bearer open sesame", HASH)).toBe(true);
    expect(passwordMatches("Bearer open sesame!", HASH)).toBe(false);
    expect(passwordMatches("open sesame", HASH)).toBe(false);
    expect(passwordMatches(undefined, HASH)).toBe(false);
  });

  it("refuses everything when no hash is set", () => {
    expect(passwordMatches("Bearer ", "")).toBe(false);
    expect(passwordMatches("Bearer open sesame", "")).toBe(false);
  });
});

describe("parseRequest", () => {
  it("accepts a chat that alternates and ends with the user", () => {
    const messages = [ask("a"), { role: "assistant", content: [{ type: "text", text: "b" }] }, ask("c")];
    expect(parseRequest(JSON.stringify({ messages }))).toEqual(messages);
  });

  it("rejects broken, empty, out of order or oversized chats", () => {
    expect(parseRequest("{")).toBeNull();
    expect(parseRequest(JSON.stringify({ messages: [] }))).toBeNull();
    expect(parseRequest(JSON.stringify({ messages: [{ role: "assistant", content: "x" }] }))).toBeNull();
    expect(parseRequest(JSON.stringify({ messages: [ask("a"), { role: "assistant", content: "b" }] }))).toBeNull();
    expect(parseRequest(JSON.stringify({ messages: [ask("a"), ask("b"), ask("c")] }))).toBeNull();
    expect(parseRequest(JSON.stringify({ messages: [{ role: "user", content: 5 }] }))).toBeNull();
    expect(parseRequest(JSON.stringify({ messages: [ask("x".repeat(4_000_001))] }))).toBeNull();
  });
});

describe("handle", () => {
  const deps = { stream: fakeStream([]).stream, passwordHash: HASH };
  const body = JSON.stringify({ messages: [ask("hi")] });

  it("checks the method, then the password, then the body", () => {
    expect(handle({ method: "GET", authorization: "Bearer open sesame", body }, deps)).toEqual({ status: 405, error: "Use POST." });
    expect(handle({ method: "POST", authorization: "Bearer nope", body }, deps)).toEqual({ status: 401, error: "Wrong password." });
    expect(handle({ method: "POST", authorization: "Bearer open sesame", body: "[]" }, deps)).toEqual({ status: 400, error: "The chat could not be read." });
    expect(handle({ method: "POST", authorization: "Bearer open sesame", body }, deps).status).toBe(200);
  });
});

describe("answer", () => {
  it("streams text and search queries, then the full content", async () => {
    const content = [{ type: "text", text: "Hello there", citations: null }] as ContentBlock[];
    const { stream, calls } = fakeStream([{ events: [...searchEvents(0, '{"que', 'ry":"dental ', 'RCM market"}'), ...textEvents(1, "Hello", " there")], content, stopReason: "end_turn" }]);
    const events = await collect(answer(stream, [ask("hi")]));
    expect(events).toEqual([
      { type: "search", query: "dental RCM market" },
      { type: "text", text: "Hello" },
      { type: "text", text: " there" },
      { type: "done", content, stopReason: "end_turn" },
    ]);
    expect(calls[0]).toMatchObject({ model: MODEL, messages: [ask("hi")], tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 5 }] });
    expect(calls[0]).not.toHaveProperty("container");
  });

  it("resumes a paused turn with the content and container so far", async () => {
    const first = [{ type: "server_tool_use", id: "s1", name: "web_search", input: { query: "q" } }] as ContentBlock[];
    const second = [{ type: "text", text: "Done", citations: null }] as ContentBlock[];
    const { stream, calls } = fakeStream([
      { events: [], content: first, stopReason: "pause_turn", container: "cnt_1" },
      { events: textEvents(0, "Done"), content: second, stopReason: "end_turn" },
    ]);
    const events = await collect(answer(stream, [ask("hi")]));
    expect(events.at(-1)).toEqual({ type: "done", content: [...first, ...second], stopReason: "end_turn" });
    expect(calls[1]).toMatchObject({ container: "cnt_1", messages: [ask("hi"), { role: "assistant", content: first }] });
  });

  it("gives up after too many pauses", async () => {
    const turns = Array.from({ length: 6 }, () => ({ events: [], content: [], stopReason: "pause_turn" as const }));
    const events = await collect(answer(fakeStream(turns).stream, [ask("hi")]));
    expect(events.at(-1)).toMatchObject({ type: "error" });
  });
});

describe("errorMessage", () => {
  it("tells the user what to do for each kind of failure", () => {
    const apiError = (status: number) => Anthropic.APIError.generate(status, { type: "error", error: { type: "x", message: "m" } }, "m", new Headers());
    expect(errorMessage(apiError(429))).toMatch(/Try again in a minute/);
    expect(errorMessage(apiError(400))).toMatch(/Start a new chat/);
    expect(errorMessage(apiError(529))).toMatch(/not available now/);
    expect(errorMessage(new Error("boom"))).toMatch(/went wrong/);
  });
});
