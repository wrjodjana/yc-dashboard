import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { env, pipeline } from "@huggingface/transformers";

export const MODEL = "Xenova/bge-base-en-v1.5";

type Cache = Record<string, number[]>;

const hash = (text: string) => createHash("sha256").update(`${MODEL}\n${text}`).digest("hex").slice(0, 32);

export async function embedAll(texts: string[], cacheDir: string): Promise<Float32Array[]> {
  env.cacheDir = path.join(cacheDir, "models");
  const cacheFile = path.join(cacheDir, "embeddings.json");
  const cache: Cache = await readFile(cacheFile, "utf8").then(JSON.parse, () => ({}));

  const keys = texts.map(hash);
  const missing = [...new Set(keys.filter((k) => !cache[k]))];
  if (missing.length) {
    const extract = await pipeline("feature-extraction", MODEL, { dtype: "fp32" });
    const byKey = new Map(keys.map((k, i) => [k, texts[i]!]));
    missing.sort((a, b) => byKey.get(a)!.length - byKey.get(b)!.length);
    const BATCH = 32;
    for (let i = 0; i < missing.length; i += BATCH) {
      const chunk = missing.slice(i, i + BATCH);
      const out = await extract(chunk.map((k) => byKey.get(k)!), { pooling: "cls", normalize: true });
      const rows = out.tolist() as number[][];
      chunk.forEach((k, j) => (cache[k] = rows[j]!.map((v) => Math.round(v * 1e6) / 1e6)));
    }
    await mkdir(cacheDir, { recursive: true });
    const used = Object.fromEntries(keys.map((k) => [k, cache[k]!]));
    await writeFile(cacheFile, JSON.stringify(used));
  }
  return keys.map((k) => Float32Array.from(cache[k]!));
}
