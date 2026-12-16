import { BedrockAgentCoreClient, InvokeWebSearchCommand } from "@aws-sdk/client-bedrock-agentcore";
import type { SearchResultBlockParam } from "@anthropic-ai/sdk/resources/messages";
import type { SearchFn } from "./chat.ts";

const MAX_RESULTS = 6;
const MAX_TEXT = 4000;

export type WebResult = { title?: string; url?: string; text?: string; publishedAt?: Date };

export function toSearchResults(results: WebResult[]): SearchResultBlockParam[] {
  return results
    .flatMap((r) => {
      const text = r.text?.trim();
      if (!r.url || !text) return [];
      const date = r.publishedAt ? ` (${r.publishedAt.toISOString().slice(0, 10)})` : "";
      return [{ type: "search_result" as const, source: r.url, title: `${r.title || r.url}${date}`, content: [{ type: "text" as const, text: text.slice(0, MAX_TEXT) }], citations: { enabled: true } }];
    });
}

export function agentCoreSearch(client = new BedrockAgentCoreClient({})): SearchFn {
  return async (query) => {
    const out = await client.send(new InvokeWebSearchCommand({ webSearchId: "web-search.v1", searchQuery: query, maxResults: MAX_RESULTS }));
    return toSearchResults(out.results ?? []);
  };
}
