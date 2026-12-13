import { build } from "esbuild";
import { mkdir, rm, writeFile } from "node:fs/promises";

const out = "dist-server";

await rm(out, { recursive: true, force: true });
await mkdir(out);
await build({
  entryPoints: ["server/lambda.ts"],
  outfile: `${out}/index.js`,
  bundle: true,
  platform: "node",
  target: "node24",
  format: "cjs",
  minify: true,
  sourcemap: true,
});
await writeFile(`${out}/package.json`, '{ "type": "commonjs" }\n');
