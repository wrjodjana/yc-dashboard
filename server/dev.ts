import { createServer } from "node:http";
import type { ChatEvent } from "../src/lib/askProtocol.ts";
import { errorMessage, handle, hashPassword } from "./chat.ts";
import { liveDeps } from "./deps.ts";

const PORT = 8787;
const live = liveDeps();
const deps = { ...live, passwordHash: live.passwordHash || hashPassword("localhost") };
const cors = { "access-control-allow-origin": "http://localhost:5173", "access-control-allow-headers": "authorization,content-type" };
const sse = (event: ChatEvent) => `data: ${JSON.stringify(event)}\n\n`;

createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors).end();
    return;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const reply = handle({ method: req.method ?? "", authorization: req.headers.authorization, body: Buffer.concat(chunks).toString("utf8") }, deps);
  if (!reply.events) {
    res.writeHead(reply.status, { ...cors, "content-type": "application/json" }).end(JSON.stringify({ error: reply.error }));
    return;
  }
  res.writeHead(200, { ...cors, "content-type": "text/event-stream", "cache-control": "no-cache" });
  try {
    for await (const event of reply.events) res.write(sse(event));
  } catch (error) {
    console.error(error);
    res.write(sse({ type: "error", message: errorMessage(error) }));
  }
  res.end();
}).listen(PORT, "127.0.0.1", () => process.stdout.write(`Chat server on http://localhost:${PORT}/ with ${live.passwordHash ? "the password of PASSWORD_SHA256" : 'the password "localhost"'}\n`));
