import type { ContentBlock } from "@anthropic-ai/sdk/resources/messages";
import { describe, expect, it } from "vitest";
import { NO_CHAT, parseChat, parseIds, readAnswer, readEvents, record, userTurn } from "./ask";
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

const text = (content: unknown) => (content as { text: string }[]).map((b) => b.text);

describe("record", () => {
  it("gives Claude every useful fact about the company", () => {
    expect(record(index, base)).toBe(
      [
        '<company name="Acme" batch="Winter 2026">',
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
  it("joins the text and lists each web source once", () => {
    const cite = (url: string, title: string | null) => ({ type: "web_search_result_location", url, title, cited_text: "", encrypted_index: "" });
    const content = [
      { type: "server_tool_use", id: "s", name: "web_search", input: { query: "dental billing market" } },
      { type: "text", text: "The market ", citations: null },
      { type: "text", text: "is large", citations: [cite("https://www.a.com/x", "A report"), cite("https://b.org/", null)] },
      { type: "text", text: ".", citations: [cite("https://www.a.com/x", "A report")] },
    ] as ContentBlock[];
    expect(readAnswer(content)).toEqual({
      text: "The market is large.",
      searches: ["dental billing market"],
      sources: [
        { url: "https://www.a.com/x", title: "A report" },
        { url: "https://b.org/", title: "b.org" },
      ],
    });
  });
});

describe("readEvents", () => {
  it("reads events split across chunks in any place", async () => {
    const wire = 'data: {"type":"text","text":"Hi"}\n\ndata: {"type":"search","query":"q"}\n\ndata: {"type":"text","text":"!"}\n\n';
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
      { type: "search", query: "q" },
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
    expect(parseChat(JSON.stringify(NO_CHAT))).toEqual(NO_CHAT);
  });

  it("falls back to empty for broken data and clears the key for empty", () => {
    const data = new Map<string, string>([["k", "{broken"]]);
    const backend = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
    const store = createLocalStore("k", NO_CHAT, parseChat, () => backend);
    expect(store.get()).toBe(NO_CHAT);
    const chat = { messages: [{ role: "user" as const, content: "a" }, { role: "assistant" as const, content: "b" }], turns: [{ question: "a", added: [], removed: [] }], sent: [1] };
    store.set(chat);
    expect(parseChat(data.get("k")!)).toEqual(chat);
    store.set(NO_CHAT);
    expect(data.has("k")).toBe(false);
  });
});
