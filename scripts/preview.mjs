#!/usr/bin/env node
// Live preview: serves every ```conceptmap block in a file (or a .concept file) and
// re-renders in the browser each time the file is saved.
//
//   node scripts/preview.mjs "path/to/note.md" [--theme dark] [--port 4321]
//
// Needs `npm run build` first (it renders with dist/).

import { createServer } from "node:http";
import { readFileSync, watch } from "node:fs";
import { basename, dirname, extname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { exec } from "node:child_process";
import { render } from "../dist/index.js";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    theme: { type: "string", short: "t" },
    direction: { type: "string", short: "d" },
    port: { type: "string", short: "p", default: "4321" },
    "no-open": { type: "boolean" },
  },
});
if (positionals.length !== 1) {
  console.error('usage: node scripts/preview.mjs FILE [--theme NAME] [--direction LR|TD] [--port N]');
  process.exit(1);
}
const file = resolve(positionals[0]);
const isMarkdown = [".md", ".markdown"].includes(extname(file).toLowerCase());
const FENCE = /^([ \t]*)(`{3,}|~{3,})[ \t]*(?:conceptmap|concept-map)[^\n]*\n([\s\S]*?)\n\1\2[ \t]*$/gm;

const escape = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

function body() {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    return `<pre class="err">${escape(e.message)}</pre>`;
  }
  const sources = isMarkdown ? [...text.matchAll(FENCE)].map((m) => m[3]) : [text];
  if (sources.length === 0) return `<p class="err">No conceptmap blocks in ${escape(basename(file))}</p>`;
  return sources
    .map((src, i) => {
      try {
        return `<figure>${render(src, { theme: values.theme, direction: values.direction, id: `concept-map-${i + 1}` })}</figure>`;
      } catch (e) {
        return `<pre class="err">Map ${i + 1}: ${escape(e.message)}</pre>`;
      }
    })
    .join("\n");
}

const page = () => `<!doctype html><meta charset="utf-8"><title>${escape(basename(file))}</title>
<style>body{font-family:system-ui;margin:2rem;background:#fff}figure{margin:0 0 3rem}
figure svg{max-width:100%;height:auto}.err{color:#b00020;white-space:pre-wrap}</style>
<div id="maps">${body()}</div>
<script>new EventSource("/events").onmessage=async()=>{
document.getElementById("maps").innerHTML=await (await fetch("/maps")).text()}</script>`;

const clients = new Set();
createServer((req, res) => {
  if (req.url === "/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
    res.write(":\n\n");
    clients.add(res);
    req.on("close", () => clients.delete(res));
  } else if (req.url === "/maps") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(body());
  } else {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page());
  }
}).listen(Number(values.port), () => {
  const url = `http://localhost:${values.port}`;
  console.log(`Previewing ${file}\n  ${url}  (Ctrl-C to stop)`);
  if (!values["no-open"]) exec(`open "${url}"`);
});

// Watch the directory, not the file: editors (Obsidian included) may save by replacing it.
let timer;
watch(dirname(file), (_event, name) => {
  if (name !== basename(file)) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    for (const c of clients) c.write("data: change\n\n");
    console.log(`  re-rendered ${new Date().toLocaleTimeString()}`);
  }, 100);
});
