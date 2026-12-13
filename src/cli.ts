#!/usr/bin/env node
/**
 * concept-mapper CLI.
 *
 *   concept-mapper map.concept -o map.svg
 *   cat map.concept | concept-mapper -t dark > map.svg
 *   concept-mapper notes.md -o notes.out.md      # renders every ```conceptmap block
 *   concept-mapper --format -w notes.md          # sorts the statements in place
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";
import { parseArgs } from "node:util";
import { render, type RenderOptions } from "./render.js";
import { ConceptMapSyntaxError, type Direction } from "./parser.js";
import { themeNames, type Theme } from "./themes.js";
import { formatSource, formatMarkdown, CONCEPTMAP_FENCE } from "./format.js";

const HELP = `Usage: concept-mapper [options] [input]

Render a concept map to SVG.

  input                 Concept map source file, or a Markdown file (.md / .markdown)
                        whose \`\`\`conceptmap blocks are rendered. Reads stdin when
                        omitted or "-".

Options:
  -o, --output FILE     Where to write the SVG (default: stdout). For Markdown input,
                        the rewritten Markdown file; the SVGs are written beside it.
  -t, --theme NAME      ${themeNames().join(" | ")} (default: default)
      --theme-file FILE JSON file of theme values, applied on top of --theme
  -d, --direction DIR   LR or TD, used when the source has no direction line (default: LR)
  -b, --background COL  Background colour, or "transparent"
      --fixed-size      Write fixed width/height instead of a responsive SVG
      --list-themes     Print the built-in theme names
  -f, --format          Sort the statements instead of rendering: by first concept, then
                        second and so on (articles and plurals ignored, as in node names).
                        For Markdown input, sorts every \`\`\`conceptmap block.
                        Writes to stdout, --output, or the input file with --write.
  -w, --write           With --format, rewrite the input file in place
  -h, --help            Show this help
  -v, --version         Show the version

Syntax:
  Tensorflow =implements= deep neural nets
  Tensorflow =was developed by= Google
  X =processes= Y =for= Z          three-way relation (a forking line)
  direction TD                     top down instead of left to right
`;

function fail(message: string): never {
  process.stderr.write(`concept-mapper: ${message}\n`);
  process.exit(1);
}

function readInput(path: string | undefined): string {
  if (!path || path === "-") {
    if (process.stdin.isTTY) {
      process.stderr.write(HELP);
      process.exit(1);
    }
    return readFileSync(0, "utf8");
  }
  try {
    return readFileSync(path, "utf8");
  } catch {
    fail(`cannot read ${path}`);
  }
}

function version(): string {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  return pkg.version;
}

function renderMarkdown(markdown: string, output: string, options: RenderOptions): string {
  const outDir = dirname(output);
  const stem = basename(output, extname(output));
  let n = 0;
  return markdown.replace(CONCEPTMAP_FENCE, (_match, indent: string, _fence: string, body: string) => {
    n += 1;
    const svgPath = join(outDir, `${stem}-${n}.svg`);
    mkdirSync(dirname(svgPath), { recursive: true });
    writeFileSync(svgPath, render(body, { ...options, id: `concept-map-${n}` }));
    return `${indent}![concept map ${n}](./${relative(outDir, svgPath)})`;
  });
}

function main() {
  let args;
  try {
    args = parseArgs({
      allowPositionals: true,
      options: {
        output: { type: "string", short: "o" },
        theme: { type: "string", short: "t" },
        "theme-file": { type: "string" },
        direction: { type: "string", short: "d" },
        background: { type: "string", short: "b" },
        "fixed-size": { type: "boolean" },
        "list-themes": { type: "boolean" },
        format: { type: "boolean", short: "f" },
        write: { type: "boolean", short: "w" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
  } catch (e) {
    fail(`${(e as Error).message}\n\n${HELP}`);
  }
  const { values, positionals } = args;

  if (values.help) return void process.stdout.write(HELP);
  if (values.version) return void process.stdout.write(`${version()}\n`);
  if (values["list-themes"]) return void process.stdout.write(`${themeNames().join("\n")}\n`);
  if (positionals.length > 1) fail("expected at most one input file");
  if (values.write && !values.format) fail("--write only goes with --format");

  if (values.format) {
    const input = positionals[0];
    if (values.write && (!input || input === "-")) fail("--write needs an input file");
    const source = readInput(input);
    const isMarkdown = !!input && /\.(md|markdown)$/i.test(input);
    const formatted = isMarkdown ? formatMarkdown(source) : formatSource(source);
    const output = values.write ? input : values.output;
    if (output) writeFileSync(output, formatted);
    else process.stdout.write(formatted);
    return;
  }

  let direction: Direction | undefined;
  if (values.direction) {
    const d = values.direction.toUpperCase();
    if (d === "LR") direction = "LR";
    else if (d === "TD" || d === "TB") direction = "TD";
    else fail(`--direction must be LR or TD, not "${values.direction}"`);
  }
  if (values.theme && !themeNames().includes(values.theme)) {
    fail(`unknown theme "${values.theme}". Available: ${themeNames().join(", ")}`);
  }

  const themeVariables: Partial<Theme> = {};
  if (values["theme-file"]) {
    try {
      Object.assign(themeVariables, JSON.parse(readFileSync(values["theme-file"], "utf8")));
    } catch (e) {
      fail(`cannot read theme file ${values["theme-file"]}: ${(e as Error).message}`);
    }
  }
  if (values.background) themeVariables.background = values.background;

  const options: RenderOptions = {
    theme: values.theme ?? "default",
    themeVariables,
    direction,
    responsive: !values["fixed-size"],
  };

  const input = positionals[0];
  const source = readInput(input);
  const isMarkdown = !!input && /\.(md|markdown)$/i.test(input);

  try {
    if (isMarkdown) {
      if (!values.output) fail("Markdown input needs --output (the rewritten .md file)");
      writeFileSync(values.output, renderMarkdown(source, values.output, options));
      return;
    }
    const svg = render(source, options);
    if (values.output) writeFileSync(values.output, `${svg}\n`);
    else process.stdout.write(`${svg}\n`);
  } catch (e) {
    if (e instanceof ConceptMapSyntaxError) fail(`syntax error\n${e.message}`);
    fail((e as Error).message);
  }
}

main();
