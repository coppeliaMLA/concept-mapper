/**
 * Parser for the concept-map syntax.
 *
 * Every line is a sentence whose relations are wrapped in `=…=`:
 *
 *     Tensorflow =implements= deep neural nets
 *     Tensorflow =was developed by= Google
 *
 * A line with two relations is a three-way relation. The first concept
 * forks to each of the others, so these two lines draw the same thing:
 *
 *     X =processes= Y =for= Z
 *     X =for= Z =processes= Y
 *
 * More relations on one line simply add more branches to the fork.
 *
 * The only other instruction is the direction, given on its own line:
 * `direction LR` / `direction TD` (or just `LR` / `TD` as the first line).
 * `%%` starts a comment, on its own line or after a sentence. A line with no `=` declares a
 * concept on its own.
 */

export type Direction = "LR" | "TD";

export interface Concept {
  /** Stable id, `c0`, `c1`, … in order of first appearance. */
  id: string;
  /** The text as written (whitespace collapsed). */
  label: string;
}

export interface Branch {
  label: string;
  /** Concept id. */
  to: string;
}

export interface Relation {
  /** Concept id. */
  from: string;
  /** One branch is an ordinary labelled arrow; two or more is a fork. */
  branches: Branch[];
  /** 1-based source line. */
  line: number;
}

export interface ConceptMap {
  /** Direction set in the source, if any. */
  direction?: Direction;
  concepts: Concept[];
  relations: Relation[];
}

export interface SyntaxIssue {
  line: number;
  message: string;
  source: string;
}

export class ConceptMapSyntaxError extends Error {
  readonly issues: SyntaxIssue[];
  constructor(issues: SyntaxIssue[]) {
    super(
      issues.map((i) => `Line ${i.line}: ${i.message}\n    ${i.source}`).join("\n"),
    );
    this.name = "ConceptMapSyntaxError";
    this.issues = issues;
  }
}

const DIRECTION_WORDS: Record<string, Direction> = {
  lr: "LR",
  "left-right": "LR",
  "left-to-right": "LR",
  td: "TD",
  tb: "TD",
  "top-down": "TD",
  "top-bottom": "TD",
  "top-to-bottom": "TD",
};

function readDirection(word: string): Direction | undefined {
  return DIRECTION_WORDS[word.trim().toLowerCase().replace(/\s+/g, "-")];
}

/** `direction LR`, `direction: top-down`, `graph TD`, `flowchart LR` */
const DIRECTIVE = /^(direction|graph|flowchart)\s*:?\s*(.+?)\s*;?$/i;
/** Separator between concepts: `=label=`, or `==` for an unlabelled arrow. */
const RELATION = /=([^=]*)=/;

const clean = (s: string) => s.trim().replace(/\s+/g, " ");

export function parse(source: string): ConceptMap {
  const concepts: Concept[] = [];
  const byLabel = new Map<string, Concept>();
  const relations: Relation[] = [];
  const seenEdges = new Set<string>();
  const issues: SyntaxIssue[] = [];
  let direction: Direction | undefined;
  let sawContent = false;

  const concept = (label: string): string => {
    let c = byLabel.get(label);
    if (!c) {
      c = { id: `c${concepts.length}`, label };
      concepts.push(c);
      byLabel.set(label, c);
    }
    return c.id;
  };

  source.split(/\r?\n/).forEach((raw, index) => {
    const lineNo = index + 1;
    const line = raw.replace(/%%.*$/, "").trim();
    if (line === "") return;

    const directive = DIRECTIVE.exec(line);
    if (directive) {
      const d = readDirection(directive[2]);
      if (d) {
        direction = d;
        return;
      }
      if (directive[1].toLowerCase() === "direction" && !line.includes("=")) {
        issues.push({
          line: lineNo,
          message: `Unknown direction "${directive[2]}". Use LR (left to right) or TD (top down).`,
          source: raw,
        });
        return;
      }
    }
    // A bare `LR` / `TD` is a direction only before any concepts appear,
    // so a concept genuinely called "TD" can still be declared later.
    if (!sawContent && !line.includes("=")) {
      const d = readDirection(line);
      if (d) {
        direction = d;
        return;
      }
    }
    sawContent = true;

    const parts = line.split(RELATION);
    const names = parts.filter((_, i) => i % 2 === 0).map(clean);
    const labels = parts.filter((_, i) => i % 2 === 1).map(clean);

    const fail = (message: string) => issues.push({ line: lineNo, message, source: raw });

    if (names.some((n) => n.includes("="))) {
      return fail(
        'Unmatched "=". Relations are written between two equals signs, e.g. A =causes= B.',
      );
    }
    if (names[0] === "") {
      return fail("The line starts with a relation; it needs a concept before it.");
    }
    if (names.length > 1 && names[names.length - 1] === "") {
      return fail("The line ends with a relation; it needs a concept after it.");
    }
    if (names.slice(1, -1).some((n) => n === "")) {
      return fail("Two relations in a row; each relation needs a concept after it.");
    }

    const from = concept(names[0]);
    if (names.length === 1) return; // standalone concept

    const branches: Branch[] = labels.map((label, i) => ({ label, to: concept(names[i + 1]) }));

    if (branches.length === 1) {
      const key = `${from}\u0000${branches[0].label}\u0000${branches[0].to}`;
      if (seenEdges.has(key)) return;
      seenEdges.add(key);
    }
    relations.push({ from, branches, line: lineNo });
  });

  if (issues.length > 0) throw new ConceptMapSyntaxError(issues);
  return { direction, concepts, relations };
}
