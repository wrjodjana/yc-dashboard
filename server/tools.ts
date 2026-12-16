import type { SearchResultBlockParam, Tool } from "@anthropic-ai/sdk/resources/messages";
import { z } from "zod";
import { FORMS } from "../src/lib/labels.ts";
import { findCompanies, rankGroups, readRecords, type Dashboard } from "./dashboard.ts";
import { siteText, ycProfileText, type ReadPage } from "./pages.ts";

export type SearchFn = (query: string) => Promise<SearchResultBlockParam[]>;
export type ToolOutput = string | SearchResultBlockParam[];
export type ChatTool = { definition: Tool; readsWeb: boolean; run: (input: unknown) => Promise<ToolOutput> };

export class ToolInputError extends Error {}

function tool<S extends z.ZodType>(name: string, readsWeb: boolean, description: string, schema: S, run: (input: z.output<S>) => Promise<ToolOutput> | ToolOutput): ChatTool {
  const input_schema = z.toJSONSchema(schema, { io: "input" });
  delete input_schema.$schema;
  return {
    definition: { name, description, input_schema: input_schema as Tool["input_schema"] },
    readsWeb,
    run: async (input) => {
      const parsed = schema.safeParse(input);
      if (!parsed.success) throw new ToolInputError(z.prettifyError(parsed.error));
      return run(parsed.data);
    },
  };
}

const source = (url: string, title: string, text: string): SearchResultBlockParam[] => [{ type: "search_result", source: url, title, content: [{ type: "text", text }], citations: { enabled: true } }];

const slug = z.string().min(1).describe("The company's slug, as shown in its record or in find_companies.");

export function chatTools(dashboard: Dashboard, readPage: ReadPage, search?: SearchFn): ChatTool[] {
  const company = (value: string) => {
    const found = dashboard.bySlug.get(value);
    if (!found) throw new ToolInputError(`No company has the slug "${value}". Find it with find_companies.`);
    return found;
  };
  const tools = [
    tool(
      "find_companies",
      false,
      "Search and filter every company on the dashboard. Use it to find a company by name, to list a group, or to find companies by topic. All filters are optional and combine. Returns one line per company with its slug.",
      z.strictObject({
        query: z.string().optional().describe("Words to match in the name, one-liner, tags, group, location and description."),
        industry: z.string().optional().describe("Industry id from the dashboard overview."),
        group: z.string().optional().describe("Group id from the dashboard overview."),
        batches: z.array(z.string()).optional().describe("Batch codes such as W26, or whole years such as 2021."),
        forms: z.array(z.enum(FORMS)).optional(),
        status: z.enum(["Active", "Inactive", "Acquired", "Public"]).optional(),
        hiring: z.boolean().optional(),
        min_team: z.number().int().optional(),
        max_team: z.number().int().optional(),
        limit: z.number().int().min(1).max(80).optional().describe("Most companies to return. 25 when left out."),
      }),
      (input) => findCompanies(dashboard, input),
    ),
    tool(
      "read_companies",
      false,
      "Read the full dashboard records of up to 10 companies: description, group, team, location, status, tags, website, and the most similar YC companies.",
      z.strictObject({ slugs: z.array(z.string()).min(1).max(10) }),
      (input) => readRecords(dashboard, input.slugs),
    ),
    tool(
      "rank_groups",
      false,
      "Rank every group by its number of companies in some batches, or by the change against earlier batches. Use it for any question about growth, decline, crowding or momentum: it counts exactly and misses no group.",
      z.strictObject({
        batches: z.array(z.string()).min(1).describe("Batch codes such as W26, or whole years such as 2021, to count."),
        compared_to: z.array(z.string()).min(1).optional().describe("Earlier batch codes or years to compare with. Cover a similar number of companies."),
        industry: z.string().optional().describe("Industry id, to rank only its groups."),
        order: z.enum(["most", "least"]).optional(),
        limit: z.number().int().min(1).max(200).optional(),
      }),
      (input) => rankGroups(dashboard, input),
    ),
    tool(
      "read_yc_profile",
      true,
      "Read a company's live YC profile: founders with their bios and links, year founded, social links, news that YC lists (often funding), open jobs and launch posts. This is the source for any question about founders.",
      z.strictObject({ slug }),
      async (input) => {
        const c = company(input.slug);
        const text = ycProfileText((await readPage(c.ycUrl)).html);
        if (!text) throw new Error(`No profile data on ${c.ycUrl}`);
        return source(c.ycUrl, `${c.name} on Y Combinator`, text);
      },
    ),
    tool(
      "read_website",
      true,
      "Read a page of a company's own website: product, customers, pricing, team. Without a path it reads the home page, which also lists the site's other pages.",
      z.strictObject({ slug, path: z.string().startsWith("/").optional().describe("A path on the site, such as /pricing.") }),
      async (input) => {
        const c = company(input.slug);
        if (!c.website) return `${c.name} has no website on the dashboard.`;
        const home = new URL(c.website);
        const url = input.path ? new URL(input.path, home) : home;
        if (url.host !== home.host) throw new ToolInputError("The path must be on the company's own website.");
        const page = await readPage(url.href);
        const { title, text } = siteText(page);
        return source(page.url, title, text);
      },
    ),
  ];
  if (search) {
    tools.push(
      tool(
        "web_search",
        true,
        "Search the web for current facts that the dashboard, YC profiles and company websites do not hold: market size, competitors, pricing, regulation, funding, news. Returns ranked pages with a text extract each. Use a short, specific query; search again with a different query when the results miss.",
        z.strictObject({ query: z.string().trim().min(1).describe("The search query, a few words.") }),
        async (input) => {
          const results = await search(input.query);
          return results.length ? results : "No results. Try another query.";
        },
      ),
    );
  }
  return tools;
}
