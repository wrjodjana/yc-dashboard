import { beforeAll, expect, it, vi } from "vitest";

class FakeLambdaStream {
  sent = "";
  prelude = "";
  write(chunk: string) {
    this.sent += this.prelude + chunk;
    this.prelude = "";
  }
  end(chunk = "") {
    this.sent += chunk;
  }
}

let handler: (event: unknown, stream: FakeLambdaStream) => Promise<void>;

beforeAll(async () => {
  vi.stubEnv("AWS_REGION", "us-west-2");
  vi.stubGlobal("awslambda", {
    streamifyResponse: (fn: unknown) => fn,
    HttpResponseStream: {
      from(stream: FakeLambdaStream, metadata: unknown) {
        stream.prelude = `${JSON.stringify(metadata)}\n`;
        return stream;
      },
    },
  });
  handler = (await import("./lambda.ts")).handler as unknown as typeof handler;
});

it("sends the status before the body of an error reply", async () => {
  const stream = new FakeLambdaStream();
  await handler({ requestContext: { http: { method: "POST" } }, headers: { authorization: "Bearer wrong" }, body: "{}" }, stream);
  expect(stream.sent).toBe('{"statusCode":401,"headers":{"content-type":"application/json"}}\n{"error":"Wrong password."}');
});
