import Anthropic from "@anthropic-ai/sdk";
import type { ContentBlock, Message, MessageCreateParamsBase, MessageStreamEvent, SearchResultBlockParam, StopReason } from "@anthropic-ai/sdk/resources/messages";
import { describe, expect, it } from "vitest";
import type { ChatEvent } from "../src/lib/askProtocol.ts";
import { MODEL, answer, errorMessage, handle, hashPassword, parseRequest, passwordMatches, type StreamFn } from "./chat.ts";
import { DashboardError, buildDashboard } from "./dashboard.ts";
import type { SearchFn } from "./tools.ts";

const dashboard = async () => buildDashboard({ builtAt: "2026-12-01", batches: ["W26"], upcoming: null, industries: [], groups: [], companies: [] });
const readPage = async () => {
  throw new Error("no page was expected");
};
const base = { dashboard, readPage };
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
const page = (url: string): SearchResultBlockParam[] => [{ type: "search_result", source: url, title: "Page", content: [{ type: "text", text: "Some facts." }], citations: { enabled: true } }];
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
  const deps = { ...base, stream: fakeStream([]).stream, search: noSearch, passwordHash: HASH };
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
    const events = await collect(answer({ ...base, stream }, [ask("hi")]));
    expect(events).toEqual([
      { type: "text", text: "Hello" },
      { type: "text", text: " there" },
      { type: "done", messages: [{ role: "assistant", content }], stopReason: "end_turn" },
    ]);
    expect(calls[0]).toMatchObject({ model: MODEL, thinking: { type: "adaptive" } });
    expect(calls[0]!.tools!.map((t) => "name" in t && t.name)).toEqual(["find_companies", "read_companies", "rank_groups", "read_yc_profile", "read_website"]);
    expect(calls[0]).not.toHaveProperty("tool_choice");
    expect(calls[0]).not.toHaveProperty("cache_control");
    expect(JSON.stringify(calls[0]!.system)).toContain("You cannot search the web beyond YC profiles and company websites.");
    expect(calls[0]!.messages).toEqual([{ role: "user", content: "hi" }]);
  });

  it("offers the search tool only when a search service is connected", async () => {
    const content = [{ type: "text", text: "Hi", citations: null }] as ContentBlock[];
    const { stream, calls } = fakeStream([{ events: [], content, stopReason: "end_turn" }]);
    await collect(answer({ ...base, stream, search: noSearch }, [ask("hi")]));
    expect(calls[0]).toHaveProperty("tools.5.name", "web_search");
    expect(JSON.stringify(calls[0]!.system)).toContain("Use web search");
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
    const events = await collect(answer({ ...base, stream, search }, [ask("hi")]));

    const results = [
      { type: "tool_result", tool_use_id: "t1", content: page("https://a.com/") },
      { type: "tool_result", tool_use_id: "t2", content: "No results. Try another query." },
    ];
    expect(queries).toEqual(["dental market", "dental rivals"]);
    expect(events).toEqual([
      { type: "text", text: "Checking." },
      { type: "step", name: "web_search", input: { query: "dental market" } },
      { type: "step", name: "web_search", input: { query: "dental rivals" } },
      { type: "text", text: "Done" },
      { type: "done", messages: [{ role: "assistant", content: first }, { role: "user", content: results }, { role: "assistant", content: second }], stopReason: "end_turn" },
    ]);
    expect(calls[1]!.messages.slice(1, 2)).toEqual([{ role: "assistant", content: first }]);
    const last = calls[1]!.messages.at(-1)!.content as { cache_control?: unknown }[];
    expect(last.at(-1)!.cache_control).toEqual({ type: "ephemeral" });
    expect(last[0]!.cache_control).toBeUndefined();
  });

  it("answers bad calls, failed searches and reads past the limit with an error result", async () => {
    const calls = [toolUse("bad", 5), toolUse("other", "x", "calculator"), ...Array.from({ length: 24 }, (_, i) => toolUse(`s${i}`, `q${i}`))];
    const { stream, calls: sent } = fakeStream([
      { events: [], content: calls, stopReason: "tool_use" },
      { events: [], content: [], stopReason: "end_turn" },
    ]);
    const search: SearchFn = async (q) => {
      if (q === "q0") throw new Error("down");
      return page(`https://x.com/${q}`);
    };
    const events = await collect(answer({ ...base, stream, search }, [ask("hi")]));
    expect(events.filter((e) => e.type === "step")).toHaveLength(24);
    const results = sent[1]!.messages.at(-1)!.content as { tool_use_id: string; is_error?: boolean; content: unknown }[];
    expect(results.filter((r) => r.is_error).map((r) => r.tool_use_id)).toEqual(["bad", "other", "s0", "s23"]);
    expect(results.at(-1)!.content).toBe("Reading limit reached. Answer with what you have.");
  });

  it("makes Claude answer without tools in the last round", async () => {
    const turns: Turn[] = Array.from({ length: 9 }, (_, i) => ({ events: [], content: [toolUse(`t${i}`, 7)], stopReason: "tool_use" }));
    turns.push({ events: textEvents(0, "Enough"), content: [{ type: "text", text: "Enough", citations: null }] as ContentBlock[], stopReason: "end_turn" });
    const { stream, calls } = fakeStream(turns);
    const events = await collect(answer({ ...base, stream }, [ask("hi")]));
    expect(calls.map((c) => c.tool_choice?.type)).toEqual([...Array(9).fill(undefined), "none"]);
    expect(events.at(-1)).toMatchObject({ type: "done", stopReason: "end_turn" });
  });
});

describe("errorMessage", () => {
  it("tells the user what to do for each kind of failure", () => {
    const apiError = (status: number) => Anthropic.APIError.generate(status, { type: "error", error: { type: "x", message: "m" } }, "m", new Headers());
    expect(errorMessage(apiError(429))).toMatch(/Try again in a minute/);
    expect(errorMessage(apiError(400))).toMatch(/Start a new chat/);
    expect(errorMessage(apiError(529))).toMatch(/not available now/);
    expect(errorMessage(new DashboardError("x"))).toMatch(/dashboard data did not load/);
    expect(errorMessage(new Error("boom"))).toMatch(/went wrong/);
  });
});
