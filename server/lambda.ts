import { AnthropicBedrock } from "@anthropic-ai/bedrock-sdk";
import type { LambdaFunctionURLEvent } from "aws-lambda";
import type { ChatEvent } from "../src/lib/askProtocol.ts";
import { errorMessage, handle } from "./chat.ts";
import { agentCoreSearch } from "./search.ts";

const client = new AnthropicBedrock();
const search = agentCoreSearch();

const sse = (event: ChatEvent) => `data: ${JSON.stringify(event)}\n\n`;

export const handler = awslambda.streamifyResponse(async (event: LambdaFunctionURLEvent, responseStream) => {
  const body = event.isBase64Encoded ? Buffer.from(event.body ?? "", "base64").toString("utf8") : (event.body ?? "");
  const reply = handle(
    { method: event.requestContext.http.method, authorization: event.headers.authorization, body },
    { stream: (params) => client.messages.stream(params), search, passwordHash: process.env.PASSWORD_SHA256 ?? "" },
  );

  if (!reply.events) {
    const out = awslambda.HttpResponseStream.from(responseStream, { statusCode: reply.status, headers: { "content-type": "application/json" } });
    out.end(JSON.stringify({ error: reply.error }));
    return;
  }

  const out = awslambda.HttpResponseStream.from(responseStream, {
    statusCode: 200,
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
  });
  try {
    for await (const chatEvent of reply.events) out.write(sse(chatEvent));
  } catch (error) {
    console.error(error);
    out.write(sse({ type: "error", message: errorMessage(error) }));
  }
  out.end();
});
