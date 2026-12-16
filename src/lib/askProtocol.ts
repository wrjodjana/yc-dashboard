import type { MessageParam, StopReason } from "@anthropic-ai/sdk/resources/messages";

export type ChatRequest = { messages: MessageParam[] };

export type ChatEvent =
  | { type: "text"; text: string }
  | { type: "step"; name: string; input: unknown }
  | { type: "done"; messages: MessageParam[]; stopReason: StopReason | null }
  | { type: "error"; message: string };

export const MAX_BODY_BYTES = 4_000_000;
