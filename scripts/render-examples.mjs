// Render every examples/*.concept to SVG in each theme (examples/out/).
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { render, themeNames } from "../dist/index.js";

mkdirSync("examples/out", { recursive: true });
for (const file of readdirSync("examples").filter((f) => f.endsWith(".concept"))) {
  const src = readFileSync(`examples/${file}`, "utf8");
  for (const theme of themeNames()) {
    const name = `${file.replace(/\.concept$/, "")}.${theme}.svg`;
    writeFileSync(`examples/out/${name}`, render(src, { theme, responsive: false }));
  }
}
console.log("wrote examples/out/");
