/**
 * Formatter: sorts the statements of a concept map.
 *
 * Statements are ordered by their first concept, then their second, and so on, comparing
 * concepts as the parser names them: without a leading article, and with singular and plural
 * merged. So `a container =holds= …`, `containers =are= …` and `the container =has= …` sort
 * together. Ties fall to the relation labels, then to the original order.
 *
 * Everything else is kept:
 * - direction lines go to the top, before the statements;
 * - comments at the top of the source, up to the first blank line, stay at the top;
 * - other comment lines move with the statement that follows them;
 * - comments after the last statement stay at the bottom;
 * - a comment after a statement on the same line moves with it.
 *
 * Blank lines between statements are dropped: a sorted map has no groups to separate.
 */

import { conceptName, mergePlurals, readDirection, DIRECTIVE, RELATION } from "./parser.js";

/** A ```conceptmap (or ~~~concept-map) fenced block in Markdown: indent, fence, body. */
export const CONCEPTMAP_FENCE =
  /^([ \t]*)(`{3,}|~{3,})[ \t]*(?:conceptmap|concept-map)[^\n]*\n([\s\S]*?)\n\1\2[ \t]*$/gm;

interface Statement {
  /** The source lines: comments before it, then the statement itself. */
  lines: string[];
  names: string[];
  relations: string[];
  index: number;
}

const clean = (s: string) => s.trim().replace(/\s+/g, " ");

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

function isDirective(line: string, sawContent: boolean): boolean {
  const directive = DIRECTIVE.exec(line);
  if (directive && (readDirection(directive[2]) || (directive[1].toLowerCase() === "direction" && !line.includes("=")))) {
    return true;
  }
  return !sawContent && !line.includes("=") && readDirection(line) !== undefined;
}

function compareLists(a: string[], b: string[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const c = collator.compare(a[i], b[i]);
    if (c !== 0) return c;
  }
  return a.length - b.length;
}

/** Sort the statements of concept-map source. Line endings and a final newline are kept. */
export function formatSource(source: string): string {
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const endsWithNewline = /\r?\n$/.test(source);
  const lines = source.split(/\r?\n/);
  if (endsWithNewline) lines.pop();

  const header: string[] = [];
  const directives: string[] = [];
  const statements: Statement[] = [];
  let pending: string[] = [];
  let sawContent = false;

  for (const raw of lines) {
    const line = raw.replace(/%%.*$/, "").trim();
    if (line === "") {
      if (raw.trim() === "") {
        // A blank line ends the leading comment block, which then stays at the top.
        if (statements.length === 0 && pending.length > 0) {
          header.push(...pending, "");
          pending = [];
        }
      } else {
        pending.push(raw); // a comment line
      }
      continue;
    }
    if (isDirective(line, sawContent)) {
      directives.push(...pending, raw);
      pending = [];
      continue;
    }
    sawContent = true;
    const parts = line.split(RELATION);
    statements.push({
      lines: [...pending, raw],
      names: parts.filter((_, i) => i % 2 === 0).map(conceptName),
      relations: parts.filter((_, i) => i % 2 === 1).map(clean),
      index: statements.length,
    });
    pending = [];
  }

  const label = mergePlurals(statements.flatMap((s) => s.names));
  const key = (s: Statement) => s.names.map((n) => label.get(n) ?? n);
  statements.sort(
    (a, b) =>
      compareLists(key(a), key(b)) || compareLists(a.relations, b.relations) || a.index - b.index,
  );

  const out = [...header, ...directives];
  if (directives.length > 0 && statements.length > 0) out.push("");
  out.push(...statements.flatMap((s) => s.lines), ...pending);
  // Don't leave a blank line at the end that came from the header.
  while (out.length > 0 && out[out.length - 1] === "" && statements.length === 0) out.pop();
  const text = out.join(eol);
  return endsWithNewline && text !== "" ? text + eol : text;
}

/** Sort the statements of every ```conceptmap block in a Markdown document. */
export function formatMarkdown(markdown: string): string {
  return markdown.replace(
    CONCEPTMAP_FENCE,
    (match, _indent: string, _fence: string, body: string) => {
      const opening = match.slice(0, match.indexOf("\n") + 1);
      const closing = match.slice(opening.length + body.length);
      return opening + formatSource(body) + closing;
    },
  );
}
