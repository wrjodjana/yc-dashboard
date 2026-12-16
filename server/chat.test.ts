import Anthropic from "@anthropic-ai/sdk";
import type { ContentBlock, Message, MessageCreateParamsBase, MessageStreamEvent, StopReason } from "@anthropic-ai/sdk/resources/messages";
import { describe, expect, it } from "vitest";
import type { ChatEvent } from "../src/lib/askProtocol.ts";
import { MODEL, answer, errorMessage, handle, hashPassword, parseRequest, passwordMatches, type SearchFn, type StreamFn } from "./chat.ts";
import { toSearchResults } from "./search.ts";

const HASH = hashPassword("open sesame");
const ask = (text: string) => ({ role: "user" as const, content: text });

type Turn = { events: MessageStreamEvent[]; content: ContentBlock[]; stopReason: StopReason };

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
        ({ content: turn.content, stop_reason: turn.stopReason }) as unknown as Message,
    };
  };
  return { stream, calls };
}

const textEvents = (index: number, ...parts: string[]): MessageStreamEvent[] =>
  parts.map((text) => ({ type: "content_block_delta", index, delta: { type: "text_delta", text } }) as MessageStreamEvent);

const toolUse = (id: string, query: unknown, name = "web_search") => ({ type: "tool_use", id, name, input: { query } }) as ContentBlock;
const page = (url: string) => toSearchResults([{ url, title: "Page", text: "Some facts." }]);
const noSearch: SearchFn = async () => {
  throw new Error("search was not expected");
};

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
  const deps = { stream: fakeStream([]).stream, search: noSearch, passwordHash: HASH };
  const body = JSON.stringify({ messages: [ask("hi")] });

  it("checks the method, then the password, then the body", () => {
    expect(handle({ method: "GET", authorization: "Bearer open sesame", body }, deps)).toEqual({ status: 405, error: "Use POST." });
    expect(handle({ method: "POST", authorization: "Bearer nope", body }, deps)).toEqual({ status: 401, error: "Wrong password." });
    expect(handle({ method: "POST", authorization: "Bearer open sesame", body: "[]" }, deps)).toEqual({ status: 400, error: "The chat could not be read." });
    expect(handle({ method: "POST", authorization: "Bearer open sesame", body }, deps).status).toBe(200);
  });
});

describe("answer", () => {
  it("streams a plain answer and returns it as the new messages", async () => {
    const content = [{ type: "text", text: "Hello there", citations: null }] as ContentBlock[];
    const { stream, calls } = fakeStream([{ events: textEvents(0, "Hello", " there"), content, stopReason: "end_turn" }]);
    const events = await collect(answer({ stream, search: noSearch }, [ask("hi")]));
    expect(events).toEqual([
      { type: "text", text: "Hello" },
      { type: "text", text: " there" },
      { type: "done", messages: [{ role: "assistant", content }], stopReason: "end_turn" },
    ]);
    expect(calls[0]).toMatchObject({ model: MODEL, thinking: { type: "adaptive" }, tools: [{ name: "web_search" }] });
    expect(calls[0]).not.toHaveProperty("cache_control");
    expect(calls[0]!.messages).toEqual([{ role: "user", content: "hi" }]);
  });

  it("runs the searches Claude asks for and sends the pages back", async () => {
    const first = [{ type: "text", text: "Checking.", citations: null }, toolUse("t1", "dental market"), toolUse("t2", "dental rivals")] as ContentBlock[];
    const second = [{ type: "text", text: "Done", citations: null }] as ContentBlock[];
    const { stream, calls } = fakeStream([
      { events: textEvents(0, "Checking."), content: first, stopReason: "tool_use" },
      { events: textEvents(0, "Done"), content: second, stopReason: "end_turn" },
    ]);
    const queries: string[] = [];
    const search: SearchFn = async (q) => (queries.push(q), q.includes("rivals") ? [] : page("https://a.com/"));
    const events = await collect(answer({ stream, search }, [ask("hi")]));

    const results = [
      { type: "tool_result", tool_use_id: "t1", content: page("https://a.com/") },
      { type: "tool_result", tool_use_id: "t2", content: "No results. Try another query." },
    ];
    expect(queries).toEqual(["dental market", "dental rivals"]);
    expect(events).toEqual([
      { type: "text", text: "Checking." },
      { type: "search", query: "dental market" },
      { type: "search", query: "dental rivals" },
      { type: "text", text: "Done" },
      { type: "done", messages: [{ role: "assistant", content: first }, { role: "user", content: results }, { role: "assistant", content: second }], stopReason: "end_turn" },
    ]);
    expect(calls[1]!.messages.slice(1, 2)).toEqual([{ role: "assistant", content: first }]);
    const last = calls[1]!.messages.at(-1)!.content as { cache_control?: unknown }[];
    expect(last.at(-1)!.cache_control).toEqual({ type: "ephemeral" });
    expect(last[0]!.cache_control).toBeUndefined();
  });

  it("answers bad calls, failed searches and searches past the limit with an error result", async () => {
    const calls = [toolUse("bad", 5), toolUse("other", "x", "calculator"), ...Array.from({ length: 7 }, (_, i) => toolUse(`s${i}`, `q${i}`))];
    const { stream, calls: sent } = fakeStream([
      { events: [], content: calls, stopReason: "tool_use" },
      { events: [], content: [], stopReason: "end_turn" },
    ]);
    const search: SearchFn = async (q) => {
      if (q === "q0") throw new Error("down");
      return page(`https://x.com/${q}`);
    };
    const events = await collect(answer({ stream, search }, [ask("hi")]));
    expect(events.filter((e) => e.type === "search")).toHaveLength(6);
    const results = sent[1]!.messages.at(-1)!.content as { tool_use_id: string; is_error?: boolean; content: unknown }[];
    expect(results.map((r) => [r.tool_use_id, Boolean(r.is_error)])).toEqual([
      ["bad", true],
      ["other", true],
      ["s0", true],
      ["s1", false],
      ["s2", false],
      ["s3", false],
      ["s4", false],
      ["s5", false],
      ["s6", true],
    ]);
    expect(results.at(-1)!.content).toBe("Search limit reached. Answer with what you have.");
  });

  it("gives up after too many rounds", async () => {
    const turns = Array.from({ length: 8 }, (_, i) => ({ events: [], content: [toolUse(`t${i}`, 7)], stopReason: "tool_use" as const }));
    const events = await collect(answer({ stream: fakeStream(turns).stream, search: noSearch }, [ask("hi")]));
    expect(events.at(-1)).toMatchObject({ type: "error" });
  });
});

describe("toSearchResults", () => {
  it("turns web results into citable search results and drops empty ones", () => {
    expect(
      toSearchResults([
        { url: "https://a.com/", title: "A", text: " Facts ", publishedAt: new Date("2026-11-02T10:00:00Z") },
        { url: "https://b.com/", text: "More" },
        { url: "https://c.com/", text: "  " },
        { title: "No url", text: "x" },
      ]),
    ).toEqual([
      { type: "search_result", source: "https://a.com/", title: "A (2026-11-02)", content: [{ type: "text", text: "Facts" }], citations: { enabled: true } },
      { type: "search_result", source: "https://b.com/", title: "https://b.com/", content: [{ type: "text", text: "More" }], citations: { enabled: true } },
    ]);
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
