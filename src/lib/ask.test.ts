import type { MessageParam } from "@anthropic-ai/sdk/resources/messages";
import { describe, expect, it } from "vitest";
import { NO_CHAT, describeStep, mentioned, parseChat, parseIds, readAnswer, readEvents, record, turnAnswers, userTurn } from "./ask";
import { buildIndex } from "./data";
import { createLocalStore } from "./localStore";
import type { Company, Dataset } from "./types";

const base: Company = {
  id: 1,
  slug: "acme",
  name: "Acme",
  oneLiner: "AI agents for dental billing",
  description: "Acme automates insurance claims for dental clinics.",
  batch: "W26",
  website: "https://acme.dev/",
  ycUrl: "https://www.ycombinator.com/companies/acme",
  logo: null,
  teamSize: 3,
  location: "San Francisco",
  isHiring: true,
  status: "Active",
  ycIndustry: "Healthcare",
  tags: ["AI", "Dental"],
  group: "dental",
  form: "agent",
  suggested: false,
  neighbours: [],
};

const dataset: Dataset = {
  builtAt: "2026-12-01",
  batches: ["W26"],
  upcoming: null,
  industries: [{ id: "health", name: "Healthcare" }],
  groups: [{ id: "dental", industry: "health", name: "Dental", why: "They sell to dental clinics." }],
  companies: [base, { ...base, id: 2, slug: "beta", name: "Beta", website: null, tags: [], teamSize: null, isHiring: false }],
};
const index = buildIndex(dataset);

const ask = (text: string) => ({ role: "user" as const, content: text });
const text = (content: unknown) => (content as { text: string }[]).map((b) => b.text);

describe("record", () => {
  it("gives Claude every useful fact about the company", () => {
    expect(record(index, base)).toBe(
      [
        '<company name="Acme" slug="acme" batch="Winter 2026">',
        "One-liner: AI agents for dental billing",
        "Description: Acme automates insurance claims for dental clinics.",
        "Group: Healthcare / Dental - They sell to dental clinics.",
        "Form: Agent",
        "Team: 3; location: San Francisco; status: Active, hiring",
        "Tags: AI, Dental",
        "Website: https://acme.dev/",
        "YC profile: https://www.ycombinator.com/companies/acme",
        "</company>",
      ].join("\n"),
    );
  });

  it("leaves out what is missing", () => {
    const r = record(index, index.byId.get(2)!);
    expect(r).toContain("Team: unknown");
    expect(r).not.toContain("Tags:");
    expect(r).not.toContain("Website:");
  });
});

describe("userTurn", () => {
  it("sends the records of new companies before the question", () => {
    const { message, turn } = userTurn(index, "Compare them", [1, 2], []);
    const blocks = text(message.content);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatch(/^<companies_added>\n<company name="Acme"[\s\S]*<company name="Beta"[\s\S]*<\/companies_added>$/);
    expect(blocks[1]).toBe("Compare them");
    expect(turn).toEqual({ question: "Compare them", added: ["Acme", "Beta"], removed: [] });
  });

  it("sends only what changed since the last turn", () => {
    expect(text(userTurn(index, "Again", [1, 2], [1, 2]).message.content)).toEqual(["Again"]);
    const { message, turn } = userTurn(index, "Only Beta now", [2], [1, 2]);
    expect(text(message.content)).toEqual(["<companies_removed>Acme</companies_removed>", "Only Beta now"]);
    expect(turn).toEqual({ question: "Only Beta now", added: [], removed: ["Acme"] });
  });
});

describe("readAnswer", () => {
  it("keeps the final text, the steps before it, and each cited page once", () => {
    const cite = (source: string, title: string | null) => ({ type: "search_result_location", source, title, cited_text: "", search_result_index: 0, start_block_index: 0, end_block_index: 1 });
    const messages = [
      { role: "assistant", content: [{ type: "text", text: "Let me check." }, { type: "tool_use", id: "t1", name: "web_search", input: { query: "dental billing market" } }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: [] }] },
      {
        role: "assistant",
        content: [
          { type: "text", text: "The market " },
          { type: "text", text: "is large", citations: [cite("https://www.a.com/x", "A report"), cite("https://b.org/", null)] },
          { type: "text", text: ".", citations: [cite("https://www.a.com/x", "A report")] },
        ],
      },
    ] as MessageParam[];
    expect(readAnswer(messages)).toEqual({
      text: "The market is large.",
      steps: [{ name: "web_search", input: { query: "dental billing market" } }],
      sources: [
        { url: "https://www.a.com/x", title: "A report" },
        { url: "https://b.org/", title: "b.org" },
      ],
    });
  });

  it("gives each turn the answer from its own messages", () => {
    const say = (text: string) => ({ role: "assistant" as const, content: [{ type: "text" as const, text }] });
    const chat = {
      messages: [ask("q1"), say("a1"), ask("q2"), say("searching"), { role: "user" as const, content: [{ type: "tool_result" as const, tool_use_id: "t", content: "" }] }, say("a2")],
      turns: [
        { question: "q1", added: [], removed: [], size: 2 },
        { question: "q2", added: [], removed: [], size: 4 },
      ],
      sent: [],
    };
    expect(turnAnswers(chat).map((a) => a.text)).toEqual(["a1", "a2"]);
  });
});

describe("describeStep", () => {
  it("says in plain words what Claude looked at", () => {
    const say = (name: string, input: unknown) => describeStep(index, { name, input });
    expect(say("find_companies", { query: "claims" })).toBe("Searched all companies for “claims”");
    expect(say("find_companies", { group: "dental" })).toBe("Listed the companies in Dental");
    expect(say("read_companies", { slugs: ["acme", "beta"] })).toBe("Read the records of Acme, Beta");
    expect(say("read_yc_profile", { slug: "acme" })).toBe("Read the YC profile of Acme");
    expect(say("read_website", { slug: "acme", path: "/pricing" })).toBe("Read acme.dev/pricing");
    expect(say("rank_groups", { batches: ["W26"], compared_to: ["F25"] })).toBe("Ranked groups by growth");
    expect(say("other", null)).toBe("Looked something up");
  });
});

describe("mentioned", () => {
  it("finds the known companies linked in an answer, once each", () => {
    expect(mentioned(index, "[Acme](company:acme), [Beta](company:beta), [Acme](company:acme), [X](company:nope), [Dental](group:dental)").map((c) => c.name)).toEqual(["Acme", "Beta"]);
  });
});

describe("readEvents", () => {
  it("reads events split across chunks in any place", async () => {
    const wire = 'data: {"type":"text","text":"Hi"}\n\ndata: {"type":"step","name":"find_companies","input":{"query":"q"}}\n\ndata: {"type":"text","text":"!"}\n\n';
    const bytes = new TextEncoder().encode(wire);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
        controller.close();
      },
    });
    const events = [];
    for await (const e of readEvents(body)) events.push(e);
    expect(events).toEqual([
      { type: "text", text: "Hi" },
      { type: "step", name: "find_companies", input: { query: "q" } },
      { type: "text", text: "!" },
    ]);
  });
});

describe("stored state", () => {
  it("keeps valid company ids only", () => {
    expect(parseIds("[3, 3, -1, \"4\", 7]")).toEqual([3, 7]);
    expect(parseIds("{}")).toBeNull();
  });

  it("rejects a chat whose parts do not line up", () => {
    expect(parseChat(JSON.stringify({ messages: [{ role: "user", content: "x" }], turns: [], sent: [] }))).toBeNull();
    expect(parseChat(JSON.stringify({ messages: [ask("x"), ask("y")], turns: [{ question: "x", added: [], removed: [] }], sent: [] }))).toBeNull();
    expect(parseChat(JSON.stringify(NO_CHAT))).toEqual(NO_CHAT);
  });

  it("falls back to empty for broken data and clears the key for empty", () => {
    const data = new Map<string, string>([["k", "{broken"]]);
    const backend = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
    const store = createLocalStore("k", NO_CHAT, parseChat, () => backend);
    expect(store.get()).toBe(NO_CHAT);
    const chat = { messages: [{ role: "user" as const, content: "a" }, { role: "assistant" as const, content: "b" }], turns: [{ question: "a", added: [], removed: [], size: 2 }], sent: [1] };
    store.set(chat);
    expect(parseChat(data.get("k")!)).toEqual(chat);
    store.set(NO_CHAT);
    expect(data.has("k")).toBe(false);
  });
});
