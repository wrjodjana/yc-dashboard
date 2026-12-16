import { AnthropicBedrock } from "@anthropic-ai/bedrock-sdk";
import type { Deps } from "./chat.ts";
import { dashboardLoader } from "./dashboard.ts";
import { readPage } from "./pages.ts";

const DATASET_URL = "https://wrjodjana.github.io/yc-dashboard/data/dataset.json";

export function liveDeps(): Deps & { passwordHash: string } {
  const client = new AnthropicBedrock();
  return {
    stream: (params) => client.messages.stream(params),
    dashboard: dashboardLoader(process.env.DATASET_URL ?? DATASET_URL),
    readPage,
    passwordHash: process.env.PASSWORD_SHA256 ?? "",
  };
}
