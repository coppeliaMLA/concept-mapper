// Assemble the playground in _site/: site/ plus the browser bundle. Run after `npm run build`.
import { cpSync, mkdirSync, rmSync } from "node:fs";

rmSync("_site", { recursive: true, force: true });
mkdirSync("_site");
cpSync("site", "_site", { recursive: true });
cpSync("dist/concept-mapper.min.js", "_site/concept-mapper.min.js");
console.log("Playground written to _site/");
