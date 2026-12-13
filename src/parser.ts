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
 *
 * A concept name drops a leading article ("a", "an", "the"), so
 * `a sample space =is a= set` makes a node labelled "sample space". A name used both
 * singular and plural ("container", "containers") is one node, labelled "container(s)".
 *
 * Every concept is a class or an object. A class is a set of things, drawn with rounded corners;
 * the sentence shows it by counting it, as English does for countable nouns:
 *
 * - "a" or "an", before the name or ending the relation: `a random variable`,
 *   `X =is an= F-measurable function`;
 * - a plural: `outcomes`, `criteria`, or "container" and "containers" merged into
 *   "container(s)". The verb after a line's first concept settles its number when it shows it
 *   (`data =are= …` plural, `lens =focuses= …` singular); see number.ts;
 * - after a relation ending in "kind of", "type of", "sort of", "subclass of", "subtype of",
 *   "subset of", "instance of", "member of", "element of" or "example of"
 *   (`Fido =is an instance of= dog`), and before one starting "is a kind of", "is a subclass
 *   of", "are a type of" and so on (`dog =is a kind of= mammal` makes both classes).
 *
 * Everything else is an object, a single thing drawn with sharp corners: a name ("Google"), a
 * mass or abstract noun ("maximum likelihood estimation"), or a concept with "the". A concept
 * that is a class on any line is a class everywhere.
 */

import { singularOf, mergedLabel, verbNumber, wordNumber, type GrammaticalNumber } from "./number.js";

export type Direction = "LR" | "TD";

/** A class is a set of things (rounded corners); an object is a single thing (sharp corners). */
export type ConceptKind = "class" | "object";

export interface Concept {
  /** Stable id, `c0`, `c1`, … in order of first appearance. */
  id: string;
  /** The text drawn in the node: the name without a leading article, "(s)" when merged. */
  label: string;
  /** Every name written for this concept, without a leading article ("container", "containers"). */
  names: string[];
  /** "class" when any line counts it (a/an, a plural, "kind of"…), otherwise "object". */
  kind: ConceptKind;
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
  /** The line as a plain sentence, the `=` signs removed: "A file is a abstract object". */
  sentence: string;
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

export function readDirection(word: string): Direction | undefined {
  return DIRECTION_WORDS[word.trim().toLowerCase().replace(/\s+/g, "-")];
}

/** `direction LR`, `direction: top-down`, `graph TD`, `flowchart LR` */
export const DIRECTIVE = /^(direction|graph|flowchart)\s*:?\s*(.+?)\s*;?$/i;
/** Separator between concepts: `=label=`, or `==` for an unlabelled arrow. */
export const RELATION = /=([^=]*)=/;

const clean = (s: string) => s.trim().replace(/\s+/g, " ");

/** A leading "a", "an" or "the" followed by more words. A concept that is only "A" is kept. */
const LEADING_ARTICLE = /^(?:a|an|the)\s+(?=\S)/i;

/** A leading "a" or "an" followed by more words: the concept is a class. */
const INDEFINITE_ARTICLE = /^an?\s+(?=\S)/i;
/** A relation ending in the word "a" or "an" (`=is an=`): the concept after it is a class. */
const ENDS_WITH_INDEFINITE_ARTICLE = /(?:^|\s)an?$/i;
/** A relation ending "kind of", "instance of"…: the concept after it is a class. */
const ENDS_WITH_CLASS_OF =
  /(?:^|\s)(?:kind|type|sort|subclass|subtype|subset|instance|member|element|example)s?\s+of$/i;
/** A relation starting "is a kind of", "are subsets of"…: the concept before it is a class too. */
const STARTS_WITH_CLASS_OF =
  /^(?:is|are)\s+(?:an?\s+)?(?:kind|type|sort|subclass|subtype|subset)s?\s+of\b/i;

/** Concept names drop a leading article, so "a sample space" and "sample space" are one node. */
export const conceptName = (s: string) => clean(s).replace(LEADING_ARTICLE, "");

/**
 * The label each concept name is drawn with. When a name appears both singular and plural
 * ("container" and "containers"), both map to one node labelled "container(s)";
 * "hypothesis" and "hypotheses" to "hypothesis/hypotheses".
 */
export function mergePlurals(names: Iterable<string>): Map<string, string> {
  const all = new Set(names);
  const label = new Map<string, string>();
  for (const plural of all) {
    const singular = singularOf(plural);
    if (singular === undefined || !all.has(singular) || label.has(singular)) continue;
    const merged = mergedLabel(singular, plural);
    label.set(singular, merged);
    label.set(plural, merged);
  }
  for (const name of all) if (!label.has(name)) label.set(name, name);
  return label;
}

export function parse(source: string): ConceptMap {
  const concepts: Concept[] = [];
  const byLabel = new Map<string, Concept>();
  const relations: Relation[] = [];
  const seenEdges = new Set<string>();
  const issues: SyntaxIssue[] = [];
  let direction: Direction | undefined;
  let sawContent = false;

  /** Every well-formed sentence, kept until all names are known so plurals can be merged. */
  const sentences: {
    names: string[];
    labels: string[];
    /** Per name: whether this line counts it as a class. */
    isClass: boolean[];
    line: number;
    sentence: string;
  }[] = [];

  const concept = (label: string): Concept => {
    let c = byLabel.get(label);
    if (!c) {
      c = { id: `c${concepts.length}`, label, names: [], kind: "object" };
      concepts.push(c);
      byLabel.set(label, c);
    }
    return c;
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
    const rawNames = parts.filter((_, i) => i % 2 === 0).map(clean);
    const names = rawNames.map(conceptName);
    const labels = parts.filter((_, i) => i % 2 === 1).map(clean);
    const isClass = rawNames.map((raw, i) => {
      const before = i > 0 ? labels[i - 1] : "";
      const after = i < labels.length ? labels[i] : "";
      return (
        INDEFINITE_ARTICLE.test(raw) ||
        ENDS_WITH_INDEFINITE_ARTICLE.test(before) ||
        ENDS_WITH_CLASS_OF.test(before) ||
        // Only the line's first concept is the subject of the relation after it.
        (i === 0 && STARTS_WITH_CLASS_OF.test(after))
      );
    });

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

    const sentence = parts.map(clean).filter((p) => p !== "").join(" ");
    sentences.push({ names, labels, isClass, line: lineNo, sentence });
  });

  if (issues.length > 0) throw new ConceptMapSyntaxError(issues);

  const nodeLabel = mergePlurals(sentences.flatMap((s) => s.names));

  // A plural is a class. The verb after a line's first concept says its number best
  // ("data =are= …", "lens =focuses= …"); a plural verb on any line wins. Otherwise the word.
  const verbSays = new Map<string, GrammaticalNumber>();
  for (const { names, labels } of sentences) {
    const n = labels.length > 0 ? verbNumber(labels[0]) : undefined;
    if (n !== undefined && verbSays.get(names[0]) !== "plural") verbSays.set(names[0], n);
  }
  const isPlural = (name: string) => (verbSays.get(name) ?? wordNumber(name)) === "plural";

  const conceptFor = (name: string, isClass: boolean): string => {
    const label = nodeLabel.get(name)!;
    const c = concept(label);
    if (!c.names.includes(name)) c.names.push(name);
    // A class anywhere is a class everywhere. A name merged with its plural is counted, so a class.
    if (isClass || isPlural(name) || label !== name) c.kind = "class";
    return c.id;
  };
  for (const { names, labels, isClass, line, sentence } of sentences) {
    const from = conceptFor(names[0], isClass[0]);
    if (names.length === 1) continue; // standalone concept

    const branches: Branch[] = labels.map((label, i) => ({
      label,
      to: conceptFor(names[i + 1], isClass[i + 1]),
    }));

    if (branches.length === 1) {
      const key = `${from}\u0000${branches[0].label}\u0000${branches[0].to}`;
      if (seenEdges.has(key)) continue;
      seenEdges.add(key);
    }
    relations.push({ from, branches, line, sentence });
  }
  return { direction, concepts, relations };
}
