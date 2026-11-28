// Bundle the browser build (global `conceptMapper`) and mark the CLI executable.
import { build } from "esbuild";
import { chmodSync } from "node:fs";

await build({
  entryPoints: ["src/browser.ts"],
  bundle: true,
  format: "iife",
  globalName: "conceptMapper",
  platform: "browser",
  target: "es2018",
  minify: true,
  outfile: "dist/concept-mapper.min.js",
  logLevel: "warning",
});

chmodSync("dist/cli.js", 0o755);
